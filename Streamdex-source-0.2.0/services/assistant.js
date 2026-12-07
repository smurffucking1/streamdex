'use strict';

// The recommendation assistant.
//
// Data sources:
//   TMDB          discovery, trending, new releases, recommendations, ratings
//   Wikipedia     article search + daily page views (a real interest-over-time series)
//   AniList       anime scores, popularity and trending rank
//
// The assistant deliberately does not pretend these are the same measurement. The graph
// shows Wikipedia interest, the chips say which sources answered, and the confidence score
// drops when they disagree or when public data is thin.

const GENRES = {
  movie: {
    28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary',
    18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music',
    9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction', 10770: 'TV Movie', 53: 'Thriller',
    10752: 'War', 37: 'Western',
  },
  tv: {
    10759: 'Action & Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary',
    18: 'Drama', 10751: 'Family', 10762: 'Kids', 9648: 'Mystery', 10763: 'News', 10764: 'Reality',
    10765: 'Sci-Fi & Fantasy', 10766: 'Soap', 10767: 'Talk', 10768: 'War & Politics', 37: 'Western',
  },
};

const MOODS = {
  cozy: {
    label: 'Cozy', adj: 'warm and low-stakes',
    genres: ['Comedy', 'Family', 'Animation', 'Romance', 'Drama', 'Kids'],
    keywords: ['wholesome', 'feel good', 'feel-good', 'slice of life', 'small town', 'friendship', 'family', 'heartwarming', 'gentle', 'comfort'],
    words: ['wholesome', 'heartwarming', 'gentle', 'small town', 'found family', 'cozy', 'comfort'],
    avoid: ['Horror', 'Thriller', 'War', 'Crime'],
  },
  tense: {
    label: 'Tense', adj: 'tight and nerve-y',
    genres: ['Thriller', 'Mystery', 'Crime', 'Drama', 'Action & Adventure', 'War & Politics'],
    keywords: ['thriller', 'mystery', 'survival', 'conspiracy', 'crime', 'psychological', 'suspense', 'revenge', 'investigation', 'serial killer'],
    words: ['conspiracy', 'survival', 'missing', 'murder', 'investigation', 'secret', 'danger', 'revenge'],
    avoid: ['Comedy', 'Family', 'Kids'],
  },
  funny: {
    label: 'Funny', adj: 'sharp and funny',
    genres: ['Comedy', 'Animation', 'Talk'],
    keywords: ['comedy', 'satire', 'sitcom', 'dark comedy', 'absurd', 'parody', 'workplace comedy', 'mockumentary'],
    words: ['funny', 'comedy', 'satire', 'absurd', 'ridiculous', 'deadpan', 'miserable'],
    avoid: ['Horror', 'War'],
  },
  weird: {
    label: 'Weird', adj: 'strange in a good way',
    genres: ['Science Fiction', 'Fantasy', 'Mystery', 'Animation', 'Sci-Fi & Fantasy'],
    keywords: ['surreal', 'experimental', 'mind-bending', 'psychological', 'dream', 'absurd', 'sci-fi', 'fantasy', 'supernatural', 'time loop', 'dystopia'],
    words: ['strange', 'surreal', 'dream', 'impossible', 'reality', 'bizarre', 'unsettling', 'loop'],
    avoid: ['Family', 'Kids'],
  },
  new: {
    label: 'Something new', adj: 'fresh out',
    genres: [], keywords: [], words: [], avoid: [],
  },
  surprise: {
    label: 'Surprise me', adj: 'a curveball',
    genres: [], keywords: [], words: [], avoid: [],
  },
};

const SOURCE_BONUS = { trending: 9, new: 5, similar: 7, acclaimed: 3, discover: 1 };
const WIKI_BASE = 'https://en.wikipedia.org/w/api.php';
const PAGEVIEW_BASE = 'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user';
const UA = 'Streamdex/0.2 (desktop recommendation assistant)';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const isoDay = (d) => new Date(d).toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return isoDay(d); };
const titleKey = (x) => `${x.kind}:${x.id}`;
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const firstSentence = (s, max = 220) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const cut = t.match(/^.*?[.!?](?=\s|$)/);
  const out = (cut ? cut[0] : t).trim();
  return out.length > max ? `${out.slice(0, max - 1).trim()}…` : out;
};
const stripTags = (s) => String(s || '').replace(/<[^>]*>/g, '');
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < String(s).length; i++) { h ^= String(s).charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
};
const pickOne = (list, seed) => list[hash(seed) % list.length];

