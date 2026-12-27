const { app, BrowserWindow, ipcMain, shell, dialog, session, screen, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { createClient } = require('./shared/tmdb');
const { normalizeStore } = require('./services/library');
const { createAddonManager, cleanHeaders } = require('./services/addons');
const { createAnimeMap } = require('./services/animemap');
const { createMpv } = require('./services/mpv');
const { createPlayerWindow } = require('./services/player-window');
const { clearWindowBorder } = require('./services/win-border');
const { createAssistant } = require('./services/assistant');
const { resolveTheme, THEMES, DEFAULT_BY_MODE } = require('./services/themes');
const aniskip = require('./services/aniskip');

const userFile = (name) => path.join(app.getPath('userData'), name);
const readJson = (name, fallback) => {
  try {
    const raw = fs.readFileSync(userFile(name), 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch { return fallback; }
};

// Windows Chromium can flash the whole window black when it loses focus on some D3D11
// drivers. Software compositing avoids that; mpv has its own GPU path for the video.
// The preference is on by default and can be disabled in Settings → Playback.
if (process.platform === 'win32') {
  let gpuCompat = true;
  try {
    const lib = readJson('library.json', {});
    gpuCompat = !(lib && lib.shared && lib.shared.disableGpuCompositing === false);
  } catch { /* first run: keep the stable software UI */ }
  if (gpuCompat) {
    app.disableHardwareAcceleration();
    app.commandLine.appendSwitch('disable-gpu-compositing');
    app.commandLine.appendSwitch('disable-direct-composition');
    app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  }
}
// Written to a temp file and renamed, so a crash mid-write can't leave a half-written library behind.
const writeJson = (name, data) => {
  const f = userFile(name), tmp = `${f}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, f);
};

const addons = createAddonManager({
  read: () => readJson('config.json', {}).addons || [],
  write: (list) => writeJson('config.json', { ...readJson('config.json', {}), addons: list }),
});
const animeMap = createAnimeMap({ file: userFile('anime-map.json') });
// Folders searched for a bundled/portable mpv before PATH: the Streamdex folder, its data folder, and (installed builds) the folder of the exe.
const mpvDirs = [__dirname, app.getPath('userData'), ...(app.isPackaged ? [path.dirname(process.execPath)] : [])];
const mpv = createMpv({ getPath: () => String(readJson('config.json', {}).mpvPath || ''), dirs: mpvDirs });
// Keyboard events go to the host BrowserWindow, not to mpv's child window, so forward them.
const MPV_KEYS = {
  ' ': 'SPACE', Escape: 'ESC',
  ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ArrowDown: 'DOWN',
  Home: 'HOME', End: 'END', PageUp: 'PGUP', PageDown: 'PGDWN', Backspace: 'BACKSPACE', Enter: 'ENTER',
};
function forwardPlayerKey(input) {
  if (!input || input.type !== 'keyDown' || input.control || input.alt || input.meta) return false;
  let key = MPV_KEYS[input.key] || input.key;
  if (typeof key !== 'string') return false;
  if (key.length === 1) key = key.toLowerCase();
  if (!/^[a-z0-9]$|^(SPACE|ESC|LEFT|RIGHT|UP|DOWN|ENTER|HOME|END|PGUP|PGDWN|BACKSPACE)$/.test(key)) return false;
  return mpv.command('keypress', key);
}
// The native video surface. Electron owns the window; mpv renders into it.
let mainWindow = null;
const playerWindow = createPlayerWindow({
  onKey: forwardPlayerKey,
  // A restore/alt-tab can leave the renderer's layout and the native video out of step, so ask
  // the page to re-measure its player stage whenever the window settles again.
  onResync: () => {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('player:resync');
    } catch { /* the window may be closing */ }
  },
});

let client = null;
function getClient() {
  const key = process.env.TMDB_KEY || readJson('config.json', {}).apiKey;
  if (!key) return null;
  if (!client || client._key !== key) { client = createClient(key); client._key = key; }
  return client;
}

// ----- recommendation assistant memory -----
const EMPTY_ASSISTANT = () => ({ version: 1, feedback: {}, plays: {}, moods: {}, updatedAt: 0 });
function readAssistant() {
  const raw = readJson('assistant.json', null);
  if (!raw || typeof raw !== 'object') return EMPTY_ASSISTANT();
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  return {
    version: 1,
    feedback: obj(raw.feedback),
    plays: obj(raw.plays),
    moods: obj(raw.moods),
    updatedAt: Number(raw.updatedAt) || 0,
  };
}
function writeAssistant(s) {
  const trim = (o, max) => {
    const entries = Object.entries(o).sort((a, b) => (Number(b[1] && b[1].at) || 0) - (Number(a[1] && a[1].at) || 0));
    return Object.fromEntries(entries.slice(0, max));
  };
  const out = {
    version: 1,
    feedback: trim(s.feedback || {}, 800),
    plays: trim(s.plays || {}, 1200),
    moods: s.moods || {},
    updatedAt: Date.now(),
  };
  try { writeJson('assistant.json', out); } catch { /* the assistant can still work in memory */ }
  return out;
}
const assistant = createAssistant({ getClient });

// Remember where the app was, and whether it was maximised/fullscreen.
const WINDOW_MIN = { width: 800, height: 600 };
function validWindowBounds(b) {
  if (!b || typeof b !== 'object') return null;
  const width = Math.round(Number(b.width)), height = Math.round(Number(b.height));
  const x = Math.round(Number(b.x)), y = Math.round(Number(b.y));
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  if (width < WINDOW_MIN.width || height < WINDOW_MIN.height) return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const visible = screen.getAllDisplays().some((d) => {
    const w = d.workArea;
    return x + width > w.x + 48 && x < w.x + w.width - 48 && y + height > w.y + 24 && y < w.y + w.height - 24;
  });
  return visible ? { x, y, width, height } : null;
}
function windowState(win) {
  if (!win || win.isDestroyed()) return null;
  if (win.isFullScreen() || win.isMaximized()) {
    try { return win.getNormalBounds(); } catch { return win.getBounds(); }
  }
  return win.getBounds();
}
function saveWindowState(win) {
  if (!win || win.isDestroyed() || win.isMinimized()) return;
  const bounds = windowState(win);
  if (!bounds) return;
  // Prefer the state the user asked for. Windows can briefly drop a fullscreen window during
  // an alt-tab; saving that transient state made the app reopen windowed next time.
  const fullscreen = typeof win.__streamdexWantFullscreen === 'boolean'
    ? win.__streamdexWantFullscreen
    : win.isFullScreen();
  try {
    writeJson('window.json', {
      bounds,
      maximized: fullscreen ? false : win.isMaximized(),
      fullscreen,
    });
  } catch { /* not critical */ }
}

// Fullscreen is owned by the app (the native title bar is hidden), so keep the requested state
// separate from what Windows reports. Alt-tabbing a frameless window sometimes drops it out of
// fullscreen without the user asking; restore it when the window is focused again.
function setAppFullscreen(win, on) {
  if (!win || win.isDestroyed()) return false;
  win.__streamdexWantFullscreen = !!on;
  if (win.isFullScreen() !== !!on) {
    try { win.setFullScreen(!!on); } catch { /* ignore */ }
  }
  setTimeout(() => notifyFullscreen(win), 120);
  return true;
}
function ensureAppFullscreen(win) {
  if (!win || win.isDestroyed() || win.isMinimized()) return;
  if (win.__streamdexWantFullscreen !== true || win.isFullScreen()) return;
  try { win.setFullScreen(true); } catch { /* ignore */ }
  setTimeout(() => notifyFullscreen(win), 120);
}
const appFullscreenState = (win) => !!win && (typeof win.__streamdexWantFullscreen === 'boolean'
  ? win.__streamdexWantFullscreen
  : win.isFullScreen());

function createWindow() {
  const isMac = process.platform === 'darwin';
  const library = readJson('library.json', {});
  const rememberWindow = !(library && library.shared && library.shared.rememberWindow === false);
  const saved = rememberWindow ? readJson('window.json', null) : null;
  const bounds = validWindowBounds(saved && saved.bounds);
  const win = new BrowserWindow({
    width: bounds ? bounds.width : 1400,
    height: bounds ? bounds.height : 900,
    ...(bounds ? { x: bounds.x, y: bounds.y } : {}),
    minWidth: WINDOW_MIN.width, minHeight: WINDOW_MIN.height,
    backgroundColor: '#141414',
    autoHideMenuBar: true,
    // A true frameless surface on Windows/Linux: no title bar, no menu bar.
    // macOS keeps its traffic lights, inset into our top bar.
    ...(isMac
      ? { titleBarStyle: 'hidden', trafficLightPosition: { x: 18, y: 21 } }
      : { frame: false }),
    ...(saved && saved.fullscreen ? { fullscreen: true } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  try { win.setMenu(null); win.setMenuBarVisibility(false); } catch { /* not on every platform */ }
  mainWindow = win;
  win.__streamdexWantFullscreen = !!(saved && saved.fullscreen);
  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });
  // Alt-tab can leave a frameless fullscreen window restored; bring the requested state back.
  win.on('focus', () => ensureAppFullscreen(win));
  win.on('restore', () => ensureAppFullscreen(win));
  // A fullscreen exit while the window is focused is intentional (F, Esc, Win+Down); keep it.
  // If Windows drops fullscreen while the window is not focused (alt-tab), remember the request
  // and restore it on focus instead.
  win.on('enter-full-screen', () => { win.__streamdexWantFullscreen = true; });
  let lastBlur = 0;
  win.on('blur', () => { lastBlur = Date.now(); });
  win.on('leave-full-screen', () => {
    // Windows can emit leave-full-screen before blur during an alt-tab, so decide after the
    // focus change has settled: still focused, and not just back from another window, means
    // the user chose to leave fullscreen.
    setTimeout(() => {
      if (win.isDestroyed()) return;
      if (win.isFocused() && Date.now() - lastBlur > 400) win.__streamdexWantFullscreen = false;
    }, 350);
  });
  try { win.webContents.setBackgroundThrottling(false); } catch { /* older Electron */ }
  // Remove the Windows 11 accent border that otherwise outlines frameless/fullscreen windows.
  const clearBorder = () => clearWindowBorder(win);
  win.once('ready-to-show', clearBorder);
  win.on('enter-full-screen', clearBorder);
  win.on('leave-full-screen', clearBorder);
  win.on('maximize', clearBorder);
  win.on('unmaximize', clearBorder);
  setTimeout(clearBorder, 180);
  let saveTimer = null;
  const saveSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowState(win), 260);
  };
  if (rememberWindow) {
    for (const ev of ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(ev, saveSoon);
    win.on('close', () => { clearTimeout(saveTimer); saveWindowState(win); });
  }
  win.once('ready-to-show', () => {
    if (!saved) return;
    if (saved.fullscreen) {
      setAppFullscreen(win, true);
    } else if (saved.maximized) {
      try { win.maximize(); } catch { /* ignore */ }
    }
  });
  // ready-to-show can fire before the frameless window is ready to be maximised; a short
  // fallback makes the remembered window state reliable.
  if (rememberWindow && saved && !saved.fullscreen && saved.maximized) {
    setTimeout(() => { try { if (!win.isMaximized()) win.maximize(); } catch { /* ignore */ } }, 450);
  }
  // The native window buttons disappear in fullscreen, so the renderer shows its own and needs to know.
  const notify = () => notifyFullscreen(win);
  win.on('enter-full-screen', notify);
  win.on('leave-full-screen', notify);
  win.on('maximize', () => win.webContents.send('win:maximized', true));
  win.on('unmaximize', () => win.webContents.send('win:maximized', false));
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

// Windows can miss enter/leave-full-screen for a window that owns a child player surface,
// so this is also called explicitly after a requested toggle.
function notifyFullscreen(win) {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('win:fullscreen', win.isFullScreen());
  // Let the player's Lua UI know, so its fullscreen button and Esc key behave correctly.
  mpv.message('streamdex-appfs', win.isFullScreen() ? 'yes' : 'no');
}

ipcMain.handle('config:status', () => {
  const fromEnv = !!process.env.TMDB_KEY;
  const key = fromEnv ? process.env.TMDB_KEY : (readJson('config.json', {}).apiKey || '');
  return { hasKey: !!key, fromEnv, hint: key ? key.slice(-4) : '' };
});
// Verifies the key against TMDB before saving it. An empty string removes the saved key.
ipcMain.handle('config:save', async (_e, input) => {
  const key = String(input || '').trim();
  const conf = readJson('config.json', {});
  if (!key) { delete conf.apiKey; writeJson('config.json', conf); client = null; return true; }
  try {
    await createClient(key).get('/configuration');
  } catch (err) {
    if (/\b401\b/.test(err.message)) throw new Error('TMDB rejected that key. Check that you copied all of it.');
    throw new Error('Could not verify the key: ' + err.message);
  }
  writeJson('config.json', { ...conf, apiKey: key });
  client = null;
  return true;
});
ipcMain.handle('tmdb:get', async (_e, p, params) => {
  const c = getClient();
  if (!c) throw new Error('NO_KEY');
  if (typeof p !== 'string' || !p.startsWith('/')) throw new Error('Bad path');
  return c.get(p, params);
});
// The library is stored as version 2 (separate Movies & TV and Anime libraries). An older single-library file is
// split on first load, and the original is kept next to it as library.v1.backup.json.
ipcMain.handle('store:get', () => {
  const { store, migrated } = normalizeStore(readJson('library.json', null));
  if (migrated) {
    const old = userFile('library.json'), backup = userFile('library.v1.backup.json');
    try { if (fs.existsSync(old) && !fs.existsSync(backup)) fs.copyFileSync(old, backup); } catch { /* best effort */ }
    writeJson('library.json', store);
  }
  return store;
});
ipcMain.handle('store:set', (_e, data) => {
  if (!data || data.version !== 2) throw new Error('Refusing to save a library in an unknown format.');
  writeJson('library.json', normalizeStore(data).store);
  return true;
});
ipcMain.handle('open:external', (_e, url) => {
  if (typeof url === 'string' && /^https:\/\/(www\.)?(imdb\.com|themoviedb\.org|youtube\.com)\//.test(url)) {
    return shell.openExternal(url);
  }
});

// Opens a title in the Stremio app (deep link); falls back to Stremio Web if the app isn't installed.
// Streamdex only hands over an IMDb id. Which streams exist is decided by whatever is set up inside Stremio.
ipcMain.handle('open:stremio', async (_e, type, id, videoId) => {
  if (!['movie', 'series'].includes(type) || !/^tt\d+$/.test(String(id))) throw new Error('Bad id');
  let p = `${type}/${id}`;
  if (type === 'series' && /^tt\d+:\d+:\d+$/.test(String(videoId || ''))) p += `/${videoId}`;
  try { await shell.openExternal(`stremio:///detail/${p}`); return 'app'; }
  catch { await shell.openExternal(`https://web.stremio.com/#/detail/${p}`); return 'web'; }
});
// ----- addons (URLs stay in this process; the renderer only sees uids, names and hosts) -----
const cleanMsg = (e) => String((e && e.message) || e);
ipcMain.handle('addons:list', () => addons.list());
ipcMain.handle('addons:add', (_e, url, scope) => addons.add(String(url || ''), String(scope || 'both')));
ipcMain.handle('addons:remove', (_e, uid) => { addons.remove(String(uid)); return true; });
ipcMain.handle('addons:move', (_e, uid, delta) => addons.move(String(uid), Number(delta)));
ipcMain.handle('addons:update', (_e, uid, patch) => addons.update(String(uid), patch || {}));
ipcMain.handle('addons:setUrl', (_e, uid, url) => addons.setUrl(String(uid), String(url || '')));
ipcMain.handle('addons:test', (_e, uid) => addons.test(String(uid)));

const int = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };

// Streams for one movie or episode. Movies & TV use the IMDb id; Anime maps the TMDB id to Kitsu ids first.
ipcMain.handle('streams:get', async (e, q) => {
  if (!q || !['main', 'anime'].includes(q.mode) || !['movie', 'tv'].includes(q.kind)) throw new Error('Bad request');
  const tmdbId = int(q.tmdbId, 1, 1e9);
  const isTv = q.kind === 'tv';
  const season = isTv ? int(q.season, 0, 999) : null, episode = isTv ? int(q.episode, 1, 99999) : null;
  const abs = isTv ? int(q.abs, 1, 99999) : null;
  const imdb = /^tt\d+$/.test(String(q.imdb || '')) ? String(q.imdb) : '';
  if (!tmdbId || (isTv && (season == null || episode == null))) throw new Error('Bad request');
  const type = isTv ? 'series' : 'movie';

  let candidates, mapError = '';
  if (q.mode === 'anime') {
    try { await animeMap.ensure(); } catch (e) { mapError = cleanMsg(e); }
    const o = q.override || {};
    candidates = animeMap.candidates({
      kind: q.kind, tmdbId, season, episode, abs, imdb,
      override: int(o.kitsu, 1, 1e9) ? { kitsu: o.kitsu, offset: int(o.offset, -9999, 9999) || 0 } : null,
    });
  } else {
    if (!imdb) throw new Error('No IMDb id for this title, so addons can’t look it up.');
    candidates = [{ id: isTv ? `${imdb}:${season}:${episode}` : imdb, type, label: 'IMDb id' }];
  }
  // Results are also pushed to the window as each addon answers (matched by reqId), so the panel fills in progressively.
  const reqId = int(q.reqId, 1, 1e9);
  const res = await addons.streams(q.mode, candidates, (used, group, total) => {
    if (reqId && !e.sender.isDestroyed()) e.sender.send('streams:partial', { reqId, used, group, total });
  }, { firstUrl: q.firstUrl === true });
  return { ...res, mapError, noCandidates: candidates.length === 0 };
});
ipcMain.handle('animemap:status', () => animeMap.status());
ipcMain.handle('animemap:update', () => animeMap.refresh());

// ----- assistant -----
ipcMain.handle('assistant:recommend', async (_e, req) => {
  if (!req || typeof req !== 'object' || JSON.stringify(req).length > 60000) throw new Error('Bad request');
  return assistant.recommend(req);
});
ipcMain.handle('assistant:get', () => readAssistant());
ipcMain.handle('assistant:feedback', (_e, p) => {
  if (!p || !/^(movie|tv):\d+$/.test(String(p.key || ''))) throw new Error('Bad request');
  const allowed = new Set(['notForMe', 'loved', 'abandoned', 'rewatched']);
  const verdict = allowed.has(p.verdict) ? p.verdict : 'notForMe';
  const s = readAssistant();
  const prev = s.feedback[p.key] || {};
  const count = prev.verdict === verdict ? (Number(prev.count) || 0) + 1 : 1;
  s.feedback[p.key] = {
    key: p.key,
    verdict,
    count,
    title: String(p.title || '').slice(0, 120),
    genres: Array.isArray(p.genres) ? p.genres.map((g) => String(g).slice(0, 40)).slice(0, 10) : [],
    mood: String(p.mood || '').slice(0, 20),
    at: Date.now(),
  };
  const mood = String(p.mood || '');
  if (mood) s.moods[mood] = (Number(s.moods[mood]) || 0) + 1;
  return writeAssistant(s);
});
ipcMain.handle('assistant:play', (_e, p) => {
  if (!p || !/^(movie|tv):\d+(:\d+:\d+)?$/.test(String(p.key || ''))) return false;
  const s = readAssistant();
  const prev = s.plays[p.key] || {};
  s.plays[p.key] = {
    key: p.key,
    count: (Number(prev.count) || 0) + 1,
    title: String(p.title || '').slice(0, 120),
    kind: p.kind === 'tv' ? 'tv' : 'movie',
    at: Date.now(),
  };
  writeAssistant(s);
  return true;
});
ipcMain.handle('assistant:clear', () => { writeAssistant(EMPTY_ASSISTANT()); return true; });
ipcMain.handle('assistant:mood', (_e, mood) => {
  const m = String(mood || '');
  if (!['cozy', 'tense', 'funny', 'weird', 'new', 'surprise'].includes(m)) return readAssistant();
  const s = readAssistant();
  s.moods[m] = (Number(s.moods[m]) || 0) + 1;
  return writeAssistant(s);
});

// ----- mpv -----
ipcMain.handle('mpv:status', () => mpv.status());
// Audio endpoints mpv can open, for Settings → Playback → Audio output.
ipcMain.handle('mpv:audioDevices', () => mpv.audioDevices());
// Auto-detect: forget any saved path and look in PATH and the usual install folders.
ipcMain.handle('mpv:detect', async () => {
  const conf = readJson('config.json', {});
  delete conf.mpvPath;
  writeJson('config.json', conf);
  const d = await mpv.detect();
  return { ...(await mpv.status()), detected: d };
});
// Browse for the mpv executable (or mpv.app on macOS). The renderer saves it through mpv:setPath.
ipcMain.handle('mpv:browse', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    title: 'Select the mpv executable',
    properties: ['openFile'],
    filters: process.platform === 'win32' ? [{ name: 'Programs', extensions: ['exe'] }, { name: 'All files', extensions: ['*'] }] : [],
  });
  return r.canceled || !r.filePaths.length ? '' : r.filePaths[0];
});
ipcMain.handle('mpv:setPath', async (_e, p) => {
  const conf = readJson('config.json', {});
  const v = String(p || '').trim();
  if (v) conf.mpvPath = v; else delete conf.mpvPath;
  writeJson('config.json', conf);
  return mpv.status();
});
// mpv's --screen / --fs-screen take a monitor index. Streamdex's own monitor is found from the window position, so the
// player opens fullscreen where the app is. If the numbering ever differs on your setup (it can on Linux), set "mpvScreen"
// to a number in config.json to force one, or to "auto".
function monitorIndexFor(win) {
  try {
    const forced = int(readJson('config.json', {}).mpvScreen, 0, 32);
    if (forced != null) return forced;
    if (!win || win.isDestroyed()) return null;
    const all = screen.getAllDisplays();
    const here = screen.getDisplayMatching(win.getBounds());
    const i = all.findIndex((d) => d.id === here.id);
    return i >= 0 ? i : null;
  } catch { return null; }
}

