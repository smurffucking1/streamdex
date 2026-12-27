'use strict';

// The embedded player surface.
//
// Electron's web content is rendered by its own native D3D child window. mpv, when given
// `--wid`, creates another child window inside the host BrowserWindow. The two are siblings,
// and Chromium's surface can sit on top of mpv's, leaving a blank video area. We therefore
// keep a real (frameless, owned) host BrowserWindow and raise mpv's child above Chromium's
// surface after it appears.
//
// This is deliberately tiny: Electron does the window management (DPI, moving, resizing,
// fullscreen, minimising); koffi gives us the two Win32 calls Electron does not expose.

const { BrowserWindow } = require('electron');
const path = require('path');
const { clearWindowBorder } = require('./win-border');

const IS_WIN = process.platform === 'win32';
const HWND_TOP = 0n;
const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOACTIVATE = 0x0010;
const SWP_SHOWWINDOW = 0x0040;

let FindWindowExW = null;
let SetWindowPos = null;
let SetFocus = null;
let IsWindow = null;

if (IS_WIN) {
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    FindWindowExW = user32.func('void *FindWindowExW(void *hWndParent, void *hWndChildAfter, str16 lpszClass, str16 lpszWindow)');
    SetWindowPos = user32.func('bool SetWindowPos(void *hWnd, void *hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags)');
    SetFocus = user32.func('void *SetFocus(void *hWnd)');
    IsWindow = user32.func('bool IsWindow(void *hWnd)');
  } catch (e) {
    console.warn('[streamdex] embedded player unavailable:', e.message);
  }
}

const clampInt = (v, min, max) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};
const hwndOf = (buf) => (buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0)));

