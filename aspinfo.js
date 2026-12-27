// Infos aktueller / nächster Luftraum – Nachbildung von FieldGraphs.airspace und AirspaceInfo (App).
// Seite setzt vorher window.ASP_MODE = 'current' oder 'nearest'.
'use strict';
{
const MODE = window.ASP_MODE === 'nearest' ? 'nearest' : 'current';
const TITLE = MODE === 'current' ? 'Luftraum hier' : 'Nächster Luftraum';
const S = VA.setup(MODE === 'current' ? 'current' : 'nearest', MODE === 'current' ? 'LR hier' : 'Nächster LR', [
  { k: 'name', type: 'check', label: 'Name', def: true },
  { k: 'lim', type: 'check', label: 'Unter-/Obergrenze', def: true },
  { k: 'dist', type: 'check', label: 'Distanz zur Grenze', def: true },
  { k: 'arrow', type: 'check', label: 'Richtungspfeil', def: true },
  { k: 'vert', type: 'check', label: 'Vertikaler Abstand', def: true },
  { k: 'freq', type: 'check', label: 'Frequenz', def: true },
  { type: 'kinds' },
]);
VA.inRange = (a, p) => VA.boxDist(a, p.lat, p.lon) <= 100000;               // für die LR-Liste
const cv = document.getElementById('c'), g = cv.getContext('2d'), st = document.getElementById('st');
const FONT = "px Roboto,'Noto Sans',Arial,sans-serif", BOLD = 'bold ';
const RED = '#C62828', ORANGE = '#EF6C00', GREY = '#666666', FG = '#000';
const FREQ = /\b(1[0-3]\d[.,]\d{1,3})\s*[)\]]?\s*(?:MHz)?\s*$/i;

// nächster Randpunkt: [Distanz m, Peilung Grad] (AirspaceInfo.nearestEdge)
function nearestEdge(a, lat, lon) {
  const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540, p = a.pts;
  let best = Infinity, bx = 0, by = 0;
  for (let i = 0; i < p.length; i++) {
    const j = (i + 1) % p.length;
    const x1 = (p[i][1] - lon) * kx, y1 = (p[i][0] - lat) * ky, x2 = (p[j][1] - lon) * kx, y2 = (p[j][0] - lat) * ky;
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
    const t = l2 <= 0 ? 0 : Math.min(1, Math.max(0, -(x1 * dx + y1 * dy) / l2));
    const px = x1 + t * dx, py = y1 + t * dy, d = Math.hypot(px, py);
    if (d < best) { best = d; bx = px; by = py; }
  }
  return [best, (Math.atan2(bx, by) * 180 / Math.PI + 360) % 360];
}
// Grenzen in m ü. M. an der eigenen Position; vert: 'below' | 'inside' | 'above'; vd: + = Grenze über mir, − = unter mir
function vertical(a, p, gnd) {
  if (isNaN(p.alt)) return { vert: 'inside', vd: NaN };
  const g0 = isNaN(gnd) ? 0 : gnd;
  const lowM = VA.limitMsl(a.low, g0, p.alt, p.isa), highM = VA.limitMsl(a.high, g0, p.alt, p.isa), h = p.alt;
  if (h < lowM) return { vert: 'below', vd: lowM - h };
  if (h > highM) return { vert: 'above', vd: -(h - highM) };
  return { vert: 'inside', vd: highM - h < h - lowM ? highM - h : -(h - lowM) };
}
let info = { at: 0, key: '', here: [], near: null };
function update(p, gnd) {
  const key = [Math.round(p.lat * 3700), Math.round(p.lon * 2500), Math.round(p.alt / 5), VA.aspVersion, VA.Sver].join(',');
  if (info.key === key && Date.now() - info.at < 5000) return;
  const here = []; let near = null;
  for (const a of VA.airspaces) {
    if (!VA.shown(a) || VA.boxDist(a, p.lat, p.lon) > 100000) continue;
    const [d, b] = nearestEdge(a, p.lat, p.lon), v = vertical(a, p, gnd);
    const it = { a, dist: d, bearing: b, vert: v.vert, vd: v.vd };
    if (VA.contains(a, p.lat, p.lon)) here.push(it);
    else if (!near || d < near.dist) near = it;
  }
  const lowFor = a => VA.limitMsl(a.low, 0, NaN, NaN);
  here.sort((x, y) => ((x.vert !== 'inside') - (y.vert !== 'inside')) || (lowFor(x.a) - lowFor(y.a)));
  info = { at: Date.now(), key, here, near };
}

function arrow(cx, cy, len, deg, col) {
  const r = deg * Math.PI / 180, dx = Math.sin(r) * len, dy = -Math.cos(r) * len, sx = -dy * 0.45, sy = dx * 0.45;
  g.beginPath(); g.moveTo(cx + dx, cy + dy); g.lineTo(cx - dx * 0.5 + sx, cy - dy * 0.5 + sy); g.lineTo(cx - dx * 0.2, cy - dy * 0.2);
  g.lineTo(cx - dx * 0.5 - sx, cy - dy * 0.5 - sy); g.closePath(); g.fillStyle = col; g.fill();
}