async function fetchJson(url, { method = 'GET', body, headers = {}, timeout = 15000 } = {}) {
  const res = await fetch(url, {
    method,
    headers: { accept: 'application/json', 'user-agent': UA, ...headers },
    body,
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > 4e6) throw new Error('Response too large');
  return JSON.parse(text);
}

function isAnimeRaw(r) {
  return (Array.isArray(r.genre_ids) ? r.genre_ids : []).includes(16) && r.original_language === 'ja';
}
function isAnimeItem(c) {
  return c.original_language === 'ja' && (c.genres || []).includes('Animation');
}

function normalize(r, kind, source) {
  const k = kind || r.media_type;
  if (k !== 'movie' && k !== 'tv') return null;
  const genreNames = (r.genre_ids || []).map((id) => GENRES[k][id]).filter(Boolean);
  const title = r.title || r.name || r.original_title || r.original_name || 'Untitled';
  return {
    id: r.id,
    kind: k,
    title,
    original_language: r.original_language || '',
    lang: r.original_language || '',
    date: r.release_date || r.first_air_date || '',
    poster: r.poster_path || null,
    backdrop: r.backdrop_path || null,
    rating: num(r.vote_average),
    votes: num(r.vote_count),
    pop: num(r.popularity),
    overview: String(r.overview || '').slice(0, 1600),
    genres: genreNames,
    tagline: '',
    keywords: [],
    source,
    sources: [source],
  };
}

async function detail(get, c) {
  const d = await get(`/${c.kind}/${c.id}`, { language: 'en-US', append_to_response: 'keywords' });
  const kw = d.keywords && (Array.isArray(d.keywords) ? d.keywords : d.keywords.results || d.keywords.keywords) || [];
  const keywords = (Array.isArray(kw) ? kw : []).map((x) => String((x && x.name) || '')).filter(Boolean).slice(0, 40);
  const genres = (d.genres || []).map((g) => g.name).filter(Boolean);
  return {
    ...c,
    title: d.title || d.name || c.title,
    original_language: d.original_language || c.original_language,
    lang: d.original_language || c.lang,
    date: d.release_date || d.first_air_date || c.date,
    poster: d.poster_path || c.poster,
    backdrop: d.backdrop_path || c.backdrop,
    rating: num(d.vote_average || c.rating),
    votes: num(d.vote_count || c.votes),
    pop: num(d.popularity || c.pop),
    overview: String(d.overview || c.overview || '').slice(0, 1600),
    tagline: String(d.tagline || ''),
    genres: genres.length ? genres : c.genres,
    keywords,
    runtime: num(d.runtime) || num((d.episode_run_time || [])[0]) || (c.kind === 'tv' ? 45 : 0),
    seasons: num(d.number_of_seasons),
    networks: (d.networks || []).map((n) => n.name).filter(Boolean),
    status: String(d.status || ''),
  };
}

function oneMoodScore(c, mood) {
  if (!mood) return 0;
  if (mood === MOODS.new) return c.date && c.date >= daysAgo(150) ? 30 : 0;
  if (mood === MOODS.surprise) return 8;
  let s = 0;
  for (const g of c.genres || []) if (mood.genres.includes(g)) s += 10;
  for (const k of c.keywords || []) {
    const lk = String(k).toLowerCase();
    if (mood.keywords.some((w) => lk.includes(w))) s += 6;
  }
  const text = `${c.overview} ${c.tagline}`.toLowerCase();
  for (const w of mood.words) if (text.includes(w)) s += 2;
  if ((c.genres || []).some((g) => mood.avoid.includes(g))) s -= 22;
  return s;
}

function moodScore(c, moods) {
  if (!moods.length) return 0;
  const scores = moods.map((m) => oneMoodScore(c, m));
  // For watch-together, both people should be able to say yes, not just average out.
  return Math.min(...scores) * 0.75 + (scores.reduce((a, b) => a + b, 0) / scores.length) * 0.25;
}

function tasteScore(c, profile) {
  const good = new Map();
  const bad = new Map();
  for (const x of profile.loved || []) for (const g of x.genres || []) good.set(g, (good.get(g) || 0) + 1 + Math.max(0, (num(x.rating) - 7) / 3) + (x.source === 'feedback' ? 2 : 0));
  for (const x of profile.rewatched || []) for (const g of x.genres || []) good.set(g, (good.get(g) || 0) + 1.5);
  for (const f of profile.notForMe || []) for (const g of f.genres || []) bad.set(g, (bad.get(g) || 0) + Math.max(1, num(f.count)));
  let s = 0;
  for (const g of c.genres || []) s += (good.get(g) || 0) * 3;
  for (const g of c.genres || []) s -= (bad.get(g) || 0) * 5;
  const topLang = (profile.loved || []).map((x) => x.lang).filter(Boolean)[0];
  if (topLang && topLang === c.original_language) s += 3;
  if ((c.sources || []).includes('similar')) s += 7;
  return s;
}

function contrastScore(c, safe, profile) {
  const lovedGenres = new Set((profile.loved || []).flatMap((x) => x.genres || []));
  const base = new Set([...(safe ? safe.genres : []), ...lovedGenres]);
  const own = c.genres || [];
  if (!own.length) return 0;
  const diff = own.filter((g) => !base.has(g)).length / own.length;
  return diff * 30 + ((c.sources || []).includes('trending') ? 6 : 0);
}

function score(c, moods, profile) {
  const quality = Math.max(0, c.rating - 5) * 4 + Math.min(13, Math.log10(c.votes + 1) * 3.1);
  const fresh = c.date && c.date >= daysAgo(150) ? 7 : c.date && c.date >= daysAgo(400) ? 2 : 0;
  const pop = Math.log10(c.pop + 1) * 2.2;
  return moodScore(c, moods) * 1.3 + tasteScore(c, profile) + quality + fresh + pop + (SOURCE_BONUS[c.source] || 0);
}

function analyzeWiki(wiki) {
  const items = (wiki.series || []).filter((x) => x.v > 0);
  if (items.length < 5) {
    return { label: 'limited public data', summary: 'There is not enough public interest data yet for a reliable shape; I am leaning on ratings and the premise.', dir: 0 };
  }
  const views = items.map((x) => x.v);
  const n = views.length;
  const last7 = views.slice(-7);
  const prev7 = views.slice(-14, -7);
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const l7 = avg(last7), p7 = avg(prev7);
  const ratio = p7 > 0 ? l7 / p7 : (l7 > 0 ? 2 : 1);
  const peak = Math.max(...views);
  const peakAt = views.lastIndexOf(peak);
  const peakDate = items[peakAt].d;
  const recent = peakAt >= n - 14;
  let label, summary, dir = 0;
  if (ratio >= 1.65 && l7 > 0) {
    label = 'suddenly everywhere';
    summary = `Interest jumped ${Math.round((ratio - 1) * 100)}% in the last week — people are actively finding it.`;
    dir = 2;
  } else if (ratio >= 1.14) {
    label = 'quietly building momentum';
    summary = `Interest is up ${Math.round((ratio - 1) * 100)}% over the last two weeks without a giant spike. That is the good kind of slow burn.`;
    dir = 1;
  } else if (!recent && ratio < 0.82) {
    label = 'already peaked';
    summary = `It peaked around ${peakDate} and has cooled since. Still worth it if the premise grabs you.`;
    dir = -1;
  } else if (ratio < 0.72) {
    label = 'cooling off';
    summary = `Interest has eased ${Math.round((1 - ratio) * 100)}% from its recent level. The fans who stayed are the real ones.`;
    dir = -1;
  } else {
    label = 'steady background hum';
    summary = 'Interest is holding steady rather than spiking. This is word-of-mouth, not a hype cycle.';
    dir = 0;
  }
  return { label, summary, dir, ratio, peakDate, peak, latest: views[views.length - 1], total: views.reduce((a, b) => a + b, 0) };
}

function formatCount(n) {
  const x = num(n);
  if (x >= 1e6) return `${(x / 1e6).toFixed(1)}m`;
  if (x >= 1e3) return `${(x / 1e3).toFixed(1)}k`;
  return String(Math.round(x));
}

function memoryFor(profile) {
  const liked = (profile.loved || []).find((x) => x.source === 'feedback');
  const loved = (profile.loved || [])[0];
  const abandoned = (profile.abandoned || [])[0];
  const rewatched = (profile.rewatched || [])[0];
  if (rewatched) return `You went back to ${rewatched.title}. I looked for something with that same pull.`;
  if (abandoned) return `You bailed on ${abandoned.title} early, so I skipped the slow starters this time.`;
  if (liked) return `You liked ${liked.title}, so I trusted that lane.`;
  if (loved) return `You gave ${loved.title} ${loved.rating ? `${loved.rating}/10` : 'a solid rating'}, so I trusted that lane.`;
  const moods = profile.moods || {};
  const top = Object.entries(moods).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 2) return `You have been in a ${top[0]} mood lately, so I leaned into it.`;
  return 'No history yet — I will start with what is actually moving and adjust as you react.';
}

