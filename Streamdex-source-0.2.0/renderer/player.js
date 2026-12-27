'use strict';

/* ---------- in-app player view ---------- */
// The video itself is a native surface managed by the main process (services/player-window.js).
// Everything around it is ordinary DOM: title, episode browser, next/previous, fullscreen.
// The mpv Lua UI remains responsible for controls drawn over the video (seek, volume,
// subtitles, speed, next episode and the "other streams" menu).
(() => {
  const $ = (id) => document.getElementById(id);
  const api = window.api;
  const today = () => new Date().toISOString().slice(0, 10);
  const DEFAULT_HINT = 'N next · E episodes · C subtitles · F fullscreen · B back';

  let open = false;
  let ctx = null;
  let entry = null;
  let info = null;
  let seasons = [];
  let season = 1;
  let current = 1;
  let seasonCache = new Map();
  let showToken = 0;
  let seasonToken = 0;
  let boundsRaf = 0;
  let boundsTimer = 0;
  let hintTimer = 0;
  let closeTimer = 0;
  let activeKey = '';

  const kOf = () => (entry ? `${entry.kind}:${entry.id}` : '');
  const isTv = () => !!ctx && ctx.kind === 'tv';

  function setDrawer(open) {
    if (!isTv()) open = false;
    document.body.classList.toggle('player-drawer-open', !!open);
    syncBounds();
    if (open) {
      requestAnimationFrame(() => {
        const a = $('playerEpisodes').querySelector('.pep.active');
        if (a) a.scrollIntoView({ block: 'center', behavior: 'smooth' });
        try { $('playerSeason').focus(); } catch { /* ignore */ }
      });
    }
  }

  function setHint(text) {
    const el = $('playerHint');
    if (!el) return;
    clearTimeout(hintTimer);
    el.textContent = text;
    if (text !== DEFAULT_HINT) hintTimer = setTimeout(() => { el.textContent = DEFAULT_HINT; }, 3600);
  }

  function syncBounds() {
    if (!open) return;
    cancelAnimationFrame(boundsRaf);
    boundsRaf = requestAnimationFrame(() => {
      const r = Player.rect();
      api.playerBounds(r).catch(() => {});
    });
    clearTimeout(boundsTimer);
    // Fullscreen/layout transitions settle a frame or two later.
    boundsTimer = setTimeout(() => {
      if (open) api.playerBounds(Player.rect()).catch(() => {});
    }, 180);
  }

  function updateNow() {
    if (!ctx) return;
    const title = entry ? entry.title : 'Streamdex';
    if ($('playerShow')) $('playerShow').textContent = title;
    if (!isTv()) {
      if ($('playerDrawerSub')) $('playerDrawerSub').textContent = entry && entry.date ? entry.date.slice(0, 4) : '';
      return;
    }
    const ep = currentEpisode();
    if ($('playerDrawerSub')) $('playerDrawerSub').textContent = `S${season} · E${current} · ${(seasonCache.get(season) || []).length} episodes${ep && ep.name ? ` · ${ep.name}` : ''}`;
  }

  function currentEpisode() {
    const list = seasonCache.get(season) || [];
    return list.find((e) => e.episode_number === current) || null;
  }

  function watchedSet(n) {
    const k = kOf();
    if (!state || !state.lib) return new Set();
    const rec = state.lib.seasons && state.lib.seasons[k];
    if (rec && Array.isArray(rec.done) && rec.done.includes(n)) {
      const all = seasonCache.get(n) || [];
      return new Set(all.map((e) => e.episode_number));
    }
    const bySeason = state.lib.episodes && state.lib.episodes[k];
    return new Set((bySeason && bySeason[n]) || []);
  }

  function progressFor(n, e) {
    if (!state || !state.lib) return null;
    const p = state.lib.progress && state.lib.progress[`${kOf()}:${n}:${e}`];
    return p && p.dur > 0 ? p : null;
  }

  let expanded = '', scrolledFor = '';
  function renderCard(picked) {
    let card = $('pepCard');
    if (!card) { card = el('div', { id: 'pepCard', className: 'pep-card' }); $('playerEpisodes').after(card); }
    card.hidden = !picked;
    if (!picked) return;
    const { ep, n, prog } = picked;
    const close = el('button', { className: 'link', type: 'button', textContent: 'Hide' });
    close.addEventListener('click', () => { expanded = ''; renderSeason(); });
    const foot = el('div', { className: 'pep-card-actions' }, close);
    if (!(ctx && season === ctx.season && n === ctx.episode)) {
      const play = el('button', { className: 'btn primary sm', type: 'button', textContent: prog ? 'Resume episode' : 'Play episode' });
      play.addEventListener('click', () => playEpisode(n));
      foot.append(play);
    }
    card.replaceChildren(el('strong', { textContent: `E${n} · ${ep.name || `Episode ${n}`}` }),
      el('p', { textContent: ep.overview || 'No summary available for this episode yet.' }), foot);
  }
  function renderSeason() {
    const list = seasonCache.get(season) || [];
    const box = $('playerEpisodes');
    if (!isTv()) { box.replaceChildren(); return; }
    if (!list.length) {
      box.replaceChildren(el('p', { className: 'player-empty', textContent: 'No aired episodes in this season yet.' }));
      $('playerSideFoot').textContent = '';
      return;
    }
    const done = watchedSet(season);
    let picked = null;
    const scrolled = box.scrollTop, spot = `${kOf()}:${season}:${current}`;
    const rows = list.map((ep) => {
      const n = ep.episode_number;
      const watched = done.has(n);
      const prog = progressFor(season, n);
      const active = n === current;
      const row = el('button', { className: `pep${active ? ' active' : ''}${watched ? ' done' : ''}`, type: 'button' });
      row.title = ep.name || `Episode ${n}`;
      const thumb = el('span', { className: 'pep-thumb' });
      if (ep.still_path) thumb.append(el('img', { src: `${IMG}w300${ep.still_path}`, alt: '', loading: 'lazy' }));
      thumb.append(el('span', { className: 'pep-n', textContent: String(n) }));
      row.append(thumb);
      const body = el('span', { className: 'pep-body' });
      body.append(el('strong', { textContent: ep.name || `Episode ${n}` }));
      const meta = [];
      if (ep.runtime) meta.push(`${ep.runtime}m`);
      if (ep.air_date) meta.push(ep.air_date.slice(0, 10));
      if (meta.length) body.append(el('span', { className: 'pep-meta', textContent: meta.join(' · ') }));
      if (prog && !(watched && prog.pos / prog.dur < 0.05)) {
        const pct = Math.max(2, Math.min(100, Math.round((100 * prog.pos) / prog.dur)));
        const bar = el('span', { className: 'pep-progress' }, el('i'));
        bar.firstChild.style.width = `${pct}%`;
        body.append(bar);
      }
      row.append(body);
      if (watched) row.append(el('span', { className: 'pep-check', textContent: '✓' }));
      else if (active) row.append(el('span', { className: 'pep-live', textContent: 'PLAYING' }));
      const id = `${kOf()}:${season}:${n}`, isOpen = expanded === id;
      row.setAttribute('aria-pressed', String(expanded === id));
      if (expanded === id) picked = { ep, n, prog };
      row.addEventListener('click', () => { expanded = id; renderSeason(); });
      return row;
    });
    box.replaceChildren(...rows);
    box.scrollTop = scrolled;
    renderCard(picked);
    $('playerSideFoot').textContent = `${done.size} of ${list.length} watched`;
    requestAnimationFrame(() => {
      if (spot === scrolledFor) return;          // don't move the list while someone is reading
      scrolledFor = spot;
      const a = box.querySelector('.pep.active');
      if (a) a.scrollIntoView({ block: 'nearest' });
    });
  }

  function fillSeasons() {
    const sel = $('playerSeason');
    const opts = seasons.map((s) => el('option', { value: String(s.season_number), textContent: `Season ${s.season_number}` }));
    if (!opts.length) opts.push(el('option', { value: String(season), textContent: `Season ${season}` }));
    sel.replaceChildren(...opts);
    sel.value = String(season);
  }

  async function getSeason(n) {
    if (seasonCache.has(n)) return seasonCache.get(n);
    const token = showToken;
    const d = await tmdb(`/tv/${ctx.id}/season/${n}`, { language: 'en-US' });
    const eps = (d.episodes || []).filter((e) => !e.air_date || e.air_date <= today());
    if (token === showToken) seasonCache.set(n, eps);
    return eps;
  }

  async function loadSeason(n, force = false) {
    if (!isTv()) return;
    const token = ++seasonToken;
    season = Number(n) || 1;
    $('playerSeason').value = String(season);
    $('playerEpisodes').replaceChildren(el('p', { className: 'player-empty', textContent: 'Loading episodes…' }));
    renderCard(null);
    try {
      if (force) seasonCache.delete(season);
      await getSeason(season);
      if (!open || token !== seasonToken) return;
      renderSeason();
      updateNow();
      syncBounds();
    } catch (e) {
      if (!open || token !== seasonToken) return;
      $('playerEpisodes').replaceChildren(el('p', { className: 'player-empty', textContent: cleanErr(e) }));
    }
  }

  async function loadShow() {
    if (!isTv()) { renderSeason(); return; }
    const token = ++showToken;
    try {
      const d = await tmdb(`/tv/${ctx.id}`, { language: 'en-US' });
      if (!open || token !== showToken) return;
      info = d;
      const todayStr = today();
      seasons = (d.seasons || []).filter((s) => s.season_number > 0 && (!s.air_date || s.air_date <= todayStr));
      if (!seasons.some((s) => s.season_number === season)) season = seasons[0] ? seasons[0].season_number : season;
      fillSeasons();
      await loadSeason(season);
    } catch (e) {
      if (!open || token !== showToken) return;
      $('playerEpisodes').replaceChildren(el('p', { className: 'player-empty', textContent: cleanErr(e) }));
    }
  }

  function playEpisode(n, s) {
    if (!isTv() || !ctx || !entry) return;
    const targetSeason = s == null ? season : Number(s);
    const targetEpisode = Number(n);
    if (!Number.isInteger(targetSeason) || !Number.isInteger(targetEpisode)) return;
    if (targetSeason === ctx.season && targetEpisode === ctx.episode) return;
    season = targetSeason;
    setHint(`Finding S${targetSeason}·E${targetEpisode}…`);
    Promise.resolve(quickPlay(ctx.entry, { s: targetSeason, e: targetEpisode }, null, { mode: ctx.mode, next: true, manual: true }))
      .then((ok) => { if (!ok) setHint(`No stream found for S${targetSeason}·E${targetEpisode}.`); })
      .catch((e) => setHint(cleanErr(e)));
  }

  const Player = {
    open(req) {
      if (!req || !req.ctx) return;
      const same = open && ctx && ctx.k === req.ctx.k;
      ctx = req.ctx;
      entry = ctx.entry || { kind: ctx.kind, id: ctx.id, title: req.title || 'Untitled' };
      const key = kOf();
      const changedShow = key !== activeKey;
      activeKey = key;
      open = true;
      clearTimeout(closeTimer);
      const stopped = $('playerStopped');
      if (stopped) stopped.hidden = true;
      document.body.classList.add('player-open');
      const root = $('player');
      root.hidden = false;
      root.classList.toggle('is-movie', ctx.kind !== 'tv');
      root.classList.toggle('is-tv', ctx.kind === 'tv');
      if (!same) {
        document.body.classList.remove('player-drawer-open');
      }
      if (typeof closeModal === 'function' && $('modal').open) closeModal();
      const s = Number(ctx.season), e = Number(ctx.episode);
      if (Number.isInteger(s)) season = s;
      if (Number.isInteger(e)) current = e;
      if (changedShow && ctx.kind === 'tv') {
        seasonToken++;
        seasonCache = new Map();
        seasons = [];
        info = null;
      }
      updateNow();
      syncBounds();
      if (ctx.kind === 'tv') {
        if (changedShow || !info) {
          fillSeasons();
          loadShow();
        } else {
          const has = seasonCache.has(season);
          fillSeasons();
          if (has) { renderSeason(); updateNow(); }
          else loadSeason(season);
        }
      } else {
        showToken++;
        seasonToken++;
        info = null;
        seasons = [];
        seasonCache = new Map();
        $('playerEpisodes').replaceChildren();
      }
      if (!same) setHint(DEFAULT_HINT);
      api.isFullscreen().then((v) => {
        if (!open) return;
        document.body.classList.toggle('player-fs', !!v);
        document.body.classList.toggle('is-fs', !!v);
        syncBounds();
      }).catch(() => {});
    },

    update(req) {
      if (!req || !req.ctx) return;
      clearTimeout(closeTimer);
      ctx = req.ctx;
      if (req.ctx.entry) entry = req.ctx.entry;
      const s = Number(ctx.season), e = Number(ctx.episode);
      if (Number.isInteger(s)) season = s;
      if (Number.isInteger(e)) current = e;
      updateNow();
      if (isTv()) {
        if (!seasonCache.has(season)) loadSeason(season);
        else renderSeason();
      }
      syncBounds();
    },

    started() {
      const stopped = $('playerStopped');
      if (stopped) stopped.hidden = true;
    },

    progress() { /* native mpv overlay owns the progress display */ },

    finished() {
      if (!open) return;
      setHint('Finished');
      clearTimeout(closeTimer);
      closeTimer = setTimeout(() => { if (open) Player.close(); }, 1400);
    },

    // A failed stream used to leave a silent black player with no local way out, because B/Esc
    // were forwarded to an mpv process that had already exited. Surface a real exit.
    failed(msg) {
      if (!open) return false;
      clearTimeout(closeTimer);
      const title = $('playerStoppedTitle');
      const body = $('playerStoppedMsg');
      if (title) title.textContent = 'This stream stopped.';
      if (body) body.textContent = String(msg || 'The player closed before the video finished. Go back and choose another stream.');
      const stopped = $('playerStopped');
      if (stopped) stopped.hidden = false;
      setHint('Playback stopped');
      return true;
    },

    refresh() {
      if (!open || !isTv()) return;
      if (!seasonCache.has(season)) return;
      renderSeason();
      updateNow();
    },

    showEpisodes() {
      if (!open || !isTv()) return;
      setDrawer(!document.body.classList.contains('player-drawer-open'));
    },

    notice(msg) {
      if (!open) return false;
      setHint(String(msg || ''));
      return true;
    },

    close() {
      const wasFullscreen = document.body.classList.contains('player-fs');
      open = false;
      ctx = null;
      entry = null;
      info = null;
      seasons = [];
      seasonCache = new Map();
      activeKey = '';
      document.body.classList.remove('player-open', 'player-fs', 'player-drawer-open');
      const root = $('player');
      root.hidden = true;
      root.classList.remove('is-movie', 'is-tv');
      $('playerEpisodes').replaceChildren();
      $('playerSeason').replaceChildren();
      const stopped = $('playerStopped');
      if (stopped) stopped.hidden = true;
      // Local exits (B, the stopped overlay, a future close button) must stop mpv too,
      // otherwise the video window goes away but the audio keeps playing.
      try { api.stopPlayback?.().catch(() => {}); } catch { /* older preload */ }
      api.playerHide().catch(() => {});
      try { api.playerDestroy?.().catch(() => {}); } catch { /* older preload */ }
      // Leaving the player while fullscreen should return to the normal app window.
      if (wasFullscreen) {
        try { api.setFullscreen(false).catch(() => {}); } catch { /* older preload */ }
      }
      clearTimeout(closeTimer);
      clearTimeout(boundsTimer);
      cancelAnimationFrame(boundsRaf);
    },

    isOpen: () => open,
    rect() {
      const stage = $('playerStage');
      const r = stage.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return { x: 0, y: 0, width: Math.max(1, innerWidth), height: Math.max(1, innerHeight) };
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    },
  };

  window.Player = Player;

  function bind() {
    api.onFullscreen((v) => {
      if (!open) return;
      document.body.classList.toggle('player-fs', !!v);
      syncBounds();
    });
    $('playerDrawerClose').addEventListener('click', () => setDrawer(false));
    $('playerStoppedBack').addEventListener('click', () => Player.close());
    $('playerSeason').addEventListener('change', (e) => loadSeason(Number(e.target.value)));
    if (window.ResizeObserver) new ResizeObserver(syncBounds).observe($('playerStage'));
    window.addEventListener('resize', syncBounds, { passive: true });
    // Alt-tab/focus changes can leave the native surface behind; re-measure when the window returns.
    if (window.api.onPlayerResync) window.api.onPlayerResync(syncBounds);
    window.addEventListener('focus', syncBounds, { passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) syncBounds(); });
    // If the app window/ sidebar has focus, still let the native player's keys work.
    document.addEventListener('keydown', (e) => {
      if (!open || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
      // These two must work locally: if mpv has exited, forwarding B/Esc to it does nothing
      // and the black player view becomes impossible to leave.
      if (e.key === 'Escape' && !$('playerStopped').hidden) {
        e.preventDefault();
        Player.close();
        return;
      }
      if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        Player.close();
        return;
      }
      if (e.key === 'Escape' && document.body.classList.contains('player-drawer-open')) {
        e.preventDefault();
        setDrawer(false);
        return;
      }
      const keys = ['n', 'e', 'c', 'f', ' ', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Backspace', 'Enter', 'Home', 'End', 'PageUp', 'PageDown'];
      if (!keys.includes(e.key)) return;
      e.preventDefault();
      api.playerKey(e.key).catch(() => {});
    });
  }

  bind();
})();
