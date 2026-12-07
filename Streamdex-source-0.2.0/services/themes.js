'use strict';

// Player themes. Every colour is a 6-digit hex (no #). These drive the mpv UI (streamdex-ui.lua):
//   accent  seek bar, volume bar, hover highlights
//   panel   popup menus (subtitles / audio / speed) and their border
//   panel2  selected / hovered rows and the - / + buttons
//   border  1px outline around popups
//   text    main text and icons drawn over the video
//   muted   secondary text
//   good    the "selected" dot and the check mark in notifications
//
// Add a theme by adding an entry here. Use the same id as your app theme and it is picked up automatically.
const THEMES = {
  streamdex: { name: 'Streamdex',  accent: 'e50914', panel: '141414', panel2: '262626', border: '333333', text: 'f2f2f2', muted: '9a9a9a', good: '2ecc71' },
  anime:     { name: 'Anime',      accent: '8f7bff', panel: '11101e', panel2: '1f1d33', border: '2e2b4a', text: 'f2f2f2', muted: '9a9ab5', good: '2ecc71' },
  midnight:  { name: 'Midnight',   accent: '7b5bf5', panel: '0f0f1e', panel2: '1b1b2e', border: '2a2a45', text: 'f4f4ff', muted: '8d8da8', good: '2ecc71' },
  ocean:     { name: 'Ocean',      accent: '0ea5e9', panel: '0a1620', panel2: '14283a', border: '1f3a52', text: 'eef8ff', muted: '8aa4b8', good: '34d399' },
  emerald:   { name: 'Emerald',    accent: '10b981', panel: '0a1612', panel2: '132a22', border: '1d3d32', text: 'effff8', muted: '86a89a', good: '10b981' },
  sunset:    { name: 'Sunset',     accent: 'f97316', panel: '170f0a', panel2: '2a1a10', border: '3d2616', text: 'fff4ec', muted: 'b09480', good: '84cc16' },
  rose:      { name: 'Rose',       accent: 'f43f5e', panel: '180d12', panel2: '2b1620', border: '40202e', text: 'fff1f3', muted: 'b08a96', good: '2ecc71' },
  gold:      { name: 'Gold',       accent: 'eab308', panel: '15130a', panel2: '27230f', border: '3a3417', text: 'fffbea', muted: 'a89f78', good: '84cc16' },
  mono:      { name: 'Monochrome', accent: 'f5f5f5', panel: '121212', panel2: '222222', border: '363636', text: 'f5f5f5', muted: '8f8f8f', good: 'd4d4d4' },
};

const DEFAULT_BY_MODE = { main: 'streamdex', anime: 'anime' };
const KEYS = ['accent', 'panel', 'panel2', 'border', 'text', 'muted', 'good'];
const hex6 = (v) => (/^#?[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).replace('#', '').toLowerCase() : null);

// input can be: a theme id ('midnight'), a bare accent colour ('#ff8800'),
// or an object { id?: 'midnight', accent?: '...', panel?: '...', ... } whose colours override the base theme.
// Anything missing or invalid falls back to the default theme for the current mode.
function resolveTheme(input, mode) {
  const fallback = THEMES[DEFAULT_BY_MODE[mode]] || THEMES.streamdex;
  let base = fallback, over = {};
  if (typeof input === 'string') {
    if (THEMES[input]) base = THEMES[input];
    else if (hex6(input)) over = { accent: input };
  } else if (input && typeof input === 'object') {
    if (typeof input.id === 'string' && THEMES[input.id]) base = THEMES[input.id];
    over = input;
  }
  const out = {};
  for (const k of KEYS) out[k] = hex6(over[k]) || base[k];
  return out;
}

module.exports = { THEMES, resolveTheme, DEFAULT_BY_MODE };