function pitchFor(c, mood, moods) {
  const base = c.tagline ? c.tagline : (firstSentence(c.overview, 150) || `A ${c.genres[0] || 'story'} with a real hook.`);
  const clauses = {
    Comedy: ['It is actually funny, not just "funny for a genre piece."', 'It has a joke rate that respects your time.'],
    Thriller: ['It keeps a hand on the throttle.', 'It knows exactly when to let the silence do the work.'],
    Mystery: ['It gives you just enough to make staying up late feel reasonable.', 'The clues are fair, which is rarer than it should be.'],
    Romance: ['It is romantic without getting sticky.', 'It earns the ache instead of announcing it.'],
    Animation: ['It earns its emotions instead of announcing them.', 'The images do half the talking.'],
    Drama: ['There is a pulse under the quiet.', 'It is patient without being sleepy.'],
    Horror: ['It understands that dread is a slow instrument.', 'It is more interested in unsettling you than jump-scaring you.'],
    'Science Fiction': ['It has one big idea and actually does something with it.', 'It is strange in a way that feels deliberate.'],
    Crime: ['It is less about the case and more about the people it ruins.', 'It has the dirty-fingernails version of glamour.'],
  };
  const list = clauses[(c.genres || [])[0]] || ['It is the kind of thing you put on and forget your phone exists.', 'It has a specific texture instead of a generic glow.'];
  let clause = pickOne(list, c.title + mood);
  if (moods.length > 1) clause = pickOne([
    'It is the overlap, not a compromise.',
    'It threads both moods without flattening either.',
    'It is one of the rare ones that actually works for both of you.',
  ], c.title + mood);
  const clean = String(base).replace(/\s+/g, ' ').replace(/[.!?]+$/, '');
  return `${clean} — ${clause}`.slice(0, 220);
}

