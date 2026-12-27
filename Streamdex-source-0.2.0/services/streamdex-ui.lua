-- streamdex-ui.lua
-- Streamdex's own player UI for mpv, modelled on Stremio's player. Streamdex loads this with --script and turns the
-- stock OSC off (and skips other auto-loaded scripts such as uosc) for the sessions it starts. Your normal mpv is untouched.
--
--  Top      back chevron + title, fullscreen button, notifications (e.g. "Subtitles loaded").
--  Bottom   time, seek bar (click or drag, hover shows the time), play/pause, next episode (when Streamdex says there is
--           one), mute + volume slider (click or drag), playback speed, subtitles, audio tracks.
--  Menus    Subtitles: track list (language / source) with Off, plus Delay, Size and Vertical position.
--           Audio tracks: every audio track with its language. Speed: 0.5x to 2x. Mouse wheel scrolls long lists.
--  Paused   the video dims, a big back chevron slides in from the left and the pause bars rise from below.
--           Click the chevron to go back to Streamdex (this closes mpv). Click the bars to resume.
--  Credits  When there is a next episode and the credits start, a "Next episode" card appears bottom right. With auto-next on it
--           counts down (8s) and then asks Streamdex for the next episode; click the card to go now, the X to stay. Where the
--           credits start is taken from, in order: a chapter in the file named Ending/ED/Outro/Credits, a database timestamp
--           Streamdex sends for anime, or simply the last `tail` seconds of the file.
--  Keys     B back to Streamdex, C subtitles menu, N next episode, Esc closes a menu. Everything else is mpv's normal keys.
--
-- Options (passed by Streamdex, or set yourself with --script-opts=streamdex-ui-<name>=<value>). Colours are RRGGBB hex:
--   accent panel panel2 border text muted good   see services/themes.js for what each one paints
--   hasnext  yes | no      show the next-episode button (Streamdex updates this when it swaps in another episode)
--   autonext yes | no      start the next episode on its own when the credits start (or the file ends)
--   tail     seconds       fallback: treat the last N seconds as credits when nothing better is known (0 = off)
--   anim     bounce | ease how the big pause bars arrive
--   autohide seconds of mouse stillness before the controls hide while playing

local mp = require 'mp'
local options = require 'mp.options'
local utils = require 'mp.utils'

local opts = {
  accent = 'e50914', panel = '141414', panel2 = '262626', border = '333333', text = 'f2f2f2', muted = '9a9a9a', good = '2ecc71',
  hasnext = 'no', autonext = 'no', tail = 60, anim = 'bounce', autohide = 2.5, embedded = 'no', episodes = 'no',
}
options.read_options(opts, 'streamdex-ui')

-- ---------- helpers ----------
local function clamp(v, lo, hi) lo = lo or 0; hi = hi or 1; if v < lo then return lo elseif v > hi then return hi end return v end

local function bgr(hex, def)
  hex = (tostring(hex):gsub('^#', ''))
  if #hex ~= 6 or hex:find('[^%x]') then hex = def end
  return hex:sub(5, 6) .. hex:sub(3, 4) .. hex:sub(1, 2)
end
local C = {
  accent = bgr(opts.accent, 'e50914'), panel = bgr(opts.panel, '141414'), panel2 = bgr(opts.panel2, '262626'),
  border = bgr(opts.border, '333333'), text = bgr(opts.text, 'f2f2f2'), muted = bgr(opts.muted, '9a9a9a'),
  good = bgr(opts.good, '2ecc71'), black = '000000',
}

local function A(op) return string.format('%02X', math.floor((1 - clamp(op)) * 255 + 0.5)) end

local function ass_escape(str)
  str = str:gsub('\\', '\\\239\187\191')
  str = str:gsub('{', '\\{')
  str = str:gsub('}', '\\}')
  str = str:gsub('\n', '\239\187\191\\N')
  str = str:gsub('\\N ', '\\N\\h')
  str = str:gsub('^ ', '\\h')
  return str
end

local function fmt(sec)
  sec = math.max(0, math.floor(sec or 0))
  local h, m, s = math.floor(sec / 3600), math.floor(sec % 3600 / 60), sec % 60
  if h > 0 then return string.format('%d:%02d:%02d', h, m, s) end
  return string.format('%d:%02d', m, s)
end

local function osd_size()
  local w, h = mp.get_osd_size()
  if not w or w <= 0 or not h or h <= 0 then return 1280, 720 end
  return w, h
end

-- UTF-8 aware shortening (Lua 5.1 has no utf8 library)
local function trunc(s, n)
  s = tostring(s or '')
  local count, i, len = 0, 1, #s
  while i <= len do
    local b = s:byte(i)
    local step = b < 0x80 and 1 or (b < 0xE0 and 2 or (b < 0xF0 and 3 or 4))
    count = count + 1
    if count > n then return s:sub(1, i - 1) .. '...' end
    i = i + step
  end
  return s
end

local LANG = {
  eng = 'English', en = 'English', jpn = 'Japanese', ja = 'Japanese', kor = 'Korean', ko = 'Korean',
  spa = 'Spanish', es = 'Spanish', fre = 'French', fra = 'French', fr = 'French', ger = 'German', deu = 'German', de = 'German',
  ita = 'Italian', it = 'Italian', por = 'Portuguese', pt = 'Portuguese', rus = 'Russian', ru = 'Russian',
  chi = 'Chinese', zho = 'Chinese', zh = 'Chinese', ara = 'Arabic', ar = 'Arabic', hin = 'Hindi', hi = 'Hindi',
  tur = 'Turkish', tr = 'Turkish', pol = 'Polish', pl = 'Polish', dut = 'Dutch', nld = 'Dutch', nl = 'Dutch',
  swe = 'Swedish', sv = 'Swedish', tha = 'Thai', th = 'Thai', vie = 'Vietnamese', vi = 'Vietnamese',
  ind = 'Indonesian', ben = 'Bengali', bn = 'Bengali', fin = 'Finnish', fi = 'Finnish', heb = 'Hebrew', he = 'Hebrew',
  ukr = 'Ukrainian', uk = 'Ukrainian', gre = 'Greek', ell = 'Greek', cze = 'Czech', ces = 'Czech', hun = 'Hungarian', hu = 'Hungarian',
  rum = 'Romanian', ron = 'Romanian', ro = 'Romanian', nor = 'Norwegian', dan = 'Danish', da = 'Danish', may = 'Malay', msa = 'Malay',
}
local function lang_name(code)
  if not code or code == '' then return nil end
  return LANG[code:lower()] or code:upper()
end

-- ---------- easing ----------
local function ease_out_cubic(p) return 1 - (1 - p) ^ 3 end
local function ease_out_back(p) local c1 = 1.70158; local c3 = c1 + 1; return 1 + c3 * (p - 1) ^ 3 + c1 * (p - 1) ^ 2 end
local function ease_out_bounce(p)
  local n1, d1 = 7.5625, 2.75
  if p < 1 / d1 then return n1 * p * p
  elseif p < 2 / d1 then p = p - 1.5 / d1; return n1 * p * p + 0.75
  elseif p < 2.5 / d1 then p = p - 2.25 / d1; return n1 * p * p + 0.9375
  else p = p - 2.625 / d1; return n1 * p * p + 0.984375 end
