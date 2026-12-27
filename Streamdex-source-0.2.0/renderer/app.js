'use strict';

const IMG = 'https://image.tmdb.org/t/p/';
const LANGS = [
  ['ko', 'Korean'], ['ja', 'Japanese'], ['en', 'English'], ['zh', 'Chinese (Mandarin)'],
  ['cn', 'Chinese (Cantonese)'], ['hi', 'Hindi'], ['th', 'Thai'], ['es', 'Spanish'],
  ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Portuguese'],
  ['ru', 'Russian'], ['tr', 'Turkish'], ['id', 'Indonesian'], ['ta', 'Tamil'], ['te', 'Telugu'],
];
const ANIME_GENRE_ID = 16;
const RECENTS_MAX = 40;
const PAGE_SIZES = [20, 40, 60, 80, 100];     // titles added per load (Settings → Browsing)
const DEFAULT_PAGE = 40;
const MAX_PAGES_PER_LOAD = 20;                // safety stop when filters throw away nearly everything
const DEFAULT_SIZE = 170;
const DEFAULT_PREVIEW = 860;
const REGION_GUESS = (() => { try { return (navigator.language.split('-')[1] || 'US').toUpperCase(); } catch { return 'US'; } })();
const REGIONS = [
  ['GB', 'United Kingdom'], ['US', 'United States'], ['CA', 'Canada'], ['AU', 'Australia'], ['IE', 'Ireland'],
  ['DE', 'Germany'], ['FR', 'France'], ['ES', 'Spain'], ['IT', 'Italy'], ['NL', 'Netherlands'], ['SE', 'Sweden'],
  ['BR', 'Brazil'], ['MX', 'Mexico'], ['IN', 'India'], ['JP', 'Japan'], ['KR', 'South Korea'],
];
if (!REGIONS.some((r) => r[0] === REGION_GUESS)) REGIONS.unshift([REGION_GUESS, REGION_GUESS]);
const regionName = (c) => (REGIONS.find((r) => r[0] === c) || [c, c])[1];

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

/* ---------- icons ---------- */
const ICONS = {
  play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  home: '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  trailer: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z" fill="currentColor" stroke="none"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>',
  star: '<path d="M12 3l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.8l-5.8 3.1 1.1-6.5L2.6 9.8l6.5-.9z"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  minimize: '<path d="M5 12h14"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  maximize: '<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
  restore: '<path d="M8 8V5.5A1.5 1.5 0 0 1 9.5 4h9A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H16"/><rect x="4" y="8" width="12" height="12" rx="1.5"/>',
  'grid-sm': '<path d="M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z"/>',
  'grid-lg': '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  next: '<path d="M5 5l9 7-9 7z"/><path d="M19 5v14"/>',
  prev: '<path d="M19 5l-9 7 9 7z"/><path d="M5 5v14"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9a4 4 0 0 1 0 6"/>',
  muted: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l4 6M21 9l-4 6"/>',
  subtitles: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 12h4M13 12h4M7 16h7"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7z"/>',
  heart: '<path d="M12 20s-7-4.3-7-9.1A3.9 3.9 0 0 1 12 7a3.9 3.9 0 0 1 7 3.9C19 15.7 12 20 12 20z"/>',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'ico');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] || '';
  return s;
}

/* ---------- state ---------- */
const state = {
  view: 'home',
  savedTab: 'list',
  page: 1,
  totalPages: 1,
  token: 0,
  query: '',
  items: [], buffer: [], seen: new Set(), loading: false,
  source: null,        // { type: 'person' | 'company', id, name, img } while browsing a filmography or a studio
  searchBy: 'title',   // what the search box looks for: 'title' | 'person' | 'company'
  genres: {}, genreNames: { movie: {}, tv: {} },                 // name -> { movie: id, tv: id }
  store: null,   // { version: 2, mode, main, anime, shared }
  lib: null,     // the active mode's library: state.store.main or state.store.anime
  assistant: { feedback: {}, plays: {}, moods: {} },   // matchmaker memory
};
const MODES = ['main', 'anime'];
const LIST_BUCKETS = ['watchlist', 'watching', 'watched', 'recents'];
const LIB_BUCKETS = [...LIST_BUCKETS, 'seasons', 'episodes', 'ratings', 'seasonRatings', 'fresh', 'progress', 'overrides'];
const emptyLib = () => Object.fromEntries([...LIB_BUCKETS.map((b) => [b, {}]), ['prefs', {}]]);
state.store = { version: 2, mode: 'main', main: emptyLib(), anime: emptyLib(), shared: {} };
state.lib = state.store.main;

const shared = () => state.store.shared;                       // settings used by both modes
const pageSize = () => (PAGE_SIZES.includes(Number(shared().pageSize)) ? Number(shared().pageSize) : DEFAULT_PAGE);
const initials = (n) => String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const entKey = (it) => (it.entity ? `${it.entity}:${it.id}` : `${it.kind}:${it.id}`);
const inAnime = () => state.store.mode === 'anime';
// Anime = animation that was originally Japanese. Every title belongs to exactly one mode.
const isAnimeEntry = (it) => (it.genres || []).includes('Animation') && it.lang === 'ja';
const isAnimeRaw = (r) => (r.genre_ids || []).includes(ANIME_GENRE_ID) && r.original_language === 'ja';
const inMode = (it) => isAnimeEntry(it) === inAnime();
const fmtTime = (sec) => {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
};

const key = (it) => `${it.kind}:${it.id}`;
const slim = (it) => ({ id: it.id, kind: it.kind, title: it.title, poster: it.poster, rating: it.rating, date: it.date, genres: it.genres, lang: it.lang });
const region = () => shared().region || REGION_GUESS;
const saveLib = () => window.api.setLibrary(state.store);

/* ---------- TMDB ---------- */
async function tmdb(path, params) {
  try {
    return await window.api.tmdb(path, params);
  } catch (e) {
    if (String(e.message).includes('NO_KEY')) { needKey(); throw new Error('Add your TMDB API key in Settings to continue.'); }
    throw e;
  }
}

const normalize = (r, kind) => {
  const k = kind || r.media_type;
  return {
    id: r.id,
    kind: k,
    title: r.title || r.name || 'Untitled',
    date: r.release_date || r.first_air_date || '',
    poster: r.poster_path || null,
    rating: r.vote_average || 0,
    votes: r.vote_count || 0,
    pop: r.popularity || 0,
    lang: r.original_language || '',
    genres: (r.genre_ids || []).map((g) => (state.genreNames[k] || {})[g]).filter(Boolean),
  };
};

function filters() {
  return {
    type: $('fType').value, sort: $('fSort').value, order: $('fOrder').value, lang: inAnime() ? '' : $('fLang').value,
    genre: $('fGenre').value, runtime: $('fRuntime').value,
    yearFrom: $('fYearFrom').value.trim(), yearTo: $('fYearTo').value.trim(),
    rating: $('fRating').value, votes: $('fVotes').value, hideWatched: $('fHide').checked, mine: $('fMine').checked,
  };
}
function kindsFor(f) {
  if (f.type === 'movie') return ['movie'];
  if (f.type === 'tv') return ['tv'];
  return f.sort === 'revenue' ? ['movie'] : ['movie', 'tv'];   // TV has no revenue
}
const RUNTIME = { short: { lte: 89 }, mid: { gte: 90, lte: 120 }, long: { gte: 121 } };
const SORT_FIELD = {
  popularity: () => 'popularity',
  rating: () => 'vote_average',
  votes: () => 'vote_count',
  date: (k) => (k === 'movie' ? 'primary_release_date' : 'first_air_date'),
  title: (k) => (k === 'movie' ? 'title' : 'name'),
  revenue: (k) => (k === 'movie' ? 'revenue' : 'popularity'),
};
const dropWatched = (items, f) => (f.hideWatched ? items.filter((it) => !state.lib.watched[key(it)]) : items);

function discoverParams(kind, f, page) {
  const isMovie = kind === 'movie';
  const dateField = isMovie ? 'primary_release_date' : 'first_air_date';
  const p = { page, include_adult: false, language: 'en-US' };
  if (state.source && state.source.type === 'company') p.with_companies = state.source.id;

  const genreIds = [];
  if (inAnime()) genreIds.push(ANIME_GENRE_ID);
  if (f.genre) genreIds.push(state.genres[f.genre][kind]);
  if (genreIds.length) p.with_genres = genreIds.join(',');

  const lang = inAnime() ? 'ja' : f.lang;
  if (lang) p.with_original_language = lang;

  const today = new Date().toISOString().slice(0, 10);
  if (f.yearFrom) p[`${dateField}.gte`] = `${f.yearFrom}-01-01`;
  let upper = f.yearTo ? `${f.yearTo}-12-31` : '';
  if (f.sort === 'date' && f.order === 'desc' && (!upper || upper > today)) upper = today;   // no unreleased titles
  if (upper) p[`${dateField}.lte`] = upper;

  // Sorting by rating or date is meaningless without a vote floor (one 10/10 vote would top the list).
  let minVotes = Number(f.votes || 0);
  if (f.rating) { p['vote_average.gte'] = f.rating; minVotes = Math.max(minVotes, 50); }
  if (f.sort === 'rating') minVotes = Math.max(minVotes, 200);
  if (f.sort === 'date') minVotes = Math.max(minVotes, 10);
  if (minVotes) p['vote_count.gte'] = minVotes;

  const myProviders = shared().providers || [];
  if (f.mine && myProviders.length) {
    p.with_watch_providers = myProviders.join('|');
    p.watch_region = region();
    p.with_watch_monetization_types = 'flatrate';
  }

  const rt = RUNTIME[f.runtime];
  if (rt) { if (rt.gte) p['with_runtime.gte'] = rt.gte; if (rt.lte) p['with_runtime.lte'] = rt.lte; }

  p.sort_by = `${SORT_FIELD[f.sort](kind)}.${f.order}`;
  return p;
}

// Movies and TV come back as two separate lists, so a mixed page has to be merged by the chosen sort.
function mergeCmp(f) {
  const dir = f.order === 'asc' ? 1 : -1;
  const by = {
    popularity: (a, b) => a.pop - b.pop, rating: (a, b) => a.rating - b.rating, votes: (a, b) => a.votes - b.votes,
    date: (a, b) => a.date.localeCompare(b.date), title: (a, b) => a.title.localeCompare(b.title),
  }[f.sort] || (() => 0);
  return (a, b) => dir * by(a, b);
}

async function fetchBrowsePage(page) {
  const f = filters();
  const kinds = kindsFor(f).filter((k) => !f.genre || state.genres[f.genre][k]);
  if (!kinds.length) return { items: [], totalPages: 1 };
  const cat = { cat_kdrama: ['ko', 18], cat_jdrama: ['ja', 18], cat_cdrama: ['zh', 18], cat_reality: ['', 10764], cat_talk: ['', 10767], cat_docs: ['', 99] }[f.sort];
  if (cat) {
    const r = await tmdb('/discover/tv', { page, language: 'en-US', sort_by: 'popularity.desc', include_adult: false, with_genres: cat[1], ...(cat[0] ? { with_original_language: cat[0] } : {}) });
    return { items: dropWatched(r.results.map((x) => normalize(x, 'tv')).filter(inMode), f), totalPages: Math.min(500, r.total_pages || 1) };
  }
  if (f.sort === 'airing' || f.sort.startsWith('trend_')) {
    const path = (k) => (f.sort === 'airing' ? (k === 'tv' ? '/tv/on_the_air' : '/movie/now_playing') : `/trending/${k}/${f.sort.slice(6)}`);
    const lists = await Promise.all(kinds.map((k) => tmdb(path(k), { page, language: 'en-US' })));
    const rows = lists.map((r, i) => r.results.map((x) => normalize(x, kinds[i])));
    const mixed = [];
    for (let i = 0; i < Math.max(...rows.map((r) => r.length)); i++) for (const r of rows) if (r[i]) mixed.push(r[i]);
    return { items: dropWatched(narrowItems(mixed.filter(inMode), f), f), totalPages: Math.min(500, Math.max(...lists.map((r) => r.total_pages || 1))) };
  }
  const results = await Promise.all(kinds.map((k) => tmdb(`/discover/${k}`, discoverParams(k, f, page))));
  let items = results.flatMap((r, i) => r.results.map((x) => normalize(x, kinds[i]))).filter(inMode);
  if (kinds.length > 1) items.sort(mergeCmp(f));
  items = dropWatched(items, f);
  return { items, totalPages: Math.min(500, Math.max(...results.map((r) => r.total_pages || 1))) };
}

// Search keeps TMDB's relevance order (sort doesn't apply); the other filters are applied to what comes back.
async function fetchSearchPage(page) {
  const f = filters();
  const r = await tmdb('/search/multi', { query: state.query, page, include_adult: false, language: 'en-US' });
  let items = r.results.filter((x) => x.media_type === 'movie' || x.media_type === 'tv').map((x) => normalize(x)).filter(inMode);
  items = narrowItems(items, f);
  return { items: dropWatched(items, f), totalPages: r.total_pages || 1 };
}

// The panel's filters, applied in the app to lists TMDB hands over whole (search results, a person's credits).
function narrowItems(items, f) {
  if (f.type === 'movie' || f.type === 'tv') items = items.filter((x) => x.kind === f.type);
  if (f.lang) items = items.filter((x) => x.lang === f.lang);
  if (f.genre) items = items.filter((x) => (x.genres || []).includes(f.genre));
  if (f.yearFrom) items = items.filter((x) => x.date && x.date.slice(0, 4) >= f.yearFrom);
  if (f.yearTo) items = items.filter((x) => x.date && x.date.slice(0, 4) <= f.yearTo);
  if (f.rating) items = items.filter((x) => x.rating >= Number(f.rating));
  if (f.votes) items = items.filter((x) => x.votes >= Number(f.votes));
  return items;
}

// Search box set to Actors or Studios: the results are people or companies, not titles.
async function fetchEntityPage(page) {
  const person = state.searchBy === 'person';
  const r = await tmdb(person ? '/search/person' : '/search/company', { query: state.query, page, include_adult: false, language: 'en-US' });
  const items = (r.results || []).map((x) => (person
    ? { entity: 'person', id: x.id, name: x.name, img: x.profile_path || null, sub: x.known_for_department || '',
      known: (x.known_for || []).map((k) => k.title || k.name).filter(Boolean).slice(0, 2).join(', ') }
    : { entity: 'company', id: x.id, name: x.name, img: x.logo_path || null, sub: x.origin_country || '' }));
  return { items, totalPages: Math.min(500, r.total_pages || 1) };
}

