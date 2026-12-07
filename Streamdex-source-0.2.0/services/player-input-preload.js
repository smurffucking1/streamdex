'use strict';

// The native video surface is an mpv child window. Windows can paint it above the host
// BrowserWindow while still delivering mouse input to Chromium. This preload captures the
// pointer over the host and forwards normalized coordinates to the Lua player UI, so the
// existing native controls receive real clicks and drags.
const { ipcRenderer } = require('electron');

let lastMove = 0;
const norm = (e) => ({
  x: Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth))),
  y: Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight))),
});
const send = (type, e, button = 0) => {
  const p = norm(e);
  ipcRenderer.send('player:pointer', type, p.x, p.y, button);
};

window.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  send('down', e, 0);
  try { document.body.setPointerCapture(e.pointerId); } catch { /* ignore */ }
}, true);
window.addEventListener('pointerup', (e) => {
  if (e.button !== 0) return;
  send('up', e, 0);
  try { document.body.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
}, true);
window.addEventListener('pointermove', (e) => {
  const now = performance.now();
  if (now - lastMove < 16) return;
  lastMove = now;
  send('move', e, 0);
}, true);
window.addEventListener('wheel', (e) => {
  const p = norm(e);
  ipcRenderer.send('player:pointer', 'wheel', p.x, p.y, e.deltaY < 0 ? -1 : 1);
}, { capture: true, passive: true });
window.addEventListener('contextmenu', (e) => e.preventDefault(), true);
