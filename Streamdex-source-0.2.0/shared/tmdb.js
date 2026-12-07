// Minimal TMDB v3 client. Shared by the Electron main process and the Stremio addon.
// Accepts either a v3 API key (32 chars) or a v4 "API Read Access Token" (long JWT).
const BASE = 'https://api.themoviedb.org/3';

function createClient(key) {
  if (!key) throw new Error('Missing TMDB API key');
  const isBearer = key.length > 40;

  async function get(path, params = {}) {
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    }
    const headers = { accept: 'application/json' };
    if (isBearer) headers.Authorization = `Bearer ${key}`;
    else url.searchParams.set('api_key', key);

    const res = await fetch(url, { headers });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`TMDB ${res.status}: ${body.slice(0, 200)}`);
    }
    return res.json();
  }
  return { get };
}

module.exports = { createClient };