// A person's filmography: acting credits plus anything they directed or created. Talk-show and news appearances
// ("Self") and credits without a poster are left out, otherwise a famous actor's list is mostly noise.
const NOT_A_ROLE = new Set([10767, 10763]);
const SELF_RE = /^(self|himself|herself|themselves)\b/i;
async function personCredits(id) {
  const d = await tmdb(`/person/${id}/combined_credits`, { language: 'en-US' });
  const seen = new Set(), out = [];
  const take = (r) => {
    if (!r.poster_path || (r.media_type !== 'movie' && r.media_type !== 'tv')) return;
    const k = `${r.media_type}:${r.id}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(normalize(r, r.media_type));
  };
  for (const r of d.cast || []) if (!(r.genre_ids || []).some((g) => NOT_A_ROLE.has(g)) && !SELF_RE.test(r.character || '')) take(r);
  for (const r of d.crew || []) if (r.job === 'Director' || r.job === 'Creator') take(r);
  return out;
}

const SOURCE_PAGE = 20;
async function fetchSourcePage(page) {
  const f = filters(), s = state.source;
  if (!s.items) s.items = await personCredits(s.id);          // fetched once per person
  let items = narrowItems(s.items.filter(inMode), f);
  // credits carry no revenue, so that sort falls back to popularity; runtime and "my services" don't apply here
  items.sort(mergeCmp(f.sort === 'revenue' ? { ...f, sort: 'popularity' } : f));
  items = dropWatched(items, f);
  return { items: items.slice((page - 1) * SOURCE_PAGE, page * SOURCE_PAGE), totalPages: Math.max(1, Math.ceil(items.length / SOURCE_PAGE)) };
}

const runner = () => (state.query ? (state.searchBy === 'title' ? fetchSearchPage : fetchEntityPage)
  : state.source && state.source.type === 'person' ? fetchSourcePage : fetchBrowsePage);

/* ---------- home: loading + rendering ---------- */
function setStatus(msg, isError = false) {
  const s = $('status');
  s.textContent = msg;
  s.classList.toggle('error', isError);
}

function showRank() {
  const f = filters();
  return state.view === 'home' && !state.query && !state.source && f.order === 'desc' && (f.sort === 'popularity' || f.sort === 'rating');
}

// Where the next episode of a show is, from the seasons/episodes the user has marked.
function nextUp(k) {
  const rec = state.lib.seasons[k];
  const aired = (rec && rec.aired) || [];
  const done = new Set((rec && rec.done) || []);
  const s = aired.find((n) => !done.has(n));
  if (s == null) return null;
  const last = rec.last;
  if (last && !done.has(last.s)) {
    const got = new Set((state.lib.episodes[k] || {})[last.s] || []);
    let n = last.e + 1;
    while (got.has(n)) n++;
    return { s: last.s, e: n };
  }
  const seen = new Set((state.lib.episodes[k] || {})[s] || []);
  let e = 1;
  while (seen.has(e)) e++;
  return { s, e };
}

function quickToggle(bucket, item) {
  const k = key(item), b = state.lib[bucket], on = !b[k];
  delete b[k];
  if (on) b[k] = slim(item);
  if (bucket === 'watched') {
    if (on) delete state.lib.watching[k];                  // finished, so no longer "watching"
    else { delete state.lib.seasons[k]; delete state.lib.episodes[k]; }
  }
  const label = bucket === 'watched' ? 'Watched' : 'My list';
  toast(on ? (bucket === 'watched' ? 'Marked as watched' : 'Added to My list') : `Removed from ${label}`);
  saveLib();
  refreshLibView();
}

// ----- continue from a poster: resolve the episode, find a stream and open mpv without the details window -----
const resumable = (p) => !!p && p.pos > 30 && p.dur && p.pos / p.dur < 0.9;

// The episode (or movie) to continue: the most recently watched unfinished one, else the next unwatched.
function continueTarget(item) {
  const k = key(item), P = state.lib.progress;
  if (item.kind === 'movie') return { p: resumable(P[k]) ? P[k] : null };
  let best = null;
  for (const [pk, p] of Object.entries(P)) {
    if (!pk.startsWith(`${k}:`) || !resumable(p)) continue;
    if (!best || (p.t || 0) > (best.p.t || 0)) {
      const [s, e] = pk.slice(k.length + 1).split(':').map(Number);
      if (Number.isInteger(s) && Number.isInteger(e)) best = { s, e, p };
    }
  }
  if (best) return best;
  const n = nextUp(k);
  if (n) return { s: n.s, e: n.e, p: null };
  const rec = state.lib.seasons[k];
  return rec && rec.aired && rec.aired.length ? null : { s: 1, e: 1, p: null };   // null = everything aired is watched
}

function continueButton(item) {
  const k = key(item);
  const hasProgress = Object.keys(state.lib.progress).some((pk) => pk === k || pk.startsWith(`${k}:`));
  if (!state.lib.watching[k] && !hasProgress) return null;
  const t = continueTarget(item);
  if (!t) return null;
  const tv = item.kind === 'tv';
  const label = tv ? `S${t.s}·E${t.e}` : (t.p ? 'Resume' : 'Play');
  const b = el('button', { className: 'qcont', type: 'button' }, icon('play'), el('span', { textContent: label }));
  b.title = t.p ? `${label} (resumes at ${fmtTime(t.p.pos)})` : label;
  b.setAttribute('aria-label', b.title);
  b.addEventListener('click', (e) => { e.stopPropagation(); quickPlay(item, t, b); });
  return b;
}

// The episode after this one, from what the playback context knows (aired episodes of this season, aired seasons).
function nextEp(c) {
  if (!c || c.kind !== 'tv' || !Number.isInteger(c.season) || !Number.isInteger(c.episode)) return null;
  if ((c.airedEps || []).includes(c.episode + 1)) return { s: c.season, e: c.episode + 1 };
  const ns = (c.airedNums || []).filter((n) => n > c.season).sort((a, b) => a - b)[0];
  return ns != null ? { s: ns, e: 1 } : null;
}

// Plays an episode (or movie) straight away. btn is optional. opts: { mode, next } (next = continuing from the player).
// When mpv is already open the main process swaps the stream into that window.
async function quickPlay(item, t, btn, opts = {}) {
  if (btn && btn.disabled) return false;
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  const k = key(item), tv = item.kind === 'tv', mode = opts.mode || state.store.mode, L = state.store[mode];
  const tellPlayer = () => { if (opts.next && !opts.manual) window.api.nextFailed?.().catch(() => {}); };
  try {
    toast(opts.next ? `Next: S${t.s}·E${t.e}…` : 'Finding a stream…');
    const d = await tmdb(`/${item.kind}/${item.id}`, { language: 'en-US', append_to_response: 'external_ids' });
    const imdb = d.imdb_id || (d.external_ids && d.external_ids.imdb_id) || '';
    const today = new Date().toISOString().slice(0, 10);
    const seasons = tv ? (d.seasons || []).filter((x) => x.season_number > 0) : [];
    const airedNums = seasons.filter((x) => x.air_date && x.air_date <= today).map((x) => x.season_number);
    let airedEps = [];
    if (tv) {
      try {
        const sd = await tmdb(`/tv/${item.id}/season/${t.s}`, { language: 'en-US' });
        airedEps = (sd.episodes || []).filter((x) => x.air_date && x.air_date <= today).map((x) => x.episode_number);
      } catch { /* the season just won't be auto-completed */ }
    }
    const abs = tv ? seasons.filter((x) => x.season_number < t.s).reduce((a, x) => a + (x.episode_count || 0), 0) + t.e : null;
    const res = await window.api.getStreams({
      mode, kind: item.kind, tmdbId: item.id, imdb,
      season: tv ? t.s : null, episode: tv ? t.e : null, abs, override: L.overrides[k] || null, firstUrl: !(L.prefs.picks || {})[k],
    });
    const st = preferred(res.groups, (L.prefs.picks || {})[k]);
    if (!st) {
      if (opts.next) { tellPlayer(); toast('No playable stream found for the next episode.'); return false; }
      toast('No playable stream found. Opening details…'); openDetail(item); return false;
    }

    const pk = tv ? `${k}:${t.s}:${t.e}` : k;
    const p = L.progress[pk];
    const start = resumable(p) ? p.pos : 0;
    const ctx = { mode, k, pk, kind: item.kind, id: item.id, entry: slim(item),
      season: tv ? t.s : null, episode: tv ? t.e : null, abs, airedNums: tv ? airedNums : [], airedEps };
    const sub = imdb ? { mode, type: tv ? 'series' : 'movie', id: tv ? `${imdb}:${t.s}:${t.e}` : imdb } : null;
    await startPlayback({ title: tv ? `${item.title} · S${t.s}·E${t.e}` : item.title, ctx, start, sub, hasNext: !!nextEp(ctx) },
      { mode, kind: item.kind, tmdbId: item.id, imdb, season: tv ? t.s : null, episode: tv ? t.e : null, abs, override: L.overrides[k] || null },
      res.groups || [], st, false);
    if (!opts.next) toast(start ? `Opening player, resuming at ${fmtTime(start)}` : 'Opening player…');
    if (!L.watching[k] && !L.watched[k]) { L.watching[k] = slim(item); saveLib(); }
    return true;
  } catch (e) { if (opts.next) tellPlayer(); toast(cleanErr(e)); return false; }
  finally { if (btn) { btn.disabled = false; btn.classList.remove('busy'); } }
}

function quickActions(item) {
  const k = key(item);
  const wrap = el('div', { className: 'qa' });
  const make = (bucket, off, label) => {
    const b = el('button', { className: 'qbtn', type: 'button' });
    const sync = () => {
      const on = !!state.lib[bucket][k];
      b.replaceChildren(icon(on ? 'check' : off));
      b.classList.toggle('on', on);
      b.title = on ? `Remove from ${label}` : `Add to ${label}`;
      b.setAttribute('aria-label', b.title);
      b.setAttribute('aria-pressed', String(on));
    };
    b.addEventListener('click', (e) => { e.stopPropagation(); quickToggle(bucket, item); sync(); });
    sync();
    return b;
  };
  const cont = continueButton(item);
  if (cont) wrap.classList.add('has-continue');
  wrap.append(...(cont ? [cont] : []), el('div', { className: 'qrow' }, make('watchlist', 'plus', 'My list'), make('watched', 'eye', 'Watched')));
  return wrap;
}

// Stream counts seen for titles that have been looked up (cards don't query addons on their own).
const availKey = (k) => `${state.store.mode}:${k}`;
const avail = (() => { try { return JSON.parse(localStorage.getItem('avail')) || {}; } catch { return {}; } })();
function noteAvail(k, res) {
  const n = ((res && res.groups) || []).reduce((t, g) => t + g.streams.filter((x) => x.url).length, 0);
  if (n) avail[availKey(k)] = n; else delete avail[availKey(k)];
  try { localStorage.setItem('avail', JSON.stringify(avail)); } catch { /* optional */ }
}

// Stream sorting. Addon order is the default.
let streamSort = 'addon';
const streamText = (st) => `${st.name || ''} ${st.title || ''}`;
const resOf = (st) => { const m = streamText(st).match(/\b(2160|1440|1080|720|480)p\b|\b4k\b/i); return m ? Number(m[1] || 2160) : 0; };
const sizeOf = (st) => { const m = streamText(st).match(/([\d.]+)\s*(GB|MB)\b/i); return m ? Number(m[1]) * (m[2].toUpperCase() === 'GB' ? 1024 : 1) : 0; };
const rateOf = (st) => { const m = streamText(st).match(/([\d.]+)\s*Mbps/i); return m ? Number(m[1]) : 0; };
const sortGroups = (groups) => {
  const by = { res: resOf, size: sizeOf, rate: rateOf }[streamSort];
  return by ? groups.map((g) => ({ ...g, streams: [...g.streams].sort((a, b) => by(b) - by(a)) })) : groups;
};

function showShortcuts() {
  let d = $('shortcuts');
  if (!d) {
    d = el('dialog', { id: 'shortcuts', className: 'shortcuts' }, el('h3', { textContent: 'Keyboard shortcuts' }));
    for (const [keys, what] of [['/', 'Search'], ['Enter', 'Open first result'], ['↓ and arrows', 'Move through results'], ['F', 'Filters'], ['M', 'Movies & TV / Anime'], ['?', 'This help'], ['Player: N', 'Next episode'], ['Player: E', 'Episodes'], ['Player: C', 'Subtitles'], ['Player: F', 'Fullscreen'], ['Player: B', 'Back']]) {
      d.append(el('div', {}, el('kbd', { textContent: keys }), el('span', { textContent: what })));
    }
    d.append(el('form', { method: 'dialog' }, el('button', { className: 'btn secondary sm', textContent: 'Close' })));
    document.body.append(d);
  }
  if (!d.open) d.showModal();
}

function card(item, rank, opts = {}) {
  const k = key(item);
  // A div rather than a button, because the quick-action buttons live inside it
  const c = el('div', { className: 'card', title: item.title, tabIndex: 0 });
  c.setAttribute('role', 'button');
  if (rank != null) c.append(el('span', { className: 'rank', textContent: `#${rank + 1}` }));
  if (item.rating) {
    const b = el('span', { className: 'badge' });
    b.append(el('span', { className: 'star', textContent: '★ ' }), item.rating.toFixed(1));
    c.append(b);
  }
  const mine = state.lib.ratings[k];
  if (mine) {
    const m = el('span', { className: 'badge mine', title: 'Your rating' });
    m.append(icon('star'), String(mine));
    c.append(m);
  }
  if (state.lib.fresh[k]) c.append(el('span', { className: 'badge new', textContent: `New S${state.lib.fresh[k]}` }));
  const ne = (state.lib.prefs.newEps || {})[k];
  if (ne && !state.lib.fresh[k] && !(((state.lib.episodes[k] || {})[ne.s]) || []).includes(ne.e)) c.append(el('span', { className: 'badge new', textContent: `New S${ne.s}·E${ne.e}` }));
  const poster = item.poster
    ? el('img', { className: 'poster', src: `${IMG}w500${item.poster}`, alt: '', loading: 'lazy' })
    : el('div', { className: 'poster empty', textContent: 'No poster' });
  c.append(el('div', { className: 'pwrap' }, poster, quickActions(item)));
  const sp = state.lib.seasons[k];
  if (sp && sp.total && sp.done.length && sp.done.length < sp.total) {
    const fill = el('i');
    fill.style.width = `${Math.round((100 * sp.done.length) / sp.total)}%`;
    c.append(el('span', { className: 'progress', title: `${sp.done.length} of ${sp.total} seasons watched` }, fill));
  }
  c.append(el('div', { className: 'title', textContent: item.title }));
  c.append(el('div', { className: 'cardmeta', textContent: [(item.date || '').slice(0, 4), item.kind === 'tv' ? 'Series' : 'Movie', avail[availKey(k)] ? `${avail[availKey(k)]} streams` : ''].filter(Boolean).join(' · ') }));
  if (opts.next) c.append(el('div', { className: 'next', textContent: `${opts.next.p ? 'Resume' : 'Next'}: S${opts.next.s}·E${opts.next.e}` }));
  c.addEventListener('click', () => openDetail(item));
  c.addEventListener('keydown', (e) => {
    if (e.target === c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openDetail(item); }
  });
  return c;
}

// Continue watching uses the same tile width as the grid below it: the grid's column width is worked out from its
// own width, gap and the poster-size setting, then handed to the rail as --rail-w.
function syncRail() {
  const g = $('grid'), w = g.clientWidth;
  if (!w) return;
  const gap = parseFloat(getComputedStyle(g).columnGap) || 16;
  const min = parseFloat(document.documentElement.style.getPropertyValue('--card-min')) || DEFAULT_SIZE;
  const cols = Math.max(1, Math.floor((w + gap) / (min + gap)));
  $('rail').style.setProperty('--rail-w', `${Math.floor(((w - (cols - 1) * gap) / cols) * 100) / 100}px`);
}

function renderContinue() {
  const items = Object.values(state.lib.watching).reverse().slice(0, 16);
  const show = state.view === 'home' && !state.query && !state.source && items.length > 0;
  $('continue').hidden = !show;
  if (show) syncRail();
  $('rail').replaceChildren(...(show ? items.map((it) => card(it, null, { next: it.kind === 'tv' ? continueTarget(it) : null })) : []));
}

function appendCards(items, offset) {
  const ranks = showRank();
  $('grid').append(...items.map((it, i) => (it.entity ? entityCard(it) : card(it, ranks ? offset + i : null))));
}

// A person or a studio in the search results. Clicking opens their filmography / catalogue.
function entityCard(e) {
  const person = e.entity === 'person';
  const c = el('div', { className: 'card entity', title: e.name, tabIndex: 0 });
  c.setAttribute('role', 'button');
  const pic = e.img
    ? el('img', { className: 'poster', src: `${IMG}${person ? 'w342' : 'w300'}${e.img}`, alt: '', loading: 'lazy' })
    : el('div', { className: 'poster empty', textContent: person ? initials(e.name) : e.name });
  c.append(el('div', { className: person ? 'pwrap' : 'pwrap logo' }, pic), el('div', { className: 'title', textContent: e.name }));
  const sub = person ? [e.sub, e.known].filter(Boolean).join(' · ') : e.sub;
  if (sub) c.append(el('div', { className: 'next', textContent: sub }));
  const open = () => openSource({ type: e.entity, id: e.id, name: e.name, img: e.img });
  c.addEventListener('click', open);
  c.addEventListener('keydown', (ev) => { if (ev.target === c && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); open(); } });
  return c;
}

// Filmography / studio view: the same grid and filters as Home, limited to one person's credits or one company's titles.
function openSource(src) {
  closeModal();
  state.source = src;
  state.query = ''; $('search').value = ''; state.items = [];
  window.scrollTo(0, 0);
  if (state.view === 'home') renderHome(); else setView('home');
}
function clearSource() { state.source = null; state.items = []; renderHome(); }
function renderSourceBar() {
  const bar = $('sourcebar'), s = state.source;
  bar.hidden = !(s && state.view === 'home' && !state.query);
  if (bar.hidden) { bar.replaceChildren(); return; }
  const person = s.type === 'person';
  const pic = s.img ? el('img', { className: person ? 'src-pic' : 'src-pic logo', src: `${IMG}w185${s.img}`, alt: '' })
    : el('span', { className: 'src-pic', textContent: initials(s.name) });
  const clear = el('button', { className: 'btn secondary sm', type: 'button' }, icon('close'), 'Clear');
  clear.addEventListener('click', clearSource);
  bar.replaceChildren(pic, el('div', { className: 'src-text' }, el('span', { className: 'hint', textContent: person ? 'Filmography' : 'Studio' }),
    el('strong', { textContent: s.name })), clear);
}

const hasMore = () => state.buffer.length > 0 || state.page < state.totalPages;

function renderHome() {
  $('grid').replaceChildren();
  renderContinue();
  renderSourceBar();
  if (!state.items.length) { load(true); return; }
  appendCards(state.items, 0);
  setStatus('');
  $('loadMore').hidden = !hasMore();
}

function emptyHome() {
  const s = state.source;
  if (state.query && state.searchBy !== 'title') return `No ${state.searchBy === 'person' ? 'people' : 'studios'} found.`;
  if (s) return `No ${inAnime() ? 'anime' : 'movies or TV'} found for ${s.name} with these filters. Press M to try the other library.`;
  return 'No titles match these filters.';
}

// Every load adds exactly pageSize() titles (Settings → Browsing) however many are thrown away by "hide watched",
// the library split or the other filters: TMDB pages are fetched, a few at a time, until there are enough, and
// whatever is left over waits in state.buffer for the next load.
const matchCount = () => {
  if (!state.query || state.searchBy !== 'title') return '';
  const n = state.items.length;
  return `${n}${hasMore() ? '+' : ''} title${n === 1 && !hasMore() ? '' : 's'} matching ‘${state.query}’`;
};

function renderChips() {
  let box = $('filterChips');
  if (!box) { box = el('div', { id: 'filterChips', className: 'filterchips' }); $('status').before(box); }
  const chips = [];
  for (const [id, name] of [['fType', 'Type'], ['fLang', 'Language'], ['fGenre', 'Genre'], ['fRuntime', 'Runtime'], ['fYearFrom', 'From'], ['fYearTo', 'To'], ['fRating', 'Rating'], ['fVotes', 'Votes'], ['fHide', 'Hide watched'], ['fMine', 'My services']]) {
    const c = $(id), check = c.type === 'checkbox', sel = c.tagName === 'SELECT';
    if (check ? !c.checked : sel ? c.selectedIndex <= 0 : !c.value) continue;
    const label = check ? name : `${name}: ${sel ? c.options[c.selectedIndex].text : c.value}`;
    const b = el('button', { type: 'button', className: 'chip', textContent: `${label} ✕`, title: `Remove filter: ${label}` });
    b.addEventListener('click', () => { if (check) c.checked = false; else if (sel) c.selectedIndex = 0; else c.value = ''; onFilterChange(); });
    chips.push(b);
  }
  const quick = state.query || state.source ? [] : [['popularity', 'Popular'], ['trend_day', 'Trending today'], ['trend_week', 'This week'], ['airing', 'Airing now'], ['rating', 'Top rated'], ...(inAnime() ? [] : [['cat_kdrama', 'K-drama'], ['cat_jdrama', 'J-drama'], ['cat_cdrama', 'C-drama'], ['cat_reality', 'Reality'], ['cat_talk', 'Talk shows'], ['cat_docs', 'Documentaries']])].map(([v, t]) => {
    const b = el('button', { type: 'button', className: `chip${$('fSort').value === v ? ' sel' : ''}`, textContent: t });
    b.addEventListener('click', () => { $('fSort').value = v; $('fOrder').value = 'desc'; onFilterChange(); });
    return b;
  });
  box.replaceChildren(...quick, ...chips);
}

