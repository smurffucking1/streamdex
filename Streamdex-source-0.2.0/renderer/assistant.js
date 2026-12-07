'use strict';

/* ---------- the matchmaker ---------- */
// Recommendations come from the main process (TMDB + Wikipedia + AniList). This file only
// handles the conversation, the shortlist cards and the trend drawings.
(() => {
  const $ = (id) => document.getElementById(id);
  const api = window.api;
  const MOODS = [
    { id: 'cozy', label: 'Cozy', sub: 'warm, low stakes' },
    { id: 'tense', label: 'Tense', sub: 'tight, nerve-y' },
    { id: 'funny', label: 'Funny', sub: 'sharp, not smug' },
    { id: 'weird', label: 'Weird', sub: 'strange in a good way' },
    { id: 'new', label: 'Something new', sub: 'just landed' },
    { id: 'surprise', label: 'Surprise me', sub: 'I pick the energy' },
  ];
  let last = null;
  let lastMoods = [];
  let lastMood = '';
  let busy = false;
  let sessionExclude = new Set();
  let togetherOpen = false;
  let kind = 'all';
  let lang = '';

  const moodLabel = (id) => (MOODS.find((m) => m.id === id) || { label: id }).label;
  const isOpen = () => !$('assistant').hidden;
  const year = (d) => (d ? String(d).slice(0, 4) : '');
  const fmtDate = (s) => {
    try {
      const d = new Date(s);
      if (!Number.isFinite(d.getTime())) return '';
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    } catch { return ''; }
  };
  const fmtCount = (n) => {
    n = Number(n) || 0;
    if (n >= 1e6) return `${(n / 1e6).toFixed(1)}m`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
    return String(Math.round(n));
  };

  function status(text, kind = '') {
    const el = $('assistantStatus');
    el.textContent = text;
    el.className = `assistant-status ${kind}`.trim();
  }

  function localMemory() {
    const s = state.assistant || {};
    const plays = Object.values(s.plays || {}).filter((p) => p.count >= 2).length;
    const likes = Object.values(s.feedback || {}).filter((p) => p.verdict === 'loved').length;
    const reactions = Object.values(s.feedback || {}).filter((p) => p.verdict === 'notForMe').length;
    if (plays) return `I remember ${plays} title${plays > 1 ? 's' : ''} you went back to, and I will use that.`;
    if (likes) return `I remember ${likes} pick${likes > 1 ? 's' : ''} you liked, and I will lean into that energy.`;
    if (reactions) return `I remember ${reactions} thing${reactions > 1 ? 's' : ''} you were not feeling. I will tilt away from that energy.`;
    return 'Pick a mood and I will use your ratings, progress and reactions — not just genre tags.';
  }

  const kindValue = () => (kind === 'movie' || kind === 'tv' ? kind : '');
  const kindLabel = () => (kind === 'movie' ? 'movies' : kind === 'tv' ? 'series' : 'movies and series');
  const langValue = () => (/^[a-z]{2}$/.test(lang) ? lang : '');
  const langLabel = () => {
    const sel = $('assistantLang');
    const opt = sel && [...sel.options].find((o) => o.value === lang);
    return opt ? opt.textContent : 'any language';
  };
  function paintKind() {
    const box = $('assistantKind');
    if (!box) return;
    for (const b of box.querySelectorAll('button[data-kind]')) {
      const on = (b.dataset.kind || 'all') === kind;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
    }
  }
  function paintLang() {
    if ($('assistantLang')) $('assistantLang').value = langValue();
    if ($('optAssistLang')) $('optAssistLang').value = langValue();
  }
  function saveKind(next) {
    kind = next === 'movie' || next === 'tv' ? next : 'all';
    try {
      if (state.store && state.store.shared) {
        state.store.shared.assistantKind = kind;
        saveLib();
      }
    } catch { /* settings are optional */ }
    const sel = $('optAssistKind');
    if (sel) sel.value = kind;
    paintKind();
  }
  function saveLang(next) {
    lang = /^[a-z]{2}$/.test(String(next || '')) ? String(next) : '';
    try {
      if (state.store && state.store.shared) {
        state.store.shared.assistantLang = lang;
        saveLib();
      }
    } catch { /* settings are optional */ }
    paintLang();
  }

  function renderChips(container, onPick) {
    container.replaceChildren(...MOODS.map((m) => {
      const b = el('button', { className: 'mood-chip', type: 'button' });
      b.append(el('strong', { textContent: m.label }), el('span', { textContent: m.sub }));
      b.addEventListener('click', () => onPick(m.id));
      return b;
    }));
  }

  function buildProfile() {
    const L = state.lib || state.store[state.store.mode];
    const ratings = L.ratings || {};
    const keyOf = (x) => `${x.kind}:${x.id}`;
    const watchedItems = Object.values(L.watched || {}).map((x) => ({ ...slim(x), rating: ratings[keyOf(x)] || 0 }));
    let loved = watchedItems.filter((x) => x.rating >= 8);
    if (!loved.length) loved = watchedItems.filter((x) => x.rating >= 7);
    if (!loved.length) loved = watchedItems.slice(0, 4);
    const stored = state.assistant || {};
    // A like on an assistant pick is a direct instruction, even when the title is not in the library yet.
    const likedFeedback = Object.values(stored.feedback || {})
      .filter((f) => f.verdict === 'loved')
      .map((f) => {
        const [kind, id] = String(f.key || '').split(':');
        return {
          kind, id: Number(id), title: f.title || 'a pick you liked', genres: f.genres || [],
          lang: '', rating: 0, source: 'feedback', count: f.count || 1,
        };
      })
      .filter((x) => (x.kind === 'movie' || x.kind === 'tv') && Number.isInteger(x.id));
    const seenLoved = new Set(loved.map((x) => `${x.kind}:${x.id}`));
    for (const x of likedFeedback.reverse()) {
      const k = `${x.kind}:${x.id}`;
      if (seenLoved.has(k)) continue;
      loved.unshift(x);
      seenLoved.add(k);
    }
    const lovedKeys = new Set(loved.map(keyOf));
    const abandoned = [];
    for (const item of Object.values(L.watching || {})) {
      const k = keyOf(item);
      const p = Object.entries(L.progress || {}).find(([pk]) => pk === k || pk.startsWith(`${k}:`));
      const pr = p && p[1];
      if (pr && pr.dur > 0 && pr.pos / pr.dur < 0.35 && pr.t && Date.now() - pr.t > 14 * 864e5) {
        abandoned.push({ ...slim(item), rating: ratings[k] || 0 });
      }
    }
    const byShow = new Map();
    for (const [key, p] of Object.entries(stored.plays || {})) {
      if (!p) continue;
      const showKey = key.split(':').slice(0, 2).join(':');
      const cur = byShow.get(showKey) || { count: 0, title: p.title || '' };
      cur.count = Math.max(cur.count, Number(p.count) || 0);
      if (p.title) cur.title = p.title;
      byShow.set(showKey, cur);
    }
    const rewatched = [];
    for (const [showKey, p] of byShow) {
      if (!p || p.count < 2) continue;
      const found = L.watched[showKey] || L.watching[showKey] || L.recents[showKey];
      if (found) rewatched.push({ ...slim(found), rating: ratings[showKey] || 0, plays: p.count });
      else {
        const [kind, id] = showKey.split(':');
        rewatched.push({ kind, id: Number(id), title: p.title || 'a title', genres: [], lang: '', rating: 0, plays: p.count });
      }
    }
    rewatched.sort((a, b) => b.plays - a.plays);
    const notForMe = Object.values(stored.feedback || {})
      .filter((f) => f.verdict === 'notForMe')
      .map((f) => ({ title: f.title || '', genres: f.genres || [], count: f.count || 1 }));
    const watchedKeys = new Set([...Object.keys(L.watched || {}), ...Object.keys(L.watching || {})].map((k) => {
      const parts = k.split(':');
      return `${parts[0]}:${parts[1]}`;
    }));
    return {
      loved, abandoned, rewatched,
      watched: [...watchedKeys].map((k) => { const [kind, id] = k.split(':'); return { kind, id: Number(id) }; }),
      notForMe,
      moods: stored.moods || {},
      feedback: stored.feedback || {},
      lovedKeys: [...lovedKeys],
    };
  }

  async function ensureStore() {
    if (state.assistant) return;
    try { state.assistant = await api.assistantGet(); }
    catch { state.assistant = { feedback: {}, plays: {}, moods: {} }; }
  }

  function confidenceClass(c) {
    return c >= 80 ? 'high' : c >= 60 ? 'medium' : 'low';
  }

  function trendSvg(trend) {
    const series = (trend.series || []).filter((x) => Number.isFinite(Number(x.v)));
    if (series.length < 2) {
      return { html: '<div class="trend-empty">No public interest series yet — I am leaning on ratings and the premise.</div>', first: '', last: '' };
    }
    const w = 320, h = 66, pad = 5;
    const vals = series.map((x) => Number(x.v));
    const min = Math.min(...vals), max = Math.max(...vals);
    const span = max - min || 1;
    const pt = (v, i) => [pad + (i / (series.length - 1)) * (w - pad * 2), h - pad - ((v - min) / span) * (h - pad * 2)];
    const pts = series.map((x, i) => pt(Number(x.v), i));
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${h - pad} L${pts[0][0].toFixed(1)} ${h - pad} Z`;
    const peakIdx = vals.indexOf(max);
    const lastPt = pts[pts.length - 1];
    const peakPt = pts[peakIdx];
    const html = `<svg class="trend-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Interest over time">
      <path class="trend-area" d="${area}"></path>
      <path class="trend-line" d="${line}"></path>
      <circle class="trend-dot peak" cx="${peakPt[0].toFixed(1)}" cy="${peakPt[1].toFixed(1)}" r="3"><title>Peak: ${fmtCount(max)} views on ${fmtDate(series[peakIdx].d)}</title></circle>
      <circle class="trend-dot last" cx="${lastPt[0].toFixed(1)}" cy="${lastPt[1].toFixed(1)}" r="3"><title>Latest: ${fmtCount(vals[vals.length - 1])} views on ${fmtDate(series[series.length - 1].d)}</title></circle>
    </svg>`;
    return { html, first: fmtDate(series[0].d), last: fmtDate(series[series.length - 1].d) };
  }

  function sourceChips(trend) {
    const row = el('div', { className: 'trend-sources' });
    for (const s of trend.sources || []) {
      row.append(el('span', { className: 'source-chip', title: s.detail }, s.name));
    }
    return row;
  }

  function pickCard(pick, index) {
    const item = pick.item;
    const article = el('article', { className: `pick slot-${pick.slot}` });
    article.dataset.key = `${item.kind}:${item.id}`;
    const poster = el('div', { className: 'pick-poster' });
    if (item.poster) poster.append(el('img', { src: `${IMG}w342${item.poster}`, alt: '', loading: 'lazy' }));
    else poster.append(el('span', { textContent: 'No poster' }));
    if (pick.trend && pick.trend.confidence) {
      poster.append(el('span', { className: `conf-badge ${confidenceClass(pick.trend.confidence)}`, title: `${pick.trend.confidenceLabel} confidence` }, `${pick.trend.confidence}%`));
    }
    const body = el('div', { className: 'pick-body' });
    const metaBits = [year(item.date)];
    if (item.kind === 'tv' && item.seasons) metaBits.push(`${item.seasons} season${item.seasons === 1 ? '' : 's'}`);
    if (item.kind === 'movie' && item.runtime) metaBits.push(`${item.runtime}m`);
    const top = el('div', { className: 'pick-top' },
      el('span', { className: 'pick-slot', textContent: pick.slotLabel }),
      el('span', { className: 'pick-year', textContent: metaBits.filter(Boolean).join(' · ') }));
    const title = el('h2', { textContent: item.title });
    const meta = el('div', { className: 'pick-meta' });
    if (item.rating) meta.append(el('span', { className: 'star', textContent: `★ ${Number(item.rating).toFixed(1)}` }));
    if (item.votes) meta.append(el('span', { textContent: `${fmtCount(item.votes)} votes` }));
    for (const g of (item.genres || []).slice(0, 3)) meta.append(el('span', { textContent: g }));
    const pitch = el('p', { className: 'pick-pitch', textContent: pick.pitch });
    const why = el('p', { className: 'pick-why' }, el('strong', { textContent: 'Why you: ' }), pick.why);
    const skip = el('p', { className: 'pick-skip' }, el('strong', { textContent: 'Skip if: ' }), pick.skipIf);
    const trendBox = el('div', { className: 'pick-trend' });
    const tHead = el('div', { className: 'trend-head' },
      el('span', { className: 'trend-kicker', textContent: (pick.trend.series || []).length ? 'Wikipedia interest · 90 days' : 'Public trend signal' }),
      el('span', { className: `conf-text ${confidenceClass(pick.trend.confidence)}`, textContent: `${pick.trend.confidence}% · ${pick.trend.confidenceLabel}` }));
    const chart = trendSvg(pick.trend);
    const chartWrap = el('div', { className: 'trend-chart' });
    chartWrap.innerHTML = chart.html;
    const axis = el('div', { className: 'trend-axis' }, el('span', { textContent: chart.first }), el('span', { textContent: chart.last }));
    const summary = el('p', { className: 'trend-summary' }, el('strong', { textContent: `${pick.trend.label}. ` }), pick.trend.summary);
    trendBox.append(tHead, chartWrap, axis, summary, sourceChips(pick.trend));
    const actions = el('div', { className: 'pick-actions' });
    const favKey = `${item.kind}:${item.id}`;
    const storedReaction = (state.assistant && state.assistant.feedback && state.assistant.feedback[favKey]) || null;
    const convinceBtn = el('button', { className: 'btn secondary sm', type: 'button', textContent: 'Convince me' });
    const likeBtn = el('button', { className: 'btn ghost sm', type: 'button' }, icon('heart'), 'Like');
    const notBtn = el('button', { className: 'btn ghost sm', type: 'button', textContent: 'Not feeling it' });
    const openBtn = el('button', { className: 'btn primary sm', type: 'button', textContent: 'Open details' });
    actions.append(convinceBtn, likeBtn, notBtn, openBtn);
    const more = el('div', { className: 'pick-convince', hidden: true }, el('p', { textContent: pick.convince }));
    const note = el('p', { className: 'pick-note', hidden: true });
    const paintReaction = (verdict) => {
      const liked = verdict === 'loved';
      const disliked = verdict === 'notForMe';
      likeBtn.disabled = liked;
      notBtn.disabled = disliked;
      likeBtn.classList.toggle('liked', liked);
      likeBtn.replaceChildren(icon('heart'), liked ? 'Liked' : 'Like');
      likeBtn.setAttribute('aria-pressed', String(liked));
      notBtn.classList.toggle('noted', disliked);
      notBtn.textContent = disliked ? 'Noted' : 'Not feeling it';
      notBtn.setAttribute('aria-pressed', String(disliked));
      article.classList.toggle('liked', liked);
      article.classList.toggle('dismissed', disliked);
      pick._dismissed = disliked;
    };
    paintReaction(storedReaction && storedReaction.verdict ? storedReaction.verdict : '');
    convinceBtn.addEventListener('click', () => {
      more.hidden = !more.hidden;
      convinceBtn.textContent = more.hidden ? 'Convince me' : 'Less';
    });
    likeBtn.addEventListener('click', async () => {
      if (likeBtn.disabled) return;
      paintReaction('loved');
      try {
        const store = await api.assistantFeedback({
          key: favKey, verdict: 'loved', title: item.title,
          genres: item.genres || [], mood: lastMood,
        });
        state.assistant = store;
      } catch { /* the UI still remembers it */ }
      note.hidden = false;
      note.textContent = 'Liked. I will lean into that energy next round — not just repeat the title.';
      $('assistantMemory').textContent = localMemory();
      refreshMemory();
    });
    notBtn.addEventListener('click', async () => {
      if (notBtn.disabled) return;
      paintReaction('notForMe');
      try {
        const store = await api.assistantFeedback({
          key: favKey, verdict: 'notForMe', title: item.title,
          genres: item.genres || [], mood: lastMood,
        });
        state.assistant = store;
      } catch { /* it still felt heard in the UI */ }
      note.hidden = false;
      note.textContent = `Noted. I will tilt away from ${item.genres && item.genres[0] ? item.genres[0].toLowerCase() : 'that energy'} next time — not blacklist it.`;
      $('assistantMemory').textContent = localMemory();
      refreshMemory();
    });
    openBtn.addEventListener('click', () => openDetail(item));
    body.append(top, title, meta, pitch, why, skip, trendBox, actions, more, note);
    article.append(poster, body);
    return article;
  }

  function renderResult(res) {
    last = res;
    $('assistantMemory').textContent = res.memory || localMemory();
    $('assistantPicks').replaceChildren(...(res.picks || []).map((p, i) => {
      const card = pickCard(p, i);
      sessionExclude.add(`${p.item.kind}:${p.item.id}`);
      return card;
    }));
    $('assistantFoot').hidden = !(res.picks && res.picks.length);
    $('assistantFootHint').textContent = `${res.moods && res.moods.length > 1
      ? `${res.moods.map(moodLabel).join(' + ')} · blended`
      : `${moodLabel(res.mood)} · confidence is not a guarantee`} · ${res.kind === 'movie' ? 'movies' : res.kind === 'tv' ? 'series' : 'movies and series'}${res.lang ? ` · ${langLabel()}` : ''}`;
    const sources = new Set((res.picks || []).flatMap((p) => (p.trend && p.trend.sources || []).map((s) => s.name)));
    status(`Checked ${[...sources].join(' + ') || 'TMDB'}. I showed you the caveats alongside the praise.`);
  }

  function skeleton() {
    const make = () => {
      const d = el('div', { className: 'pick-skeleton' });
      d.append(el('div', { className: 'sk-poster' }), el('div', { className: 'sk-lines' }));
      return d;
    };
    $('assistantPicks').replaceChildren(make(), make(), make());
  }

  async function pick(moodId, secondMood) {
    if (busy) return;
    await ensureStore();
    const moods = secondMood ? [moodId, secondMood] : [moodId];
    if (secondMood && secondMood === moodId) {
      status('Pick two different moods so there is something to blend.');
      return;
    }
    busy = true;
    lastMood = moodId;
    lastMoods = moods;
    togetherOpen = false;
    $('assistantTogetherPanel').hidden = true;
    $('assistantPicks').replaceChildren();
    skeleton();
    status(secondMood ? `Blending ${moodLabel(moodId)} and ${moodLabel(secondMood)}. Checking what is moving…` : 'Checking TMDB, Wikipedia and AniList. I will be honest if the data is thin…', 'loading');
    try {
      const res = await api.assistantRecommend({
        mode: state.store.mode,
        mood: moodId,
        moods,
        kind: kindValue(),
        lang: langValue(),
        profile: buildProfile(),
        exclude: [...sessionExclude],
      });
      res.mode = state.store.mode;
      for (const m of new Set(moods)) {
        try { const store = await api.assistantMood(m); state.assistant = store; } catch { /* optional */ }
      }
      if (!isOpen()) return;
      renderResult(res);
    } catch (e) {
      $('assistantPicks').replaceChildren();
      const msg = cleanErr(e);
      if (msg.includes('NO_KEY')) {
        status('I need a TMDB key before I can check the sources. Add it in Settings → API.', 'error');
      } else if (msg.includes('NO_MATCH')) {
        status('I could not find three picks for that mood. Try a broader mood, or another round.', 'error');
      } else {
        status(`I could not finish that check: ${msg}`, 'error');
      }
      $('assistantFoot').hidden = true;
    } finally {
      busy = false;
      if (isOpen()) refreshMemory();
    }
  }

  function renderTogether() {
    renderChips($('togetherChips'), (id) => {
      $('assistantTogetherPanel').hidden = true;
      togetherOpen = false;
      if (!lastMood) { status('Pick your mood first, then we can blend.'); return; }
      pick(lastMood, id);
    });
  }

  function reset() {
    last = null;
    lastMoods = [];
    lastMood = '';
    sessionExclude = new Set();
    $('assistantPicks').replaceChildren();
    $('assistantFoot').hidden = true;
    $('assistantMemory').textContent = localMemory();
    $('assistantTogetherPanel').hidden = true;
    togetherOpen = false;
    status('');
  }

  function refreshMemory() {
    const s = state.assistant || {};
    const f = Object.keys(s.feedback || {}).length;
    const p = Object.keys(s.plays || {}).length;
    const el2 = $('assistantMemStatus');
    if (el2) el2.textContent = `${f} reaction${f === 1 ? '' : 's'} · ${p} title${p === 1 ? '' : 's'} tracked`;
  }

  async function share() {
    if (!last || !last.picks || !last.picks.length) { toast('Pick a shortlist first.'); return; }
    const text = [
      `Streamdex shortlist — ${last.moods.map(moodLabel).join(' + ')}`,
      ...last.picks.filter((p) => !p._dismissed).map((p) => `${p.slotLabel}: ${p.item.title} (${year(p.item.date)}) — ${p.pitch}`),
      'Via Streamdex',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast('Shortlist copied.');
    } catch {
      const ta = el('textarea');
      ta.value = text;
      document.body.append(ta);
      ta.select();
      try { document.execCommand('copy'); toast('Shortlist copied.'); } catch { toast('Could not copy the shortlist.'); }
      ta.remove();
    }
  }

  const Assistant = {
    render() {
      ensureStore().then(() => {
        refreshMemory();
        if (!last && isOpen()) $('assistantMemory').textContent = localMemory();
      });
      const savedKind = state.store && state.store.shared && state.store.shared.assistantKind;
      kind = savedKind === 'movie' || savedKind === 'tv' ? savedKind : 'all';
      const savedLang = state.store && state.store.shared && state.store.shared.assistantLang;
      lang = /^[a-z]{2}$/.test(String(savedLang || '')) ? savedLang : '';
      paintKind();
      paintLang();
      if (last && (last.mode !== state.store.mode || (last.kind || '') !== kindValue() || (last.lang || '') !== langValue())) reset();
      renderChips($('moodChips'), (id) => {
        if (id === 'surprise') pick('surprise');
        else pick(id);
      });
      if (!last) {
        $('assistantMemory').textContent = localMemory();
        $('assistantFoot').hidden = true;
        if (!busy) status('');
      } else {
        $('assistantMemory').textContent = last.memory || localMemory();
      }
      refreshMemory();
    },
    setKind(next) {
      saveKind(next);
      if (isOpen() && lastMood) pick(lastMood, lastMoods[1]);
    },
    setLang(next) {
      saveLang(next);
      if (isOpen() && lastMood) pick(lastMood, lastMoods[1]);
    },
    reset,
    refreshMemory,
  };
  window.Assistant = Assistant;

  function bind() {
    $('assistantKind').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-kind]');
      if (!b) return;
      const next = b.dataset.kind || 'all';
      if (next === kind) return;
      saveKind(next);
      if (lastMood) pick(lastMood, lastMoods[1]);
      else status(`Showing ${kindLabel()}. Pick a mood when you are ready.`);
    });
    $('assistantLang').addEventListener('change', () => {
      saveLang($('assistantLang').value);
      if (lastMood) pick(lastMood, lastMoods[1]);
      else status(`Showing ${kindLabel()} in ${langLabel()}. Pick a mood when you are ready.`);
    });
    $('assistantAgain').addEventListener('click', () => {
      if (!lastMoods.length) { status('Pick a mood first.'); return; }
      pick(lastMoods[0], lastMoods[1]);
    });
    $('assistantShare').addEventListener('click', share);
    $('assistantTogether').addEventListener('click', () => {
      if (!lastMood) { status('Pick your mood first, then we can blend in someone else’s.'); return; }
      togetherOpen = !togetherOpen;
      $('assistantTogetherPanel').hidden = !togetherOpen;
      if (togetherOpen) renderTogether();
    });
    $('togetherCancel').addEventListener('click', () => { togetherOpen = false; $('assistantTogetherPanel').hidden = true; });
    $('assistantClear')?.addEventListener('click', async () => {
      if (!confirm('Clear the assistant’s memory of reactions and plays? Your library is untouched.')) return;
      try { await api.assistantClear(); } catch { /* ignore */ }
      state.assistant = { feedback: {}, plays: {}, moods: {} };
      reset();
      refreshMemory();
      toast('Assistant memory cleared');
    });
    refreshMemory();
  }

  bind();
})();