function draw() {
  const p = VA.readPos();
  const dpr = window.devicePixelRatio || 1, W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const gnd = VA.elev(p.lat, p.lon);
  update(p, gnd);
  let it = null, count = '';
  if (MODE === 'current') {
    const h = info.here;
    if (h.length) { const i = Math.floor(Date.now() / 3000) % h.length; it = h[i]; if (h.length > 1) count = `${i + 1}/${h.length}`; }
  } else it = info.near;
  // Hintergrund: Warnfarbe wie im Feld (drin rot, nahe gelb)
  const wl = it ? VA.warnLevel(it.a, p) : 0;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  if (wl) { g.fillStyle = `rgba(${wl === 2 ? VA.LIGHT_RED : VA.LIGHT_YELLOW},${VA.WARN_OPACITY})`; g.fillRect(0, 0, W, H); }
  // Titel klein oben links, darunter 4 feste Zeilen
  const tts = Math.max(10, Math.min(H * 0.13, W * 0.07));
  g.font = tts + FONT; g.fillStyle = GREY; g.textBaseline = 'alphabetic'; g.fillText(TITLE, 4, tts);
  const pad = 4, top = tts * 1.25, bw = W - 2 * pad, bh = H - top - pad, lh = bh / 4;
  if (!it) {
    if (MODE === 'nearest') {
      const s = 'kein Luftraum in 100 km'; let fs = lh * 1.15; g.font = BOLD + fs + FONT;
      fs = Math.min(fs, fs * bw / g.measureText(s).width); g.font = BOLD + fs + FONT; g.fillStyle = GREY; g.fillText(s, pad, top + lh * 0.8);
    }
    st.textContent = (VA.aspError || '') + (p.src !== 'XCTrack' ? ' ' + p.src : '');
    return;
  }
  const a = it.a;
  let fs = lh * 1.15; g.font = BOLD + fs + FONT;
  fs = Math.min(fs, fs * bw * 0.86 / g.measureText('MM 0000m / \u21930000m').width); g.font = BOLD + fs + FONT;
  const y = row => top + lh * row + (lh + fs * 0.7) / 2;
  const fit = (s, w) => { if (g.measureText(s).width <= w) return s; let x = s; while (x.length > 1 && g.measureText(x + '…').width > w) x = x.slice(0, -1); return x + '…'; };
  const m = v => Math.abs(v) >= 9999.5 ? Math.round(Math.abs(v) / 1000) + 'km' : Math.round(Math.abs(v)) + 'm';
  const hm = v => v < 999.5 ? Math.round(v) + 'm' : v < 9950 ? (v / 1000).toFixed(1) + 'km' : Math.round(v / 1000) + 'km';
  g.fillStyle = FG;
  if (S.name) g.fillText(g.measureText(a.title).width <= bw ? a.title : fit(a.short, bw), pad, y(0));
  if (S.lim) {
    const lim = l => l.ref === 'GND' ? 'GND' : l.ref === 'UNL' ? 'UNL' : (l.ref === 'AGL' && isNaN(gnd)) ? Math.round(l.m) + 'm AGL'
      : m(VA.limitMsl(l, isNaN(gnd) ? 0 : gnd, p.alt, p.isa));
    g.fillText(fit(lim(a.low) + ' / ' + lim(a.high) + (count ? ` (${count})` : ''), bw), pad, y(1));
  }
  let x = pad;
  if (S.arrow) {
    const trk = isNaN(p.trk) ? 0 : p.trk, ar = Math.min(fs * 0.5, lh * 0.48);
    arrow(x + ar, y(2) - fs * 0.35, ar, it.bearing - trk, FG); x += 2 * ar;
  }
  const hIn = MODE === 'current';
  if (S.dist) {
    const s = hm(it.dist); g.fillStyle = hIn ? RED : it.dist < 200 ? ORANGE : FG; g.fillText(s, x, y(2)); x += g.measureText(s).width; g.fillStyle = FG;
  }
  if (S.vert) {
    if (S.dist || S.arrow) { g.fillText(' / ', x, y(2)); x += g.measureText(' / ').width; }
    const s = isNaN(it.vd) ? '--' : (it.vd >= 0 ? '\u2191' : '\u2193') + m(it.vd);
    g.fillStyle = isNaN(it.vd) ? FG : it.vert === 'inside' ? RED : Math.abs(it.vd) < 200 ? ORANGE : FG;
    g.fillText(s, x, y(2)); g.fillStyle = FG;
  }
  if (S.freq) {
    const f = a.name.match(FREQ);
    if (f) g.fillText(fit(f[1] + ' MHz', bw), pad, y(3));
  }
  st.textContent = (VA.aspError || '') + (p.src !== 'XCTrack' ? ' ' + p.src : '');
}

VA.loadAirspaces();
draw();
setInterval(draw, 250);
}