async function load(reset) {
  if (state.loading && !reset) return;
  const token = ++state.token;
  if (reset) {
    state.page = 0; state.totalPages = 1; state.items = []; state.buffer = []; state.seen = new Set();
    $('grid').replaceChildren(); renderContinue(); renderSourceBar(); renderChips();
  }
  state.loading = true;
  if (state.view === 'home') setStatus('Loading…');
  $('loadMore').hidden = true;
  let ok = false;
  try {
    const run = runner(), want = pageSize();
    let fetched = 0;
    while (state.buffer.length < want && state.page < state.totalPages && fetched < MAX_PAGES_PER_LOAD && token === state.token) {
      const n = state.page === 0 ? 1 : Math.min(3, state.totalPages - state.page);
      const results = await Promise.all(Array.from({ length: n }, (_, i) => run(state.page + 1 + i)));
      if (token !== state.token) return;
      state.page += n; fetched += n;
      state.totalPages = results[0].totalPages;
      for (const r of results) for (const it of r.items) {
        const k = entKey(it);
        if (!state.seen.has(k)) { state.seen.add(k); state.buffer.push(it); }
      }
    }
    if (token !== state.token) return;
    const batch = state.buffer.splice(0, want);
    state.items.push(...batch);
    if (state.view !== 'home') return;
    appendCards(batch, state.items.length - batch.length);
    setStatus(state.items.length ? matchCount() : hasMore() ? 'Nothing here yet. Press Load more to keep looking.' : emptyHome());
    $('loadMore').hidden = !hasMore();
    ok = true;
  } catch (e) {
    if (token === state.token && state.view === 'home') setStatus(e.message, true);
  } finally {
    if (token === state.token) {
      state.loading = false;
      // Do not auto-retry a failed request: with a missing/invalid TMDB key that becomes an
      // endless microtask loop that freezes the whole window.
      if (ok) autoLoad();
    }
  }
}

// "Load more automatically" (Settings → Browsing): keep loading while the Load more button is near the bottom of the window.
function autoLoad() {
  if (!shared().autoLoad || state.loading || state.view !== 'home' || $('loadMore').hidden) return;
  if ($('loadMore').getBoundingClientRect().top < window.innerHeight + 300) load(false);
}

/* ---------- saved + recents ---------- */
const SAVED_BUCKET = { list: 'watchlist', watching: 'watching', watched: 'watched' };
const EMPTY = {
  recents: 'Titles you open will show up here.',
  list: 'Your list is empty. Open a title and choose “My list”.',
  watching: 'Nothing here yet. Open a title and press “Watch now”.',
  watched: 'Nothing marked as watched yet.',
};

// Same filter panel as Home, applied to what's in your library. Older entries lack genres/language until backfilled.
function applySavedFilters(items) {
  const f = filters();
  return items.filter((it) => {
    const genres = it.genres || [];
    if ((f.type === 'movie' || f.type === 'tv') && it.kind !== f.type) return false;
    if (f.lang && it.lang !== f.lang) return false;
    if (f.genre && !genres.includes(f.genre)) return false;
    const y = (it.date || '').slice(0, 4);
    if (f.yearFrom && !(y && y >= f.yearFrom)) return false;
    if (f.yearTo && !(y && y <= f.yearTo)) return false;
    if (f.rating && !(it.rating >= Number(f.rating))) return false;
    return true;
  });
}

// Moves titles to the other library when their metadata says they belong there (old libraries had no genre data).
function reclassify() {
  let moved = 0;
  for (const [from, to] of [['main', 'anime'], ['anime', 'main']]) {
    const A = state.store[from], B = state.store[to];
    const keys = new Set();
    for (const b of LIST_BUCKETS) for (const [k, it] of Object.entries(A[b])) if (it.genres && isAnimeEntry(it) === (to === 'anime')) keys.add(k);
    for (const k of keys) {
      for (const b of LIB_BUCKETS) {
        for (const kk of Object.keys(A[b])) {
          if (kk === k || (b === 'progress' && kk.startsWith(`${k}:`))) { B[b][kk] = A[b][kk]; delete A[b][kk]; }
        }
      }
      moved++;
    }
  }
  return moved;
}

let backfilling = false;
async function backfillMeta() {
  if (backfilling) return;
  backfilling = true;
  try {
    let changed = false;
    for (const m of MODES) {
      const L = state.store[m];
      const missing = new Map();
      for (const b of LIST_BUCKETS) for (const it of Object.values(L[b])) if (!it.genres) missing.set(key(it), it);
      const todo = [...missing.values()].slice(0, 80);
      for (let i = 0; i < todo.length; i += 5) {
        await Promise.all(todo.slice(i, i + 5).map(async (it) => {
          try {
            const d = await tmdb(`/${it.kind}/${it.id}`, { language: 'en-US' });
            for (const b of LIST_BUCKETS) {
              const e = L[b][key(it)];
              if (e) { e.genres = (d.genres || []).map((g) => g.name); e.lang = d.original_language || ''; }
            }
          } catch { /* leave it for next time */ }
        }));
      }
      if (todo.length) changed = true;
    }
    const moved = reclassify();
    if (moved) toast(`Moved ${moved} title${moved > 1 ? 's' : ''} to the other library`);
    if (changed || moved) { saveLib(); refreshLibView(); }
  } finally { backfilling = false; }
}

const myRating = (it) => state.lib.ratings[key(it)] || 0;
const SAVED_SORT = {
  recent: null,
  rating: (a, b) => myRating(b) - myRating(a),
  title: (a, b) => a.title.localeCompare(b.title),
  year: (a, b) => (b.date || '').localeCompare(a.date || ''),
};
function sortSaved(items) {
  const cmp = state.view === 'saved' ? SAVED_SORT[$('savedSort').value] : null;
  return cmp ? items.sort(cmp) : items;
}

function renderLibraryView() {
  const tab = state.view === 'recents' ? 'recents' : state.savedTab;
  const bucket = tab === 'recents' ? state.lib.recents : state.lib[SAVED_BUCKET[tab]];
  let items = Object.values(bucket).reverse();
  const total = items.length;
  if (state.view === 'saved') items = applySavedFilters(items);
  items = sortSaved(items);           // newest first
  $('grid').replaceChildren(...items.map((it) => card(it, null)));
  $('loadMore').hidden = true;
  setStatus(items.length ? '' : total ? 'Nothing in here matches these filters.' : EMPTY[tab]);
}
const refreshLibView = () => {
  if (state.view === 'saved' || state.view === 'recents') renderLibraryView();
  else if (state.view === 'home') renderContinue();
};

function addRecent(item) {
  const r = state.lib.recents;
  const k = key(item);
  delete r[k];
  r[k] = slim(item);
  const keys = Object.keys(r);
  while (keys.length > RECENTS_MAX) delete r[keys.shift()];
  saveLib();
}

/* ---------- views ---------- */
const VIEW_LABEL = { home: 'Home', recents: 'Recents', saved: 'Saved', assistant: 'Assistant', settings: 'Settings' };
const SETTINGS_TABS = ['account', 'appearance', 'browsing', 'addons', 'playback', 'assistant', 'data', 'about'];

function setSettingsTab(tab, save = true) {
  if (!SETTINGS_TABS.includes(tab)) tab = 'account';
  state.settingsTab = tab;
  for (const b of $('settingsTabs').querySelectorAll('button')) {
    const on = b.dataset.settingsTab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  }
  for (const p of $('settingsContent').querySelectorAll('[data-settings-panel]')) {
    p.hidden = p.dataset.settingsPanel !== tab;
  }
  if (save) { shared().settingsTab = tab; saveLib(); }
}

function setView(view) {
  state.view = view;
  const home = view === 'home', saved = view === 'saved', recents = view === 'recents', settings = view === 'settings', assistant = view === 'assistant';
  $('searchrow').hidden = settings || assistant;
  $('filterwrap').hidden = !(home || saved);
  if (!(home || saved)) setFilterOpen(false);
  document.body.classList.toggle('view-saved', saved);
  document.body.classList.toggle('view-settings', settings);
  document.body.classList.toggle('view-assistant', assistant);
  document.body.dataset.view = view;
  if (state.store && state.store.shared && ['home', 'recents', 'saved', 'assistant'].includes(view) && state.store.shared.lastView !== view) {
    state.store.shared.lastView = view;
    saveLib();
  }
  $('savedTabs').hidden = !saved;
  $('savedSort').hidden = !saved;
  $('recentsHead').hidden = !recents;
  $('subbar').hidden = home || settings || assistant;
  $('library').hidden = settings || assistant;
  $('settings').hidden = !settings;
  $('assistant').hidden = !assistant;
  for (const b of $('menu').querySelectorAll('button')) b.classList.toggle('active', b.dataset.view === view);
  window.scrollTo(0, 0);
  if (home) renderHome();
  else if (settings) {
    refreshKeyStatus(); loadProviders(); refreshAddons(); refreshMapStatus(); refreshMpv();
    syncSettingsOptions();
    refreshVolumeSetting();
    refreshAudioDevices();
    setSettingsTab(state.settingsTab || shared().settingsTab || 'account', false);
    if (typeof Assistant !== 'undefined') Assistant.refreshMemory();
  } else if (assistant) {
    if (typeof Assistant !== 'undefined') Assistant.render();
  } else { renderLibraryView(); if (saved) backfillMeta(); }
  renderContinue();
  renderSourceBar();
}

function syncModeUI() {
  const m = state.store.mode;
  document.body.dataset.mode = m;
  for (const b of $('modeSwitch').children) {
    const on = b.dataset.mode === m;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', String(on));
  }
  syncSearchUI();
}
function syncSearchUI() {
  $('search').placeholder = state.searchBy === 'person' ? 'Search actors & crew' : state.searchBy === 'company' ? 'Search studios'
    : inAnime() ? 'Search anime' : 'Search titles';
}
function buildTypeOptions() {
  const labels = inAnime() ? [['all', 'Series & films'], ['movie', 'Films'], ['tv', 'Series']]
    : [['all', 'Movies & TV'], ['movie', 'Movies'], ['tv', 'TV series']];
  $('fType').replaceChildren(...labels.map(([value, textContent]) => el('option', { value, textContent })));
}
// Movies & TV and Anime are separate libraries: their own lists, recents, progress, filters and sort.
function setMode(m) {
  if (m === state.store.mode || !MODES.includes(m)) return;
  clearTimeout(filterSaveTimer);
  state.lib.prefs.filters = filters();                      // remember the filters of the mode being left
  state.store.mode = m;
  state.lib = state.store[m];
  state.query = ''; $('search').value = ''; state.items = [];
  syncModeUI(); buildTypeOptions(); restoreFilters();
  $('savedSort').value = state.lib.prefs.savedSort || 'recent';
  saveLib();
  setView(state.view);
  toast(m === 'anime' ? 'Anime' : 'Movies & TV');
}

function needKey() {
  $('keyMsg').textContent = 'Add your TMDB API key to get started.';
  // Settings itself loads TMDB data (providers), so without this guard a missing key makes
  // needKey → setView(settings) → loadProviders → needKey loop forever.
  if (state.view === 'settings') return;
  setView('settings');
}

/* ---------- toast ---------- */
let toastTimer;
function toast(msg) {
  // While the native video surface is up, a normal toast at the bottom of the window can be
  // hidden behind it. Show player messages in the player's own status line instead.
  if (typeof Player !== 'undefined' && Player.isOpen()) { Player.notice(msg); return; }
  const t = $('toast');
  t.textContent = msg;
  try { if (!t.matches(':popover-open')) t.showPopover(); } catch { /* popover unsupported */ }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { try { t.hidePopover(); } catch { /* already hidden */ } }, 2000);
}

/* ---------- detail modal ---------- */
function closeModal() {
  const m = $('modal');
  if (!m.open || m.classList.contains('closing')) return;
  m.classList.add('closing');
  document.body.classList.remove('modal-open');
  setTimeout(() => { m.classList.remove('closing'); m.close(); }, 160);
}

function setBtn(btn, iconName, label, on) {
  btn.replaceChildren(icon(iconName), label);
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-pressed', String(on));
}

function linkBtn(label, url) {
  const b = el('button', { className: 'link', type: 'button' });
  b.append(label, icon('ext'));
  b.addEventListener('click', () => window.api.openExternal(url));
  return b;
}

// A row of 10 stars. Clicking the current value clears it.
function starRow(cur, onPick, cls = '') {
  const stars = el('div', { className: `stars ${cls}`.trim() });
  stars.setAttribute('role', 'radiogroup');
  stars.setAttribute('aria-label', 'Rating out of 10');
  for (let i = 1; i <= 10; i++) {
    const b = el('button', { className: i <= cur ? 'rs on' : 'rs', type: 'button', title: `${i}/10` }, icon('star'));
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(i === cur));
    b.setAttribute('aria-label', `${i} out of 10`);
    b.addEventListener('mouseenter', () => {
      stars.classList.add('hovering');
      [...stars.children].forEach((x, j) => x.classList.toggle('hov', j < i));
    });
    b.addEventListener('click', () => onPick(i === cur ? 0 : i));
    stars.append(b);
  }
  stars.addEventListener('mouseleave', () => {
    stars.classList.remove('hovering');
    [...stars.children].forEach((x) => x.classList.remove('hov'));
  });
  return stars;
}

/* ---------- trailer ---------- */
function openTrailer(videoKey, title) {
  const dlg = $('trailer');
  $('trailerTitle').textContent = `${title} · Trailer`;
  const f = el('iframe', { src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoKey)}?autoplay=1&rel=0`, title: `${title} trailer` });
  f.setAttribute('allow', 'autoplay; encrypted-media; fullscreen; picture-in-picture');
  f.setAttribute('allowfullscreen', '');
  f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  $('trailerFrame').replaceChildren(f);
  $('trailerExt').onclick = () => window.api.openExternal(`https://www.youtube.com/watch?v=${encodeURIComponent(videoKey)}`);
  if (!dlg.open) dlg.showModal();
}
function closeTrailer() {
  const dlg = $('trailer');
  $('trailerFrame').replaceChildren();                      // removing the iframe stops playback
  if (dlg.open) dlg.close();
}

