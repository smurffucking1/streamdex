'use strict';
const { spawn, execFile } = require('child_process');
const net = require('net');
const os = require('os');
const path = require('path');
const fs = require('fs');

const IS_WIN = process.platform === 'win32';
// Streamdex's own player UI (animated pause layer, back-to-Streamdex button, "next episode" card). Lives next to this file.
// It is copied to a real file below: mpv is an external process and cannot read a path inside app.asar.
const UI_SCRIPT_SOURCE = path.join(__dirname, 'streamdex-ui.lua');
const CANDIDATES = IS_WIN ? ['mpv', 'mpv.exe']
  : process.platform === 'darwin' ? ['mpv', '/opt/homebrew/bin/mpv', '/usr/local/bin/mpv', '/Applications/mpv.app/Contents/MacOS/mpv']
    : ['mpv', '/usr/bin/mpv', '/usr/local/bin/mpv', '/snap/bin/mpv'];

let uiScriptFile = '';
function uiScriptPath() {
  if (uiScriptFile && fs.existsSync(uiScriptFile)) return uiScriptFile;
  try {
    const data = fs.readFileSync(UI_SCRIPT_SOURCE);
    const dir = path.join(os.tmpdir(), 'streamdex-ui');
    fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, `streamdex-ui-${process.pid}.lua`);
    fs.writeFileSync(out, data);
    uiScriptFile = out;
    return out;
  } catch { return ''; }
}

const THEME_KEYS = ['accent', 'panel', 'panel2', 'border', 'text', 'muted', 'good'];
const HEX6 = /^#?[0-9a-f]{6}$/i;
const httpUrl = (v) => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };
const yn = (v) => (v ? 'yes' : 'no');
const headerList = (h) => Object.entries(h || {}).map(([k, v]) => `${k}: ${v}`);
const startArg = (v) => (Number(v) > 5 ? String(Math.floor(Number(v))) : '0');
const volArg = (v) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) && n >= 0 && n <= 130 ? Math.round(n) : null; };
const tailSecs = (v) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 0 && n <= 600 ? n : 60; };
// Windows HWND passed by the embedded-player host. mpv parses --wid as an unsigned integer.
const widArg = (v) => {
  const s = String(v || '');
  return /^\d{1,20}$/.test(s) && s !== '0' ? s : '';
};

const audioList = (v) => (/^[a-z]{2,3}(,[a-z]{2,3})*$/.test(String(v || '')) ? String(v) : '');

const subProps = (s = {}) => [['sub-scale', s.scale, 0.5, 2], ['sub-pos', s.pos, 50, 100], ['sub-border-size', s.border, 0, 6], ['sub-delay', s.delay, -10, 10]]
  .filter(([, v]) => Number.isFinite(v)).map(([p, v, lo, hi]) => [p, Math.min(hi, Math.max(lo, v))]);

function probe(bin) {
  return new Promise((resolve) => {
    execFile(bin, ['--version'], { timeout: 20000, windowsHide: true }, (err, stdout) => {
      resolve(err ? null : String(stdout).split('\n')[0].trim());
    });
  });
}

