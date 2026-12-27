'use strict';
// Community-sourced opening/ending timestamps for anime (api.aniskip.com), looked up by MyAnimeList id + episode.
// Only used to find where the ENDING starts, so Streamdex can offer (or start) the next episode instead of
// playing the credits. Best effort: any failure just means "no timestamp", and the player falls back to
// chapters in the file, then to "the last N seconds".
const API = 'https://api.aniskip.com/v2/skip-times';
const TYPES = new Set(['ed', 'mixed-ed']);

// Returns { start, length } (seconds; length = the episode length the timestamp was made for, 0 if unknown) or null.
async function creditsStart(mal, episode, fetchFn = (...a) => fetch(...a)) {
  mal = Number(mal); episode = Number(episode);
  if (!Number.isInteger(mal) || mal <= 0 || !Number.isInteger(episode) || episode <= 0) return null;
  // The API takes repeated `types` parameters; some deployments want the bracket form, so try both.
  const queries = ['types=ed&types=mixed-ed', 'types[]=ed&types[]=mixed-ed'];
  for (const q of queries) {
    try {
      const res = await fetchFn(`${API}/${mal}/${episode}?${q}&episodeLength=0`, {
        signal: AbortSignal.timeout(6000), headers: { accept: 'application/json' },
      });
      if (!res.ok) continue;
      const hit = pick(await res.json());
      if (hit) return hit;
    } catch { /* try the next form */ }
  }
  return null;
}

function pick(json) {
  if (!json || json.found !== true || !Array.isArray(json.results)) return null;
  let best = null;
  for (const r of json.results) {
    const iv = r && r.interval;
    if (!r || !TYPES.has(r.skipType) || !iv) continue;
    const start = Number(iv.startTime);
    if (!Number.isFinite(start) || start < 60) continue;       // an "ending" in the first minute is bad data
    if (!best || start < best.start) best = { start, length: Number(r.episodeLength) > 0 ? Number(r.episodeLength) : 0 };
  }
  return best;
}

async function intro(mal, episode, fetchFn = (...a) => fetch(...a)) {
  try {
    const res = await fetchFn(`${API}/${Number(mal)}/${Number(episode)}?types[]=op&types[]=mixed-op&episodeLength=0`, {
      signal: AbortSignal.timeout(6000), headers: { accept: 'application/json' },
    });
    if (!res.ok) return null;
    const hit = ((await res.json()).results || []).map((r) => r.interval || {}).find((v) => v.endTime > v.startTime);
    return hit ? { start: Number(hit.startTime), end: Number(hit.endTime) } : null;
  } catch { return null; }
}

module.exports = { creditsStart, intro, pick };