async function openDetail(item) {
  const modal = $('modal');
  state.openItem = item;
  delete state.lib.fresh[key(item)];                        // seen the "new season" flag
  addRecent(item);
  modal.classList.remove('closing');
  const scroller = $('modalScroll');
  scroller.scrollTop = 0;
  scroller.replaceChildren(el('div', { className: 'loading', textContent: 'Loading…' }));
  if (!modal.open) modal.showModal();
  document.body.classList.add('modal-open');
  try {
    const d = await tmdb(`/${item.kind}/${item.id}`, {
      language: 'en-US', include_video_language: 'en,null',
      append_to_response: 'external_ids,credits,videos,recommendations,watch/providers',
    });
    const imdbId = d.imdb_id || (d.external_ids && d.external_ids.imdb_id) || '';
    const title = d.title || d.name || item.title;
    const date = d.release_date || d.first_air_date || '';
    const runtime = d.runtime ? `${Math.floor(d.runtime / 60)}h ${d.runtime % 60}m`
      : d.number_of_seasons ? `${d.number_of_seasons} season${d.number_of_seasons > 1 ? 's' : ''}` : '';
    const langName = (LANGS.find((l) => l[0] === d.original_language) || [, d.original_language])[1];
    const entry = { ...slim(item), title, poster: d.poster_path || item.poster, date: item.date || date,
      genres: (d.genres || []).map((g) => g.name), lang: d.original_language || '' };

    const hero = el('div', { className: 'hero' });
    if (d.backdrop_path) hero.style.backgroundImage = `url(${IMG}w1280${d.backdrop_path})`;
    const close = el('button', { className: 'close', title: 'Close', type: 'button' }, icon('close'));
    close.addEventListener('click', closeModal);
    hero.append(close);

    const meta = el('div', { className: 'meta' });
    const rating = el('span');
    rating.append(el('span', { className: 'star', textContent: '★ ' }), `${(d.vote_average || 0).toFixed(1)} (${d.vote_count || 0})`);
    meta.append(rating);
    for (const t of [date.slice(0, 4), runtime, item.kind === 'tv' ? 'TV series' : 'Movie', langName,
      (d.genres || []).map((g) => g.name).join(', ')]) if (t) meta.append(el('span', { textContent: t }));

    // ----- library state -----
    const k = key(item);
    const has = (bucket) => !!state.lib[bucket][k];
    const put = (bucket, on) => {
      const b = state.lib[bucket];
      delete b[k];                                          // re-adding moves it to the newest position
      if (on) b[k] = { ...entry };
    };
    let justDone = false, justSeason = 0;                   // nudge for a rating right after finishing

    // ----- seasons / episodes (TV). Specials (season 0) are ignored; unaired seasons can't be marked -----
    const today = new Date().toISOString().slice(0, 10);
    const seasons = item.kind === 'tv' ? (d.seasons || []).filter((s) => s.season_number > 0) : [];
    const airedNums = seasons.filter((s) => s.air_date && s.air_date <= today).map((s) => s.season_number);
    const seasonInfo = (n) => seasons.find((s) => s.season_number === n);
    const doneSet = () => new Set((state.lib.seasons[k] || {}).done || []);
    const epsOf = (n) => new Set((state.lib.episodes[k] || {})[n] || []);
    const writeEps = (n, set) => {
      for (const e of set) delete state.lib.progress[`${k}:${n}:${e}`];
      const o = state.lib.episodes[k] || {};
      if (set.size) o[n] = [...set].sort((a, b) => a - b); else delete o[n];
      if (Object.keys(o).length) state.lib.episodes[k] = o; else delete state.lib.episodes[k];
    };
    const writeSeasons = (set) => {
      if (set.size || state.lib.episodes[k]) state.lib.seasons[k] = { total: airedNums.length, aired: airedNums, done: [...set].sort((a, b) => a - b) };
      else delete state.lib.seasons[k];
    };
    const resetProgress = () => {
      delete state.lib.episodes[k]; writeSeasons(new Set());
      for (const pk of Object.keys(state.lib.progress)) if (pk === k || pk.startsWith(`${k}:`)) delete state.lib.progress[pk];
    };
    const cache = {}, pending = new Set();                  // season number -> episode list from TMDB
    const epNums = (n) => (cache[n] && cache[n].length ? cache[n].map((e) => e.episode_number)
      : Array.from({ length: (seasonInfo(n) || {}).episode_count || 0 }, (_, i) => i + 1));
    const airedEpNums = (n) => (cache[n] && cache[n].length
      ? cache[n].filter((e) => e.air_date && e.air_date <= today).map((e) => e.episode_number) : epNums(n));
    const seasonRating = (n) => (state.lib.seasonRatings[k] || {})[n] || 0;
    let sel = airedNums.find((n) => !doneSet().has(n)) ?? airedNums[airedNums.length - 1] ?? (seasons[0] && seasons[0].season_number);

    // A show marked watched from a poster has no season record yet; fill it in so seasons show as watched
    if (airedNums.length && has('watched') && !state.lib.seasons[k]) { writeSeasons(new Set(airedNums)); saveLib(); }

    const watchBtn = el('button', { className: 'btn primary', type: 'button' });
    const stopBtn = el('button', { className: 'btn secondary iconbtn', type: 'button', title: 'Remove from Watching' }, icon('close'));
    stopBtn.setAttribute('aria-label', 'Remove from Watching');
    const listBtn = el('button', { className: 'btn secondary', type: 'button' });
    const doneBtn = el('button', { className: 'btn secondary', type: 'button' });
    const rateBox = el('div', { className: 'rate' });
    const seasonBox = el('div', { className: 'seasons' });
    seasonBox.hidden = seasons.length < 2;

    const sync = () => {
      const nu = item.kind === 'tv' && has('watching') ? continueTarget(item) : null;
      setBtn(watchBtn, 'play', nu ? `Continue S${nu.s}·E${nu.e}` : 'Watch now', false);
      stopBtn.hidden = !has('watching');
      setBtn(listBtn, has('watchlist') ? 'check' : 'plus', 'My list', has('watchlist'));
      setBtn(doneBtn, has('watched') ? 'check' : 'eye', has('watched') ? 'Watched' : 'Mark watched', has('watched'));
      renderRate();
      renderSeasons();
    };
    const commit = () => { saveLib(); sync(); refreshLibView(); };

    // ----- whole-title rating (only for titles in Watched) -----
    function setRating(v) {
      if (v) state.lib.ratings[k] = v; else delete state.lib.ratings[k];
      justDone = false;
      saveLib(); renderRate(); refreshLibView();
      toast(v ? `Rated ${v}/10` : 'Rating cleared');
    }
    function renderRate() {
      rateBox.hidden = !has('watched');
      if (rateBox.hidden) return;
      const cur = state.lib.ratings[k] || 0;
      rateBox.replaceChildren(
        el('span', { className: 'rate-label', textContent: cur ? `Your rating: ${cur}/10` : 'How was it? Rate it' }),
        starRow(cur, setRating));
      if (justDone && !cur) { rateBox.classList.remove('prompt'); void rateBox.offsetWidth; rateBox.classList.add('prompt'); }
    }

    // ----- season / episode actions: they move the show between Watching and Watched -----
    function afterSeasons(msg) {
      const set = doneSet();
      const complete = airedNums.length > 0 && airedNums.every((n) => set.has(n));
      const started = set.size > 0 || !!state.lib.episodes[k];
      if (complete) {
        if (!has('watched')) { put('watched', true); justDone = true; toast('All seasons watched. Marked as watched'); }
        else toast(msg);
        if (has('watching')) put('watching', false);
      } else if (started) {
        if (has('watched')) put('watched', false);
        if (!has('watching')) put('watching', true);
        toast(msg);
      } else {
        if (has('watched')) put('watched', false);
        toast(msg);
      }
      commit();
    }
    function toggleSeason(n) {
      const set = doneSet(), on = !set.has(n);
      if (on) { set.add(n); writeEps(n, new Set(airedEpNums(n))); justSeason = n; }
      else { set.delete(n); writeEps(n, new Set()); }
      writeSeasons(set);
      afterSeasons(on ? `Season ${n} watched` : `Season ${n} unmarked`);
    }
    function markUpTo(n) {
      const set = doneSet();
      for (const x of airedNums.filter((y) => y <= n)) { set.add(x); writeEps(x, new Set(airedEpNums(x))); }
      justSeason = n;
      writeSeasons(set);
      afterSeasons(`Seasons 1–${n} watched`);
    }
    function toggleEp(n, ep) {
      const set = epsOf(n), on = !set.has(ep);
      if (on) set.add(ep); else set.delete(ep);
      writeEps(n, set);
      const aired = airedEpNums(n), ds = doneSet();
      if (aired.length > 0 && aired.every((x) => set.has(x))) { ds.add(n); justSeason = n; } else ds.delete(n);
      writeSeasons(ds);
      afterSeasons(on ? `S${n}E${ep} watched` : `S${n}E${ep} unmarked`);
    }
    function setSeasonRating(n, v) {
      const o = state.lib.seasonRatings[k] || {};
      if (v) o[n] = v; else delete o[n];
      if (Object.keys(o).length) state.lib.seasonRatings[k] = o; else delete state.lib.seasonRatings[k];
      justSeason = 0;
      saveLib(); renderSeasons(); refreshLibView();
      toast(v ? `Season ${n} rated ${v}/10` : `Season ${n} rating cleared`);
    }
    async function loadEps(n) {
      if (cache[n] || pending.has(n)) return;
      pending.add(n);
      try { cache[n] = (await tmdb(`/tv/${item.id}/season/${n}`, { language: 'en-US' })).episodes || []; } catch { cache[n] = []; }
      pending.delete(n);
      if (sel === n) renderSeasons();
    }
    function renderSeasons() {
      if (seasonBox.hidden) return;
      const set = doneSet();
      const prevTop = (seasonBox.querySelector('.eps') || {}).scrollTop || 0;
      const head = el('div', { className: 'seasons-head' }, el('h3', { textContent: 'Seasons' }),
        el('span', { className: 'hint', textContent: `${airedNums.filter((n) => set.has(n)).length} of ${airedNums.length} watched` }));

      const chips = el('div', { className: 'chips' });
      for (const s of seasons) {
        const n = s.season_number;
        const cls = ['chip', n === sel ? 'sel' : '', set.has(n) ? 'done' : '', airedNums.includes(n) ? '' : 'soon'].filter(Boolean).join(' ');
        const c = el('button', { type: 'button', className: cls, title: s.name || `Season ${n}` });
        if (set.has(n)) c.append(icon('check'));
        c.append(`S${n}`);
        c.addEventListener('click', () => { sel = n; renderSeasons(); });
        chips.append(c);
      }

      const s = seasonInfo(sel) || seasons[0];
      const n = s.season_number, aired = airedNums.includes(n), isDone = set.has(n);
      const info = [s.air_date ? s.air_date.slice(0, 4) : 'TBA',
        s.episode_count ? `${s.episode_count} episode${s.episode_count > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
      const toggle = el('button', { className: isDone ? 'btn secondary sm on' : 'btn secondary sm', type: 'button', disabled: !aired });
      toggle.append(icon(isDone ? 'check' : 'eye'), !aired ? 'Not aired yet' : isDone ? 'Season watched' : 'Mark season watched');
      toggle.addEventListener('click', () => toggleSeason(n));
      const actions = el('div', { className: 'season-actions' }, toggle);
      if (aired && n > 1 && airedNums.filter((x) => x <= n).some((x) => !set.has(x))) {
        const up = el('button', { className: 'link', type: 'button', textContent: `Mark S1–S${n} watched` });
        up.addEventListener('click', () => markUpTo(n));
        actions.append(up);
      }
      const infoBox = el('div', { className: 'season-info' },
        el('strong', { textContent: s.name || `Season ${n}` }), el('span', { className: 'hint', textContent: info }));
      if (s.overview) infoBox.append(el('p', { textContent: s.overview }));
      infoBox.append(actions);
      if (isDone) {
        const sr = seasonRating(n);
        const row = el('div', { className: 'rate sm' },
          el('span', { className: 'rate-label', textContent: sr ? `Season ${n}: ${sr}/10` : `Rate season ${n}` }),
          starRow(sr, (v) => setSeasonRating(n, v), 'small'));
        if (justSeason === n && !sr) row.classList.add('prompt');
        infoBox.append(row);
      }
      const pane = el('div', { className: 'season-pane' });
      if (s.poster_path) pane.append(el('img', { src: `${IMG}w185${s.poster_path}`, alt: '', loading: 'lazy' }));
      pane.append(infoBox);

      const parts = [head, chips, pane];
      const list = cache[n];
      if (!list) loadEps(n);
      else if (list.length) {
        if (isDone && epsOf(n).size === 0) { writeEps(n, new Set(airedEpNums(n))); saveLib(); }   // season marked before episodes existed
        const watched = epsOf(n);
        const box = el('div', { className: 'eps' });
        for (const ep of list) {
          const epAired = !!ep.air_date && ep.air_date <= today, w = watched.has(ep.episode_number);
          const row = el('button', { type: 'button', className: ['ep', w ? 'done' : '', epAired ? '' : 'soon'].filter(Boolean).join(' '), disabled: !epAired });
          row.append(icon(w ? 'check' : 'eye'), el('span', { className: 'ep-n', textContent: `E${ep.episode_number}` }),
            el('span', { className: 'ep-t', textContent: ep.name || '' }), el('span', { className: 'ep-d', textContent: ep.air_date || 'TBA' }));
          row.addEventListener('click', () => toggleEp(n, ep.episode_number));
          box.append(row);
        }
        parts.push(box);
      }
      seasonBox.replaceChildren(...parts);
      const nb = seasonBox.querySelector('.eps');
      if (nb) nb.scrollTop = prevTop;
    }

    // ----- streams from your addons, played in mpv -----
    const streamsBox = el('div', { className: 'streams' });
    streamsBox.hidden = true;
    let selS = 1, selE = 1, streamState = null, streamToken = 0;
    let addonFilter = null;                                 // click a provider chip to narrow the list
    let othersOpen = false;                                 // "Show other streams"
    const openGroups = new Set();                           // addon sections expanded inside it
    const absOf = (sn, ep) => seasons.filter((x) => x.season_number < sn).reduce((a, x) => a + (x.episode_count || 0), 0) + ep;
    const progKey = () => (item.kind === 'tv' ? `${k}:${selS}:${selE}` : k);
    const ensureEps = async (n) => { if (!cache[n] && !pending.has(n)) await loadEps(n); };
    const epChoices = (n) => { const a = airedEpNums(n); return a.length ? a : epNums(n); };

    function streamPicker() {
      const wrap = el('div', { className: 'stream-pick' });
      const sSel = el('select', { className: 'mini-select', title: 'Season' });
      for (const sn of seasons) sSel.append(el('option', { value: String(sn.season_number), textContent: `Season ${sn.season_number}` }));
      sSel.value = String(selS);
      const eSel = el('select', { className: 'mini-select', title: 'Episode' });
      const choices = epChoices(selS);
      for (const n of choices) eSel.append(el('option', { value: String(n), textContent: `Episode ${n}` }));
      if (choices.length && !choices.includes(selE)) selE = choices[0];
      eSel.value = String(selE);
      sSel.addEventListener('change', async () => { selS = Number(sSel.value); await ensureEps(selS); selE = epChoices(selS)[0] || 1; loadStreams(); });
      eSel.addEventListener('change', () => { selE = Number(eSel.value); loadStreams(); });
      wrap.append(sSel, eSel);
      return wrap;
    }

    function overrideBox() {
      const cur = state.lib.overrides[k] || {};
      const d = el('details', { className: 'override' }, el('summary', { textContent: 'Wrong or missing match?' }));
      const kitsu = el('input', { type: 'number', min: 1, placeholder: 'Kitsu id', value: cur.kitsu || '' });
      const off = el('input', { type: 'number', placeholder: 'Episode offset', value: cur.offset || '' });
      const save = el('button', { className: 'btn secondary sm', type: 'button', textContent: 'Use this' });
      const clear = el('button', { className: 'btn ghost sm', type: 'button', textContent: 'Clear' });
      save.addEventListener('click', () => {
        const kid = Number(kitsu.value);
        if (!Number.isInteger(kid) || kid < 1) { toast('Enter a Kitsu id'); return; }
        state.lib.overrides[k] = { kitsu: kid, offset: Number(off.value) || 0 };
        saveLib(); loadStreams();
      });
      clear.addEventListener('click', () => { delete state.lib.overrides[k]; saveLib(); loadStreams(); });
      d.append(el('p', { className: 'hint', textContent: 'The Kitsu id is the number in the show’s kitsu.app address. The offset is added to the episode number (12 if this season continues from episode 13). It applies to every episode of this show.' }),
        el('div', { className: 'override-row' }, kitsu, off, save, clear));
      if (cur.kitsu) d.open = true;
      return d;
    }

    function streamRow(st) {
      const text = el('div', { className: 'stream-text' }, el('strong', { textContent: st.name || 'Stream' }));
      if (st.title) text.append(el('span', { textContent: st.title }));
      const btn = el('button', { className: 'btn secondary sm', type: 'button' }, icon('play'), 'Play');
      btn.addEventListener('click', () => playStream(st));
      return el('div', { className: 'stream', tabIndex: 0, title: [st.name, st.title].filter(Boolean).join('\n') }, text, btn);
    }

    // One small chip per addon: how many playable streams it returned, or why it returned none.
    // Chips with playable streams are buttons: click one to show only that provider, click again
    // (or the active chip) to go back to every provider.
    function addonStatus(groups, pending) {
      const row = el('div', { className: 'addon-status' });
      for (const g of groups) {
        const n = g.streams.filter((x) => x.url).length, t = g.streams.length - n;
        const txt = g.error ? `${g.addon}: ${g.error}` : n ? `${g.addon} · ${n}` : t ? `${g.addon} · ${t} torrent-only` : `${g.addon} · no streams`;
        if (n > 0) {
          const active = addonFilter === g.addon;
          const b = el('button', {
            className: `as clickable${active ? ' active' : ''}`,
            type: 'button',
            textContent: txt,
            title: active ? 'Show every provider' : `Show only ${g.addon} streams`,
          });
          b.setAttribute('aria-pressed', String(active));
          b.addEventListener('click', () => { addonFilter = active ? null : g.addon; renderStreams(); });
          row.append(b);
        } else {
          row.append(el('span', { className: g.error ? 'as err' : 'as', textContent: txt, title: txt }));
        }
      }
      if (pending > 0) row.append(el('span', { className: 'as wait', textContent: `waiting for ${pending} more…` }));
      return row;
    }

    // The first playable stream on its own, with the rest behind "Show other streams", one collapsible section per addon.
    function streamList(rawGroups) {
      const groups = sortGroups(rawGroups);
      const direct = groups.filter((g) => g.streams.some((x) => x.url) && (!addonFilter || g.addon === addonFilter));
      const first = direct[0] && direct[0].streams.find((x) => x.url);
      if (!first) return [];
      const out = [el('div', { className: 'stream-group', textContent: `${direct[0].addon} · top result` }), streamRow(first)];
      const count = direct.reduce((n, g) => n + g.streams.filter((x) => x.url).length, 0) - 1;
      if (count > 0) {
        const t = el('button', { className: 'link more-streams', type: 'button', textContent: othersOpen ? 'Hide other streams' : `Show other streams (${count})` });
        t.addEventListener('click', () => { othersOpen = !othersOpen; renderStreams(); });
        out.push(t);
      }
      if (othersOpen) {
        for (const g of direct) {
          const list = g.streams.filter((x) => x.url && x !== first);
          if (!list.length) continue;
          const open = direct.length === 1 || openGroups.has(g.addon);
          const h = el('button', { className: 'group-toggle', type: 'button', textContent: `${open ? '▾' : '▸'} ${g.addon} (${list.length})` });
          h.addEventListener('click', () => { if (openGroups.has(g.addon)) openGroups.delete(g.addon); else openGroups.add(g.addon); renderStreams(); });
          out.push(h);
          if (open) for (const st of list) out.push(streamRow(st));
        }
      }
      return out;
    }

    function resultParts(res) {
      const out = [];
      if (!res.addons) {
        const b = el('button', { className: 'link', type: 'button', textContent: 'Open Settings → Addons' });
        b.addEventListener('click', () => { closeModal(); setView('settings'); });
        out.push(el('p', { className: 'hint', textContent: `No addon is set up to answer for ${inAnime() ? 'Anime' : 'Movies & TV'} titles yet.` }), b);
        return out;
      }
      if (res.mapError) out.push(el('p', { className: 'hint err', textContent: `Anime ID map unavailable (${res.mapError}). Using the IMDb id instead.` }));
      const direct = res.groups.filter((g) => g.streams.some((x) => x.url));
      out.push(addonStatus(res.groups, 0));
      if (!res.used || !direct.length) {
        const torrents = res.groups.reduce((n, g) => n + g.streams.filter((x) => !x.url).length, 0);
        out.push(el('p', { className: 'hint', textContent: torrents ? `Only torrent streams were found (${torrents}). Streamdex has no torrent engine, so use Open in Stremio for those.` : 'No streams found.' }));
        if (res.tried.length) out.push(el('p', { className: 'hint', textContent: `Tried ${res.tried.map((t) => t.id).join(', ')}` }));
        if (inAnime()) out.push(overrideBox());
        return out;
      }
      if (inAnime()) out.push(el('p', { className: 'hint', textContent: `Matched ${res.used.id} (${res.used.label})` }));
      const filtered = direct.filter((g) => !addonFilter || g.addon === addonFilter);
      if (addonFilter && !filtered.length) out.push(el('p', { className: 'hint', textContent: `No playable streams from ${addonFilter}.` }));
      else out.push(...streamList(res.groups));
      if (inAnime()) out.push(overrideBox());
      return out;
    }

    function renderStreams() {
      const head = el('div', { className: 'streams-head' }, el('h3', { textContent: 'Streams' }));
      const sortSel = el('select', { className: 'mini-select', title: 'Sort streams' });
      for (const [v, t] of [['addon', 'Addon order'], ['res', 'Resolution'], ['rate', 'Bitrate'], ['size', 'File size']]) sortSel.append(el('option', { value: v, textContent: t }));
      sortSel.value = streamSort;
      sortSel.addEventListener('change', () => { streamSort = sortSel.value; renderStreams(); });
      head.append(sortSel);
      if (item.kind === 'tv' && seasons.length) head.append(streamPicker());
      const parts = [head];
      const p = state.lib.progress[progKey()];
      if (p && p.pos > 30 && p.dur && p.pos / p.dur < 0.9) parts.push(el('p', { className: 'hint', textContent: `Resumes at ${fmtTime(p.pos)} of ${fmtTime(p.dur)}` }));
      const ss = streamState || {};
      if (ss.loading) {
        const pt = ss.partial;
        if (!pt) parts.push(el('p', { className: 'hint', textContent: 'Looking up streams…' }));
        else parts.push(addonStatus(pt.groups, pt.total - pt.groups.length), ...streamList(pt.groups));
      }
      else if (ss.error) parts.push(el('p', { className: 'hint err', textContent: ss.error }));
      else if (ss.res) parts.push(...resultParts(ss.res));
      streamsBox.replaceChildren(...parts);
    }

    async function loadStreams() {
      const my = ++streamToken, rid = ++streamReq;
      streamState = { loading: true, partial: null };
      streamSinks.set(rid, (ev) => {
        if (my !== streamToken || !streamState || !streamState.loading) return;
        const pt = streamState.partial && streamState.partial.used.id === ev.used.id ? streamState.partial
          : (streamState.partial = { used: ev.used, groups: [], total: ev.total });
        pt.groups.push(ev.group);
        renderStreams();
      });
      renderStreams();
      if (item.kind === 'tv') { await ensureEps(selS); if (my !== streamToken) return; }
      try {
        const res = await window.api.getStreams({
          mode: state.store.mode, kind: item.kind, tmdbId: item.id, imdb: imdbId,
          season: item.kind === 'tv' ? selS : null, episode: item.kind === 'tv' ? selE : null,
          abs: item.kind === 'tv' ? absOf(selS, selE) : null, override: state.lib.overrides[k] || null, reqId: rid,
        });
        if (my !== streamToken) return;
        streamState = { res };
        noteAvail(k, res);
      } catch (e) { if (my !== streamToken) return; streamState = { error: cleanErr(e) }; }
      finally { streamSinks.delete(rid); }
      renderStreams();
    }

    async function openStreams() {
      addonFilter = null;
      streamsBox.hidden = false;
      if (item.kind === 'tv') {
        const n = continueTarget(item) || { s: seasons[0] ? seasons[0].season_number : 1, e: 1 };
        selS = n.s; selE = n.e;
      }
      const go = loadStreams();
      streamsBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      await go;
      streamsBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    async function playStream(st, auto) {
      const from = (((streamState && (streamState.res || streamState.partial)) || {}).groups || []).find((g) => g.streams.includes(st));
      if (!auto && from) rememberPick(state.store.mode, k, from.addon, st);
      const tv = item.kind === 'tv';
      const p = state.lib.progress[progKey()];
      const start = p && p.pos > 30 && p.dur && p.pos / p.dur < 0.9 ? p.pos : 0;
      const ctx = { mode: state.store.mode, k, pk: progKey(), kind: item.kind, id: item.id, entry,
        season: tv ? selS : null, episode: tv ? selE : null, abs: tv ? absOf(selS, selE) : null,
        airedNums: tv ? airedNums : [], airedEps: tv ? airedEpNums(selS) : [] };
      const sub = imdbId ? { mode: state.store.mode, type: tv ? 'series' : 'movie', id: tv ? `${imdbId}:${selS}:${selE}` : imdbId } : null;
      try {
        const done = !!(streamState && streamState.res);
        const groups = done ? streamState.res.groups : ((streamState && streamState.partial && streamState.partial.groups) || []);
        await startPlayback({ title: tv ? `${title} · S${selS}·E${selE}` : title, ctx, start, sub, hasNext: !!nextEp(ctx) },
          { mode: state.store.mode, kind: item.kind, tmdbId: item.id, imdb: imdbId, season: tv ? selS : null, episode: tv ? selE : null,
            abs: tv ? absOf(selS, selE) : null, override: state.lib.overrides[k] || null },
          groups, st, done);
        toast(start ? `Opening player, resuming at ${fmtTime(start)}` : 'Opening player…');
        if (!has('watching') && !has('watched')) { put('watching', true); commit(); }
      } catch (e) { toast(cleanErr(e)); }
    }

    // ----- Stremio hand-off (kept as a fallback, e.g. for torrent-only streams) -----
    async function launch() {
      if (!imdbId) { toast('No IMDb id for this title, so Stremio can’t open it'); return; }
      const n = item.kind === 'tv' ? (nextUp(k) || { s: 1, e: 1 }) : null;
      try {
        const how = await window.api.openStremio(item.kind === 'tv' ? 'series' : 'movie', imdbId, n ? `${imdbId}:${n.s}:${n.e}` : '');
        toast(how === 'web' ? 'Stremio app not found. Opened Stremio Web' : 'Opening in Stremio…');
      } catch { toast('Could not open Stremio'); }
    }
    watchBtn.addEventListener('click', async () => {
      if (watchBtn.disabled) return;
      watchBtn.disabled = true;
      watchBtn.classList.add('busy');
      if (has('watched')) { put('watched', false); resetProgress(); }   // starting again
      try {
        await openStreams();
        const groups = (streamState && streamState.res && streamState.res.groups) || [];
        const first = groups.flatMap((g) => g.streams || []).find((st) => st && st.url);
        if (shared().streamPicker !== false) {
          const pick = streamsBox.querySelector('.stream .btn');
          if (pick) { pick.focus(); pick.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
          return;
        }
        if (first) await playStream(preferred(streamState.res.groups, (state.lib.prefs.picks || {})[k]) || first, true);
        else {
          toast('No playable stream found. The stream list is open.');
          streamsBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      } catch (e) {
        toast(cleanErr(e));
      } finally {
        watchBtn.disabled = false;
        watchBtn.classList.remove('busy');
      }
    });
    stopBtn.addEventListener('click', () => { put('watching', false); toast('Removed from Watching'); commit(); });
    listBtn.addEventListener('click', () => {
      const on = !has('watchlist');
      put('watchlist', on);
      toast(on ? 'Added to My list' : 'Removed from My list');
      commit();
    });
    doneBtn.addEventListener('click', () => {
      const on = !has('watched');
      put('watched', on);
      if (on) {
        put('watching', false);                             // finished, so no longer "watching"
        if (airedNums.length) writeSeasons(new Set(airedNums));
        justDone = true;
      } else resetProgress();
      toast(on ? 'Marked as watched' : 'Removed from Watched');
      commit();
    });
    sync();

    // ----- trailer -----
    const vids = ((d.videos || {}).results || []).filter((v) => v.site === 'YouTube');
    const trailer = vids.find((v) => v.type === 'Trailer' && v.official) || vids.find((v) => v.type === 'Trailer') || vids.find((v) => v.type === 'Teaser');
    const trailerBtn = el('button', { className: 'btn secondary sm', type: 'button' });
    trailerBtn.append(icon('trailer'), 'Trailer');
    if (trailer) trailerBtn.addEventListener('click', () => openTrailer(trailer.key, title));

    // ----- where to watch -----
    const code = region();
    const prov = ((d['watch/providers'] || {}).results || {})[code];
    const mineIds = new Set(shared().providers || []);
    const where = el('div', { className: 'where' }, el('div', { className: 'where-head', textContent: `Where to watch · ${regionName(code)}` }));
    const addRow = (label, list) => {
      if (!list || !list.length) return;
      const row = el('div', { className: 'provrow' }, el('span', { className: 'provlabel', textContent: label }));
      for (const p of list) {
        const img = el('img', { src: `${IMG}w92${p.logo_path}`, alt: p.provider_name, title: p.provider_name });
        if (mineIds.has(p.provider_id)) img.classList.add('mine');
        row.append(img);
      }
      where.append(row);
    };
    if (prov) { addRow('Stream', prov.flatrate); addRow('Free', prov.free); addRow('Rent', prov.rent); addRow('Buy', prov.buy); }
    if (where.children.length === 1) where.append(el('span', { className: 'hint', textContent: `Not available to stream in ${regionName(code)}.` }));
    where.append(el('span', { className: 'hint jw', textContent: 'Streaming data by JustWatch' }));

    const links = el('div', { className: 'links' });
    if (imdbId) links.append(linkBtn('IMDb', `https://www.imdb.com/title/${imdbId}/`));
    links.append(linkBtn('TMDB', `https://www.themoviedb.org/${item.kind}/${item.id}`));
    const stremioLink = el('button', { className: 'link', type: 'button' }, 'Open in Stremio', icon('ext'));
    stremioLink.addEventListener('click', launch);
    links.append(stremioLink);

    const actionsRow = el('div', { className: 'actions' }, watchBtn, stopBtn, listBtn, doneBtn);
    if (trailer) actionsRow.append(trailerBtn);
    for (const [label, target] of [['Where to watch', () => where], ['More like this', () => body.querySelector('.similar.recs')]]) {
      const b = el('button', { className: 'btn ghost sm', type: 'button', textContent: label });
      b.addEventListener('click', () => { const t = target(); if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
      actionsRow.append(b);
    }
    const order = el('button', { className: 'btn ghost sm', type: 'button', textContent: 'Watch order' });
    order.addEventListener('click', () => Extras.watchOrder(entry));
    actionsRow.append(order);
    if (item.kind === 'tv') {
      const rc = el('button', { className: 'btn ghost sm', type: 'button', textContent: 'Recap' });
      rc.addEventListener('click', () => { const t = continueTarget(item); if (t) Extras.recap(entry, t.s, t.e); else toast('You are up to date with this show.'); });
      actionsRow.append(rc);
    }
    actionsRow.append(links);

    const body = el('div', { className: 'body' },
      el('h2', { textContent: title }), meta,
      el('p', { textContent: d.overview || 'No synopsis available.' }),
      actionsRow, streamsBox, where, rateBox, seasonBox);

    // ----- cast and studios: click one to see what else they are in -----
    const castList = ((d.credits && d.credits.cast) || []).filter((c) => c.name).slice(0, 16);
    if (castList.length) {
      const row = el('div', { className: 'row' });
      for (const c of castList) {
        const b = el('button', { className: 'mini person', type: 'button', title: `${c.name}${c.character ? ` as ${c.character}` : ''}` },
          c.profile_path ? el('img', { src: `${IMG}w185${c.profile_path}`, alt: '', loading: 'lazy' }) : el('span', { className: 'noimg', textContent: initials(c.name) }),
          el('span', { textContent: c.name }), ...(c.character ? [el('span', { className: 'role', textContent: c.character })] : []));
        b.addEventListener('click', () => openSource({ type: 'person', id: c.id, name: c.name, img: c.profile_path || null }));
        row.append(b);
      }
      body.append(el('div', { className: 'similar' }, el('h3', { textContent: 'Cast' }), row));
    }
    const studios = (d.production_companies || []).filter((c) => c.name).slice(0, 6);
    if (studios.length) {
      const line = el('div', { className: 'studios' }, el('span', { className: 'hint', textContent: 'Studios' }));
      for (const c of studios) {
        const b = el('button', { className: 'chip', type: 'button', textContent: c.name, title: `More from ${c.name}` });
        b.addEventListener('click', () => openSource({ type: 'company', id: c.id, name: c.name, img: c.logo_path || null }));
        line.append(b);
      }
      body.append(line);
    }

    // ----- more like this -----
    const recs = ((d.recommendations || {}).results || []).filter((x) => x.poster_path && isAnimeRaw(x) === inAnime()).slice(0, 12);
    if (recs.length) {
      const row = el('div', { className: 'row' });
      for (const r of recs) {
        const b = el('button', { className: 'mini', type: 'button', title: r.title || r.name }, el('img', { src: `${IMG}w185${r.poster_path}`, alt: '', loading: 'lazy' }),
          el('span', { textContent: r.title || r.name }));
        b.addEventListener('click', () => openDetail(normalize(r, item.kind)));
        row.append(b);
      }
      body.append(el('div', { className: 'similar recs' }, el('h3', { textContent: 'More like this' }), row));
    }

    scroller.replaceChildren(el('div', { className: 'detail' }, hero, body));
  } catch (e) {
    closeModal();
    setStatus(e.message, true);
  }
}

/* ---------- playback (mpv) ---------- */
function markPlayed(c) {
  const L = state.store[c.mode], k = c.k;
  if (c.kind === 'movie') { delete L.watching[k]; delete L.watched[k]; L.watched[k] = c.entry; return 'Marked as watched'; }
  const eps = new Set((L.episodes[k] || {})[c.season] || []);
  eps.add(c.episode);
  L.episodes[k] = { ...(L.episodes[k] || {}), [c.season]: [...eps].sort((a, b) => a - b) };
  const prev = L.seasons[k];
  const nums = (prev && prev.aired) || c.airedNums || [];
  const ds = new Set((prev && prev.done) || []);
  if ((c.airedEps || []).length && c.airedEps.every((x) => eps.has(x))) ds.add(c.season);
  L.seasons[k] = { total: nums.length, aired: nums, done: [...ds].sort((a, b) => a - b) };
  if ((c.airedEps || []).includes(c.episode + 1)) L.seasons[k].last = { s: c.season, e: c.episode };
  delete L.watching[k]; delete L.watched[k];
  if (nums.length && nums.every((n) => ds.has(n))) L.watched[k] = c.entry; else L.watching[k] = c.entry;
  return `S${c.season}·E${c.episode} marked as watched`;
}

// Episodes already counted as watched because the player moved on to the next one at the credits.
const counted = new Set();
const overSince = new Map();
const MIN_WATCH_SECS = 150;   // shorter clips are usually a source's "unavailable / still downloading" video
const reachedEnd = (ev, at = 0.9) => ev.dur >= MIN_WATCH_SECS && (ev.eof || ev.pos / ev.dur >= at);
let nextBusy = false;

// The player asked for the next episode (button, N key, or auto-next at the credits).
async function handleNext(ev) {
  const c = ev.ctx;
  if (nextBusy) return;
  const n = nextEp(c);
  if (!n) { toast('That was the last aired episode.'); return; }
  nextBusy = true;
  try {
    const L = state.store[c.mode];
    // Reaching the credits (or pressing next late in the episode) counts as watched.
    if (!counted.has(c.pk) && ev.dur >= MIN_WATCH_SECS && (ev.auto || ev.pos / ev.dur >= 0.8)) {
      delete L.progress[c.pk];
      counted.add(c.pk);
      markPlayed(c); saveLib(); refreshLibView();
    }
    await quickPlay(c.entry, n, null, { mode: c.mode, next: true });
  } finally { nextBusy = false; }
}

let progressSaveTimer;
/* ---------- playback: choosing another stream from inside the player ---------- */
// The player's "Other streams" button lists every playable stream found for what is playing; picking one swaps it into
// the same mpv window at the current position (same mechanism as next episode).
let nowPlaying = null, playSeq = 0;
const flatStreams = (groups) => (groups || []).flatMap((g) => g.streams.filter((x) => x.url).map((st) => ({ addon: g.addon, st })));
const plain = (s, n) => String(s || '').replace(/[\u{1F000}-\u{1FFFF}\u{2190}-\u{2BFF}\u{FE0F}\u{200D}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, n);

// The stream a person picks for a show is remembered; later episodes prefer the closest match.
const streamSig = (addon, st) => ({ addon, group: st.bingeGroup || '', name: st.name || '', line: String(st.title || '').split('\n')[0] });
function rememberPick(mode, k, addon, st) {
  const P = state.store[mode].prefs;
  P.picks = { ...(P.picks || {}), [k]: streamSig(addon, st) };
  saveLib();
}
function preferred(groups, pref) {
  const all = flatStreams(groups);
  if (!pref) return all[0] && all[0].st;
  const score = ({ addon, st }) => { const x = streamSig(addon, st); return (pref.group && x.group === pref.group ? 8 : 0) + (x.line === pref.line ? 4 : 0) + (x.name === pref.name ? 2 : 0) + (x.addon === pref.addon ? 1 : 0); };
  const best = [...all].sort((a, b) => score(b) - score(a))[0];
  return best && best.st;
}

function pushAlts() {
  const np = nowPlaying;
  if (!np) return;
  let list = np.flat.slice(0, 50), cur = np.cur;
  if (cur >= 50 && np.flat[cur]) { list.push(np.flat[cur]); cur = list.length - 1; }
  const items = list.map(({ addon, st }) => ({
    label: plain(`${addon} · ${st.name || 'Stream'}`, 70),
    sub: plain(String(st.title || '').split('\n').map((l) => plain(l, 60)).filter(Boolean).slice(0, 3).join(' · '), 100),
  }));
  window.api.playerStreams({ current: cur + 1, items }).catch(() => {});
}

// Starts mpv. groups = what is known so far; when that isn't everything (complete = false) the rest is fetched in the
// background so the player's menu fills up once slow addons answer.
async function startPlayback(req, q, groups, stream, complete) {
  const flat = flatStreams(groups);
  const idx = flat.findIndex((x) => x.st === stream);
  nowPlaying = { req, q, flat, cur: idx >= 0 ? idx : 0, seq: ++playSeq };
  if (idx < 0) nowPlaying.flat.unshift({ addon: 'Current', st: stream });
  const seq = nowPlaying.seq;
  if (typeof Extras !== 'undefined' && !(typeof Player !== 'undefined' && Player.isOpen())) await Extras.beforePlay(req.ctx);
  // The player view owns the video rectangle, so it must be visible before mpv is attached to it.
  if (typeof Player !== 'undefined') Player.open(req);
  await new Promise((resolve) => {
    let done = false;
    const go = () => { if (!done) { done = true; resolve(); } };
    requestAnimationFrame(() => requestAnimationFrame(go));
    setTimeout(go, 150);
  });
  const rect = typeof Player !== 'undefined' ? Player.rect() : null;
  try {
    await window.api.play({ ...req, stream, rect });
  } catch (e) {
    if (typeof Player !== 'undefined') Player.close();
    throw e;
  }
  if (typeof Player !== 'undefined') Player.update(req);
  pushAlts();
  if (!complete) loadAllAlts(seq);
}
async function loadAllAlts(seq) {
  try {
    const res = await window.api.getStreams({ ...nowPlaying.q, firstUrl: false });
    if (!nowPlaying || nowPlaying.seq !== seq) return;
    const here = nowPlaying.flat[nowPlaying.cur];
    const flat = flatStreams(res.groups);
    let i = here ? flat.findIndex((x) => x.st.url === here.st.url) : -1;
    if (i < 0 && here) { flat.unshift(here); i = 0; }
    nowPlaying.flat = flat; nowPlaying.cur = Math.max(0, i);
    pushAlts();
  } catch { /* the menu just keeps what it has */ }
}
async function handlePick(ev) {
  const np = nowPlaying, c = ev.ctx;
  if (!np || np.req.ctx.pk !== c.pk) return;
  const i = Number(ev.index) - 1, pick = np.flat[i];
  if (!pick) return;
  np.cur = i;
  rememberPick(c.mode, c.k, pick.addon, pick.st);
  try {
    const rect = typeof Player !== 'undefined' && Player.isOpen() ? Player.rect() : null;
    await window.api.play({ ...np.req, stream: pick.st, start: Math.max(0, Math.floor(ev.pos || 0) - 2), rect });
    if (typeof Player !== 'undefined') Player.update(np.req);
    pushAlts();
  } catch (e) { toast(cleanErr(e)); }
}

function onPlayback(ev) {
  if (ev && ev.type === 'back') {
    if (typeof Player !== 'undefined') Player.close();
    return;
  }
  if (ev && ev.type === 'episodes') {
    if (typeof Player !== 'undefined') Player.showEpisodes();
    return;
  }
  if (ev && ev.type === 'fullscreen') return;
  const c = ev && ev.ctx;
  const L = c && state.store[c.mode];
  if (!L || !c.k || !c.pk) {
    // Even without a library context, a final/failed mpv exit must not trap the user in a
    // black player view with no local controls.
    if (ev && ev.type === 'ended' && ev.final && !ev.replaced && typeof Player !== 'undefined' && Player.isOpen()) {
      if (ev.failed) Player.failed('The player closed before the video started. Go back and choose another stream.');
      else Player.finished();
    }
    return;
  }
  if (ev.type === 'next') { handleNext(ev); return; }
  if (ev.type === 'pick') { handlePick(ev); return; }
  if (ev.type === 'started') {
    counted.delete(c.pk); overSince.delete(c.pk);
    const entry = c.entry || {};
    try { window.api.assistantPlay({ key: c.pk, title: entry.title, kind: c.kind }).catch(() => {}); } catch { /* memory is optional */ }
    if (state.assistant && c.pk) {
      const p = state.assistant.plays[c.pk] || (state.assistant.plays[c.pk] = { count: 0 });
      p.count = (Number(p.count) || 0) + 1;
      p.title = entry.title || p.title || '';
      p.kind = c.kind;
      p.at = Date.now();
    }
    if (typeof Player !== 'undefined') Player.started(ev);
    return;
  }
  if (counted.has(c.pk) && ev.dur > 0 && ev.pos / ev.dur < 0.8) counted.delete(c.pk);   // rewound to rewatch
  if (!counted.has(c.pk) && (ev.type === 'progress' || ev.type === 'ended') && ev.dur > 0 && ev.pos > 0) {
    L.progress[c.pk] = { pos: Math.floor(ev.pos), dur: Math.floor(ev.dur), t: Date.now() };
  }
  if (ev.type === 'progress') {
    if (typeof Player !== 'undefined') Player.progress(ev);
    Extras.track(c, ev);
    // Mark watched during playback, once it has stayed past 90% for 5s (so a stray scrub doesn't count).
    if (!reachedEnd(ev)) overSince.delete(c.pk);
    else if (!counted.has(c.pk)) {
      if (!overSince.has(c.pk)) overSince.set(c.pk, Date.now());
      else if (Date.now() - overSince.get(c.pk) >= 5000) {
        counted.add(c.pk); delete L.progress[c.pk];
        toast(markPlayed(c)); saveLib(); refreshLibView();
        if (typeof Player !== 'undefined') Player.refresh();
        return;
      }
    }
    clearTimeout(progressSaveTimer);
    progressSaveTimer = setTimeout(saveLib, 15000);          // not on every tick
    return;
  }
  if (ev.type !== 'ended') return;
  clearTimeout(progressSaveTimer);
  if (ev.failed) {
    const np = nowPlaying, next = np && np.req.ctx.pk === c.pk && (np.tries || 0) < 3 && np.flat[np.cur + 1];
    if (next && typeof Player !== 'undefined' && Player.isOpen()) {
      np.tries = (np.tries || 0) + 1; np.cur += 1;
      toast('That stream failed. Trying the next one…');
      window.api.play({ ...np.req, stream: next.st, rect: Player.rect() }).then(pushAlts)
        .catch(() => Player.failed('The next stream could not be started. Go back and choose another.'));
      return;
    }
    toast('The player could not play that stream. Try another one.');
    if (typeof Player !== 'undefined') {
      Player.failed('The player could not play that stream. It may have expired or the source may be offline.');
    }
    return;
  }
  let msg = '';
  if (!counted.has(c.pk) && reachedEnd(ev)) { delete L.progress[c.pk]; msg = markPlayed(c); }
  counted.delete(c.pk); overSince.delete(c.pk);
  saveLib();
  if (msg) toast(msg);
  refreshLibView();
  if (typeof Player !== 'undefined') {
    if (ev.final && !ev.replaced) {
      if (Player.isOpen()) Player.finished();
    } else {
      Player.refresh();
    }
  }
  if (!ev.replaced && $('modal').open && state.openItem && key(state.openItem) === c.k && state.store.mode === c.mode) openDetail(state.openItem);
}

/* ---------- settings ---------- */
const SCOPE_LABEL = [['both', 'Both'], ['main', 'Movies & TV'], ['anime', 'Anime']];
async function refreshAddons() {
  let list = [];
  try { list = await window.api.addonsList(); } catch { /* shown as empty */ }
  const rowFor = (a, i) => {
    const card = el('article', { className: `addon-card${a.enabled ? '' : ' off'}` });
    const avatar = el('div', { className: 'addon-avatar', 'aria-hidden': 'true' }, initials(a.name));
    const title = el('div', { className: 'addon-title' });
    title.append(el('strong', { textContent: a.name }));
    if (a.version) title.append(el('span', { className: 'addon-version', textContent: a.version }));
    title.append(el('span', { className: `addon-status ${a.streams ? 'streams' : 'no-streams'}`, textContent: a.streams ? 'Streams' : 'No streams' }));
    const desc = el('p', { className: 'addon-desc', textContent: a.description || 'Stremio addon' });
    const meta = el('div', { className: 'addon-meta' },
      el('span', { className: 'addon-host', title: a.host, textContent: a.host }),
      el('span', { className: 'addon-scope-label', textContent: `${SCOPE_LABEL.find((x) => x[0] === a.scope)?.[1] || a.scope} addon` }));
    const main = el('div', { className: 'addon-main' }, title, desc, meta);
    const scope = el('select', { className: 'addon-scope', title: 'Use this addon for' },
      ...SCOPE_LABEL.map(([value, textContent]) => el('option', { value, textContent })));
    scope.value = a.scope;
    scope.addEventListener('change', () => window.api.addonsUpdate(a.uid, { scope: scope.value }).catch((e) => toast(cleanErr(e))));
    const on = el('input', { type: 'checkbox', checked: a.enabled });
    const switchText = el('span', { textContent: a.enabled ? 'On' : 'Off' });
    on.addEventListener('change', () => {
      switchText.textContent = on.checked ? 'On' : 'Off';
      card.classList.toggle('off', !on.checked);
      window.api.addonsUpdate(a.uid, { enabled: on.checked }).catch((e) => toast(cleanErr(e)));
    });
    const toggle = el('label', { className: 'switch' }, on, switchText);
    const test = el('button', { className: 'btn ghost sm', type: 'button', textContent: 'Test' });
    const edit = el('button', { className: 'btn ghost sm', type: 'button', textContent: 'Replace link' });
    const rm = el('button', { className: 'btn ghost sm', type: 'button', textContent: 'Remove' });
    const up = el('button', { className: 'btn ghost sm addon-move', type: 'button', textContent: '↑', title: 'Higher priority', 'aria-label': 'Move up' });
    const down = el('button', { className: 'btn ghost sm addon-move', type: 'button', textContent: '↓', title: 'Lower priority', 'aria-label': 'Move down' });
    up.disabled = i <= 0;
    down.disabled = i >= list.length - 1;
    const move = (delta) => window.api.addonsMove(a.uid, delta).then(refreshAddons).catch((e) => toast(cleanErr(e)));
    up.addEventListener('click', () => move(-1));
    down.addEventListener('click', () => move(1));
    const side = el('div', { className: 'addon-side' }, scope, toggle,
      el('div', { className: 'addon-actions' }, up, down, test, edit, rm));
    const form = el('div', { className: 'addon-edit', hidden: true });
    const input = el('input', { type: 'text', placeholder: 'Paste the new manifest link (https://… or stremio://…)', autocomplete: 'off', spellcheck: 'false' });
    const save = el('button', { className: 'btn secondary sm', type: 'button', textContent: 'Save link' });
    const cancel = el('button', { className: 'btn ghost sm', type: 'button', textContent: 'Cancel' });
    const msg = el('span', { className: 'hint addon-msg' });
    form.append(input, save, cancel);
    card.append(avatar, main, side, form, msg);
    edit.addEventListener('click', () => {
      form.hidden = !form.hidden;
      msg.textContent = '';
      if (!form.hidden) input.focus();
    });
    cancel.addEventListener('click', () => { form.hidden = true; input.value = ''; msg.textContent = ''; });
    save.addEventListener('click', async () => {
      const url = input.value.trim();
      if (!url) { msg.textContent = 'Paste the manifest link first.'; return; }
      msg.textContent = 'Checking link…';
      try {
        const updated = await window.api.addonsSetUrl(a.uid, url);
        msg.textContent = `Updated ${updated.name}.`;
        input.value = '';
        refreshAddons();
      } catch (e) { msg.textContent = cleanErr(e); }
    });
    test.addEventListener('click', async () => {
      msg.textContent = 'Testing…';
      try {
        const r = await window.api.addonsTest(a.uid);
        msg.textContent = `${r.name}${r.version ? ` ${r.version}` : ''} · ${r.streams ? 'stream resource found' : 'no stream resource'} · ${r.host}`;
      } catch (e) { msg.textContent = cleanErr(e); }
    });
    rm.addEventListener('click', async () => { await window.api.addonsRemove(a.uid); refreshAddons(); });
    return card;
  };
  $('addonList').replaceChildren(...(list.length ? list.map(rowFor) : [
    el('div', { className: 'addon-empty' },
      el('strong', { textContent: 'No addons yet' }),
      el('span', { className: 'hint', textContent: 'Add the manifest link from your Stremio addon to start finding streams.' })),
  ]));
}
async function refreshMapStatus() {
  try {
    const st = await window.api.animeMapStatus();
    $('mapStatus').textContent = st.ready ? `Updated ${new Date(st.fetchedAt).toLocaleDateString()} · ${st.count.toLocaleString()} entries` : 'Not downloaded yet. It downloads the first time you look up anime streams.';
  } catch { $('mapStatus').textContent = ''; }
}
function mpvMessage(st) {
  if (!st.found) return st.saved ? 'mpv was not found at that path, or anywhere else. Try Browse… or Auto-detect.'
    : 'mpv was not found. Install it (mpv.io), or use Browse… to pick it.';
  if (st.saved && !st.usingSaved) return `That path didn’t work, so Streamdex is using ${st.bin} instead (${st.version}).`;
  return `${st.saved ? 'Using your path' : 'Auto-detected'}: ${st.bin} (${st.version})`;
}
async function refreshMpv() {
  try {
    const st = await window.api.mpvStatus();
    $('mpvPath').value = st.saved;
    $('mpvMsg').textContent = mpvMessage(st);
  } catch { /* leave as is */ }
  $('subLang').value = shared().subLang || '';
  for (const id of ['audioMain', 'audioAnime']) $(id).value = shared()[id] || '';
  $('optAutoNext').checked = shared().autoNext !== false;
  $('optStreamPicker').checked = shared().streamPicker !== false;
  $('creditsTail').value = shared().creditsTail != null ? shared().creditsTail : 60;
  $('optPlayerUi').checked = shared().playerUi !== false;
  $('hwdecSel').value = shared().hwdec || '';
  $('optMpvLog').checked = !!shared().mpvLog;
}


async function refreshKeyStatus() {
  const s = await window.api.keyStatus();
  $('keyStatus').textContent = s.fromEnv
    ? 'Using the TMDB_KEY environment variable, which overrides any saved key.'
    : s.hasKey ? `A key is saved (ends in ${s.hint}).` : 'No key saved yet.';
  $('keyRemove').hidden = !(s.hasKey && !s.fromEnv);
}

// Stream lookups push partial results as each addon answers; each open request registers a sink here.
let streamReq = 0;
const streamSinks = new Map();
const cleanErr = (e) => String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

async function loadGenres() {
  const [m, t] = await Promise.all([tmdb('/genre/movie/list', { language: 'en' }), tmdb('/genre/tv/list', { language: 'en' })]);
  const g = {};
  for (const x of m.genres) { (g[x.name] ||= {}).movie = x.id; state.genreNames.movie[x.id] = x.name; }
  for (const x of t.genres) { (g[x.name] ||= {}).tv = x.id; state.genreNames.tv[x.id] = x.name; }
  state.genres = g;
  $('fGenre').replaceChildren(el('option', { value: '', textContent: 'Any' }),
    ...Object.keys(g).sort().map((n) => el('option', { value: n, textContent: n })));
}

/* ---------- streaming providers (Settings) ---------- */
const provCache = {};
async function loadProviders() {
  const reg = region();
  $('regionSel').value = reg;
  let list = provCache[reg];
  if (!list) {
    try {
      const [m, t] = await Promise.all([tmdb('/watch/providers/movie', { watch_region: reg }), tmdb('/watch/providers/tv', { watch_region: reg })]);
      const map = new Map();
      for (const p of [...m.results, ...t.results]) if (!map.has(p.provider_id)) map.set(p.provider_id, p);
      const prio = (p) => (p.display_priorities || {})[reg] ?? p.display_priority ?? 999;
      list = [...map.values()].sort((a, b) => prio(a) - prio(b)).slice(0, 40);
      provCache[reg] = list;
    } catch { return; }
  }
  renderProviders(list);
}
function syncMineFilter() {
  const has = (shared().providers || []).length > 0;
  $('fMine').disabled = !has;
  if (!has) $('fMine').checked = false;
}
function renderProviders(list) {
  const chosen = new Set(shared().providers || []);
  $('provGrid').replaceChildren(...list.map((p) => {
    const b = el('button', { className: 'prov', type: 'button', title: p.provider_name },
      el('img', { src: `${IMG}w92${p.logo_path}`, alt: p.provider_name }));
    b.setAttribute('aria-pressed', String(chosen.has(p.provider_id)));
    b.addEventListener('click', () => {
      const cur = new Set(shared().providers || []);
      if (cur.has(p.provider_id)) cur.delete(p.provider_id); else cur.add(p.provider_id);
      shared().providers = [...cur];
      b.setAttribute('aria-pressed', String(cur.has(p.provider_id)));
      saveLib(); syncMineFilter(); updateFilterBadge();
    });
    return b;
  }));
}

/* ---------- remembered filters ---------- */
let filterSaveTimer;
function persistFilters() {
  clearTimeout(filterSaveTimer);
  filterSaveTimer = setTimeout(() => { state.lib.prefs.filters = filters(); saveLib(); }, 500);
}
function restoreFilters() {
  const f = state.lib.prefs.filters || {};
  const map = { fType: 'type', fSort: 'sort', fOrder: 'order', fLang: 'lang', fGenre: 'genre', fRuntime: 'runtime', fRating: 'rating', fVotes: 'votes' };
  for (const id of Object.keys(map)) $(id).selectedIndex = 0;
  for (const [id, prop] of Object.entries(map)) {
    if (f[prop] != null && [...$(id).options].some((o) => o.value === f[prop])) $(id).value = f[prop];
  }
  $('fYearFrom').value = f.yearFrom || '';
  $('fYearTo').value = f.yearTo || '';
  $('fHide').checked = !!shared().hideWatchedDefault || !!f.hideWatched;
  $('fMine').checked = !!f.mine;
  syncMineFilter();
  updateFilterBadge();
}
function onFilterChange() {
  updateFilterBadge();
  persistFilters();
  if (state.view === 'saved') { renderLibraryView(); backfillMeta(); } else load(true);
}

/* ---------- new seasons ---------- */
// At most every 12 hours, re-check tracked shows. A new aired season moves a finished show back to Watching.
async function checkNewEpisodes() {
  const recent = new Date(Date.now() - 8 * 86400000).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  for (const m of MODES) {
    const L = state.store[m];
    if (Date.now() - (L.prefs.lastEpCheck || 0) < 6 * 3600 * 1000) continue;
    const found = {};
    for (const it of Object.values(L.watching).filter((x) => x.kind === 'tv').slice(0, 40)) {
      try {
        const e = (await tmdb(`/tv/${it.id}`, { language: 'en-US' })).last_episode_to_air;
        if (e && e.air_date >= recent && e.air_date <= today) found[key(it)] = { s: e.season_number, e: e.episode_number };
      } catch { /* next time */ }
    }
    L.prefs.newEps = found; L.prefs.lastEpCheck = Date.now();
  }
  saveLib(); refreshLibView();
}

async function checkNewSeasons() {
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  let changed = false;
  for (const m of MODES) {
    const L = state.store[m];
    if (now - (L.prefs.lastSeasonCheck || 0) < 12 * 3600 * 1000) continue;
    const shows = [...Object.values(L.watching), ...Object.values(L.watched)]
      .filter((it) => it.kind === 'tv' && L.seasons[key(it)] && L.seasons[key(it)].aired).slice(0, 40);
    for (let i = 0; i < shows.length; i += 4) {
      await Promise.all(shows.slice(i, i + 4).map(async (it) => {
        try {
          const d = await tmdb(`/tv/${it.id}`, { language: 'en-US' });
          const nowAired = (d.seasons || []).filter((s) => s.season_number > 0 && s.air_date && s.air_date <= today).map((s) => s.season_number);
          const k = key(it), rec = L.seasons[k];
          const added = nowAired.filter((n) => !rec.aired.includes(n));
          if (!added.length) return;
          rec.aired = nowAired; rec.total = nowAired.length;
          L.fresh[k] = Math.max(...added);
          if (L.watched[k]) { L.watching[k] = L.watched[k]; delete L.watched[k]; }
          changed = true;
        } catch { /* try again next time */ }
      }));
    }
    L.prefs.lastSeasonCheck = now;
  }
  saveLib();
  if (changed) { toast('New seasons available'); refreshLibView(); }
}

/* ---------- library import / export ---------- */
function parseCsv(t) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const head = (rows.shift() || []).map((h) => h.trim().replace(/^\uFEFF/, ''));
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

function importLibrary(raw) {
  const src = raw && raw.library ? raw.library : raw;
  const v2 = !!src && src.version === 2 && typeof src.main === 'object' && typeof src.anime === 'object';
  if (!src || typeof src !== 'object' || !(v2 || 'watched' in src || 'watchlist' in src)) throw new Error('This does not look like a Streamdex backup.');
  const KEY_RE = /^(movie|tv):\d+(:\d+:\d+)?$/;             // also keeps __proto__ and friends out
  let n = 0;
  const take = (from, target) => {
    for (const b of LIB_BUCKETS) {
      if (!from[b] || typeof from[b] !== 'object') continue;
      for (const [kk, v] of Object.entries(from[b])) {
        if (!KEY_RE.test(kk)) continue;
        target(kk)[b][kk] = v; n++;
      }
    }
  };
  if (v2) {
    for (const m of MODES) if (src[m]) take(src[m], () => state.store[m]);
  } else {
    // A backup from before the Anime library existed: sort each title by its metadata.
    const animeKeys = new Set();
    for (const b of LIST_BUCKETS) for (const [kk, v] of Object.entries(src[b] || {})) if (v && isAnimeEntry(v)) animeKeys.add(kk);
    take(src, (kk) => state.store[animeKeys.has(kk.split(':').slice(0, 2).join(':')) ? 'anime' : 'main']);
  }
  reclassify();
  saveLib();
  return n;
}

// IMDb ratings export (Const, Your Rating, Title Type) or Letterboxd ratings/watched export (Name, Year, Rating)
async function importCsv(rows, progress) {
  const imdb = rows[0] && 'Const' in rows[0];
  const lb = rows[0] && 'Letterboxd URI' in rows[0];
  if (!imdb && !lb) throw new Error('Unrecognised CSV. Use an IMDb ratings export or a Letterboxd ratings or watched export.');
  const work = rows.filter((r) => !imdb || !/episode/i.test(r['Title Type'] || ''));
  const queue = [...work];
  let done = 0, added = 0;
  const worker = async () => {
    while (queue.length) {
      const r = queue.shift();
      try {
        let found = null, score = 0;
        if (imdb) {
          const res = await tmdb(`/find/${r.Const}`, { external_source: 'imdb_id' });
          const m = (res.movie_results || [])[0], t = (res.tv_results || [])[0];
          found = m ? normalize(m, 'movie') : t ? normalize(t, 'tv') : null;
          score = Number(r['Your Rating']) || 0;
        } else {
          const res = await tmdb('/search/movie', { query: r.Name, year: r.Year });
          found = res.results[0] ? normalize(res.results[0], 'movie') : null;
          score = r.Rating ? Math.round(Number(r.Rating) * 2) : 0;   // Letterboxd uses 0.5–5 stars
        }
        if (found) {
          const k = key(found), L = state.store[isAnimeEntry(found) ? 'anime' : 'main'];
          delete L.watching[k];
          L.watched[k] = slim(found);
          if (score >= 1 && score <= 10) L.ratings[k] = score;
          added++;
        }
      } catch { /* skip titles that can't be matched */ }
      done++;
      progress(`Importing… ${done}/${work.length}`);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  saveLib();
  return added;
}

/* ---------- keyboard: arrow keys move between posters ---------- */
function gridNav(e) {
  const cards = [...document.querySelectorAll('#grid .card')];
  const cur = cards.indexOf(document.activeElement && document.activeElement.closest ? document.activeElement.closest('.card') : null);
  if (cur < 0) return;                                      // only take over once a poster has focus
  const cols = cards.filter((c) => c.offsetTop === cards[0].offsetTop).length || 1;
  let i = cur;
  if (e.key === 'ArrowRight') i = Math.min(cards.length - 1, cur + 1);
  else if (e.key === 'ArrowLeft') i = Math.max(0, cur - 1);
  else if (e.key === 'ArrowDown') i = Math.min(cards.length - 1, cur + cols);
  else if (e.key === 'ArrowUp') i = Math.max(0, cur - cols);
  e.preventDefault();
  cards[i].focus();
  cards[i].scrollIntoView({ block: 'nearest' });
}

/* ---------- overlay scrollbar ---------- */
// Floats above the content (fixed/absolute, so it never changes layout), appears only while scrolling,
// and can be dragged while visible. `inset` keeps it clear of the top bar / dialog corners.
function createScrollbar({ scroller, host, listenOn, inset, cls = '' }) {
  const thumb = el('div', { className: `sb ${cls}`.trim() });
  host.append(thumb);
  let hideTimer = 0, dragging = false, hovering = false;

  const metrics = () => {
    const max = scroller.scrollHeight - scroller.clientHeight;
    const track = scroller.clientHeight - inset.top - inset.bottom;
    const h = Math.min(track, Math.max(36, (track * scroller.clientHeight) / scroller.scrollHeight));
    return { max, track, h };
  };
  const place = () => {
    const { max, track, h } = metrics();
    if (max <= 1 || track <= 0) return false;
    thumb.style.height = `${h}px`;
    thumb.style.transform = `translateY(${inset.top + (track - h) * (scroller.scrollTop / max)}px)`;
    return true;
  };
  const scheduleHide = () => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!dragging && !hovering) thumb.classList.remove('show'); }, 900);
  };
  const show = () => {
    if (!place()) { thumb.classList.remove('show'); return; }
    thumb.classList.add('show');
    scheduleHide();
  };

  listenOn.addEventListener('scroll', show, { passive: true });
  thumb.addEventListener('pointerenter', () => { hovering = true; clearTimeout(hideTimer); });
  thumb.addEventListener('pointerleave', () => { hovering = false; scheduleHide(); });
  thumb.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const { max, track, h } = metrics();
    if (track - h <= 0) return;
    dragging = true;
    thumb.classList.add('drag');
    thumb.setPointerCapture(e.pointerId);
    const startY = e.clientY, startTop = scroller.scrollTop, ratio = max / (track - h);
    const move = (ev) => { scroller.scrollTop = startTop + (ev.clientY - startY) * ratio; };
    const up = () => {
      dragging = false;
      thumb.classList.remove('drag');
      thumb.removeEventListener('pointermove', move);
      thumb.removeEventListener('pointerup', up);
      thumb.removeEventListener('pointercancel', up);
      scheduleHide();
    };
    thumb.addEventListener('pointermove', move);
    thumb.addEventListener('pointerup', up);
    thumb.addEventListener('pointercancel', up);
  });
}

/* ---------- themes ---------- */
// Palettes come from the main process (services/themes.js), the same list the mpv player uses.
// Automatic = no overrides: the stylesheet's red for Movies & TV and purple for Anime.
let THEMES = {};
const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
const hexOf = (a) => a.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hexOf(x.map((v, i) => v + (y[i] - v) * t)); };
const lum = (h) => {
  const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const THEME_VARS = ['--bg', '--bar', '--panel', '--panel-2', '--text', '--muted', '--accent', '--on-accent'];

function applyTheme(id) {
  const t = THEMES[id];
  // set on <html> and <body>: body's inline value also beats the Anime accent rule in the stylesheet
  const targets = [document.documentElement.style, document.body.style];
  if (!t) {
    for (const s of targets) for (const v of THEME_VARS) s.removeProperty(v);
    window.api.setTitleBar('#0b0b0b', '#ffffff').catch(() => {});
    return;
  }
  const vals = {
    '--bg': `#${t.panel}`, '--bar': `#${mix(t.panel, '000000', 0.45)}`,
    '--panel': `#${mix(t.panel, t.panel2, 0.5)}`, '--panel-2': `#${mix(t.panel2, 'ffffff', 0.02)}`,
    '--text': `#${t.text}`, '--muted': `#${t.muted}`, '--accent': `#${t.accent}`,
    '--on-accent': lum(t.accent) > 0.45 ? '#000' : '#fff',
  };
  for (const s of targets) for (const [k, v] of Object.entries(vals)) s.setProperty(k, v);
  window.api.setTitleBar(vals['--bar'], vals['--text']).catch(() => {});
}

function buildThemeGrid() {
  const cur = shared().theme && THEMES[shared().theme] ? shared().theme : '';
  const auto = { name: 'Automatic', bg: '141414', panel: '262626', accent: (THEMES.streamdex || {}).accent || 'e50914', accent2: (THEMES.anime || {}).accent || '8f7bff' };
  const entries = [['', auto], ...Object.entries(THEMES).map(([id, t]) => [id, { name: t.name, bg: t.panel, panel: t.panel2, accent: t.accent }])];
  const buttons = entries.map(([id, t]) => {
    const b = el('button', { type: 'button', className: 'theme' },
      el('span', { className: 'sw' }, el('b'), el('i'), ...(t.accent2 ? [el('i')] : [])),
      el('span', { className: 'tn', textContent: t.name }));
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(id === cur));
    b.style.setProperty('--t-bg', `#${t.bg}`); b.style.setProperty('--t-panel', `#${t.panel}`);
    b.style.setProperty('--t-accent', `#${t.accent}`);
    if (t.accent2) b.style.setProperty('--t-accent2', `#${t.accent2}`);
    b.addEventListener('click', () => {
      shared().theme = id; saveLib(); applyTheme(id);
      for (const x of buttons) x.setAttribute('aria-checked', String(x === b));
    });
    return b;
  });
  $('themeGrid').replaceChildren(...buttons);
}