// Accepts what people actually paste or pick: quoted paths, a folder containing mpv, or the macOS mpv.app bundle.
function resolveBin(input) {
  let p = String(input || '').trim().replace(/^["']|["']$/g, '');
  if (!p) return '';
  try {
    if (process.platform === 'darwin' && /\.app\/?$/i.test(p)) return path.join(p, 'Contents', 'MacOS', 'mpv');
    if (fs.statSync(p).isDirectory()) return path.join(p, IS_WIN ? 'mpv.exe' : 'mpv');
  } catch { /* not a path on disk: maybe a bare command name like "mpv" */ }
  return p;
}

function createMpv({ getPath, dirs = [] }) {
  // mpv placed in the Streamdex folder (or an "mpv" / "bin" subfolder of it) is found before anything on PATH.
  const localCandidates = () => {
    const names = IS_WIN ? ['mpv.exe'] : ['mpv'];
    const out = [];
    for (const d of dirs) for (const sub of ['', 'mpv', 'bin']) {
      const base = path.join(d, sub);
      for (const n of names) { const p = path.join(base, n); try { if (fs.statSync(p).isFile()) out.push(p); } catch { /* not there */ } }
      if (process.platform === 'darwin') { const p = path.join(base, 'mpv.app', 'Contents', 'MacOS', 'mpv'); try { if (fs.statSync(p).isFile()) out.push(p); } catch { /* not there */ } }
    }
    return out;
  };
  let found = null;          // { bin, version }
  let session = null;
  let deviceCache = { bin: '', at: 0, list: [] };

  // `mpv --audio-device=help` lists the endpoints mpv can actually open (WASAPI on Windows).
  function audioDeviceList(bin) {
    return new Promise((resolve) => {
      execFile(bin, ['--no-config', '--audio-device=help'], { timeout: 8000, windowsHide: true }, (err, stdout) => {
        const out = String(stdout || '');
        const devices = [];
        for (const line of out.split(/\r?\n/)) {
          const m = /^\s*'([^']+)'\s*(?:\((.*)\))?\s*$/.exec(line);
          if (m) devices.push({ id: m[1], name: String(m[2] || m[1]).trim() });
        }
        resolve(err && !devices.length ? [] : devices);
      });
    });
  }

  // Looks at the saved path first, then the usual install locations. GUI apps on macOS don't inherit the shell PATH.
  async function locate(force) {
    if (found && !force) return found;
    const saved = resolveBin(getPath());
    for (const bin of [...(saved ? [saved] : []), ...localCandidates(), ...CANDIDATES]) {
      const version = await probe(bin);
      if (version) { found = { bin, version }; return found; }
    }
    found = null;
    return null;
  }

  // usingSaved is false when a saved path exists but doesn't work and auto-detect found mpv instead.
  async function status() {
    const f = await locate(true);
    const saved = getPath() || '';
    return {
      found: !!f, bin: f ? f.bin : '', version: f ? f.version : '', saved,
      usingSaved: !!f && !!saved && f.bin === resolveBin(saved),
    };
  }

  // Searches PATH and the usual install folders only, ignoring any saved path (for the Auto-detect button).
  async function detect() {
    for (const bin of [...localCandidates(), ...CANDIDATES]) {
      const version = await probe(bin);
      if (version) return { found: true, bin, version };
    }
    return { found: false, bin: '', version: '' };
  }

  const alive = () => !!(session && !session.ended);

  // Closing mpv on purpose (back button, app quit) is not a playback failure.
  function stop() {
    if (session) { session.stopped = true; try { session.child.kill(); } catch { /* already gone */ } }
  }

  // JSON IPC. Lines are queued until the socket has connected (mpv creates it a moment after it starts).
  function ipc(s, ...c) {
    const line = `${JSON.stringify({ command: c })}\n`;
    if (s.connected) s.socket.write(line); else s.queue.push(line);
  }
  const command = (...c) => { if (!alive()) return false; ipc(session, ...c); return true; };
  const message = (name, ...args) => command('script-message', name, ...args.map(String));
  // The renderer could not find the next episode's stream before it ever reached mpv.
  // Clear the player UI's 45-second "loading next episode" timer and tell it now.
  const cancelNext = () => {
    if (session) { clearTimeout(session.nextWatch); session.nextWatch = null; }
    return true;
  };

  // Same window, next file: report the old one as ended, then swap the stream in without closing mpv.
  // Per-file settings go through set_property first (loadfile's per-file option syntax differs between mpv versions).
  function load(url, o, emit) {
    const s = session;
    const { pos, dur, eof } = s.last;
    s.emit({ type: 'ended', ctx: s.ctx, pos, dur, eof: eof || (dur > 0 && pos / dur >= 0.98), failed: false, code: 0, replaced: true });
    s.loads += 1;
    s.ctx = o.ctx; s.emit = emit; s.creditsAt = o.creditsAt || null;
    s.last = { pos: 0, dur: 0, eof: false };
    s.switching = true;   // until start-file, property changes still belong to the old file
    s.pendingSubs = (o.subs || []).map(httpUrl).filter(Boolean).slice(0, 4);
    clearTimeout(s.nextWatch); s.nextWatch = null;
    const c = (...a) => ipc(s, ...a);
    c('set_property', 'http-header-fields', headerList(o.headers));
    c('set_property', 'force-media-title', String(o.title || 'Streamdex').slice(0, 200));
    c('set_property', 'start', startArg(o.start));
    c('set_property', 'keep-open', o.hasNext ? 'yes' : 'no');
    c('script-message', 'streamdex-hasnext', yn(o.hasNext));
    c('script-message', 'streamdex-autonext', yn(o.autoNext));
    c('script-message', 'streamdex-tail', String(tailSecs(o.tail)));
    c('set_property', 'alang', audioList(o.audioLang).split(',').filter(Boolean));
    if (audioList(o.audioLang)) c('set_property', 'aid', 'auto');
    for (const [p, v] of subProps(o.subStyle)) c('set_property', p, v);
    c('loadfile', url, 'replace');
    c('set_property', 'pause', false);
    return true;
  }

  // opts: { url, title, headers, subs: [url], start, ctx, theme, lang, hasNext, autoNext, tail, ui, hwdec, logFile,
  //         fullscreen (default true), screen (monitor index for --screen/--fs-screen), creditsAt: () => Promise<{start,length}|null> }
  // emit(event) receives { type, ctx, pos, dur, ... }.
  // Events: started, progress, ended ({ final: true } when mpv itself closed, { replaced: true } when the next episode took over),
  //         'back' (back button), 'pick' (another stream chosen in the player's menu), 'next' ({ auto } next-episode button, key, or auto-next).
  // If mpv is already open this swaps the stream inside the same window instead of starting another one.
  async function start(opts, emit) {
    const url = httpUrl(opts.url);
    if (!url) throw new Error('Only http(s) streams can be played.');
    const f = await locate(false);
    if (!f) throw new Error('mpv was not found. Install it, or set its path in Settings > Player.');
    if (alive() && session.connected && opts.reuse !== false) return load(url, opts, emit);
    stop();

    const sock = IS_WIN ? `\\\\.\\pipe\\streamdex-mpv-${process.pid}-${Date.now()}`
      : path.join(os.tmpdir(), `streamdex-mpv-${process.pid}-${Date.now()}.sock`);
    const args = [`--input-ipc-server=${sock}`, '--ytdl=no', `--force-media-title=${String(opts.title || 'Streamdex').slice(0, 200)}`];
    // A CA bundle next to mpv.exe. mpv's built-in store can be older than the certificates
    // used by debrid/addon hosts (e.g. Google Trust Services roots), which makes HTTPS
    // streams fail certificate verification even though the same URL opens in a browser.
    const caFile = path.join(path.dirname(f.bin), 'curl-ca-bundle.crt');
    if (fs.existsSync(caFile)) args.push(`--tls-ca-file=${caFile}`);
    const wid = widArg(opts.wid);
    if (wid) args.push(`--wid=${wid}`, '--no-border', '--force-window=yes', '--fullscreen=no');
    // Open fullscreen on the same monitor Streamdex is on. Without this mpv uses whichever monitor it likes.
    // An embedded player is positioned by Electron, so it must not go fullscreen itself.
    if (!wid && opts.fullscreen !== false) args.push('--fs');
    if (!wid && Number.isInteger(opts.screen) && opts.screen >= 0) args.push(`--screen=${opts.screen}`, `--fs-screen=${opts.screen}`);
    // With a next episode queued mpv stays open at the end of the file, so Streamdex can swap the next one in.
    if (opts.hasNext) args.push('--keep-open=yes');
    if (Number(opts.start) > 5) args.push(`--start=${Math.floor(Number(opts.start))}`);
    // Remembered volume from the last session (Streamdex saves it whenever you change it in the player).
    if (volArg(opts.volume) !== null) args.push(`--volume=${volArg(opts.volume)}`);
    // Never start muted: a saved Windows/watch-later mute is a common "the installer has no sound" cause.
    args.push('--mute=no');
    // Optional explicit output device (Settings → Playback). "auto" and empty both mean the system default.
    const audioDevice = String(opts.audioDevice || '').trim();
    if (audioDevice && audioDevice !== 'auto' && /^[a-z0-9][a-z0-9/_{}.:-]{0,190}$/i.test(audioDevice)) {
      let available = false;
      try {
        const devices = await audioDevices();
        available = devices.some((d) => d.id === audioDevice);
      } catch { /* fall back to automatic */ }
      // Never force a missing endpoint: mpv would fail audio initialisation instead of falling
      // back to the default device, which is exactly the "picture but no sound" symptom.
      if (available) args.push(`--audio-device=${audioDevice}`);
    }
    for (const [k, v] of Object.entries(opts.headers || {})) args.push(`--http-header-fields-append=${k}: ${v}`);
    // Preferred subtitle language (mpv picks a matching track automatically).
    const lang = String(opts.lang || '');
    const alang = audioList(opts.audioLang);
    if (alang) args.push(`--alang=${alang}`);
    for (const [p, v] of subProps(opts.subStyle)) args.push(`--${p}=${v}`);
    if (/^[a-z]{2,3}(-[a-z0-9]+)?$/i.test(lang)) args.push(`--slang=${[...new Set([lang, lang.slice(0, 2)])].join(',')}`);
    // Streamdex's own UI replaces the stock OSC. --load-scripts=no also keeps auto-loaded UIs such as uosc out of
    // these sessions (your normal mpv is unchanged). Delete the next block to go back to plain mpv / uosc.
    const uiScript = opts.ui !== false ? uiScriptPath() : '';
    if (uiScript) {
      const theme = { ...(opts.theme || {}) };
      if (!theme.accent && opts.accent) theme.accent = opts.accent;
      const so = [];
      for (const k of THEME_KEYS) if (HEX6.test(String(theme[k] || ''))) so.push(`streamdex-ui-${k}=${String(theme[k]).replace('#', '')}`);
      so.push(`streamdex-ui-hasnext=${yn(opts.hasNext)}`, `streamdex-ui-autonext=${yn(opts.autoNext)}`,
        `streamdex-ui-tail=${tailSecs(opts.tail)}`, `streamdex-ui-embedded=${yn(!!wid)}`,
        `streamdex-ui-episodes=${yn(!!(opts.ctx && opts.ctx.kind === 'tv'))}`);
      args.push('--osc=no', '--osd-bar=no', '--load-scripts=no', `--script=${uiScript}`, `--script-opts=${so.join(',')}`);
    }
    // Windows: the D3D11 flip-model swapchain can flash black in fullscreen when the window loses focus (typical with a second monitor).
    // Windows: the D3D11 flip-model swapchain can flash black in fullscreen when the window loses focus.
    // In an embedded child window it can make the whole video output black, so leave the flip model alone there.
    if (IS_WIN && (!wid || opts.flipNo)) args.push('--d3d11-flip=no');
    // Troubleshooting switches (Settings > Player). Without them mpv uses your mpv.conf as before.
    if (['auto-safe', 'auto-copy', 'no'].includes(opts.hwdec)) args.push(`--hwdec=${opts.hwdec}`);
    if (opts.logFile) args.push(`--log-file=${opts.logFile}`, '--msg-level=all=v');
    args.push('--', url);

    console.log('[streamdex] mpv.js v3 launching:', f.bin, args.filter((a) => /^--(volume|d3d11-flip|hwdec|fs)/.test(a)).join(' '));
    const child = spawn(f.bin, args, { stdio: 'ignore', windowsHide: true });
    const s = {
      child, sock, ended: false, stopped: false, socket: null, connected: false, queue: [],
      last: { pos: 0, dur: 0, eof: false }, ctx: opts.ctx, emit, loads: 1, creditsAt: opts.creditsAt || null,
      pendingSubs: (opts.subs || []).map(httpUrl).filter(Boolean).slice(0, 4), nextWatch: null,
      volume: volArg(opts.volume), volLive: false, volSet: false,
    };
    session = s;
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', (e) => reject(new Error(e.code === 'ENOENT' ? 'mpv was not found.' : `Could not start mpv (${e.message})`)));
    });

    let lastSent = 0;
    const send = (type, extra = {}) => s.emit({ type, ctx: s.ctx, pos: s.last.pos, dur: s.last.dur, ...extra });

    // Once a file is loaded: report it, add any extra subtitles, and (anime) ask where the ending starts.
    const onLoaded = () => {
      // Apply the saved volume now that the file is loaded (this beats --volume being overridden by mpv.conf or watch-later),
      // and only start reporting volume changes after this, so mpv's startup value can never overwrite the saved one.
      if (!s.volSet) { s.volSet = true; if (s.volume !== null) ipc(s, 'set_property', 'volume', s.volume); }
      send('started');
      for (const u of s.pendingSubs) ipc(s, 'sub-add', u, 'auto');
      s.pendingSubs = [];
      if (s.creditsAt) {
        const tok = s.loads;
        Promise.resolve().then(() => s.creditsAt()).then((r) => {
          if (r && r.intro && tok === s.loads && !s.ended) ipc(s, 'script-message', 'streamdex-intro', String(r.intro.start), String(r.intro.end));
          if (r && r.start > 0 && tok === s.loads && !s.ended) ipc(s, 'script-message', 'streamdex-credits-at', String(r.start), String(r.length || 0));
        }).catch(() => { /* optional */ });
      }
    };

    const connect = (tries) => {
      if (s.ended) return;
      const socket = net.connect(sock);
      s.socket = socket;
      let buf = '';
      socket.on('connect', () => {
        s.connected = true;
        const cmd = (...c) => socket.write(`${JSON.stringify({ command: c })}\n`);
        // Volume first: commands run in order, so the observers below already report the saved level.
        if (s.volume !== null) cmd('set_property', 'volume', s.volume);
        s.volLive = true;
        cmd('observe_property', 1, 'time-pos'); cmd('observe_property', 2, 'duration');
        cmd('observe_property', 3, 'pause'); cmd('observe_property', 4, 'eof-reached');
        cmd('observe_property', 5, 'volume');
        for (const l of s.queue) socket.write(l);
        s.queue = [];
      });
      socket.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          let m; try { m = JSON.parse(line); } catch { continue; }
          const args = m.event === 'client-message' && Array.isArray(m.args) ? m.args : null;
          if (m.event === 'start-file') s.switching = false;
          else if (m.event === 'property-change' && s.switching) { /* stale: old file */ }
          else if (m.event === 'file-loaded') onLoaded();
          else if (args && args.includes('streamdex-back')) send('back');
          else if (args && args.includes('streamdex-fullscreen')) send('fullscreen');
          else if (args && args.includes('streamdex-episodes')) send('episodes');
          else if (args && args.includes('streamdex-pick')) send('pick', { index: Number(args[args.indexOf('streamdex-pick') + 1]) || 0 });
          else if (args && args.includes('streamdex-next')) {
            // Tell the player UI something is happening, and give up (and tell it so) if no new stream arrives.
            ipc(s, 'script-message', 'streamdex-next-pending');
            clearTimeout(s.nextWatch);
            s.nextWatch = setTimeout(() => { s.nextWatch = null; if (!s.ended) ipc(s, 'script-message', 'streamdex-next-failed'); }, 45000);
            send('next', { auto: args.includes('auto') });
          }
          else if (m.event === 'property-change') {
            if (m.name === 'time-pos' && typeof m.data === 'number') {
              s.last.pos = m.data;
              if (Date.now() - lastSent > 5000) { lastSent = Date.now(); send('progress'); }
            } else if (m.name === 'duration' && typeof m.data === 'number') s.last.dur = m.data;
            else if (m.name === 'eof-reached') s.last.eof = m.data === true;
            else if (m.name === 'volume' && s.volLive && typeof m.data === 'number') send('volume', { volume: m.data });
            else if (m.name === 'pause') send('progress', { paused: m.data === true });
          }
        }
      });
      socket.on('close', () => { s.connected = false; });
      socket.on('error', () => { if (!s.connected && !s.ended && tries > 0) setTimeout(() => connect(tries - 1), 250); });
    };
    connect(24);

    child.on('close', (code) => {
      s.ended = true;
      clearTimeout(s.nextWatch);
      try { if (s.socket) s.socket.destroy(); } catch { /* ignore */ }
      if (!IS_WIN) { try { fs.unlinkSync(sock); } catch { /* already removed */ } }
      if (session === s) session = null;
      const { pos, dur, eof } = s.last;
      send('ended', { eof: eof || (dur > 0 && pos / dur >= 0.98), failed: !s.stopped && code !== 0 && pos === 0 && dur === 0, code, final: true });
    });
    return true;
  }

  async function audioDevices(force = false) {
    const f = await locate(false);
    if (!f) return [];
    if (!force && deviceCache.bin === f.bin && Date.now() - deviceCache.at < 60000) return deviceCache.list;
    const list = await audioDeviceList(f.bin);
    deviceCache = { bin: f.bin, at: Date.now(), list };
    return list;
  }

  return { status, detect, start, stop, locate, command, message, cancelNext, isActive: alive, audioDevices };
}

module.exports = { createMpv };

