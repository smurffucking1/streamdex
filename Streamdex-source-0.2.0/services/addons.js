'use strict';
const crypto = require('crypto');

// Addon URLs often embed API keys (debrid setups), so they never leave this process:
// the renderer only ever sees a uid, the addon's name and its host.

const SCOPES = ['both', 'main', 'anime'];
const ID_RE = /^[A-Za-z0-9:_.-]{1,64}$/;
const HASH_RE = /^[a-f0-9]{40}$/i;
// Aggregator addons (AIOStreams and similar) query many sources themselves and can take 20-30s; Stremio waits for them too.
const STREAM_MS = 45000;
const HEADER_NAME_RE = /^[A-Za-z0-9-]{1,64}$/;

const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '');
const httpUrl = (v) => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };

function baseOf(input) {
  const raw = String(input || '').trim().replace(/^stremio:\/\//i, 'https://');
  let u;
  try { u = new URL(raw); } catch { throw new Error('That is not a valid URL.'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Addon URLs must start with https:// or stremio://');
  const path = u.pathname.replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
  // Query strings are kept: some addon configurators put the debrid/API key there.
  return `${u.origin}${path}${u.search}`;
}

// Build a resource URL for a base that may carry a query-string API key.
function resourceUrl(base, suffix) {
  try {
    const u = new URL(base);
    const path = u.pathname.replace(/\/+$/, '');
    return `${u.origin}${path}${suffix}${u.search}`;
  } catch { return `${base}${suffix}`; }
}

async function fetchJson(url, ms = 12000, maxBytes = 8e6) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > maxBytes) throw new Error('Response too large');
  try { return JSON.parse(text); } catch { throw new Error('Not valid JSON'); }
}

function slimManifest(m) {
  if (!m || typeof m !== 'object' || typeof m.id !== 'string' || typeof m.name !== 'string' || !Array.isArray(m.resources)) {
    throw new Error('That URL did not return a valid Stremio addon manifest.');
  }
  const resources = m.resources.map((r) => (typeof r === 'string' ? r
    : r && typeof r.name === 'string' ? { name: r.name, types: Array.isArray(r.types) ? r.types.map(String) : undefined,
      idPrefixes: Array.isArray(r.idPrefixes) ? r.idPrefixes.map(String) : undefined } : null)).filter(Boolean);
  return {
    id: str(m.id, 200), name: str(m.name, 80), version: str(String(m.version || ''), 20), description: str(m.description, 300),
    resources, types: Array.isArray(m.types) ? m.types.map(String) : undefined,
    idPrefixes: Array.isArray(m.idPrefixes) ? m.idPrefixes.map(String) : undefined,
  };
}

// Which request type to use for this addon, or null if it can't answer for this id.
// Anime-only addons sometimes declare type "anime" instead of "series".
function pickType(m, resource, wanted, id) {
  for (const r of m.resources) {
    const name = typeof r === 'string' ? r : r.name;
    if (name !== resource) continue;
    const types = (typeof r === 'object' && r.types) || m.types;
    const prefixes = (typeof r === 'object' && r.idPrefixes) || m.idPrefixes;
    if (prefixes && prefixes.length && !prefixes.some((p) => id.startsWith(p))) continue;
    if (!types) return wanted;
    if (types.includes(wanted)) return wanted;
    if (wanted === 'series' && id.startsWith('kitsu:') && types.includes('anime')) return 'anime';
  }
  return null;
}

function cleanHeaders(h) {
  const out = {};
  if (!h || typeof h !== 'object') return out;
  for (const [k, v] of Object.entries(h)) {
    if (HEADER_NAME_RE.test(k) && typeof v === 'string' && v.length < 2000 && !/[\r\n]/.test(v)) out[k] = v;
  }
  return out;
}

function normalizeStreams(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, 100).filter((s) => s && typeof s === 'object').map((s) => {
    const hints = s.behaviorHints && typeof s.behaviorHints === 'object' ? s.behaviorHints : {};
    const proxy = hints.proxyHeaders && typeof hints.proxyHeaders === 'object' ? hints.proxyHeaders.request : null;
    return {
      name: str(s.name, 120), title: str(s.title || s.description, 600),
      url: httpUrl(s.url),
      infoHash: HASH_RE.test(s.infoHash || '') ? s.infoHash.toLowerCase() : '',
      headers: cleanHeaders(proxy),
      bingeGroup: str(hints.bingeGroup, 200),
      subtitles: (Array.isArray(s.subtitles) ? s.subtitles : []).slice(0, 10)
        .map((x) => ({ url: httpUrl(x && x.url), lang: str(x && x.lang, 20) })).filter((x) => x.url),
      externalUrl: httpUrl(s.externalUrl),
    };
  }).filter((s) => s.url || s.infoHash || s.externalUrl);
}

const sameLang = (a, b) => !!a && !!b && a.toLowerCase().slice(0, 2) === b.toLowerCase().slice(0, 2);