async function loadThemes() {
  try { THEMES = (await window.api.themesList()).themes || {}; } catch { THEMES = {}; }
  buildThemeGrid();
  applyTheme(shared().theme);
}

/* ---------- display settings ---------- */
let sizeTimer, previewTimer;
function applySize(v) {
  document.documentElement.style.setProperty('--card-min', `${v}px`);
  $('size').value = v;
  $('sizeOut').textContent = `${v} px`;
  syncRail();
}
function applyPreview(v) {
  document.documentElement.style.setProperty('--modal-w', `${v}px`);
  $('previewSize').value = v;
  $('previewOut').textContent = `${v} px`;
}
function applyNav(v) {
  const nav = v === 'horizontal' ? 'horizontal' : 'vertical';
  document.body.classList.toggle('nav-vertical', nav === 'vertical');
  document.body.classList.toggle('nav-horizontal', nav === 'horizontal');
  if ($('optNav')) $('optNav').value = nav;
  setTimeout(syncRail, 60);
}
function applySurface(v) {
  const surface = v === 'gradient' ? 'gradient' : 'oled';
  document.body.classList.toggle('surface-oled', surface === 'oled');
  document.body.classList.toggle('surface-gradient', surface === 'gradient');
  if ($('optSurface')) $('optSurface').value = surface;
}
function applyReduceMotion(v) {
  document.body.classList.toggle('reduce-motion', !!v);
  if ($('optReduced')) $('optReduced').checked = !!v;
}
function syncSettingsOptions() {
  const s = shared();
  $('optNav').value = s.nav === 'horizontal' ? 'horizontal' : 'vertical';
  $('optSurface').value = s.surface === 'gradient' ? 'gradient' : 'oled';
  $('optReduced').checked = !!s.reduceMotion;
  $('optRememberWindow').checked = s.rememberWindow !== false;
  $('optGpuCompat').checked = s.disableGpuCompositing !== false;
  $('optMpvFlipNo').checked = s.mpvFlipNo !== false;
  $('optStartView').value = ['last', 'home', 'recents', 'saved', 'assistant'].includes(s.startView) ? s.startView : 'home';
  $('optStartMode').value = ['main', 'anime'].includes(s.startMode) ? s.startMode : 'remember';
  $('optSearchBy').value = ['title', 'person', 'company'].includes(s.searchBy) ? s.searchBy : state.searchBy;
  $('optAssistKind').value = ['all', 'movie', 'tv'].includes(s.assistantKind) ? s.assistantKind : 'all';
  $('optAssistLang').value = /^[a-z]{2}$/.test(String(s.assistantLang || '')) ? s.assistantLang : '';
  $('optStreamPicker').checked = s.streamPicker !== false;
}
async function refreshVolumeSetting() {
  try {
    const v = Number(await window.api.getPlayerVolume?.());
    if (!Number.isFinite(v)) return;
    const n = Math.min(100, Math.max(0, Math.round(v)));
    $('optVolume').value = String(n);
    $('optVolumeOut').textContent = `${n}%`;
  } catch { /* older preload */ }
}
let audioDevicesLoading = false;
async function refreshAudioDevices() {
  const sel = $('audioDevice');
  if (!sel || audioDevicesLoading) return;
  audioDevicesLoading = true;
  const saved = String(shared().audioDevice || '');
  try {
    const list = await window.api.mpvAudioDevices?.();
    if (Array.isArray(list) && list.length) {
      sel.replaceChildren(
        el('option', { value: '', textContent: 'Automatic (Windows default)' }),
        ...list.map((d) => el('option', { value: String(d.id), textContent: String(d.name || d.id) })),
      );
      sel.value = list.some((d) => String(d.id) === saved) ? saved : '';
    }
  } catch { /* mpv is not available yet */ }
  finally { audioDevicesLoading = false; }
}
const savePrefSoon = (timerName, k, v) => {
  // debounced so dragging a slider doesn't write the library file on every tick
  clearTimeout(timerName === 'size' ? sizeTimer : previewTimer);
  const t = setTimeout(() => { shared()[k] = v; saveLib(); }, 400);
  if (timerName === 'size') sizeTimer = t; else previewTimer = t;
};