function whyFor(c, profile, mood, moods) {
  const loved = (profile.loved || []).find((x) => (x.genres || []).some((g) => (c.genres || []).includes(g)));
  if (loved && loved.source === 'feedback') return `You liked ${loved.title}, and this shares its ${c.genres.filter((g) => (loved.genres || []).includes(g))[0]} DNA without being a rerun.`;
  if (loved) return `You rated ${loved.title} ${num(loved.rating) ? `${loved.rating}/10` : 'well'}, and this shares its ${c.genres.filter((g) => (loved.genres || []).includes(g))[0]} DNA without being a rerun.`;
  const rewatched = (profile.rewatched || [])[0];
  if (rewatched) return `You went back to ${rewatched.title}, so I trusted the same ${c.genres[0]} instinct.`;
  const abandoned = (profile.abandoned || [])[0];
  if (abandoned) return `You dropped ${abandoned.title} early, so I kept this one's hook quicker.`;
  if (moods.length > 1) return pickOne([
    `You asked for ${moods.map((m) => m.label).join(' + ')}; this is the overlap, not a compromise.`,
    `You wanted ${moods.map((m) => m.label).join(' + ')}. It somehow has both.`,
    `It is a genuine ${moods.map((m) => m.label).join(' + ')} crossover, not a middle ground.`,
  ], c.title);
  if (mood) return `You asked for ${MOODS[mood].label.toLowerCase()}; this is ${MOODS[mood].adj} without being a genre exercise.`;
  return `It sits in the lane you keep circling: ${c.genres[0] || 'character-first stories'}.`;
}

function skipFor(c) {
  const kw = (c.keywords || []).join(' ').toLowerCase();
  if (c.runtime >= 150) return 'Skip if you need something under two hours.';
  if (c.original_language && c.original_language !== 'en') return 'Skip if subtitles are a dealbreaker tonight.';
  if ((c.genres || []).includes('Horror')) return 'Skip if you are not up for genuine dread.';
  if ((c.genres || []).includes('Comedy') && kw.includes('cringe')) return 'Skip if cringe comedy makes you leave the room.';
  if ((c.genres || []).includes('Romance')) return 'Skip if you hate will-they-won\'t-they.';
  if (kw.includes('slow burn') || kw.includes('slow-burn')) return 'Skip if you want the plot to sprint.';
  if (c.seasons >= 5) return 'Skip if you do not want another long commitment.';
  if (c.votes > 0 && c.votes < 500) return 'Skip if you only trust shows everyone has already seen.';
  if (c.date && c.date >= daysAgo(45)) return 'Skip if you would rather wait for the consensus to settle.';
  if (c.rating > 0 && c.rating < 6.8) return 'Skip if you need universal acclaim; this one divides people.';
  return 'Skip if you want pure comfort with no sharp edges.';
}