// Where the credits start, for anime episodes (AniSkip, via the MAL ids in the anime map). Resolves to { start, length } or null.
// Reads the episode from req.credits, or from req.ctx when that carries kind/tmdbId/season/episode(/abs).
function creditsLookup(req, ctx) {
  const c = req.credits && typeof req.credits === 'object' ? req.credits : ctx;
  const q = { kind: c.kind, tmdbId: int(c.tmdbId, 1, 1e9), season: int(c.season, 0, 999), episode: int(c.episode, 1, 99999), abs: int(c.abs, 1, 99999) };
  if (ctx.mode !== 'anime' || q.kind !== 'tv' || !q.tmdbId || q.season == null || !q.episode) return null;
  return async () => {
    try { await animeMap.ensure(); } catch { return null; }
    for (const m of animeMap.malCandidates(q)) {
      const [r, op] = await Promise.all([aniskip.creditsStart(m.mal, m.episode), aniskip.intro(m.mal, m.episode)]);
      if (r || op) return { ...(r || { start: 0, length: 0 }), intro: op };
    }
    return null;
  };
}

// Player volume is remembered between sessions. It lives in its own file so the renderer's library saves can't overwrite it,
// and writes are debounced because dragging the volume slider fires many changes.
// Used until you change the volume in the player for the first time (then your last level is remembered instead).
const DEFAULT_VOLUME = 30;
const startVolume = () => {
  const v = Number(readJson('player.json', {}).volume);
  if (Number.isFinite(v) && v >= 0 && v <= 130) return v;
  const lib = readJson('library.json', {});
  const d = Number(lib && lib.shared && lib.shared.defaultVolume);
  return Number.isFinite(d) && d >= 0 && d <= 100 ? Math.round(d) : DEFAULT_VOLUME;
};
let volTimer = null;
const saveVolume = (v) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 0 || n > 130) return;
  clearTimeout(volTimer);
  volTimer = setTimeout(() => { try { writeJson('player.json', { volume: n }); } catch { /* not critical */ } }, 400);
};