/* ---------- filter dropdown ---------- */
function setFilterOpen(open) {
  $('filterwrap').classList.toggle('open', open);
  $('filterBtn').setAttribute('aria-expanded', String(open));
}
function updateFilterBadge() {
  const f = filters();
  const defOrder = f.sort === 'title' ? 'asc' : 'desc';
  const n = (f.type !== 'all') + (f.sort !== 'popularity') + (f.order !== defOrder) + !!f.lang + !!f.genre + !!f.runtime
    + !!f.yearFrom + !!f.yearTo + !!f.rating + !!f.votes + f.hideWatched + f.mine;
  $('filterDot').hidden = n === 0;
  $('filterSummary').textContent = n ? `${n} filter${n > 1 ? 's' : ''} active` : 'No filters active';
}

/* ---------- wiring ---------- */
function bind() {
  document.body.classList.add(`plat-${window.api.platform}`);
  document.querySelectorAll('[data-icon]').forEach((n) => n.prepend(icon(n.dataset.icon)));
  [...$('menu').querySelectorAll('button')].forEach((b, i) => b.style.setProperty('--i', i));

  $('modeSwitch').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (b) setMode(b.dataset.mode);
  });
  window.api.onPlayback(onPlayback);
  window.api.onStreams((ev) => { const f = streamSinks.get(ev.reqId); if (f) f(ev); });

  // Addons, anime map, player (Settings)
  $('addonForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = $('addonUrl').value.trim();
    if (!url) { $('addonMsg').textContent = 'Paste an addon link first.'; return; }
    $('addonMsg').textContent = 'Loading manifest…';
    try {
      const a = await window.api.addonsAdd(url, $('addonScope').value);
      $('addonUrl').value = '';
      $('addonMsg').textContent = `Added ${a.name}.`;
      refreshAddons();
    } catch (err) { $('addonMsg').textContent = cleanErr(err); }
  });
  $('mapUpdate').addEventListener('click', async () => {
    $('mapStatus').textContent = 'Downloading…';
    try { await window.api.animeMapUpdate(); } catch (err) { $('mapStatus').textContent = cleanErr(err); return; }
    refreshMapStatus();
  });
  $('mpvForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('mpvMsg').textContent = 'Checking…';
    try {
      const st = await window.api.mpvSetPath($('mpvPath').value);
      $('mpvMsg').textContent = mpvMessage(st);
    } catch (err) { $('mpvMsg').textContent = cleanErr(err); }
  });
  $('mpvBrowse').addEventListener('click', async () => {
    try {
      const p = await window.api.mpvBrowse();
      if (!p) return;
      $('mpvPath').value = p;
      $('mpvForm').requestSubmit();
    } catch (err) { $('mpvMsg').textContent = cleanErr(err); }
  });
  $('mpvDetect').addEventListener('click', async () => {
    $('mpvMsg').textContent = 'Looking for mpv…';
    try {
      const st = await window.api.mpvDetect();
      $('mpvPath').value = '';
      $('mpvMsg').textContent = st.found ? mpvMessage(st) : 'Could not find mpv in PATH or the usual install folders. Use Browse… to pick it.';
    } catch (err) { $('mpvMsg').textContent = cleanErr(err); }
  });
  for (const id of ['audioMain', 'audioAnime']) $(id).addEventListener('change', () => { shared()[id] = $(id).value; saveLib(); });
  $('subLang').addEventListener('change', () => {
    shared().subLang = $('subLang').value.trim().toLowerCase();
    saveLib();
  });
  $('optAutoNext').addEventListener('change', () => { shared().autoNext = $('optAutoNext').checked; saveLib(); });
  $('optPlayerUi').addEventListener('change', () => { shared().playerUi = $('optPlayerUi').checked; saveLib(); });
  $('hwdecSel').addEventListener('change', () => { shared().hwdec = $('hwdecSel').value; saveLib(); });
  $('optMpvLog').addEventListener('change', () => { shared().mpvLog = $('optMpvLog').checked; saveLib(); });
  $('optGpuCompat').addEventListener('change', () => {
    shared().disableGpuCompositing = $('optGpuCompat').checked;
    saveLib();
  });
  $('optMpvFlipNo').addEventListener('change', () => {
    shared().mpvFlipNo = $('optMpvFlipNo').checked;
    saveLib();
  });
  $('creditsTail').addEventListener('change', () => {
    let v = Math.round(Number($('creditsTail').value));
    if (!Number.isFinite(v)) v = 60;
    v = Math.min(600, Math.max(0, v));
    $('creditsTail').value = v;
    shared().creditsTail = v; saveLib();
  });
  new ResizeObserver(syncRail).observe($('grid'));
  window.addEventListener('scroll', autoLoad, { passive: true });

  // Settings tabs + shell layout
  $('settingsTabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-settings-tab]');
    if (b) setSettingsTab(b.dataset.settingsTab);
  });
  $('optNav').addEventListener('change', () => {
    shared().nav = $('optNav').value;
    applyNav(shared().nav);
    saveLib();
  });
  $('optSurface').addEventListener('change', () => {
    shared().surface = $('optSurface').value;
    applySurface(shared().surface);
    saveLib();
  });
  $('optReduced').addEventListener('change', () => {
    shared().reduceMotion = $('optReduced').checked;
    applyReduceMotion(shared().reduceMotion);
    saveLib();
  });
  $('optRememberWindow').addEventListener('change', () => {
    shared().rememberWindow = $('optRememberWindow').checked;
    saveLib();
  });
  $('optStartView').addEventListener('change', () => {
    shared().startView = $('optStartView').value;
    saveLib();
  });
  $('optStartMode').addEventListener('change', () => {
    shared().startMode = $('optStartMode').value;
    saveLib();
  });
  $('optSearchBy').addEventListener('change', () => {
    state.searchBy = $('optSearchBy').value;
    shared().searchBy = state.searchBy;
    saveLib();
    $('searchBy').value = state.searchBy;
    syncSearchUI();
  });
  $('optAssistKind').addEventListener('change', () => {
    const next = $('optAssistKind').value;
    shared().assistantKind = next;
    saveLib();
    if (typeof Assistant !== 'undefined' && Assistant.setKind) Assistant.setKind(next);
  });
  $('optAssistLang').addEventListener('change', () => {
    const next = $('optAssistLang').value;
    shared().assistantLang = next;
    saveLib();
    if (typeof Assistant !== 'undefined' && Assistant.setLang) Assistant.setLang(next);
  });
  $('optStreamPicker').addEventListener('change', () => {
    shared().streamPicker = $('optStreamPicker').checked;
    saveLib();
  });
  $('optVolume').addEventListener('input', () => {
    $('optVolumeOut').textContent = `${$('optVolume').value}%`;
  });
  $('optVolume').addEventListener('change', () => {
    const n = Math.round(Number($('optVolume').value));
    const v = Math.min(100, Math.max(0, Number.isFinite(n) ? n : 30));
    shared().defaultVolume = v;
    saveLib();
    try { window.api.setPlayerVolume?.(v).catch(() => {}); } catch { /* older preload */ }
  });
  $('audioDevice').addEventListener('change', () => {
    const v = String($('audioDevice').value || '');
    shared().audioDevice = v;
    saveLib();
  });

  // Rail navigation
  $('menu').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-view]');
    if (!b) return;
    const v = b.dataset.view;
    if (v === 'home' && state.view === 'home' && (state.query || state.source)) {
      state.query = ''; $('search').value = ''; state.items = []; state.source = null;
    }
    setView(v);
  });

  // Fullscreen window controls (the native buttons vanish in fullscreen)
  let winMax = false;
  const paintWindowButtons = () => {
    const b = $('fsToggle');
    const full = document.body.classList.contains('is-fs');
    const name = full ? 'shrink' : (winMax ? 'restore' : 'maximize');
    const label = full ? 'Exit fullscreen' : (winMax ? 'Restore down' : 'Maximise');
    if (b.dataset.icon !== name) {
      b.dataset.icon = name;
      const svg = b.querySelector('.ico');
      if (svg) svg.innerHTML = ICONS[name] || '';
    }
    b.title = label;
    b.setAttribute('aria-label', label);
  };
  const setFs = (v) => {
    document.body.classList.toggle('is-fs', !!v);
    paintWindowButtons();
  };
  const setMax = (v) => { winMax = !!v; paintWindowButtons(); };
  window.api.onFullscreen(setFs);
  window.api.isFullscreen().then(setFs);
  // A missed fullscreen event after alt-tab would leave the wrong window icon; re-check on focus.
  window.addEventListener('focus', () => { window.api.isFullscreen().then(setFs).catch(() => {}); });
  if (window.api.onMaximized) window.api.onMaximized(setMax);
  if (window.api.isMaximized) window.api.isMaximized().then(setMax);
  $('fsMin').addEventListener('click', () => window.api.minimize());
  // The video is a native window drawn over the page, so the player's window buttons sit in their own strip above it.
  $('playerBar').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    ({ min: window.api.minimize, max: window.api.toggleMaximize, close: window.api.closeWindow })[b.dataset.win]();
  });
  $('fsToggle').addEventListener('click', () => {
    if (document.body.classList.contains('is-fs')) window.api.toggleFullscreen();
    else window.api.toggleMaximize();
  });
  $('fsClose').addEventListener('click', () => window.api.closeWindow());

  // Filter dropdown
  $('filterBtn').addEventListener('click', () => setFilterOpen(!$('filterwrap').classList.contains('open')));
  document.addEventListener('click', (e) => { if (!$('filterwrap').contains(e.target)) setFilterOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setFilterOpen(false); });
  $('filters').querySelectorAll('label').forEach((l, i) => l.style.setProperty('--i', i));

  // Filters
  $('fLang').append(...LANGS.map(([c, n]) => el('option', { value: c, textContent: n })));
  for (const id of ['fType', 'fSort', 'fOrder', 'fLang', 'fGenre', 'fRuntime', 'fRating', 'fVotes', 'fHide', 'fMine']) {
    $(id).addEventListener('change', () => {
      if (id === 'fSort') $('fOrder').value = $('fSort').value === 'title' ? 'asc' : 'desc';   // A–Z by default
      onFilterChange();
    });
  }
  let yearTimer;
  for (const id of ['fYearFrom', 'fYearTo']) {
    $(id).addEventListener('input', () => { updateFilterBadge(); clearTimeout(yearTimer); yearTimer = setTimeout(onFilterChange, 500); });
  }
  $('reset').addEventListener('click', () => {
    for (const id of ['fType', 'fSort', 'fOrder', 'fLang', 'fGenre', 'fRuntime', 'fRating', 'fVotes']) $(id).selectedIndex = 0;
    $('fYearFrom').value = ''; $('fYearTo').value = ''; $('fHide').checked = !!shared().hideWatchedDefault; $('fMine').checked = false; $('search').value = ''; state.query = ''; onFilterChange();
  });

  // Search
  let searchTimer;
  const runSearch = () => {
    state.query = $('search').value.trim();
    if (state.query) state.source = null;                   // a search replaces the filmography / studio view
    state.items = [];
    if (state.view !== 'home') setView('home'); else renderHome();
  };
  $('search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 200); });
  $('search').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    if ($('search').value.trim() !== state.query) { clearTimeout(searchTimer); runSearch(); return; }
    const first = $('grid').firstElementChild;
    if (!first) return;
    const hit = first.matches('button, [tabindex]') ? first : first.querySelector('button, [tabindex]');
    if (hit) { if (e.key === 'Enter') hit.click(); else hit.focus(); }
  });
  $('searchBy').addEventListener('change', () => {
    state.searchBy = $('searchBy').value;
    shared().searchBy = state.searchBy;
    saveLib();
    syncSearchUI();
    if (state.query) runSearch();
    else $('search').focus();
  });
  $('loadMore').addEventListener('click', () => load(false));

  // Saved tabs + recents
  $('savedTabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    state.savedTab = b.dataset.tab;
    for (const x of $('savedTabs').children) x.classList.toggle('active', x === b);
    renderLibraryView();
  });
  $('savedSort').addEventListener('change', () => {
    state.lib.prefs.savedSort = $('savedSort').value; saveLib(); renderLibraryView();
  });
  $('clearRecents').addEventListener('click', () => { state.lib.recents = {}; saveLib(); renderLibraryView(); });

  // Poster size + preview size (Settings)
  $('sizeDemo').append(...Array.from({ length: 8 }, () => el('i')));
  $('size').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    applySize(v);
    savePrefSoon('size', 'cardSize', v);
  });
  $('previewSize').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    applyPreview(v);
    savePrefSoon('preview', 'previewWidth', v);
  });
  $('previewReset').addEventListener('click', () => {
    applyPreview(DEFAULT_PREVIEW);
    savePrefSoon('preview', 'previewWidth', DEFAULT_PREVIEW);
  });

  // Settings
  $('keyForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = $('keyInput').value.trim();
    const msg = $('keyMsg');
    if (!v) { msg.textContent = 'Paste a key first.'; return; }
    msg.textContent = 'Checking key…';
    try {
      const had = (await window.api.keyStatus()).hasKey;
      await window.api.saveKey(v);
      $('keyInput').value = '';
      msg.textContent = 'Key verified and saved.';
      await refreshKeyStatus();
      await loadGenres();
      state.items = [];
      if (!had) setView('home');
    } catch (err) { msg.textContent = cleanErr(err); }
  });
  $('keyRemove').addEventListener('click', async () => {
    await window.api.saveKey('');
    $('keyMsg').textContent = 'Key removed.';
    refreshKeyStatus();
  });
  $('tmdbLink').addEventListener('click', () => window.api.openExternal('https://www.themoviedb.org/settings/api'));

  // Trailer window
  $('trailerClose').addEventListener('click', closeTrailer);
  $('trailer').addEventListener('click', (e) => { if (e.target === $('trailer')) closeTrailer(); });
  $('trailer').addEventListener('close', () => $('trailerFrame').replaceChildren());

  // Settings: streaming region, browsing, library
  $('regionSel').append(...REGIONS.map(([c, n]) => el('option', { value: c, textContent: n })));
  $('regionSel').addEventListener('change', () => {
    shared().region = $('regionSel').value;
    shared().providers = [];                         // services differ per region
    saveLib(); syncMineFilter(); updateFilterBadge(); loadProviders();
  });
  $('optHide').addEventListener('change', () => {
    shared().hideWatchedDefault = $('optHide').checked;
    saveLib();
  });
  $('optPageSize').append(...PAGE_SIZES.map((n) => el('option', { value: String(n), textContent: `${n} titles` })));
  $('optPageSize').addEventListener('change', () => { shared().pageSize = Number($('optPageSize').value); state.items = []; saveLib(); });
  $('optAutoLoad').addEventListener('change', () => { shared().autoLoad = $('optAutoLoad').checked; saveLib(); autoLoad(); });
  $('libExport').addEventListener('click', async () => {
    const data = { app: 'streamdex', version: 2, exportedAt: new Date().toISOString(), library: state.store };
    try {
      const ok = await window.api.saveFile(`streamdex-library-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
      $('libMsg').textContent = ok ? 'Library exported.' : '';
    } catch (err) { $('libMsg').textContent = cleanErr(err); }
  });
  $('libImport').addEventListener('click', async () => {
    const msg = $('libMsg');
    try {
      const f = await window.api.openFile();
      if (!f) return;
      if (/\.csv$/i.test(f.name)) {
        const added = await importCsv(parseCsv(f.text), (t) => { msg.textContent = t; });
        msg.textContent = `Imported ${added} title${added === 1 ? '' : 's'} as watched.`;
      } else {
        msg.textContent = `Imported ${importLibrary(JSON.parse(f.text))} entries.`;
      }
      refreshLibView();
    } catch (err) { msg.textContent = `Import failed: ${cleanErr(err)}`; }
  });

  // Keyboard shortcuts
  $('search').addEventListener('keydown', (e) => { if (e.key === 'Escape') $('search').blur(); });
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || $('modal').open || $('trailer').open) return;
    if (typeof Player !== 'undefined' && Player.isOpen()) return;   // the host forwards player keys to mpv
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === '?') { e.preventDefault(); showShortcuts(); }
    else if (e.key === '/') { e.preventDefault(); $('search').focus(); $('search').select(); }
    else if (e.key === 'm' || e.key === 'M') setMode(inAnime() ? 'main' : 'anime');
    else if ((e.key === 'f' || e.key === 'F') && !$('filterwrap').hidden) {
      e.preventDefault(); setFilterOpen(!$('filterwrap').classList.contains('open'));
    } else if (e.key.startsWith('Arrow')) gridNav(e);
  });

  // Overlay scrollbars: page (clear of the 56px top bar) and the details dialog
  createScrollbar({ scroller: document.documentElement, host: document.body, listenOn: window,
    inset: { top: 60, bottom: 8 }, cls: 'page' });
  createScrollbar({ scroller: $('modalScroll'), host: $('modal'), listenOn: $('modalScroll'),
    inset: { top: 10, bottom: 10 } });

  // Modal: a click anywhere outside the visible panel closes it.
  const modalEl = $('modal');
  const outsideModal = (e) => {
    const r = modalEl.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  modalEl.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && (e.target === modalEl || outsideModal(e))) closeModal();
  });
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl || outsideModal(e)) closeModal();
  });
  modalEl.addEventListener('close', () => document.body.classList.remove('modal-open'));
  const trailerEl = $('trailer');
  trailerEl.addEventListener('click', (e) => {
    if (e.target === trailerEl) {
      const r = trailerEl.getBoundingClientRect();
      const out = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (out || e.target === trailerEl) closeTrailer();
    }
  });
}

async function init() {
  state.store = await window.api.getLibrary();
  const startMode = shared().startMode;
  if ((startMode === 'main' || startMode === 'anime') && state.store.mode !== startMode) {
    state.store.mode = startMode;
    saveLib();
  }
  state.lib = state.store[state.store.mode];
  try { state.assistant = await window.api.assistantGet(); } catch { /* memory is optional */ }
  syncModeUI(); buildTypeOptions();
  await loadThemes();
  applySize(shared().cardSize || DEFAULT_SIZE);
  applyPreview(shared().previewWidth || DEFAULT_PREVIEW);
  applyNav(shared().nav || 'vertical');
  applySurface(shared().surface || 'oled');
  applyReduceMotion(shared().reduceMotion);
  $('optRememberWindow').checked = shared().rememberWindow !== false;
  $('optGpuCompat').checked = shared().disableGpuCompositing !== false;
  $('optMpvFlipNo').checked = shared().mpvFlipNo !== false;
  const savedScope = shared().searchBy;
  state.searchBy = ['title', 'person', 'company'].includes(savedScope) ? savedScope : 'title';
  $('searchBy').value = state.searchBy;
  $('optSearchBy').value = state.searchBy;
  $('optStartView').value = ['last', 'home', 'recents', 'saved', 'assistant'].includes(shared().startView) ? shared().startView : 'home';
  $('optStartMode').value = ['main', 'anime'].includes(shared().startMode) ? shared().startMode : 'remember';
  $('optAssistKind').value = ['all', 'movie', 'tv'].includes(shared().assistantKind) ? shared().assistantKind : 'all';
  $('optAssistLang').value = /^[a-z]{2}$/.test(String(shared().assistantLang || '')) ? shared().assistantLang : '';
  $('optVolume').value = String(Number.isFinite(Number(shared().defaultVolume)) ? Math.min(100, Math.max(0, Number(shared().defaultVolume))) : 30);
  $('optVolumeOut').textContent = `${$('optVolume').value}%`;
  refreshVolumeSetting();
  refreshAudioDevices();
  syncSearchUI();
  state.settingsTab = shared().settingsTab || 'account';
  $('savedSort').value = state.lib.prefs.savedSort || 'recent';
  $('optHide').checked = !!shared().hideWatchedDefault;
  $('optPageSize').value = String(pageSize());
  $('optAutoLoad').checked = !!shared().autoLoad;
  $('optAutoNext').checked = shared().autoNext !== false;
  $('optStreamPicker').checked = shared().streamPicker !== false;
  $('creditsTail').value = shared().creditsTail != null ? shared().creditsTail : 60;
  $('regionSel').value = region();
  const st = await window.api.keyStatus();
  if (!st.hasKey) { needKey(); return; }
  try { await loadGenres(); } catch (e) { setView('home'); setStatus(e.message, true); return; }
  restoreFilters();
  const sv = shared().startView;
  const last = ['home', 'recents', 'saved', 'assistant'].includes(shared().lastView) ? shared().lastView : 'home';
  const first = sv === 'last' ? last : (['home', 'recents', 'saved', 'assistant'].includes(sv) ? sv : 'home');
  setView(first);
  setTimeout(() => { checkNewSeasons().then(checkNewEpisodes); backfillMeta(); }, 2500);   // quiet housekeeping once the UI is up
}

bind();
init();
