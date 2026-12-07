'use strict';

// Windows 11 draws a thin accent-coloured border around frameless windows (the same
// colour as the system accent). On a fullscreen player it shows up as a pink/red edge.
// DWMWA_BORDER_COLOR accepts DWMWA_COLOR_NONE to remove it. Older Windows builds simply
// ignore the attribute, so this is best-effort and never throws.

const IS_WIN = process.platform === 'win32';
const DWMWA_BORDER_COLOR = 34;
const DWMWA_COLOR_NONE = 0xfffffffe;

let setAttribute = null;
if (IS_WIN) {
  try {
    const koffi = require('koffi');
    const dwmapi = koffi.load('dwmapi.dll');
    setAttribute = dwmapi.func('long DwmSetWindowAttribute(void *hwnd, uint dwAttribute, void *pvAttribute, uint cbAttribute)');
  } catch { /* not available: leave the default border */ }
}

function handleOf(win) {
  try {
    const buf = win.getNativeWindowHandle();
    return buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0));
  } catch { return 0n; }
}

function clearWindowBorder(win) {
  if (!IS_WIN || !setAttribute || !win || win.isDestroyed()) return false;
  try {
    const hwnd = handleOf(win);
    if (!hwnd) return false;
    const value = Buffer.alloc(4);
    value.writeUInt32LE(DWMWA_COLOR_NONE, 0);
    setAttribute(hwnd, DWMWA_BORDER_COLOR, value, value.length);
    return true;
  } catch {
    return false;
  }
}

module.exports = { clearWindowBorder };