function createAddonManager({ read, write }) {
  const all = () => read() || [];
  const view = (a) => ({
    uid: a.uid, name: a.manifest.name, version: a.manifest.version, description: a.manifest.description,
    host: new URL(a.base).host, scope: a.scope, enabled: a.enabled,
    streams: a.manifest.resources.some((r) => (typeof r === 'string' ? r : r.name) === 'stream'),
  });
  const find = (uid) => all().find((a) => a.uid === uid);

  return {
    list: () => all().map(view),

    async add(url, scope) {
      if (!SCOPES.includes(scope)) scope = 'both';
      const base = baseOf(url);
      if (all().some((a) => a.base === base)) throw new Error('That addon is already installed.');
      let manifest;
      try { manifest = slimManifest(await fetchJson(resourceUrl(base, '/manifest.json'))); }
      catch (e) { throw new Error(/valid Stremio/.test(e.message) ? e.message : `Could not load the manifest (${e.message}).`); }
      const entry = { uid: crypto.randomUUID(), base, scope, enabled: true, manifest };
      write([...all(), entry]);
      return view(entry);
    },

    remove(uid) { write(all().filter((a) => a.uid !== uid)); },

    // Reorder priority: addons higher in the list are asked first.
    move(uid, delta) {
      const list = all();
      const i = list.findIndex((a) => a.uid === uid);
      if (i < 0) throw new Error('Unknown addon.');
      const j = Math.min(list.length - 1, Math.max(0, i + (Number(delta) < 0 ? -1 : 1)));
      if (i === j) return view(list[i]);
      [list[i], list[j]] = [list[j], list[i]];
      write(list);
      return view(list[j]);
    },

    // Replace the manifest link (and therefore any debrid/API key embedded in it)
    // without exposing the old URL to the renderer.
    async setUrl(uid, url) {
      const list = all();
      const a = list.find((x) => x.uid === uid);
      if (!a) throw new Error('Unknown addon.');
      const base = baseOf(url);
      if (list.some((x) => x.uid !== uid && x.base === base)) throw new Error('That addon is already installed.');
      let manifest;
      try { manifest = slimManifest(await fetchJson(resourceUrl(base, '/manifest.json'))); }
      catch (e) { throw new Error(/valid Stremio/.test(e.message) ? e.message : `Could not load the manifest (${e.message}).`); }
      a.base = base;
      a.manifest = manifest;
      write(list);
      return view(a);
    },

    // Re-fetch the manifest so the user can verify a replaced link without restarting.
    async test(uid) {
      const a = find(uid);
      if (!a) throw new Error('Unknown addon.');
      const manifest = slimManifest(await fetchJson(resourceUrl(a.base, '/manifest.json'), 12000));
      return {
        ok: true,
        name: manifest.name,
        version: manifest.version,
        host: new URL(a.base).host,
        streams: manifest.resources.some((r) => (typeof r === 'string' ? r : r.name) === 'stream'),
      };
    },

    update(uid, patch) {
      const list = all();
      const a = list.find((x) => x.uid === uid);
      if (!a) throw new Error('Unknown addon.');
      if (patch && SCOPES.includes(patch.scope)) a.scope = patch.scope;
      if (patch && typeof patch.enabled === 'boolean') a.enabled = patch.enabled;
      write(list);
      return view(a);
    },

    // Tries each candidate id in order; the first one that gets any streams wins.
    //   onGroup(used, group, total) fires as each addon answers, so slow addons don't hold back fast ones.
    //   opts.firstUrl: resolve as soon as one addon has a directly playable stream (used by one-click Continue).
    async streams(mode, candidates, onGroup, opts = {}) {
      const usable = all().filter((a) => a.enabled && (a.scope === 'both' || a.scope === mode));
      const tried = [];
      let groups = [];
      for (const c of candidates) {
        if (!ID_RE.test(c.id)) continue;
        const eligible = usable.map((a) => ({ a, type: pickType(a.manifest, 'stream', c.type, c.id) })).filter((x) => x.type);
        if (!eligible.length) continue;
        tried.push({ id: c.id, label: c.label });
        const tasks = eligible.map(async ({ a, type }) => {
          let g;
          try {
            const json = await fetchJson(resourceUrl(a.base, `/stream/${type}/${c.id}.json`), STREAM_MS);
            g = { addon: a.manifest.name, streams: normalizeStreams(json && json.streams) };
          } catch (e) { g = { addon: a.manifest.name, streams: [], error: e.name === 'TimeoutError' ? `no answer after ${STREAM_MS / 1000}s` : e.message }; }
          if (onGroup) { try { onGroup({ id: c.id, label: c.label, type: c.type }, g, eligible.length); } catch { /* listener is optional */ } }
          return g;
        });
        if (opts.firstUrl) {
          groups = await new Promise((resolve) => {
            const done = []; let left = tasks.length;
            for (const t of tasks) t.then((g) => { done.push(g); left -= 1; if (left === 0 || g.streams.some((x) => x.url)) resolve(done.slice()); });
          });
        } else groups = await Promise.all(tasks);
        if (groups.some((g) => g.streams.length)) return { used: { id: c.id, label: c.label, type: c.type }, groups, tried, addons: usable.length };
      }
      return { used: null, groups, tried, addons: usable.length };
    },

    // Subtitle URLs in the wanted language from every subtitle-capable addon (best effort, capped).
    async subtitles(mode, type, id, lang) {
      if (!ID_RE.test(id)) return [];
      const usable = all().filter((a) => a.enabled && (a.scope === 'both' || a.scope === mode));
      const found = await Promise.all(usable.map(async (a) => {
        const t = pickType(a.manifest, 'subtitles', type, id);
        if (!t) return [];
        try {
          const json = await fetchJson(resourceUrl(a.base, `/subtitles/${t}/${id}.json`), 6000);
          return (Array.isArray(json && json.subtitles) ? json.subtitles : []).slice(0, 30)
            .map((s) => ({ url: httpUrl(s && s.url), lang: str(s && s.lang, 20) })).filter((s) => s.url && sameLang(s.lang, lang));
        } catch { return []; }
      }));
      return found.flat().slice(0, 4);
    },
  };
}

module.exports = { createAddonManager, normalizeStreams, pickType, baseOf, sameLang, cleanHeaders, SCOPES };