// Starts playback, or, when mpv is already open, swaps the stream into the same window (that is how "next episode" works:
// the renderer calls this again with the next episode's stream).
//   req: { stream, title, start, ctx, sub, hasNext, theme, autoNext?, tail?, credits?, rect }
// rect is the player stage's rectangle relative to the window content (CSS pixels).
ipcMain.handle('play:start', async (e, req) => {
  if (!req || !req.stream || typeof req.stream !== 'object') throw new Error('Bad request');
  const ctx = req.ctx && typeof req.ctx === 'object' && JSON.stringify(req.ctx).length < 20000 ? req.ctx : {};
  let subs = Array.isArray(req.stream.subtitles) ? req.stream.subtitles.map((s) => s && s.url) : [];
  const lib = readJson('library.json', {});
  const shared = (lib && lib.shared) || {};
  const lang = String(shared.subLang || 'eng');
  const sub = req.sub;
  if (sub && ['movie', 'series'].includes(sub.type) && ['main', 'anime'].includes(sub.mode)) {
    try { subs = subs.concat((await addons.subtitles(sub.mode, sub.type, String(sub.id || ''), lang)).map((s) => s.url)); } catch { /* subtitles are optional */ }
  }
  const sender = e.sender;
  const win = BrowserWindow.fromWebContents(sender);
  // The player follows Streamdex's theme. The renderer can send it with the request (req.theme: a theme id or a colour
  // object); otherwise the id saved in the library's shared settings is used; otherwise the default for the current mode.
  const theme = resolveTheme(req.theme || shared.theme, ctx.mode);
  // Auto-next: on unless switched off (Settings saves it as shared.autoNext). tail = fallback "last N seconds are credits".
  const autoNext = typeof req.autoNext === 'boolean' ? req.autoNext : shared.autoNext !== false;
  // Troubleshooting switches from Settings → Player
  const hwdec = ['auto-safe', 'auto-copy', 'no'].includes(shared.hwdec) ? shared.hwdec : '';
  const flipNo = shared.mpvFlipNo !== false;   // default on: fixes embedded video black flashes on some D3D11 drivers
  const tail = req.tail != null ? req.tail : shared.creditsTail;
  const rect = req.rect && typeof req.rect === 'object' ? {
    x: Number(req.rect.x) || 0, y: Number(req.rect.y) || 0,
    width: Math.max(1, Number(req.rect.width) || 1), height: Math.max(1, Number(req.rect.height) || 1),
  } : null;
  // No rect means the renderer could not show its player view (e.g. an outdated renderer),
  // so fall back to the old external fullscreen window rather than covering the whole app.
  const wid = rect && win ? playerWindow.show(win, rect) : '';
  const embedded = !!wid;
  console.log('[streamdex] starting mpv at volume', startVolume(), embedded ? 'embedded' : 'external');
  const mediaTitle = ctx.kind === 'tv' && ctx.entry && ctx.entry.title
    ? String(ctx.entry.title)
    : String(req.title || '');
  try {
    await mpv.start({
      url: req.stream.url, title: mediaTitle, headers: cleanHeaders(req.stream.headers), subs, start: Number(req.start) || 0, ctx,
      theme, hasNext: !!req.hasNext, autoNext, tail, lang, wid,
      subStyle: (ctx.mode === 'anime' ? shared.subAnime : shared.subMain) || {},
      audioLang: String((ctx.mode === 'anime' ? shared.audioAnime : shared.audioMain) || ''),
      fullscreen: !embedded, screen: embedded ? null : monitorIndexFor(win),
      ui: shared.playerUi !== false, hwdec, flipNo, logFile: shared.mpvLog ? userFile('mpv.log') : '',
      creditsAt: creditsLookup(req, ctx), volume: startVolume(), audioDevice: shared.audioDevice || '',
    }, (ev) => {
      if (ev.type === 'volume') { saveVolume(ev.volume); return; }
      // Back button in the player: tell the renderer to leave the player view, then close mpv.
      // Its last position is still saved through the 'ended' event.
      if (ev.type === 'back') {
        if (!sender.isDestroyed()) sender.send('play:event', ev);
        mpv.stop();
        playerWindow.destroy();
        bringToFront(BrowserWindow.fromWebContents(sender));
        return;
      }
      // The player's fullscreen button/keys act on the Streamdex window, not on mpv's own window.
      if (ev.type === 'fullscreen') {
        const w = BrowserWindow.fromWebContents(sender);
        if (w && !w.isDestroyed()) setAppFullscreen(w, !appFullscreenState(w));
        return;
      }
      // E in the player: toggle the app's episode drawer without leaving fullscreen.
      if (ev.type === 'episodes') {
        if (!sender.isDestroyed()) sender.send('play:event', ev);
        return;
      }
      if (!sender.isDestroyed()) sender.send('play:event', ev);
      // mpv closed by itself (end of the last episode): hide the video surface and put Streamdex back in front.
      if (ev.type === 'ended' && ev.final) {
        playerWindow.destroy();
        if (!mpv.isActive()) bringToFront(BrowserWindow.fromWebContents(sender));
      }
    });
  } catch (err) {
    playerWindow.destroy();
    throw err;
  }
  mpv.message('streamdex-appfs', win && !win.isDestroyed() && win.isFullScreen() ? 'yes' : 'no');
  playerWindow.attach();
  return true;
});
ipcMain.handle('play:stop', () => { mpv.stop(); playerWindow.destroy(); return true; });
// Called by the renderer when a next-episode lookup failed before mpv was involved.
ipcMain.handle('play:next-failed', () => {
  mpv.cancelNext();
  return mpv.message('streamdex-next-failed');
});
// The renderer tells us where the video should sit in the player view.
ipcMain.handle('player:bounds', (_e, rect) => {
  playerWindow.setBounds(rect && typeof rect === 'object' ? rect : null);
  return true;
});
ipcMain.handle('player:set-volume', (_e, v) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 0 || n > 100) return false;
  try { writeJson('player.json', { volume: n }); } catch { /* not critical */ }
  return true;
});
ipcMain.handle('player:get-volume', () => startVolume());
ipcMain.handle('player:hide', () => { playerWindow.hide(); return true; });
ipcMain.handle('player:destroy', () => { playerWindow.destroy(); return true; });
ipcMain.handle('player:focus', () => { playerWindow.focus(); return true; });
ipcMain.handle('player:key', (_e, key) => forwardPlayerKey({ type: 'keyDown', key: String(key || '') }));
// Pointer events captured by the host window over the video, forwarded to the Lua UI.
ipcMain.on('player:pointer', (_e, type, x, y, button) => {
  if (!mpv.isActive()) return;
  const kind = ['down', 'up', 'move', 'wheel'].includes(type) ? type : 'move';
  const nx = Math.max(0, Math.min(1, Number(x) || 0)).toFixed(4);
  const ny = Math.max(0, Math.min(1, Number(y) || 0)).toFixed(4);
  mpv.message('streamdex-pointer', kind, nx, ny, String(Number(button) || 0));
});
// The list behind the player's "Other streams" button: { current (1-based), items: [{ label, sub }] }
ipcMain.handle('play:streams', (_e, p) => {
  const s = (v, n) => String(v || '').replace(/[\r\n]+/g, ' ').slice(0, n);
  const items = (p && Array.isArray(p.items) ? p.items : []).slice(0, 60).map((x) => ({ label: s(x && x.label, 80), sub: s(x && x.sub, 110) }));
  return mpv.message('streamdex-streams', JSON.stringify({ current: int(p && p.current, 1, 60) || 1, items }));
});