end

-- ---------- ASS drawing (round joins on the outline give us rounded shapes) ----------
local lines = {}
local function add(l) if l then lines[#lines + 1] = l end end

local function shape(x, y, pts, fill, op, bord)
  if op <= 0.004 then return nil end
  local d = {}
  for i, p in ipairs(pts) do d[#d + 1] = string.format('%s %.1f %.1f', i == 1 and 'm' or 'l', p[1], p[2]) end
  return string.format('{\\an7\\pos(%.1f,%.1f)\\1c&H%s&\\3c&H%s&\\1a&H%s&\\3a&H%s&\\bord%.1f\\shad0\\blur0.4\\p1}%s{\\p0}',
    x + bord, y + bord, fill, fill, A(op), A(op), bord, table.concat(d, ' '))
end

local function rrect(x, y, w, h, r, fill, op)
  r = math.min(r, w / 2, h / 2)
  local iw, ih = math.max(w - 2 * r, 0.01), math.max(h - 2 * r, 0.01)
  return shape(x, y, { { 0, 0 }, { iw, 0 }, { iw, ih }, { 0, ih } }, fill, op, r)
end

-- A "<" with arm thickness `thick`, filling the box w x h.
local function chevron(x, y, w, h, thick, r, fill, op)
  local iw, ih, t = w - 2 * r, h - 2 * r, thick - 2 * r
  local run, mid = iw - t, ih / 2
  return shape(x, y, { { run, 0 }, { run + t, 0 }, { t, mid }, { run + t, ih }, { run, ih }, { 0, mid } }, fill, op, r)
end

local function text(x, y, an, size, fill, op, str, extra)
  if op <= 0.004 or not str or str == '' then return nil end
  return string.format('{\\an%d\\pos(%.1f,%.1f)\\fs%.0f\\b1\\q2\\bord0\\shad1\\4c&H000000&\\4a&H%s&\\1c&H%s&\\1a&H%s&%s}%s',
    an, x, y, size, A(op * 0.55), fill, A(op), extra or '', ass_escape(str))
end

-- ---------- icons (all centred on cx, cy, roughly s x s) ----------
local ic = {}
function ic.play(cx, cy, s, f, o)
  local w, h = s * 0.7, s * 0.9
  add(shape(cx - w / 2, cy - h / 2, { { 0, 0 }, { w, h / 2 }, { 0, h } }, f, o, 1.5))
end
function ic.pause(cx, cy, s, f, o)
  local bw, h = s * 0.26, s * 0.9
  add(rrect(cx - bw - s * 0.08, cy - h / 2, bw, h, bw * 0.3, f, o))
  add(rrect(cx + s * 0.08, cy - h / 2, bw, h, bw * 0.3, f, o))
end
function ic.next(cx, cy, s, f, o)
  local h = s * 0.85
  add(shape(cx - s * 0.42, cy - h / 2, { { 0, 0 }, { s * 0.6, h / 2 }, { 0, h } }, f, o, 1.5))
  add(rrect(cx + s * 0.28, cy - h / 2, s * 0.13, h, 1.5, f, o))
end
function ic.volume(cx, cy, s, f, o, muted)
  local x0, y0 = cx - s / 2, cy - s / 2
  add(shape(x0, y0, { { 0, s * 0.35 }, { s * 0.22, s * 0.35 }, { s * 0.52, s * 0.08 }, { s * 0.52, s * 0.92 },
    { s * 0.22, s * 0.65 }, { 0, s * 0.65 } }, f, o, 1))
  if muted then
    add(shape(x0, y0, { { s * 0.66, s * 0.34 }, { s * 0.72, s * 0.34 }, { s * 1.0, s * 0.68 }, { s * 0.94, s * 0.68 } }, f, o, 0.8))
    add(shape(x0, y0, { { s * 0.94, s * 0.34 }, { s * 1.0, s * 0.34 }, { s * 0.72, s * 0.68 }, { s * 0.66, s * 0.68 } }, f, o, 0.8))
  else
    add(rrect(x0 + s * 0.68, y0 + s * 0.32, s * 0.09, s * 0.36, s * 0.045, f, o))
    add(rrect(x0 + s * 0.86, y0 + s * 0.16, s * 0.09, s * 0.68, s * 0.045, f, o))
  end
end
function ic.audio(cx, cy, s, f, o)
  local hs = { 0.35, 0.7, 1.0, 0.55, 0.8 }
  local bw, g = s * 0.1, s * 0.1
  local x0 = cx - (5 * bw + 4 * g) / 2
  for i, k in ipairs(hs) do
    local h = s * k
    add(rrect(x0 + (i - 1) * (bw + g), cy - h / 2, bw, h, bw / 2, f, o))
  end
end
function ic.list(cx, cy, s, f, o)
  local w, h, g = s * 0.9, s * 0.14, s * 0.27
  for i = -1, 1 do add(rrect(cx - w / 2, cy + i * g - h / 2, w, h, h / 2, f, o)) end
end
function ic.fullscreen(cx, cy, s, f, o)
  local hs, l, t = s / 2, s * 0.34, s * 0.1
  add(rrect(cx - hs, cy - hs, l, t, t / 2, f, o)); add(rrect(cx - hs, cy - hs, t, l, t / 2, f, o))
  add(rrect(cx + hs - l, cy - hs, l, t, t / 2, f, o)); add(rrect(cx + hs - t, cy - hs, t, l, t / 2, f, o))
  add(rrect(cx - hs, cy + hs - t, l, t, t / 2, f, o)); add(rrect(cx - hs, cy + hs - l, t, l, t / 2, f, o))
  add(rrect(cx + hs - l, cy + hs - t, l, t, t / 2, f, o)); add(rrect(cx + hs - t, cy + hs - l, t, l, t / 2, f, o))
end
function ic.check(cx, cy, s, f, o)
  local x0, y0 = cx - s / 2, cy - s / 2
  add(shape(x0, y0, { { s * 0.05, s * 0.55 }, { s * 0.17, s * 0.43 }, { s * 0.4, s * 0.66 }, { s * 0.34, s * 0.78 } }, f, o, 0.6))
  add(shape(x0, y0, { { s * 0.34, s * 0.78 }, { s * 0.4, s * 0.66 }, { s * 0.9, s * 0.16 }, { s * 0.98, s * 0.26 } }, f, o, 0.6))
end
function ic.cross(cx, cy, s, f, o)
  local x0, y0 = cx - s / 2, cy - s / 2
  add(shape(x0, y0, { { 0, s * 0.08 }, { s * 0.08, 0 }, { s, s * 0.92 }, { s * 0.92, s } }, f, o, 0.6))
  add(shape(x0, y0, { { s * 0.92, 0 }, { s, s * 0.08 }, { s * 0.08, s }, { 0, s * 0.92 } }, f, o, 0.6))
end
function ic.plus(cx, cy, s, f, o)
  add(rrect(cx - s / 2, cy - 1, s, 2, 1, f, o)); add(rrect(cx - 1, cy - s / 2, 2, s, 1, f, o))
end
function ic.minus(cx, cy, s, f, o)
  add(rrect(cx - s / 2, cy - 1, s, 2, 1, f, o))
end

-- ---------- state ----------
local SHOW_MS = 720
local S = {
  paused = false, ms = 0, ui = 0, mouse = nil, moved = -100,
  menu = nil, scroll = 0, drag = nil, dragfrac = 0, down_picture = false,
  toast = nil, regions = {}, live = false, tracks = {}, nsubs = 0, vol = nil,
  alts = {}, alt_cur = 0,   -- other streams for what is playing (pushed by Streamdex)
  -- next episode / credits
  hasnext = (opts.hasnext == 'yes'), autonext = (opts.autonext == 'yes'), tail = tonumber(opts.tail) or 0,
  embedded = (opts.embedded == 'yes'), appfs = false,
  episodes = (opts.episodes == 'yes'),
  ext_credits = nil, ext_len = 0, chap_credits = nil,
  cr_shown = false, cr_dismissed = false, cr_fired = false, cr_deadline = nil,
}
local COUNTDOWN = 8
local ov = mp.create_osd_overlay('ass-events')
local timer, hide_timer, click_timer, toast_timer
local last_tick, last_draw = mp.get_time(), 0

local function want_ui()
  return S.paused or S.menu ~= nil or S.drag ~= nil or (mp.get_time() - S.moved) < opts.autohide
end

-- ---------- layout ----------
local function metrics(w, h)
  local u = clamp(h / 720, 0.8, 2.2)
  local M = { u = u, w = w, h = h }
  M.pad = math.max(24, w * 0.03)
  M.btn = 46 * u
  M.ic = 24 * u
  M.topY = M.pad * 0.5 + 22 * u
  M.backX, M.titleX = M.pad + 8 * u, M.pad + 34 * u
  M.seekY = h - 92 * u
  M.sx0, M.sx1 = M.pad, w - M.pad
  M.rowY = h - 42 * u
  local x = M.pad - 8 * u
  M.playX = x + M.btn / 2; x = x + M.btn
  if S.hasnext then M.nextX = x + M.btn / 2; x = x + M.btn end
  M.muteX = x + M.btn / 2; x = x + M.btn
  M.vx0 = x + 2 * u; M.vx1 = M.vx0 + 110 * u
  local r = w - M.pad + 8 * u
  M.audioX = r - M.btn / 2; r = r - M.btn
  M.subsX = r - M.btn / 2; r = r - M.btn
  if #S.alts > 1 then M.altX = r - M.btn / 2; r = r - M.btn end
  M.speedW = 64 * u
  M.speedX = r - M.speedW / 2
  return M
end

-- the big pause layer (chevron + bars in the middle of the picture)
local function pause_layout(w, h)
  local s = clamp(h * 0.22, 90, 210)
  local L = { s = s }
  L.chevW, L.chevH, L.thick = s * 0.54, s * 0.92, s * 0.25
  L.barW, L.barH, L.barGap = s * 0.21, s * 0.86, s * 0.3
  L.gap = s * 0.5
  local pauseW = L.barW * 2 + L.barGap
  local groupW = L.chevW + L.gap + pauseW
  local cy = h / 2
  L.chevX, L.chevY = (w - groupW) / 2, cy - L.chevH / 2
  L.pauseX, L.pauseY = L.chevX + L.chevW + L.gap, cy - L.barH / 2
  L.pauseW = pauseW
  local pad = s * 0.22
  L.back_hit = { L.chevX - pad, L.chevY - pad, L.chevX + L.chevW + pad, L.chevY + L.chevH + pad }
  L.pause_hit = { L.pauseX - pad, L.pauseY - pad, L.pauseX + pauseW + pad, L.pauseY + L.barH + pad }
  return L
end

-- Clickable areas are registered while drawing, so what you can click is always exactly what is on screen.
-- Later regions sit on top of earlier ones. Returns true when the mouse is over the region.
local function region(id, x0, y0, x1, y1, force)
  if not S.live and not force then return false end
  S.regions[#S.regions + 1] = { id = id, x0 = x0, y0 = y0, x1 = x1, y1 = y1 }
  local m = S.mouse
  return (m and m.hover ~= false and m.x and m.y and m.x >= x0 and m.x <= x1 and m.y >= y0 and m.y <= y1 and S.drag == nil) and true or false
end

local function hit(x, y)
  for i = #S.regions, 1, -1 do
    local r = S.regions[i]
    if x >= r.x0 and x <= r.x1 and y >= r.y0 and y <= r.y1 then return r end
  end
  return nil
end

-- ---------- menu pieces ----------
local function panel(x, y, w, h, u, op)
  add(rrect(x, y, w, h, 14 * u, C.border, op * 0.98))
  add(rrect(x + 1.5, y + 1.5, w - 3, h - 3, 13 * u, C.panel, op * 0.97))
  region('m:bg', x, y, x + w, y + h)
end

-- items: { id, label, sub?, selected? }. Scrolls with the mouse wheel when longer than maxrows.
local function draw_list(x, y, wd, rh, maxrows, items, prefix, u, op)
  local n = #items
  local maxscroll = math.max(0, n - maxrows)
  S.scroll = clamp(S.scroll, 0, maxscroll)
  S.maxscroll = maxscroll
  local rows = math.min(n, maxrows)
  local rowh = rh - 4 * u
  local fs = 16 * u
  for i = 1, rows do
    local it = items[S.scroll + i]
    local ry = y + (i - 1) * rh
    local hov = region(prefix .. it.id, x, ry, x + wd, ry + rowh)
    if it.selected or hov then add(rrect(x, ry, wd, rowh, 9 * u, C.panel2, op * (it.selected and 1 or 0.75))) end
    local lab = trunc(it.label, math.floor(wd / (fs * 0.62)))
    if it.sub and it.sub ~= '' then
      add(text(x + 14 * u, ry + 8 * u, 7, fs, C.text, op, lab))
      add(text(x + 14 * u, ry + 8 * u + fs + 3 * u, 7, 12 * u, C.muted, op, trunc(it.sub, math.floor(wd / (12 * u * 0.58))), '\\b0'))
    else
      add(text(x + 14 * u, ry + rowh / 2, 4, fs, C.text, op, lab))
    end
    if it.selected then add(rrect(x + wd - 22 * u, ry + rowh / 2 - 4 * u, 8 * u, 8 * u, 4 * u, C.good, op)) end
  end
  if maxscroll > 0 then
    local th = rows * rh
    local bh = math.max(24 * u, th * rows / n)
    local by = y + (th - bh) * (S.scroll / maxscroll)
    add(rrect(x + wd + 5 * u, y, 3 * u, th, 1.5 * u, C.text, op * 0.12))
    add(rrect(x + wd + 5 * u, by, 3 * u, bh, 1.5 * u, C.text, op * 0.45))
  end
end

local function stepper(key, label, value, x, y, wd, u, op)
  add(text(x, y, 7, 13 * u, C.muted, op, label, '\\b0'))
  local by, bs = y + 22 * u, 40 * u
  local hm = region('m:ctl:' .. key .. '-', x, by, x + bs, by + bs)
  add(rrect(x, by, bs, bs, bs / 2, hm and C.border or C.panel2, op))
  ic.minus(x + bs / 2, by + bs / 2, 14 * u, C.text, op)
  local hp = region('m:ctl:' .. key .. '+', x + wd - bs, by, x + wd, by + bs)
  add(rrect(x + wd - bs, by, bs, bs, bs / 2, hp and C.border or C.panel2, op))
  ic.plus(x + wd - bs / 2, by + bs / 2, 14 * u, C.text, op)
  add(text(x + wd / 2, by + bs / 2, 5, 16 * u, C.text, op, value))
end

local function track_items(kind)
  local items = {}
  for _, t in ipairs(S.tracks) do
    if t.type == kind then
      local name = lang_name(t.lang)
      local label = name or (t.title and t.title ~= '' and t.title) or ('Track ' .. tostring(t.id))
      local parts = {}
      if name and t.title and t.title ~= '' then parts[#parts + 1] = t.title end
      if kind == 'sub' then parts[#parts + 1] = t.external and 'External' or 'Embedded'
      elseif t.codec and t.codec ~= '' then parts[#parts + 1] = t.codec:upper() end
      items[#items + 1] = { id = tostring(t.id), label = label, sub = table.concat(parts, ' - '), selected = t.selected == true }
    end
  end
  return items
end

local function draw_menu(M, op)
  local u = M.u
  local right, bottom = M.w - M.pad, M.rowY - M.btn / 2 - 8 * u
  local pad = 16 * u
  if S.menu == 'subs' then
    local listW, setW, gap, rh, maxrows = 250 * u, 220 * u, 20 * u, 50 * u, 6
    local pw = pad * 2 + listW + gap + setW
    local ph = pad * 2 + 32 * u + maxrows * rh
    local px, py = right - pw, bottom - ph
    panel(px, py, pw, ph, u, op)
    local lx, ly = px + pad, py + pad
    add(text(lx + 14 * u, ly, 7, 15 * u, C.muted, op, 'SUBTITLES', '\\fsp1.5'))
    local items = { { id = 'off', label = 'Off', selected = (mp.get_property('sid') == 'no') } }
    for _, it in ipairs(track_items('sub')) do items[#items + 1] = it end
    draw_list(lx, ly + 32 * u, listW, rh, maxrows, items, 'm:sub:', u, op)
    local sx = lx + listW + gap
    add(text(sx, ly, 7, 15 * u, C.muted, op, 'SETTINGS', '\\fsp1.5'))
    local delay = mp.get_property_number('sub-delay') or 0
    local scale = mp.get_property_number('sub-scale') or 1
    local pos = mp.get_property_number('sub-pos') or 100
    local y = ly + 38 * u
    stepper('delay', 'Delay', math.abs(delay) < 0.05 and '--' or string.format('%+.1fs', delay), sx, y, setW, u, op)
    stepper('size', 'Size', string.format('%d%%', math.floor(scale * 100 + 0.5)), sx, y + 78 * u, setW, u, op)
    stepper('pos', 'Vertical position', string.format('%d%%', math.floor(100 - pos + 0.5)), sx, y + 156 * u, setW, u, op)
  elseif S.menu == 'audio' then
    local listW, rh, maxrows = 280 * u, 50 * u, 6
    local items = track_items('audio')
    local rows = math.max(1, math.min(#items, maxrows))
    local pw, ph = pad * 2 + listW, pad * 2 + 32 * u + rows * rh
    local px, py = right - pw, bottom - ph
    panel(px, py, pw, ph, u, op)
    add(text(px + pad + 14 * u, py + pad, 7, 15 * u, C.muted, op, 'AUDIO TRACKS', '\\fsp1.5'))
    if #items == 0 then
      add(text(px + pad + 14 * u, py + pad + 46 * u, 7, 15 * u, C.muted, op, 'No audio tracks', '\\b0'))
    else
      draw_list(px + pad, py + pad + 32 * u, listW, rh, maxrows, items, 'm:aud:', u, op)
    end
  elseif S.menu == 'alts' then
    local listW, rh, maxrows = 400 * u, 54 * u, 6
    local items = {}
    for i, a in ipairs(S.alts) do items[#items + 1] = { id = tostring(i), label = a.label or '', sub = a.sub, selected = (i == S.alt_cur) } end
    local rows = math.max(1, math.min(#items, maxrows))
    local pw, ph = pad * 2 + listW, pad * 2 + 32 * u + rows * rh
    local px, py = right - pw, bottom - ph
    panel(px, py, pw, ph, u, op)
    add(text(px + pad + 14 * u, py + pad, 7, 15 * u, C.muted, op, 'OTHER STREAMS', '\\fsp1.5'))
    draw_list(px + pad, py + pad + 32 * u, listW, rh, maxrows, items, 'm:alt:', u, op)
  elseif S.menu == 'speed' then
    local listW, rh = 150 * u, 42 * u
    local speeds = { 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2 }
    local cur = mp.get_property_number('speed') or 1
    local items = {}
    for _, v in ipairs(speeds) do
      items[#items + 1] = { id = tostring(v), label = string.format('%gx', v) .. (v == 1 and '  Normal' or ''), selected = math.abs(cur - v) < 0.001 }
    end
    local pw, ph = pad * 2 + listW, pad * 2 + 32 * u + #items * rh
    local px, py = right - pw + M.btn * 0.5, bottom - ph
    py = math.max(8 * u, py)
    panel(px, py, pw, ph, u, op)
    add(text(px + pad + 14 * u, py + pad, 7, 15 * u, C.muted, op, 'SPEED', '\\fsp1.5'))
    draw_list(px + pad, py + pad + 32 * u, listW, rh, #items, items, 'm:spd:', u, op)
  end
end

-- ---------- render ----------
local function intro_end()
  local pos = mp.get_property_number('time-pos')
  if not pos then return nil end
  if S.intro and pos >= S.intro[1] and pos < S.intro[2] - 2 then return S.intro[2] end
  local ch = mp.get_property_native('chapter-list') or {}
  for i = 1, #ch - 1 do
    local t = (ch[i].title or ''):lower()
    if (t:match('intro') or t:match('^opening') or t == 'op') and pos >= ch[i].time and pos < ch[i + 1].time - 2
      and ch[i + 1].time - ch[i].time < 180 then return ch[i + 1].time end
  end
  return nil
end

local function render()
  last_draw = mp.get_time()
  local w, h = osd_size()
  local M = metrics(w, h)
  local u = M.u
  local L = pause_layout(w, h)
  lines = {}
  S.regions = {}
  S.live = S.ui > 0.4

  -- progress of each piece of the big pause layer along its master timeline
  local settled = S.ms >= SHOW_MS * 0.4
  local showing = S.paused
  local pScrim = clamp(S.ms / 260)
  local pChev  = clamp(S.ms / 480)
  local pBars  = clamp((S.ms - 90) / 620)
  local eChev, eBars
  if showing then
    eChev = ease_out_back(pChev)
    eBars = (opts.anim == 'ease') and ease_out_cubic(pBars) or ease_out_bounce(pBars)
  else
    eChev, eBars = ease_out_cubic(pChev), ease_out_cubic(pBars)
  end

  -- dimming: full-frame while paused
  if pScrim > 0 then add(shape(0, 0, { { 0, 0 }, { w, 0 }, { w, h }, { 0, h } }, C.black, 0.22 * pScrim, 0)) end

  if S.ui > 0 then
    local op = S.ui
    -- soft top and bottom shading: many thin whole-pixel bands, darkest at the edge
    local edge, N = math.floor(h * 0.26), 28
    for i = 0, N - 1 do
      local y0, y1 = math.floor(i * edge / N), math.floor((i + 1) * edge / N)
      if y1 > y0 then
        local f = ((N - i) / N) ^ 2
        local band = { { 0, 0 }, { w, 0 }, { w, y1 - y0 }, { 0, y1 - y0 } }
        add(shape(0, y0, band, C.black, 0.6 * f * op, 0))
        add(shape(0, h - y1, band, C.black, 0.7 * f * op, 0))
      end
    end

    -- top bar: back chevron, title, fullscreen
    local hovBackTop = region('back', M.pad - 10 * u, M.topY - 24 * u, M.backX + 24 * u, M.topY + 24 * u)
    add(chevron(M.backX - 6 * u, M.topY - 11 * u, 12 * u, 22 * u, 3.6 * u, 1, hovBackTop and C.accent or C.text, op))
    local title = mp.get_property('media-title') or ''
    local fs = math.max(16, 18 * u)
    add(text(M.titleX, M.topY, 4, fs, C.text, op, trunc(title, math.max(10, math.floor((w - M.titleX - M.pad - 60 * u) / (fs * 0.55))))))
    local hovFs = region('fs', w - M.pad - 28 * u, M.topY - 24 * u, w - M.pad + 12 * u, M.topY + 24 * u)
    ic.fullscreen(w - M.pad - 8 * u, M.topY, 20 * u, hovFs and C.accent or C.text, op)

    -- seek bar
    local pos, dur = mp.get_property_number('time-pos') or 0, mp.get_property_number('duration') or 0
    local frac = dur > 0 and clamp(pos / dur) or 0
    if S.drag == 'seek' then frac = S.dragfrac end
    local hovSeek = region('seek', M.sx0 - 8, M.seekY - 18 * u, M.sx1 + 8, M.seekY + 18 * u)
    local th = (hovSeek or S.drag == 'seek') and 7 * u or 4 * u
    local span = M.sx1 - M.sx0
    add(rrect(M.sx0, M.seekY - th / 2, span, th, th / 2, C.text, 0.28 * op))
    add(rrect(M.sx0, M.seekY - th / 2, math.max(th, span * frac), th, th / 2, C.accent, op))
    local R = (hovSeek or S.drag == 'seek') and 8 * u or 6 * u
    add(rrect(M.sx0 + span * frac - R, M.seekY - R, R * 2, R * 2, R, C.accent, op))
    local ts = math.max(13, 14 * u)
    local shown = (S.drag == 'seek' and dur > 0) and (S.dragfrac * dur) or pos
    add(text(M.sx0, M.seekY - 16 * u, 1, ts, C.text, op, fmt(shown)))
    add(text(M.sx1, M.seekY - 16 * u, 3, ts, C.muted, op, dur > 0 and fmt(dur) or ''))
    if hovSeek and S.drag == nil and dur > 0 and S.mouse then
      local hf = clamp((S.mouse.x - M.sx0) / span)
      add(text(clamp(S.mouse.x, M.sx0 + 24 * u, M.sx1 - 24 * u), M.seekY - 34 * u, 2, ts, C.text, op, fmt(hf * dur)))
    end

    -- control row
    local function btn(id, cx, wd, active, draw)
      local hov = region(id, cx - wd / 2, M.rowY - M.btn / 2, cx + wd / 2, M.rowY + M.btn / 2)
      draw(cx, M.rowY, (hov or active) and C.accent or C.text)
    end
    btn('play', M.playX, M.btn, false, function(cx, cy, f)
      local fn = S.paused and ic.play or ic.pause
      fn(cx, cy, M.ic, f, op)
    end)
    if M.nextX then btn('next', M.nextX, M.btn, false, function(cx, cy, f) ic.next(cx, cy, M.ic, f, op) end) end
    local muted = mp.get_property_bool('mute') == true
    btn('mute', M.muteX, M.btn, false, function(cx, cy, f) ic.volume(cx, cy, M.ic, f, op, muted) end)

    local vol = clamp((S.vol or 100) / 100)
    if muted then vol = 0 end
    local hovVol = region('vol', M.vx0 - 8, M.rowY - 16 * u, M.vx1 + 8, M.rowY + 16 * u)
    local vth = (hovVol or S.drag == 'vol') and 6 * u or 4 * u
    local vspan = M.vx1 - M.vx0
    add(rrect(M.vx0, M.rowY - vth / 2, vspan, vth, vth / 2, C.text, 0.28 * op))
    add(rrect(M.vx0, M.rowY - vth / 2, math.max(vth, vspan * vol), vth, vth / 2, C.accent, op))
    add(rrect(M.vx0 + vspan * vol - 7 * u, M.rowY - 7 * u, 14 * u, 14 * u, 7 * u, C.accent, op))

    btn('audio', M.audioX, M.btn, S.menu == 'audio', function(cx, cy, f) ic.audio(cx, cy, M.ic * 0.85, f, op) end)
    btn('subs', M.subsX, M.btn, S.menu == 'subs', function(cx, cy, f)
      add(text(cx, cy, 5, 17 * u, f, op, 'CC'))
    end)
    if M.altX then btn('streams', M.altX, M.btn, S.menu == 'alts', function(cx, cy, f) ic.list(cx, cy, M.ic * 0.85, f, op) end) end
    local spd = mp.get_property_number('speed') or 1
    btn('speed', M.speedX, M.speedW, S.menu == 'speed', function(cx, cy, f)
      add(text(cx, cy, 5, 16 * u, f, op, string.format('%gx', spd)))
    end)

    -- Episodes tab: only with the controls, drawn over the video's right edge so it takes no layout space.
    if S.episodes then
      local tw, th = 26 * u, 66 * u
      local tx, ty = w - tw, (h - th) / 2
      local hov = region('episodes', tx - 4 * u, ty, w, ty + th)
      add(rrect(tx, ty, tw, th, 8 * u, C.panel, op * (hov and 0.98 or 0.78)))
      local fill = hov and C.accent or C.text
      ic.list(tx + tw / 2, ty + th / 2, 14 * u, fill, op)
    end

    if S.menu then draw_menu(M, op) end
  end

  -- notification (top right, shown even when the controls are hidden)
  if S.toast then
    local tw, thh = 310 * u, 64 * u
    local tx, ty = w - M.pad - tw, M.topY + 34 * u
    add(rrect(tx, ty, tw, thh, 12 * u, C.border, 0.98))
    add(rrect(tx + 1.5, ty + 1.5, tw - 3, thh - 3, 11 * u, C.panel, 0.97))
    ic.check(tx + 26 * u, ty + thh / 2, 24 * u, C.good, 1)
    add(text(tx + 52 * u, ty + 13 * u, 7, 16 * u, C.text, 1, trunc(S.toast.title, 28)))
    add(text(tx + 52 * u, ty + 13 * u + 22 * u, 7, 13 * u, C.muted, 1, trunc(S.toast.body, 34), '\\b0'))
    local hx = region('toast', tx + tw - 40 * u, ty, tx + tw, ty + thh)
    ic.cross(tx + tw - 22 * u, ty + thh / 2, 12 * u, hx and C.accent or C.text, 0.9)
  end

  -- "Next episode" card while the credits roll (shown even when the controls are hidden)
  if S.cr_shown and S.hasnext and not S.cr_fired and not S.menu then
    local cw, ch = 300 * u, 76 * u
    local cx0, cy0 = w - M.pad - cw, h - 200 * u
    local hov = region('credits_next', cx0, cy0, cx0 + cw, cy0 + ch, true)
    add(rrect(cx0, cy0, cw, ch, 12 * u, C.border, 0.98))
    add(rrect(cx0 + 1.5, cy0 + 1.5, cw - 3, ch - 3, 11 * u, hov and C.panel2 or C.panel, 0.97))
    ic.next(cx0 + 32 * u, cy0 + ch / 2, 22 * u, hov and C.accent or C.text, 1)
    add(text(cx0 + 58 * u, cy0 + 17 * u, 7, 17 * u, C.text, 1, 'Next episode'))
    if S.cr_deadline then
      local left = math.max(0, S.cr_deadline - mp.get_time())
      add(text(cx0 + 58 * u, cy0 + 41 * u, 7, 13 * u, C.muted, 1, 'Playing in ' .. math.ceil(left) .. 's', '\\b0'))
      add(rrect(cx0 + 16 * u, cy0 + ch - 9 * u, (cw - 32 * u) * clamp(left / COUNTDOWN), 3 * u, 1.5 * u, C.accent, 1))
      local hx = region('credits_cancel', cx0 + cw - 44 * u, cy0, cx0 + cw, cy0 + ch - 10 * u, true)
      ic.cross(cx0 + cw - 22 * u, cy0 + ch / 2 - 4 * u, 12 * u, hx and C.accent or C.text, 0.9)
    else
      add(text(cx0 + 58 * u, cy0 + 41 * u, 7, 13 * u, C.muted, 1, 'Credits', '\\b0'))
    end
  end

  -- paused: one small play disc that fades in; click it to resume (Back stays top left)
  if S.ms > 0 then
    local d = clamp(h * 0.11, 56, 104)
    local cx, cy, op = w / 2, h / 2, clamp(S.ms / 160)
    local hov = false
    if S.paused and not S.menu then hov = region('big_pause', cx - d / 2, cy - d / 2, cx + d / 2, cy + d / 2) end
    add(rrect(cx - d / 2, cy - d / 2, d, d, d / 2, hov and C.accent or C.black, (hov and 0.95 or 0.6) * op))
    ic.play(cx + d * 0.03, cy, d * 0.42, C.text, op)
  end

  -- keep text subtitles above the controls while they are on screen
  local lift = S.ui > 0.5
  if lift ~= S.lifted then
    S.lifted = lift
    S.sub_margin = S.sub_margin or mp.get_property_number('sub-margin-y') or 22
    mp.set_property_number('sub-margin-y', lift and 130 or S.sub_margin)
  end

  if intro_end() then
    local bw, bh = math.max(140, h * 0.2), math.max(38, h * 0.058)
    local x, y = w - bw - w * 0.03, h * 0.72
    local hov = region('skip_intro', x, y, x + bw, y + bh, true)
    add(rrect(x, y, bw, bh, bh / 2, hov and C.accent or C.black, hov and 0.95 or 0.75))
    add(text(x + bw / 2, y + bh / 2, 5, bh * 0.44, C.text, 1, 'Skip intro'))
  end

  if #lines == 0 then
    ov:remove()
  else
    ov.res_x, ov.res_y = w, h
    ov.data = table.concat(lines, '\n')
    ov:update()
  end
end

-- ---------- animation loop (runs only while something is moving) ----------
local function busy()
  return S.ms ~= (S.paused and SHOW_MS or 0) or S.ui ~= (want_ui() and 1 or 0)
end

local function tick()
  local now = mp.get_time()
  local dt = math.min(now - last_tick, 0.1)
  last_tick = now
  local target = S.paused and SHOW_MS or 0
  local step = dt * 1000 * (S.paused and 1 or 2.2)
  if S.ms < target then S.ms = math.min(target, S.ms + step) elseif S.ms > target then S.ms = math.max(target, S.ms - step) end
  local ui = want_ui() and 1 or 0
  local ustep = dt / 0.18
  if S.ui < ui then S.ui = math.min(ui, S.ui + ustep) elseif S.ui > ui then S.ui = math.max(ui, S.ui - ustep * 0.6) end
  render()
  if not busy() then timer:stop() end
end
timer = mp.add_periodic_timer(1 / 60, tick)
timer:stop()

local function kick()
  last_tick = mp.get_time()
  timer:resume()
  render()
end

-- the controls appear (and the hide countdown restarts)
local function poke()
  S.moved = mp.get_time()
  if hide_timer then hide_timer:kill() end
  hide_timer = mp.add_timeout(opts.autohide + 0.05, kick)
  kick()
end

local function notify(title, body)
  S.toast = { title = title, body = body }
  if toast_timer then toast_timer:kill() end
  toast_timer = mp.add_timeout(3.5, function() S.toast = nil; kick() end)
  kick()
end

-- ---------- credits / next episode ----------
local card_timer
local function stop_card() if card_timer then card_timer:stop() end end

local function fire_next(auto)
  if S.cr_fired then return end
  S.cr_fired, S.cr_shown, S.cr_deadline = true, false, nil
  stop_card()
  if auto then mp.commandv('script-message', 'streamdex-next', 'auto') else mp.commandv('script-message', 'streamdex-next') end
  kick()
end

-- Where the credits start (seconds) and where that came from. Anything before the halfway mark is ignored as bad data.
local function credits_at()
  local dur = mp.get_property_number('duration') or 0
  if dur <= 0 then return nil end
  if S.chap_credits and S.chap_credits >= dur * 0.5 then return S.chap_credits, 'chapter' end
  if S.ext_credits and S.ext_credits >= dur * 0.5 then
    -- the timestamp was made for a release of a certain length; a very different file means it won't line up
    if S.ext_len <= 0 or math.abs(S.ext_len - dur) <= 90 then return S.ext_credits, 'database' end
  end
  if S.tail > 0 and dur > 600 then return dur - S.tail, 'tail' end
  return nil
end

local function card_tick()
  local now = mp.get_time()
  if S.cr_deadline then
    if S.paused then S.cr_deadline = S.cr_deadline + (now - (S.cr_last or now)) end
    S.cr_last = now
    if now >= S.cr_deadline then fire_next(true); return end
  end
  kick()
end
card_timer = mp.add_periodic_timer(0.2, card_tick)
card_timer:stop()

local function credits_check(pos)
  if not S.hasnext or S.cr_fired then return end
  local at = credits_at()
  if not at then
    if S.cr_shown then S.cr_shown = false; S.cr_deadline = nil; stop_card(); kick() end
    return
  end
  if pos >= at and not S.cr_dismissed then
    if not S.cr_shown then
      S.cr_shown = true
      S.cr_last = mp.get_time()
      S.cr_deadline = S.autonext and (S.cr_last + COUNTDOWN) or nil
      card_timer:resume()
      kick()
    end
  elseif pos < at - 3 then   -- sought back to before the credits: start over
    if S.cr_shown or S.cr_dismissed then
      S.cr_shown, S.cr_dismissed, S.cr_deadline = false, false, nil
      stop_card(); kick()
    end
  end
end

local function recheck()
  local pos = mp.get_property_number('time-pos')
  if pos then credits_check(pos) end
end

-- ---------- actions ----------
local function go_back()
  mp.set_property_native('pause', true)
  mp.commandv('script-message', 'streamdex-back')   -- Streamdex listens for this on the IPC socket, shows itself and closes mpv
end

local function toggle_menu(name)
  S.menu = (S.menu ~= name) and name or nil
  S.scroll = 0
  kick()
end

local function apply_drag(m)
  if not m or not m.x then return end
  local M = metrics(osd_size())
  if S.drag == 'seek' then
    S.dragfrac = clamp((m.x - M.sx0) / (M.sx1 - M.sx0))
    local dur = mp.get_property_number('duration')
    if dur and dur > 0 then mp.commandv('seek', tostring(S.dragfrac * dur), 'absolute+keyframes') end
  elseif S.drag == 'vol' then
    local f = clamp((m.x - M.vx0) / (M.vx1 - M.vx0))
    mp.set_property_number('volume', f * 100)
    if f > 0 and mp.get_property_bool('mute') then mp.set_property_bool('mute', false) end
  end
  kick()
end

local function menu_action(rest)
  local kind, arg = rest:match('^(%a+):(.+)$')
  if kind == 'sub' then
    mp.set_property('sid', arg == 'off' and 'no' or arg)
  elseif kind == 'aud' then
    mp.set_property('aid', arg)
  elseif kind == 'alt' then
    local n = tonumber(arg)
    if n and n ~= S.alt_cur then
      S.alt_cur = n
      mp.commandv('script-message', 'streamdex-pick', tostring(n))   -- Streamdex swaps the stream in at the current position
      S.menu = nil; S.scroll = 0
      notify('Switching stream', 'Loading the chosen stream...')
    end
  elseif kind == 'spd' then
    mp.set_property_number('speed', tonumber(arg) or 1)
  elseif kind == 'ctl' then
    local key, sign = arg:match('^(%a+)([%+%-])$')
    local d = (sign == '+') and 1 or -1
    if key == 'delay' then
      mp.set_property_number('sub-delay', math.floor(((mp.get_property_number('sub-delay') or 0) + d * 0.1) * 10 + 0.5) / 10)
    elseif key == 'size' then
      mp.set_property_number('sub-scale', clamp((mp.get_property_number('sub-scale') or 1) + d * 0.05, 0.1, 3))
    elseif key == 'pos' then
      mp.set_property_number('sub-pos', clamp((mp.get_property_number('sub-pos') or 100) - d * 2, 0, 100))
    end
  end
  kick()
end

local function act(id, m)
  if id == 'back' or id == 'big_back' then go_back()
  elseif id == 'skip_intro' then local t = intro_end(); if t then mp.commandv('seek', t, 'absolute') end
  elseif id == 'big_pause' or id == 'play' then mp.commandv('cycle', 'pause')
  elseif id == 'next' or id == 'credits_next' then mp.commandv('script-message', 'streamdex-next')
  elseif id == 'credits_cancel' then S.cr_dismissed, S.cr_deadline = true, nil; stop_card(); kick()
  elseif id == 'mute' then mp.commandv('cycle', 'mute')
  elseif id == 'fs' then
    if S.embedded then mp.commandv('script-message', 'streamdex-fullscreen') else mp.commandv('cycle', 'fullscreen') end
  elseif id == 'seek' or id == 'vol' then S.drag = id; apply_drag(m)
  elseif id == 'subs' or id == 'audio' or id == 'speed' then toggle_menu(id)
  elseif id == 'streams' then toggle_menu('alts')
  elseif id == 'episodes' then mp.commandv('script-message', 'streamdex-episodes')
  elseif id == 'toast' then S.toast = nil; kick()
  elseif id:sub(1, 2) == 'm:' then menu_action(id:sub(3))
  end
end

local function on_down()
  local m = S.mouse
  S.down_picture = false
  if not m or m.hover == false or not m.x then return end
  local r = hit(m.x, m.y)
  if S.menu then
    local keep = r and (r.id:sub(1, 2) == 'm:' or r.id == 'subs' or r.id == 'audio' or r.id == 'speed' or r.id == 'streams')
    if not keep then S.menu = nil; S.scroll = 0; kick(); return end
  end
  if r then act(r.id, m); return end
  S.down_picture = true
end

local function on_up()
  if S.drag then
    if S.drag == 'seek' then
      local dur = mp.get_property_number('duration')
      if dur and dur > 0 then mp.commandv('seek', tostring(S.dragfrac * dur), 'absolute+exact') end
    end
    S.drag = nil
    poke()
    return
  end
  if not S.down_picture then return end
  S.down_picture = false
  -- click on the picture: pause/resume. Debounced so a double-click can still go fullscreen.
  if click_timer then click_timer:kill(); click_timer = nil; return end
  click_timer = mp.add_timeout(0.25, function() click_timer = nil; mp.commandv('cycle', 'pause') end)
end

local function on_mouse(ev)
  local e = ev and ev.event
  if e == 'down' then on_down()
  elseif e == 'up' then on_up()
  elseif e == 'press' then on_down(); on_up() end
end

local function wheel(dir)
  if S.menu then
    S.scroll = clamp(S.scroll + dir, 0, S.maxscroll or 0)
    kick()
  else
    local v = mp.get_property_number('volume') or 100
    mp.set_property_number('volume', clamp(v - dir * 2, 0, 100))
  end
end

-- ---------- wiring ----------
local function refresh_tracks()
  S.tracks = mp.get_property_native('track-list') or {}
  local n, ext = 0, false
  for _, t in ipairs(S.tracks) do
    if t.type == 'sub' then n = n + 1; if t.external then ext = true end end
  end
  local grew = n > S.nsubs
  S.nsubs = n
  if grew then notify('Subtitles loaded', (ext and 'External' or 'Embedded') .. ' subtitles loaded')
  elseif S.ui > 0 or S.menu then kick() end
end

mp.observe_property('pause', 'bool', function(_, v)
  S.paused = v == true
  kick()
end)

mp.observe_property('mouse-pos', 'native', function(_, m)
  local prev = S.mouse
  S.mouse = m
  if m and m.hover ~= false and (not prev or prev.x ~= m.x or prev.y ~= m.y) then
    if S.drag then apply_drag(m) end
    poke()
  end
end)

mp.observe_property('volume', 'number', function(_, v)
  if not v then return end
  local changed = S.vol ~= nil and S.vol ~= v
  S.vol = v
  if changed then poke() end
end)
mp.observe_property('mute', 'bool', function() if S.vol ~= nil then poke() end end)
mp.observe_property('speed', 'number', function() if S.ui > 0 then kick() end end)
mp.observe_property('track-list', 'native', refresh_tracks)
mp.observe_property('sid', 'string', function() refresh_tracks() end)
mp.observe_property('aid', 'string', function() refresh_tracks() end)

mp.observe_property('time-pos', 'number', function()
  if (S.ui > 0 or S.ms > 0) and mp.get_time() - last_draw > 0.1 and not timer:is_enabled() then render() end
end)
-- chapters named Ending / ED / Outro / Credits (common in fansub and many web releases) mark where the credits start
local function is_credits(title)
  local t = (title or ''):lower()
  return (t:find('^ed%s*%d*$') or t:find('^ed[%s%-:_]') or t:find('ending') or t:find('outro')
    or t:find('credit') or t:find('closing')) and true or false
end
local function scan_chapters()
  S.chap_credits = nil
  local dur = mp.get_property_number('duration') or 0
  if dur <= 0 then return end
  for _, c in ipairs(mp.get_property_native('chapter-list') or {}) do
    if c.time and c.time >= dur * 0.5 and is_credits(c.title) then S.chap_credits = c.time; break end
  end
  recheck()
end
mp.observe_property('chapter-list', 'native', scan_chapters)
mp.observe_property('duration', 'number', function() scan_chapters() end)
mp.observe_property('time-pos', 'number', function(_, v) if v then credits_check(v) end end)

-- the file ran out without the credits card having started anything (no credits info, or auto-next is on and tail is 0)
mp.observe_property('eof-reached', 'bool', function(_, v)
  if v == true and S.hasnext and S.autonext and not S.cr_fired and not S.cr_dismissed then fire_next(true) end
end)

-- a new file (Streamdex swaps the next episode into this same window)
mp.register_event('start-file', function()
  S.nsubs = 0
  S.toast = nil
  S.cr_shown, S.cr_dismissed, S.cr_fired, S.cr_deadline = false, false, false, nil
  S.ext_credits, S.ext_len, S.chap_credits = nil, 0, nil
  stop_card()
end)

-- settings and data pushed by Streamdex over IPC
mp.register_script_message('streamdex-appfs', function(v) S.appfs = (v == 'yes'); if S.ui > 0 then kick() end end)
mp.register_script_message('streamdex-hasnext', function(v) S.hasnext = (v == 'yes'); kick(); recheck() end)
mp.register_script_message('streamdex-autonext', function(v)
  S.autonext = (v == 'yes')
  if S.cr_shown and not S.cr_fired then   -- toggled while the card is up
    S.cr_deadline = S.autonext and (mp.get_time() + COUNTDOWN) or nil
    S.cr_last = mp.get_time(); kick()
  end
end)
-- Streamdex is looking for the next episode's stream (can take several seconds). Show it, so the player never looks frozen.
mp.register_script_message('streamdex-next-pending', function()
  S.cr_fired, S.cr_shown, S.cr_deadline = true, false, nil
  stop_card()
  S.toast = { title = 'Loading next episode', body = 'Finding a stream...' }
  if toast_timer then toast_timer:kill() end
  toast_timer = mp.add_timeout(45, function() S.toast = nil; kick() end)
  poke()
end)
-- nothing arrived: put the card and the button back so the user can retry (or just keep watching)
mp.register_script_message('streamdex-next-failed', function()
  S.cr_fired, S.cr_dismissed = false, true
  S.toast = nil
  notify('Next episode', 'No stream found. Press N to retry.')
end)
-- the list behind the "Other streams" button: { current = n, items = { { label, sub }, ... } }
mp.register_script_message('streamdex-streams', function(json)
  local t = utils.parse_json(json or '')
  S.alts, S.alt_cur = {}, 0
  if type(t) == 'table' and type(t.items) == 'table' then
    for _, it in ipairs(t.items) do S.alts[#S.alts + 1] = { label = tostring(it.label or ''), sub = tostring(it.sub or '') } end
    S.alt_cur = tonumber(t.current) or 0
  end
  if S.menu == 'alts' and #S.alts < 2 then S.menu = nil end
  kick()
end)
-- Pointer events forwarded by Streamdex's host window. The embedded mpv child does not
-- receive mouse input reliably on Windows, so the host forwards normalized coordinates and
-- feeds the same hit-testing/drag code the native overlay already uses.
mp.register_script_message('streamdex-pointer', function(kind, x, y, button)
  local w, h = mp.get_osd_size()
  if not w or w <= 0 then w = 1280 end
  if not h or h <= 0 then h = 720 end
  local nx, ny = tonumber(x) or 0, tonumber(y) or 0
  S.mouse = { x = nx * w, y = ny * h, hover = true }
  if kind == 'move' then
    if S.drag then apply_drag(S.mouse) end
    poke()
  elseif kind == 'down' then
    on_down()
  elseif kind == 'up' then
    on_up()
  elseif kind == 'wheel' then
    wheel(tonumber(button) or 0)
  end
end)
mp.register_script_message('streamdex-tail', function(v) S.tail = tonumber(v) or 0; recheck() end)
mp.register_script_message('streamdex-credits-at', function(v, len)
  S.ext_credits, S.ext_len = tonumber(v), tonumber(len) or 0
  recheck()
end)

mp.observe_property('osd-dimensions', 'native', function() if S.ui > 0 or S.ms > 0 then kick() end end)
mp.observe_property('media-title', 'string', function() if S.ui > 0 then render() end end)

mp.add_forced_key_binding('mbtn_left', 'streamdex-click', on_mouse, { complex = true })
mp.add_forced_key_binding('wheel_up', 'streamdex-wheel-up', function() wheel(-1) end)
mp.add_forced_key_binding('wheel_down', 'streamdex-wheel-down', function() wheel(1) end)
mp.add_forced_key_binding('esc', 'streamdex-esc', function()
  if S.menu then S.menu = nil; S.scroll = 0; kick()
  elseif S.embedded then
    if S.appfs then mp.commandv('script-message', 'streamdex-fullscreen') end
  else mp.set_property_bool('fullscreen', false) end
end)
mp.add_forced_key_binding('e', 'streamdex-episodes-key', function()
  mp.commandv('script-message', 'streamdex-episodes')
end)
mp.add_forced_key_binding('f', 'streamdex-fs-key', function()
  if S.embedded then mp.commandv('script-message', 'streamdex-fullscreen') else mp.commandv('cycle', 'fullscreen') end
end)
mp.add_key_binding('b', 'streamdex-back', go_back)
mp.add_key_binding('c', 'streamdex-subs', function() toggle_menu('subs'); poke() end)
mp.add_key_binding('n', 'streamdex-next', function()
  if S.hasnext then mp.commandv('script-message', 'streamdex-next') end
end)

mp.register_script_message('streamdex-intro', function(a, b) S.intro = { tonumber(a) or 0, tonumber(b) or 0 }; kick() end)
mp.register_event('start-file', function() S.intro = nil end)
local intro_shown = false
mp.observe_property('time-pos', 'number', function()
  local now = intro_end() ~= nil
  if now ~= intro_shown then intro_shown = now; kick() end
end)
