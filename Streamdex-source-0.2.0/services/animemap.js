'use strict';
const fs = require('fs');

// Community mapping between TMDB, Kitsu, IMDb and other ids (github.com/Fribb/anime-lists).
// Field names below (kitsu_id, themoviedb_id, type, season.tmdb) are what I expect from the file;
// everything is read defensively, and status() reports how many entries were usable so a wrong guess is visible.
const MAP_URL = 'https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-full.json';
const MAX_AGE = 7 * 24 * 3600 * 1000;

function slimEntries(list) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (const e of list) {
    if (!e || typeof e !== 'object') continue;
    const k = Number(e.kitsu_id), t = Number(e.themoviedb_id);
    if (!Number.isInteger(k) || k <= 0 || !Number.isInteger(t) || t <= 0) continue;
    const s = e.season && Number.isInteger(Number(e.season.tmdb)) && e.season.tmdb !== null ? Number(e.season.tmdb) : null;
    const a = Number(e.mal_id);                      // MyAnimeList id, used for ending timestamps (aniskip.js)
    out.push({ k, t, m: String(e.type || '').toUpperCase() === 'MOVIE', s, a: Number.isInteger(a) && a > 0 ? a : 0 });
  }
  return out;
}

function buildIndex(entries) {
  const index = new Map();
  for (const e of entries) {
    const key = `${e.m ? 'movie' : 'tv'}:${e.t}`;
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(e);
  }
  // Season order first, then Kitsu id (which mostly follows release order)
  for (const list of index.values()) list.sort((a, b) => (a.s ?? 99) - (b.s ?? 99) || a.k - b.k);
  return index;
}

function createAnimeMap({ file, fetchFn = (...a) => fetch(...a) }) {
  let index = null;
  let meta = { fetchedAt: 0, count: 0 };
  let inflight = null;

  function adopt(entries, fetchedAt) {
    index = buildIndex(entries);
    meta = { fetchedAt, count: entries.length, legacy: false };
  }

  function loadFromDisk() {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (raw && Array.isArray(raw.entries)) { adopt(raw.entries, Number(raw.fetchedAt) || 0); meta.legacy = raw.v !== 2; return true; }
    } catch { /* no cache yet */ }
    return false;
  }

  async function refresh() {
    if (inflight) return inflight;
    inflight = (async () => {
      const res = await fetchFn(MAP_URL, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`Mapping download failed (HTTP ${res.status})`);
      const entries = slimEntries(await res.json());
      if (!entries.length) throw new Error('The mapping file had no usable entries. Its format may have changed.');
      const fetchedAt = Date.now();
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ v: 2, fetchedAt, entries }));
      fs.renameSync(tmp, file);
      adopt(entries, fetchedAt);
      return status();
    })().finally(() => { inflight = null; });
    return inflight;
  }

  // Loads the cache, and downloads when there is none. A stale cache is used right away and refreshed in the background.
  async function ensure() {
    if (!index) loadFromDisk();
    if (!index) return refresh();
    // A cache written before MAL ids were kept is still fine for streams; refresh it quietly so credits lookups work.
    if (meta.legacy || Date.now() - meta.fetchedAt > MAX_AGE) refresh().catch(() => { /* keep the stale copy */ });
    return status();
  }

  function status() {
    return { ready: !!index, count: meta.count, fetchedAt: meta.fetchedAt };
  }

  // Ordered list of ids to try against anime addons. The first one that returns streams wins.
  //   q: { kind: 'movie'|'tv', tmdbId, season, episode, abs, imdb, override: { kitsu, offset } }
  function candidates(q) {
    const out = [];
    const add = (id, type, label) => { if (!out.some((c) => c.id === id)) out.push({ id, type, label }); };
    const isMovie = q.kind === 'movie';
    const type = isMovie ? 'movie' : 'series';

    if (q.override && Number.isInteger(Number(q.override.kitsu)) && Number(q.override.kitsu) > 0) {
      const k = Number(q.override.kitsu);
      add(isMovie ? `kitsu:${k}` : `kitsu:${k}:${q.episode + (Number(q.override.offset) || 0)}`, type, 'your override');
    }

    const list = (index && index.get(`${isMovie ? 'movie' : 'tv'}:${q.tmdbId}`)) || [];
    if (isMovie) {
      for (const e of list) add(`kitsu:${e.k}`, type, 'mapped film');
    } else {
      const sameSeason = list.filter((e) => e.s === q.season);
      const pool = sameSeason.length ? sameSeason : (list.length && list.every((e) => e.s == null) ? list.slice(0, 1) : []);
      for (const e of pool) add(`kitsu:${e.k}:${q.episode}`, type, pool.length > 1 ? 'mapped season (one of several entries)' : 'mapped season');
      // Long-running shows are often one Kitsu entry with absolute numbering
      if (list.length && q.abs && q.abs !== q.episode) add(`kitsu:${list[0].k}:${q.abs}`, type, 'absolute numbering');
    }

    if (q.imdb && /^tt\d+$/.test(q.imdb)) {
      add(isMovie ? q.imdb : `${q.imdb}:${q.season}:${q.episode}`, type, 'IMDb id');
    }
    return out;
  }

  // MAL id + episode pairs for an episode, same matching rules as candidates(). Only for series.
  //   q: { tmdbId, season, episode, abs }
  function malCandidates(q) {
    const out = [];
    const list = (index && index.get(`tv:${q.tmdbId}`)) || [];
    const sameSeason = list.filter((e) => e.s === q.season);
    const pool = sameSeason.length ? sameSeason : (list.length && list.every((e) => e.s == null) ? list.slice(0, 1) : []);
    for (const e of pool) if (e.a) out.push({ mal: e.a, episode: q.episode });
    if (list.length && list[0].a && q.abs && q.abs !== q.episode) out.push({ mal: list[0].a, episode: q.abs });
    return out;
  }

  return { ensure, refresh, status, candidates, malCandidates, _slimEntries: slimEntries, _buildIndex: buildIndex, _adopt: adopt };
}

module.exports = { createAnimeMap, MAP_URL };