// Plain file dialogs for library export / import
ipcMain.handle('file:save', async (e, name, text) => {
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: String(name || 'streamdex.json') });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, String(text));
  return true;
});
ipcMain.handle('file:open', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    properties: ['openFile'], filters: [{ name: 'Backup or ratings export', extensions: ['json', 'csv'] }],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const f = r.filePaths[0];
  if (fs.statSync(f).size > 20e6) throw new Error('File is too large');
  return { name: path.basename(f), text: fs.readFileSync(f, 'utf8') };
});

// Brings the Streamdex window in front of mpv (also when it is minimised or behind a fullscreen player).
function bringToFront(win) {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.setAlwaysOnTop(true, 'screen-saver');      // Windows can refuse a plain focus() while another app is in front
  win.moveTop();
  win.focus();
  try { app.focus({ steal: true }); } catch { /* not supported on every platform */ }
  setTimeout(() => { if (!win.isDestroyed()) win.setAlwaysOnTop(false); }, 400);
}

const winFrom = (e) => BrowserWindow.fromWebContents(e.sender);
// ----- themes -----
// One palette list for both the app and the player (services/themes.js). The renderer can build its theme picker from this.
ipcMain.handle('themes:list', () => ({ themes: THEMES, defaults: DEFAULT_BY_MODE }));
// Recolours the native window buttons (Windows/Linux overlay) to match the current theme. macOS keeps its traffic lights.
ipcMain.handle('win:setTitleBar', () => false);
ipcMain.handle('win:isFullscreen', (e) => {
  const w = winFrom(e);
  if (!w) return false;
  return appFullscreenState(w);
});
ipcMain.handle('win:setFullscreen', (e, v) => {
  const w = winFrom(e);
  if (!w) return false;
  setAppFullscreen(w, !!v);
  return true;
});
ipcMain.handle('win:minimize', (e) => winFrom(e)?.minimize());
ipcMain.handle('win:isMaximized', (e) => !!winFrom(e)?.isMaximized());
ipcMain.handle('win:toggleMaximize', (e) => {
  const w = winFrom(e);
  if (!w) return false;
  if (w.isMaximized()) w.unmaximize(); else w.maximize();
  return w.isMaximized();
});
ipcMain.handle('win:toggleFullscreen', (e) => {
  const w = winFrom(e);
  if (!w) return;
  // The native enter/leave events are not reliable for a window that owns a child
  // player surface on Windows; always send the settled state back.
  setAppFullscreen(w, !appFullscreenState(w));
});
ipcMain.handle('win:close', (e) => winFrom(e)?.close());

// A second copy would fight the first over the cache and library files, so focus the running one instead.
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => {
  const [w] = BrowserWindow.getAllWindows().filter((x) => !x.getParentWindow());
  if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
});

app.whenReady().then(() => {
  // Windows/Linux: no application menu and no title bar. macOS keeps its normal app menu and traffic lights.
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  // YouTube refuses embeds that arrive without a valid Referer (error 153), and file:// pages send none.
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/embed/*'] },
    (details, cb) => { details.requestHeaders['Referer'] = 'https://streamdex.app/'; cb({ requestHeaders: details.requestHeaders }); });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('before-quit', () => { playerWindow.destroy(); mpv.stop(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