async function wikiFor(c) {
  const q = `${c.title} ${c.kind === 'tv' ? 'TV series' : 'film'}`;
  const url = `${WIKI_BASE}?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=6&format=json&origin=*`;
  const data = await fetchJson(url, { timeout: 12000 });
  const results = (data.query && data.query.search) || [];
  const target = norm(c.title);
  let best = null, bestScore = 0;
  for (const r of results) {
    const clean = norm(String(r.title || '').replace(/\(.*?\)/g, ''));
    // Only map to an article whose title is the exact work title (ignoring a disambiguator).
    // This avoids attaching an unrelated page's pageviews to a show with a generic name.
    if (clean !== target) continue;
    if (/disambiguation/i.test(r.title || '')) continue;
    const snippet = stripTags(r.snippet || '').toLowerCase();
    let s = 8;
    if (/television series|tv series|web series|streaming series/i.test(snippet)) s += 5;
    if (/film|movie/i.test(snippet)) s += c.kind === 'movie' ? 5 : 1;
    if (/anime|animated/i.test(snippet)) s += 2;
    if (c.kind === 'tv' && /television series|tv series|web series/i.test(snippet)) s += 2;
    if (s > bestScore) { bestScore = s; best = r; }
  }
  if (!best) return null;
  const start = daysAgo(90).replace(/-/g, '');
  const end = daysAgo(1).replace(/-/g, '');
  const article = String(best.title || '').replace(/ /g, '_');
  const pvUrl = `${PAGEVIEW_BASE}/${encodeURIComponent(article)}/daily/${start}/${end}`;
  const pv = await fetchJson(pvUrl, { timeout: 12000 });
  const series = (pv.items || []).map((x) => ({
    d: `${x.timestamp.slice(0, 4)}-${x.timestamp.slice(4, 6)}-${x.timestamp.slice(6, 8)}`,
    v: num(x.views),
  })).filter((x) => x.d);
  if (!series.length) return null;
  return { title: best.title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(article)}`, series };
}

async function anilistFor(c) {
  const query = `query ($search: String) {
    Page(perPage: 5) { media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
      id title { romaji english } averageScore popularity trending favourites
    } }
  }`;
  const data = await fetchJson('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { search: c.title } }),
    timeout: 12000,
  });
  const media = (data.data && data.data.Page && data.data.Page.media) || [];
  const target = norm(c.title);
  let best = null, bestScore = 0;
  for (const m of media) {
    const names = [m.title && m.title.romaji, m.title && m.title.english].filter(Boolean);
    let s = 0;
    for (const name of names) {
      const t = norm(name);
      if (t === target) s = Math.max(s, 8);
      else if (t.includes(target) || target.includes(t)) s = Math.max(s, 4);
    }
    if (s > bestScore) { bestScore = s; best = m; }
  }
  if (!best || bestScore < 3) return null;
  return {
    title: (best.title && (best.title.english || best.title.romaji)) || c.title,
    averageScore: num(best.averageScore),
    popularity: num(best.popularity),
    trending: num(best.trending),
    favourites: num(best.favourites),
    url: `https://anilist.co/anime/${best.id}`,
  };
}

function confidenceFor(c, wiki, ani) {
  let conf = 40;
  conf += Math.min(14, Math.log10(c.votes + 1) * 3.2);
  conf += clamp((c.rating - 6) * 3, -6, 10);
  if (wiki) {
    const a = analyzeWiki(wiki);
    conf += 15;
    if (a.dir > 0) conf += 6;
    if (a.dir < 0) conf -= 4;
  }
  if (ani) {
    conf += 8;
    if (ani.averageScore >= 75) conf += 5;
    if (ani.trending > 0) conf += 4;
  }
  if (wiki && (c.sources || []).includes('trending') && analyzeWiki(wiki).dir > 0) conf += 4;
  if (wiki && (c.sources || []).includes('trending') && analyzeWiki(wiki).dir < 0) conf -= 6;
  conf = Math.round(clamp(conf, 35, 97));
  return { confidence: conf, confidenceLabel: conf >= 80 ? 'High' : conf >= 60 ? 'Medium' : 'Low' };
}

