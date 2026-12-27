'use strict';
// Recap, watch order, release calendar, "pick for tonight", viewing stats and subtitle style. Uses app.js globals.
const Extras = (() => {
  const day = () => new Date().toISOString().slice(0, 10);
  const btn = (text, fn, cls = 'btn secondary sm') => { const b = el('button', { type: 'button', className: cls, textContent: text }); b.addEventListener('click', fn); return b; };
  const full = (kind, id) => tmdb(`/${kind}/${id}`, { language: 'en-US' });
  const mine = (...buckets) => [...new Map(buckets.flatMap((b) => Object.entries(state.lib[b]))).values()];

  function panel(title) {
    let d = $('extras');
    if (!d) { d = el('dialog', { id: 'extras', className: 'extras' }); document.body.append(d); }
    const body = el('div', { className: 'extras-body' });
    d.replaceChildren(el('div', { className: 'extras-head' }, el('h3', { textContent: title }), btn('Close', () => d.close())), body);
    if (!d.open) d.showModal();
    return body;
  }
  const row = (item, note) => btn(`${note}  ${item.title}`, () => { $('extras').close(); openDetail(item); }, 'extras-row');

  // The two episodes before this one, never anything later, so a recap can't spoil.
  async function recap(item, s, e) {
    const body = panel(`Previously on ${item.title}`);
    body.append(el('p', { textContent: 'Loading…' }));
    const season = async (n) => (await tmdb(`/tv/${item.id}/season/${n}`, { language: 'en-US' })).episodes || [];
    let eps = (await season(s)).filter((x) => x.episode_number < e).slice(-2);
    if (eps.length < 2 && s > 1) eps = [...(await season(s - 1)).slice(eps.length - 2), ...eps];
    body.replaceChildren(...(eps.length ? eps.map((x) => el('div', {}, el('strong', { textContent: `S${x.season_number}·E${x.episode_number} · ${x.name}` }), el('p', { textContent: x.overview || 'No summary available.' })))
      : [el('p', { textContent: 'This is the first episode, so there is nothing to recap.' })]));
  }

  // Before playing: offer the recap when this show hasn't been watched for two weeks. Resolves when the dialog closes.
  async function beforePlay(ctx) {
    if (ctx.kind !== 'tv') return;
    const P = state.store[ctx.mode].prefs, seen = P.lastWatched || {};
    const old = seen[ctx.k] && Date.now() - seen[ctx.k] > 14 * 86400000;
    P.lastWatched = { ...seen, [ctx.k]: Date.now() }; saveLib();
    if (!old) return;
    try { await recap(ctx.entry, ctx.season, ctx.episode); } catch { return; }
    const d = $('extras');
    if (!d.open) return;
    d.querySelector('.extras-body').append(btn('Continue to episode', () => d.close(), 'btn primary'));
    await new Promise((res) => d.addEventListener('close', res, { once: true }));
  }

  // TMDB has no franchise graph for series, so this is a film collection plus same-named titles, in release order.
  async function watchOrder(item) {
    const body = panel('Watch order');
    body.append(el('p', { textContent: 'Loading…' }));
    const found = new Map([[key(item), item]]);
    const add = (r, kind) => { const it = normalize(r, kind); if (inMode(it)) found.set(key(it), it); };
    const base = item.title.split(/[:\-–(]/)[0].trim() || item.title;
    const res = await tmdb('/search/multi', { query: base, language: 'en-US' });
    for (const r of res.results) if (['tv', 'movie'].includes(r.media_type) && (r.title || r.name).toLowerCase().startsWith(base.toLowerCase())) add(r);
    if (item.kind === 'movie') {
      const c = (await full('movie', item.id)).belongs_to_collection;
      if (c) for (const r of (await full('collection', c.id)).parts) add(r, 'movie');
    }
    const list = [...found.values()].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
    body.replaceChildren(el('p', { className: 'hint', textContent: 'Release order, matched by name and film collection. It may miss spin-offs with different names.' }),
      ...list.map((it, i) => row(it, `${i + 1}. ${state.lib.watched[key(it)] ? '✓' : ''} ${(it.date || 'TBA').slice(0, 4)}`)));
  }

  async function calendar() {
    const body = panel('Release calendar');
    body.append(el('p', { textContent: 'Loading…' }));
    const rows = [];
    await Promise.all(mine('watching', 'watchlist').slice(0, 40).map(async (it) => {
      try {
        const d = await full(it.kind, it.id);
        const n = d.next_episode_to_air;
        if (n && n.air_date >= day()) rows.push({ date: n.air_date, it, what: `S${n.season_number}·E${n.episode_number}` });
        else if (it.kind === 'movie' && d.release_date >= day()) rows.push({ date: d.release_date, it, what: 'Film' });
      } catch { /* skip that title */ }
    }));
    rows.sort((a, b) => a.date.localeCompare(b.date));
    body.replaceChildren(...(rows.length ? rows.map((r) => row(r.it, `${new Date(`${r.date}T12:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${r.what} ·`))
      : [el('p', { textContent: 'Nothing scheduled for the shows you are watching or have saved.' })]));
  }

  async function pick(minutes) {
    const body = panel('Pick something for tonight');
    const bar = el('div', { className: 'chips' }, ...[[30, '30 min'], [60, '1 hour'], [240, 'A whole film']].map(([m, t]) => btn(t, () => pick(m), `chip${m === minutes ? ' sel' : ''}`)));
    body.append(bar);
    if (!minutes) return;
    const out = el('p', { textContent: 'Looking…' });
    body.append(out);
    for (const it of mine('watching', 'watchlist').sort(() => Math.random() - 0.5).slice(0, 15)) {
      try {
        const d = await full(it.kind, it.id);
        const run = d.runtime || (d.episode_run_time || [])[0] || (d.last_episode_to_air || {}).runtime;
        if (!run || run > minutes || (minutes === 240 && it.kind !== 'movie')) continue;
        out.replaceWith(el('div', {}, row(it, `${run} min ·`), el('p', { textContent: d.overview || '' }), btn('Something else', () => pick(minutes))));
        return;
      } catch { /* try the next */ }
    }
    out.textContent = 'Nothing in My list or Watching fits. Save a few more titles, or ask the Assistant.';
  }

  // Counted from real playback time, starting now.
  const last = {};
  function track(c, ev) {
    const d = ev.pos - (last[c.pk] ?? ev.pos);
    last[c.pk] = ev.pos;
    if (!(d > 0 && d < 30)) return;
    const P = state.store[c.mode].prefs, st = P.stats || (P.stats = { since: day(), secs: 0, titles: {}, genres: {} });
    st.secs += d;
    const t = (c.entry || {}).title || c.k;
    st.titles[t] = (st.titles[t] || 0) + d;
    for (const g of (c.entry || {}).genres || []) st.genres[g] = (st.genres[g] || 0) + d;
  }
  function stats(body) {
    body.replaceChildren();
    const st = state.lib.prefs.stats || { secs: 0, titles: {}, genres: {} };
    const top = (o, name) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => el('div', { textContent: `${name(k)} · ${(v / 3600).toFixed(1)} h` }));
    const genreName = (g) => { const x = state.genres[g]; return (x && x.name) || g; };
    body.append(el('p', { textContent: `${(st.secs / 3600).toFixed(1)} hours watched${st.since ? ` since ${st.since}` : ''} · ${Object.keys(state.lib.watched).length} titles finished` }),
      el('strong', { textContent: 'Most watched' }), ...top(st.titles, (k) => k), el('strong', { textContent: 'Favourite genres' }), ...top(st.genres, genreName));
  }

  function subtitles(body) {
    body.replaceChildren();
    for (const [name, title] of [['subMain', 'Movies & TV'], ['subAnime', 'Anime']]) {
      const cur = () => shared()[name] || {};
      const grid = el('div', { className: 'substyle' });
      for (const [k, label, min, max, step, def] of [['scale', 'Size', 0.5, 2, 0.1, 1], ['pos', 'Height (lower is higher)', 50, 100, 1, 100], ['border', 'Outline', 0, 6, 0.5, 3], ['delay', 'Delay (seconds)', -10, 10, 0.1, 0]]) {
        const input = el('input', { type: 'number', min, max, step, value: cur()[k] ?? def });
        input.addEventListener('change', () => { shared()[name] = { ...cur(), [k]: Number(input.value) }; saveLib(); });
        grid.append(el('label', {}, el('span', { textContent: label }), input));
      }
      body.append(el('strong', { textContent: title }), grid);
    }
    body.append(el('p', { className: 'hint', textContent: 'Applies from the next video. Styled anime subtitles may keep their own look.' }));
  }

  // Put each tool where it belongs.
  const settingsPanel = (tab, title) => {
    const box = el('div', {});
    const p = el('div', { className: 'panel' }, el('h3', { textContent: title }), box);
    p.setAttribute('data-settings-panel', tab);
    const anchor = document.querySelector(`[data-settings-panel="${tab}"]`);
    if (anchor) { p.hidden = anchor.hidden; anchor.parentNode.append(p); }
    return box;
  };
  const subBox = settingsPanel('playback', 'Subtitle style'), statBox = settingsPanel('data', 'Viewing stats');
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-view="settings"], [data-settings-tab]')) setTimeout(() => { subtitles(subBox); stats(statBox); });
  });
  const saved = document.querySelector('[data-tab="list"]');
  if (saved) saved.parentNode.after(btn('Release calendar', calendar, 'btn secondary sm tool-btn'));
  const lang = $('assistantLang');
  if (lang) (lang.closest('label') || lang).after(btn('Pick something for tonight', () => pick(0), 'btn secondary sm tool-btn'));
  return { recap, beforePlay, watchOrder, track };
})();
