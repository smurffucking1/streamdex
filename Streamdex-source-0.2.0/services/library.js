'use strict';
// Library store, version 2.
//   { version: 2, mode: 'main' | 'anime', main: <lib>, anime: <lib>, shared: { ...settings used by both } }
// Each <lib> holds its own lists, progress and per-mode prefs (remembered filters, saved sort).
// `shared` holds things that are the same in both modes: region, streaming services, tile sizes, etc.

const BUCKETS = ['watchlist', 'watching', 'watched', 'recents', 'seasons', 'episodes', 'ratings', 'seasonRatings', 'fresh', 'progress', 'overrides'];
const ITEM_BUCKETS = ['watchlist', 'watching', 'watched', 'recents'];
const SHARED_PREFS = ['region', 'providers', 'cardSize', 'previewWidth', 'hideWatchedDefault', 'subLang', 'audioMain', 'audioAnime', 'theme', 'autoNext', 'creditsTail'];
const MODES = ['main', 'anime'];

const emptyLib = () => {
  const lib = { prefs: {} };
  for (const b of BUCKETS) lib[b] = {};
  return lib;
};
const emptyStore = () => ({ version: 2, mode: 'main', main: emptyLib(), anime: emptyLib(), shared: { mpvFlipNo: true } });

// The same rule the app has always used for "anime": animation, originally Japanese.
const isAnimeEntry = (it) => !!it && Array.isArray(it.genres) && it.genres.includes('Animation') && it.lang === 'ja';

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

function migrateV1(raw) {
  const store = emptyStore();
  const animeKeys = new Set();
  for (const b of ITEM_BUCKETS) {
    for (const [k, v] of Object.entries(isObj(raw[b]) ? raw[b] : {})) if (isAnimeEntry(v)) animeKeys.add(k);
  }
  for (const b of BUCKETS) {
    for (const [k, v] of Object.entries(isObj(raw[b]) ? raw[b] : {})) {
      store[animeKeys.has(k) ? 'anime' : 'main'][b][k] = v;
    }
  }
  const prefs = isObj(raw.prefs) ? raw.prefs : {};
  for (const [k, v] of Object.entries(prefs)) {
    if (SHARED_PREFS.includes(k)) store.shared[k] = v;
    else store.main.prefs[k] = v;
  }
  // "anime" used to be a Type filter value; it is a mode now.
  const f = store.main.prefs.filters;
  if (isObj(f) && f.type === 'anime') {
    store.anime.prefs.filters = { ...f, type: 'all', lang: '' };
    store.main.prefs.filters = { ...f, type: 'all' };
  }
  return store;
}

// Accepts anything read from disk and returns a complete v2 store.
function normalizeStore(raw) {
  if (!isObj(raw)) return { store: emptyStore(), migrated: false };
  if (raw.version !== 2) return { store: migrateV1(raw), migrated: true };
  const store = emptyStore();
  store.mode = MODES.includes(raw.mode) ? raw.mode : 'main';
  store.shared = isObj(raw.shared) ? raw.shared : {};
  // Default on: the embedded D3D11 flip-model workaround fixes the black flash some drivers
  // show when the player window loses focus. An explicit false is preserved.
  if (store.shared.mpvFlipNo === undefined) store.shared.mpvFlipNo = true;
  for (const m of MODES) {
    const src = isObj(raw[m]) ? raw[m] : {};
    for (const b of BUCKETS) if (isObj(src[b])) store[m][b] = src[b];
    if (isObj(src.prefs)) store[m].prefs = src.prefs;
  }
  return { store, migrated: false };
}

module.exports = { BUCKETS, ITEM_BUCKETS, SHARED_PREFS, MODES, emptyLib, emptyStore, isAnimeEntry, normalizeStore };