async function trendFor(c, caches) {
  const [wikiRes, aniRes] = await Promise.allSettled([
    caches.wiki.get(titleKey(c)) || wikiFor(c),
    isAnimeItem(c) ? (caches.anilist.get(titleKey(c)) || anilistFor(c)) : Promise.resolve(null),
  ]);
  const wiki = wikiRes.status === 'fulfilled' ? wikiRes.value : null;
  const ani = aniRes.status === 'fulfilled' ? aniRes.value : null;
  if (wiki) caches.wiki.set(titleKey(c), wiki);
  if (ani) caches.anilist.set(titleKey(c), ani);
  const analysis = wiki ? analyzeWiki(wiki) : null;
  const sources = [{
    name: 'TMDB',
    detail: `${c.rating ? c.rating.toFixed(1) : '—'}/10 · ${formatCount(c.votes)} votes${(c.sources || []).includes('trending') ? ' · trending this week' : ''}`,
  }];
  if (wiki) sources.push({ name: 'Wikipedia', detail: `${formatCount(analysis.total)} views · 90 days` });
  if (ani) sources.push({ name: 'AniList', detail: `${ani.averageScore ? `${ani.averageScore}%` : '—'}${ani.trending ? ` · trending #${ani.trending}` : ''}` });
  let label, summary, series = [];
  if (analysis) {
    label = analysis.label;
    summary = analysis.summary;
    series = wiki.series;
  } else if ((c.sources || []).includes('trending')) {
    label = 'moving on TMDB';
    summary = 'TMDB has it in this week\'s trending set, but public interest-over-time data was too thin for a graph.';
  } else if (c.date && c.date >= daysAgo(150)) {
    label = 'just landed';
    summary = 'It is new enough that the public trend line has not formed yet. Treat this as an early read.';
  } else {
    label = 'low public signal';
    summary = 'I could not find a reliable public trend series. The pick is based on ratings, the premise and your taste.';
  }
  const conf = confidenceFor(c, wiki, ani);
  return { label, summary, series, sources, ...conf };
}

function buildPick(c, slot, slotLabel, profile, mood, moods, trend) {
  const p = {
    slot,
    slotLabel,
    item: {
      id: c.id, kind: c.kind, title: c.title, date: c.date, poster: c.poster, backdrop: c.backdrop,
      rating: c.rating, votes: c.votes, pop: c.pop, lang: c.lang, genres: c.genres, overview: c.overview,
      runtime: c.runtime, seasons: c.seasons, tagline: c.tagline, keywords: c.keywords,
    },
    pitch: pitchFor(c, mood, moods),
    why: whyFor(c, profile, mood, moods),
    skipIf: skipFor(c),
    trend,
  };
  p.convince = [
    firstSentence(c.overview, 340) || 'The premise is the hook.',
    c.keywords && c.keywords.length ? `It is working with ${c.keywords.slice(0, 3).join(', ')}.` : '',
    p.why,
    `Confidence: ${trend.confidence}% (${trend.confidenceLabel.toLowerCase()}). ${trend.summary}`,
    p.skipIf,
  ].filter(Boolean).join(' ');
  return p;
}

function createAssistant({ getClient } = {}) {
  const caches = { wiki: new Map(), anilist: new Map(), detail: new Map() };

  async function recommend(req = {}) {
    const client = getClient && getClient();
    if (!client) throw new Error('NO_KEY');
    const mode = req.mode === 'anime' ? 'anime' : 'main';
    const get = (path, params) => Promise.race([
      client.get(path, params),
      new Promise((_, reject) => setTimeout(() => reject(new Error('TMDB timeout')), 15000)),
    ]);
    const moodIds = (Array.isArray(req.moods) && req.moods.length ? req.moods : [req.mood]).filter((m) => MOODS[m]);
    const moods = moodIds.map((m) => MOODS[m]);
    const mood = moodIds[0] || '';
    const kindFilter = req.kind === 'movie' || req.kind === 'tv' ? req.kind : '';
    const langFilter = /^[a-z]{2}$/.test(String(req.lang || '')) ? String(req.lang) : '';
    const withLang = (q) => (langFilter ? { ...q, with_original_language: langFilter } : q);
    const profile = req.profile && typeof req.profile === 'object' ? req.profile : {};
    const exclude = new Set((req.exclude || []).map(String));
    for (const x of profile.watched || []) exclude.add(`${x.kind}:${x.id}`);
    for (const x of profile.loved || []) exclude.add(`${x.kind}:${x.id}`);
    for (const x of profile.rewatched || []) exclude.add(`${x.kind}:${x.id}`);
    for (const x of profile.abandoned || []) exclude.add(`${x.kind}:${x.id}`);

    const newTv = { sort_by: 'popularity.desc', 'first_air_date.gte': daysAgo(150), 'vote_count.gte': 10, include_adult: false, language: 'en-US' };
    const newMovie = { sort_by: 'popularity.desc', 'primary_release_date.gte': daysAgo(180), 'vote_count.gte': 10, include_adult: false, language: 'en-US' };
    const acclaimedTv = { sort_by: 'vote_average.desc', 'vote_count.gte': 400, 'vote_average.gte': 7.4, include_adult: false, language: 'en-US' };
    const acclaimedMovie = { sort_by: 'vote_average.desc', 'vote_count.gte': 600, 'vote_average.gte': 7.4, include_adult: false, language: 'en-US' };
    const trendingKind = kindFilter || (mode === 'anime' ? 'tv' : 'all');
    const tasks = [
      get(`/trending/${trendingKind}/week`, { language: 'en-US' }).then((r) => ({ source: 'trending', kind: kindFilter || (mode === 'anime' ? 'tv' : null), results: r.results || [] })),
    ];
    if (kindFilter !== 'movie') {
      tasks.push(get('/discover/tv', withLang(newTv)).then((r) => ({ source: 'new', kind: 'tv', results: r.results || [] })));
      tasks.push(get('/discover/tv', withLang(acclaimedTv)).then((r) => ({ source: 'acclaimed', kind: 'tv', results: r.results || [] })));
    }
    if (kindFilter !== 'tv') {
      tasks.push(get('/discover/movie', withLang(newMovie)).then((r) => ({ source: 'new', kind: 'movie', results: r.results || [] })));
      tasks.push(get('/discover/movie', withLang(acclaimedMovie)).then((r) => ({ source: 'acclaimed', kind: 'movie', results: r.results || [] })));
    }
    if (mode === 'anime' && kindFilter !== 'movie' && (!langFilter || langFilter === 'ja')) {
      tasks.push(get('/discover/tv', { with_genres: 16, with_original_language: 'ja', sort_by: 'popularity.desc', 'vote_count.gte': 20, include_adult: false, language: 'en-US' }).then((r) => ({ source: 'discover', kind: 'tv', results: r.results || [] })));
      tasks.push(get('/discover/tv', { with_genres: 16, with_original_language: 'ja', sort_by: 'vote_average.desc', 'vote_count.gte': 50, 'vote_average.gte': 7, include_adult: false, language: 'en-US' }).then((r) => ({ source: 'acclaimed', kind: 'tv', results: r.results || [] })));
    }
    for (const loved of (profile.loved || []).slice(0, 3)) {
      if (!loved || !['movie', 'tv'].includes(loved.kind) || !loved.id) continue;
      if (kindFilter && loved.kind !== kindFilter) continue;
      tasks.push(get(`/${loved.kind}/${loved.id}/recommendations`, { language: 'en-US' })
        .then((r) => ({ source: 'similar', kind: loved.kind, results: r.results || [] })));
    }
    const settled = await Promise.allSettled(tasks);
    const map = new Map();
    for (const s of settled) {
      if (s.status !== 'fulfilled') continue;
      const group = s.value;
      for (const raw of group.results) {
        const kind = group.kind || raw.media_type;
        const c = normalize(raw, kind, group.source);
        if (!c) continue;
        if (kindFilter && c.kind !== kindFilter) continue;
        if (langFilter && c.original_language !== langFilter) continue;
        if (mode === 'anime' ? !isAnimeRaw(raw) : isAnimeRaw(raw)) continue;
        const key = titleKey(c);
        if (exclude.has(key)) continue;
        const prev = map.get(key);
        if (prev) {
          if (!prev.sources.includes(group.source)) prev.sources.push(group.source);
          prev.source = prev.source === 'trending' ? prev.source : group.source;
          continue;
        }
        map.set(key, c);
      }
    }
    let candidates = [...map.values()];
    if (!candidates.length) throw new Error('NO_MATCH');

    for (const c of candidates) c._score = score(c, moods, profile);
    candidates.sort((a, b) => b._score - a._score);
    const top = candidates.slice(0, 16);

    const detailed = [];
    for (let i = 0; i < top.length; i += 4) {
      const chunk = top.slice(i, i + 4);
      const results = await Promise.allSettled(chunk.map(async (c) => {
        const key = titleKey(c);
        if (caches.detail.has(key)) return { ...c, ...caches.detail.get(key) };
        const d = await detail({ get }, c);
        caches.detail.set(key, d);
        return d;
      }));
      for (const r of results) if (r.status === 'fulfilled' && r.value) {
        const c = r.value;
        if (kindFilter && c.kind !== kindFilter) continue;
        if (langFilter && c.original_language !== langFilter) continue;
        if (mode === 'anime' ? !isAnimeItem(c) : isAnimeItem(c)) continue;
        c._score = score(c, moods, profile);
        detailed.push(c);
      }
    }
    candidates = detailed.length ? detailed : top;
    candidates.sort((a, b) => b._score - a._score);
    if (!candidates.length) throw new Error('NO_MATCH');

    const used = new Set();
    const pops = candidates.map((c) => c.pop).sort((a, b) => a - b);
    const medianPop = pops[Math.floor(pops.length / 2)] || 0;
    const safePool = candidates.filter((c) => c.votes >= 300 || c.pop >= medianPop || (c.sources || []).includes('trending'));
    const safe = (safePool.length ? safePool : candidates)
      .map((c) => ({ c, s: c._score + Math.log10(c.pop + 1) * 8 + (c.votes >= 1000 ? 6 : 0) }))
      .sort((a, b) => b.s - a.s)[0].c;
    used.add(titleKey(safe));
    const usedTitles = new Set([norm(safe.title)]);
    const rest = candidates.filter((c) => !used.has(titleKey(c)) && !usedTitles.has(norm(c.title)));
    const wild = rest
      .map((c) => ({ c, s: c._score * 0.72 + contrastScore(c, safe, profile) * 4 + ((c.sources || []).includes('trending') ? 8 : 0) }))
      .sort((a, b) => b.s - a.s)[0];
    if (wild) { used.add(titleKey(wild.c)); usedTitles.add(norm(wild.c.title)); }
    const deepPool = rest.filter((c) => !used.has(titleKey(c)) && !usedTitles.has(norm(c.title)) && (c.pop <= (pops[Math.floor(pops.length * 0.4)] || medianPop) || c.votes < 800));
    const deep = (deepPool.length ? deepPool : rest.filter((c) => !used.has(titleKey(c)) && !usedTitles.has(norm(c.title))))
      .map((c) => ({ c, s: c._score + (c.rating >= 7.5 ? 8 : 0) - Math.log10(c.pop + 1) * 2 }))
      .sort((a, b) => b.s - a.s)[0];
    if (deep) { used.add(titleKey(deep.c)); usedTitles.add(norm(deep.c.title)); }
    const picksRaw = [safe, wild && wild.c, deep && deep.c].filter(Boolean);
    const slotMeta = [
      { slot: 'safe', label: 'The safe bet' },
      { slot: 'wildcard', label: 'The wildcard' },
      { slot: 'deepCut', label: 'The deep cut' },
    ];
    for (let i = picksRaw.length; i < 3; i++) {
      const next = candidates.find((c) => !used.has(titleKey(c)) && !usedTitles.has(norm(c.title)));
      if (!next) break;
      used.add(titleKey(next));
      usedTitles.add(norm(next.title));
      picksRaw.push(next);
    }

    const trends = await Promise.all(picksRaw.slice(0, 3).map((c) => trendFor(c, caches).catch(() => ({
      label: 'low public signal', summary: 'Trend lookup failed; this pick is based on ratings and your taste.',
      series: [], sources: [{ name: 'TMDB', detail: `${c.rating ? c.rating.toFixed(1) : '—'}/10 · ${formatCount(c.votes)} votes` }],
      confidence: 45, confidenceLabel: 'Low',
    }))));
    const picks = picksRaw.slice(0, 3).map((c, i) => buildPick(c, slotMeta[i].slot, slotMeta[i].label, profile, mood, moods, trends[i]));
    return {
      picks,
      memory: memoryFor(profile),
      mood: mood || '',
      moods: moodIds,
      kind: kindFilter,
      lang: langFilter,
      together: moodIds.length > 1,
      generatedAt: Date.now(),
    };
  }

  return { recommend };
}

module.exports = { createAssistant, MOODS };