function createPlayerWindow({ onKey, onResync } = {}) {
  let host = null;
  let mainWin = null;
  let attachedMain = null;
  let widget = 0n;
  let poll = null;
  let visible = false;
  let rect = null;      // what the renderer asked for (content coordinates)
  let placed = null;    // what was actually applied after clamping

  function hostHandle() {
    if (!host || host.isDestroyed()) return 0n;
    try { return hwndOf(host.getNativeWindowHandle()); } catch { return 0n; }
  }

  function raise() {
    if (!IS_WIN || !SetWindowPos || !widget) return;
    try {
      if (IsWindow && !IsWindow(widget)) { widget = 0n; return; }
      SetWindowPos(widget, HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
    } catch { /* the window may be closing */ }
  }

  function focus() {
    if (!host || host.isDestroyed()) return;
    try { host.focus(); } catch { /* ignore */ }
    if (!IS_WIN || !SetFocus || !widget) return;
    setTimeout(() => {
      if (!host || host.isDestroyed() || !widget) return;
      try { SetFocus(widget); } catch { /* ignore */ }
    }, 60);
  }

  function attach() {
    if (!IS_WIN || !FindWindowExW) return;
    if (poll) { clearInterval(poll); poll = null; }
    const parent = hostHandle();
    if (!parent) return;
    let tries = 0;
    const tick = () => {
      if (!host || host.isDestroyed() || !visible) { clearInterval(poll); poll = null; return; }
      const found = FindWindowExW(parent, null, 'mpv', null);
      if (found) {
        widget = found;
        console.log('[streamdex] embedded surface', found.toString());
        raise();
        focus();
        clearInterval(poll);
        poll = null;
        return;
      }
      // mpv can take a few seconds to create its window on a slow network stream.
      if (++tries > 150) { clearInterval(poll); poll = null; }
    };
    tick();
    if (!widget) poll = setInterval(tick, 100);
  }

  function createHost() {
    host = new BrowserWindow({
      parent: mainWin,
      frame: false,
      show: false,
      backgroundColor: '#000000',
      skipTaskbar: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      movable: false,
      hasShadow: false,
      focusable: true,
      title: 'Streamdex Player',
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        backgroundThrottling: false,
        preload: path.join(__dirname, 'player-input-preload.js'),
      },
    });
    try { host.setMenu(null); host.setMenuBarVisibility(false); } catch { /* not on every platform */ }
    clearWindowBorder(host);
    // The video surface is a child window from mpv's process, so Windows focus stays on the
    // host BrowserWindow. Forward keys from the focused host into mpv's key bindings.
    host.webContents.on('before-input-event', (event, input) => {
      if (!onKey) return;
      try { if (onKey(input)) event.preventDefault(); } catch { /* ignore */ }
    });
    host.loadURL('data:text/html,<body style="margin:0;background:%23000000;overflow:hidden"></body>').catch(() => {});
    host.on('closed', () => { host = null; widget = 0n; visible = false; });
    host.on('focus', () => { resync(); if (!widget) attach(); raise(); });
  }

  function setBounds(next) {
    if (!mainWin || mainWin.isDestroyed()) return;
    if (next && typeof next === 'object') {
      const nx = Math.round(Number(next.x)), ny = Math.round(Number(next.y));
      const nw = Math.round(Number(next.width)), nh = Math.round(Number(next.height));
      if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nw) && Number.isFinite(nh) && nw >= 8 && nh >= 8) {
        rect = { x: nx, y: ny, width: nw, height: nh };
      }
    }
    if (!rect) return;
    const c = mainWin.getContentBounds();
    // Alt-tabbing a frameless fullscreen window can briefly report a 0×0 or 1×1 content area.
    // Never let that transient state overwrite the renderer's real rectangle, or the video
    // stays tiny in the top-left corner after the window comes back.
    if (!c || c.width < 200 || c.height < 150) return;
    const x = clampInt(rect.x, 0, c.width - 1);
    const y = clampInt(rect.y, 0, c.height - 1);
    const width = Math.max(1, Math.min(clampInt(rect.width, 1, c.width), c.width - x));
    const height = Math.max(1, Math.min(clampInt(rect.height, 1, c.height), c.height - y));
    placed = { x, y, width, height };
    if (host && !host.isDestroyed()) {
      const to = { x: c.x + x, y: c.y + y, width, height }, at = host.getBounds();
      // Re-applying identical bounds repaints the video surface for nothing.
      if (at.x !== to.x || at.y !== to.y || at.width !== to.width || at.height !== to.height) host.setBounds(to);
      // Chromium can repaint its surface above mpv after a resize; put mpv back on top.
      setTimeout(raise, 40);
    }
  }

  function sync() {
    if (visible) setBounds(rect);
  }

  // Re-measure after focus/restore/fullscreen changes. Alt-tabbing an embedded player used to
  // leave a stale (sometimes 1×1) rectangle behind; the renderer's fresh bounds are authoritative.
  function resync() {
    if (!visible) return;
    try { if (onResync) onResync(); } catch { /* ignore */ }
    sync();
    setTimeout(sync, 80);
    setTimeout(sync, 280);
  }

  function watchMain(win) {
    if (!win || win.isDestroyed() || attachedMain === win) return;
    attachedMain = win;
    mainWin = win;
    for (const ev of ['move', 'resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) {
      win.on(ev, ev === 'resize' || ev === 'move' ? sync : resync);
    }
    const resume = () => {
      if (!visible || !host || host.isDestroyed()) return;
      if (!host.isVisible()) host.showInactive();
      resync();
      attach();
      raise();
    };
    win.on('show', resume);
    win.on('restore', resume);
    win.on('focus', resume);
    win.on('hide', () => { if (host && !host.isDestroyed()) host.hide(); });
    win.on('minimize', () => { if (host && !host.isDestroyed()) host.hide(); });
    win.on('closed', destroy);
  }

  function show(win, next) {
    if (!IS_WIN || !FindWindowExW) return '';
    if (!win || win.isDestroyed()) return '';
    mainWin = win;
    watchMain(win);
    rect = next || rect;
    if (!host || host.isDestroyed()) createHost();
    setBounds(rect);
    if (!visible) {
      visible = true;
    }
    if (!host.isVisible()) host.showInactive();
    clearWindowBorder(host);
    setBounds(rect);
    attach();
    const h = hostHandle();
    return h ? h.toString() : '';
  }

  function hide() {
    visible = false;
    if (poll) { clearInterval(poll); poll = null; }
    if (host && !host.isDestroyed()) host.hide();
  }

  function destroy() {
    hide();
    if (host && !host.isDestroyed()) host.destroy();
    host = null;
    widget = 0n;
    mainWin = null;
    attachedMain = null;
  }

  return {
    show,
    hide,
    destroy,
    setBounds: (r) => { rect = r || rect; if (visible) setBounds(rect); },
    attach,
    raise,
    focus,
    handle: hostHandle,
    isVisible: () => visible,
  };
}

module.exports = { createPlayerWindow };

