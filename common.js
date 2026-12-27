// Gemeinsamer Teil der Website-Widgets (Ansicht in Flugrichtung, Lufträume 3D) – nachgebaut nach der Vario-App.
// Position: XCTrack.getLocation() (XCTrack-Option „Allow web page to access XCTrack data“),
// sonst URL-Parameter lat/lng/alt/hdg, sonst Browser-Ortung, sonst Demo.
// Blickrichtung: Kompass (Magnetsensor) des Handys, sonst Flugrichtung der letzten 60 s.
// Lufträume: airspace.txt (SHV, OpenAir, Meter) neben der Seite. Gelände: Terrain Tiles (Terrarium, Zoom 11) wie in der App.
'use strict';
const VA = {};

VA.q = new URLSearchParams(location.search);
VA.num = (k, d) => { const v = parseFloat(VA.q.get(k)); return isNaN(v) ? d : v; };

// ---------------- Position und Richtung ----------------
// p.hdg = angezeigte Richtung, p.mode = Text wie in der App („Blickrichtung“, „Blickrichtung (kein Kompass)“, „Flugrichtung 60 s“)
VA.pos = null;
let geoOn = false;
const trkHist = [];                                    // [Zeit, Kurs] fuer die Flugrichtung der letzten 60 s
function track60() {
  const now = Date.now();
  while (trkHist.length && now - trkHist[0][0] > 60000) trkHist.shift();
  if (!trkHist.length) return NaN;
  let sx = 0, sy = 0;
  for (const [, t] of trkHist) { sx += Math.sin(t * Math.PI / 180); sy += Math.cos(t * Math.PI / 180); }
  if (Math.hypot(sx, sy) < 1e-6) return NaN;
  return (Math.atan2(sx, sy) * 180 / Math.PI + 360) % 360;
}
VA.readPos = function () {
  if (VA.S && VA.S.demo) {                              // Demo-Modus: Position, Höhe und Richtung von Hand
    const d = VA.demoPos();
    return (VA.pos = { lat: d.lat, lon: d.lon, alt: d.alt, isa: NaN, speed: 10, trk: d.hdg, hdg: ((d.hdg % 360) + 360) % 360, mode: 'Demo', src: 'Demo' });
  }
  let p = null;
  try {
    if (window.XCTrack && XCTrack.getLocation) {
      const j = JSON.parse(XCTrack.getLocation());
      if (j && j.lat != null && j.lon != null) {
        const spd = j.speedGps ?? 0;
        p = { lat: j.lat, lon: j.lon, alt: j.altGps ?? NaN, isa: j.stdBaroAlt ?? NaN, speed: spd,
          trk: (spd >= 1.5 && j.bearingGps != null) ? j.bearingGps : NaN, src: 'XCTrack' };
      }
    }
  } catch (e) {}
  if (!p && VA.q.has('lat') && (VA.q.has('lng') || VA.q.has('lon')))
    p = { lat: VA.num('lat', 0), lon: VA.num('lng', VA.num('lon', 0)), alt: VA.num('alt', NaN), isa: NaN, speed: 10, trk: VA.num('hdg', 0), src: 'URL' };
  if (!p && !geoOn && navigator.geolocation) {
    geoOn = true;
    try {
      navigator.geolocation.watchPosition(q => {
        const c = q.coords;
        VA.geo = { lat: c.latitude, lon: c.longitude, alt: c.altitude ?? NaN, isa: NaN, speed: c.speed ?? 0,
          trk: (c.heading != null && !isNaN(c.heading) && (c.speed ?? 0) >= 1.5) ? c.heading : NaN, src: 'GPS' };
      }, () => {}, { enableHighAccuracy: true, maximumAge: 2000 });
    } catch (e) {}
  }
  if (!p && VA.geo) p = Object.assign({}, VA.geo);
  if (!p) p = { lat: 47.135, lon: 9.10, alt: 1500, isa: NaN, speed: 10, trk: 250, src: 'Demo (keine Position)' };
  if (!isNaN(p.trk)) trkHist.push([Date.now(), p.trk]);
  const t60 = track60();
  const flyDir = !isNaN(t60) ? t60 : (!isNaN(p.trk) ? p.trk : 0);
  const comp = (VA.compass != null && Date.now() - VA.compassAt < 3000) ? VA.compass : NaN;
  const view = !VA.S || VA.S.cmp;
  if (view && !isNaN(comp)) { p.hdg = comp; p.mode = 'B'; }
  else { p.hdg = flyDir; p.mode = view ? 'B (kein Kompass)' : 'F 60 s'; }
  p.hdg = ((p.hdg % 360) + 360) % 360;
  VA.pos = p; VA.lastReal = p;
  return p;
};

// ---------------- Demo-Modus ----------------
// 1 Finger links/rechts = Blickrichtung drehen, hoch/runter = vorwärts/rückwärts, 2 Finger hoch/runter = Höhe (auch Schieber links).
// Am PC: linke Maustaste = 1 Finger, rechte Maustaste oder Umschalt = 2 Finger. Stand für beide Widgets gemeinsam gespeichert.
VA.dp = null;
VA.demoPos = function () {
  if (!VA.dp) {
    try { VA.dp = JSON.parse(localStorage.getItem('va2-demopos') || 'null'); } catch (e) {}
    if (!VA.dp) {
      const r = VA.lastReal;
      VA.dp = r && r.src !== 'Demo (keine Position)' ? { lat: r.lat, lon: r.lon, alt: isNaN(r.alt) ? 1500 : Math.round(r.alt), hdg: r.hdg }
        : { lat: 47.135, lon: 9.10, alt: 1500, hdg: 250 };
    }
  }
  return VA.dp;
};
let demoSaveAt = 0;
VA.demoSave = function (now) {
  if (!now && Date.now() - demoSaveAt < 1000) return;
  demoSaveAt = Date.now();
  try { localStorage.setItem('va2-demopos', JSON.stringify(VA.dp)); } catch (e) {}
};
function demoUI() {
  const css = document.createElement('style');
  css.textContent = `#va-alt{position:fixed;left:4px;top:4px;z-index:20;display:none;pointer-events:none;font:600 13px Roboto,Arial,sans-serif;
color:#fff;background:rgba(0,0,0,.45);border-radius:6px;padding:3px 7px}
#va-demo-hint{position:fixed;top:30px;left:8px;right:60px;z-index:19;display:none;font:12px Roboto,Arial,sans-serif;color:#fff;
background:rgba(0,0,0,.55);border-radius:6px;padding:4px 8px;text-align:center;pointer-events:none}
body.va-demo{touch-action:none;user-select:none;-webkit-user-select:none}`;
  document.head.appendChild(css);
  const box = document.createElement('div'); box.id = 'va-alt';
  const lb = box;                          // nur Anzeige der Demo-Höhe, eingestellt mit 2 Fingern
  const hint = document.createElement('div'); hint.id = 'va-demo-hint';
  hint.textContent = 'Demo: Finger ↔ = drehen · Finger ↕ = vor/zurück · 2 Finger ↕ = Höhe';
  document.body.append(box, hint);
  let hintUntil = 0;
  VA.demoRefresh = () => {
    const on = !!(VA.S && VA.S.demo);
    box.style.display = on ? 'block' : 'none';
    document.body.classList.toggle('va-demo', on);
    if (on) { const d = VA.demoPos(); lb.textContent = Math.round(d.alt) + ' m'; if (!hintUntil) hintUntil = Date.now() + 6000; }
    hint.style.display = on && Date.now() < hintUntil ? 'block' : 'none';
  };
  setInterval(() => { if (hintUntil && Date.now() > hintUntil) hint.style.display = 'none'; }, 1000);

  const ptrs = new Map();
  const inUI = t => t && t.closest && t.closest('#va-panel,#va-gear,#va-alt');
  const forward = dy => {                  // hoch schieben = vorwärts, runter = rückwärts (10 km pro Bildhöhe)
    const d = VA.demoPos(), fwd = -dy * 10000 / Math.max(200, innerHeight), h = d.hdg * Math.PI / 180;
    d.lat += fwd * Math.cos(h) / 110540;
    d.lon += fwd * Math.sin(h) / (111320 * Math.cos(d.lat * Math.PI / 180));
  };
  const climb = dy => {                    // 2 Finger hoch = höher (3000 m pro Bildhöhe)
    const d = VA.demoPos();
    d.alt = Math.max(0, Math.min(7000, d.alt - dy * 3000 / Math.max(200, innerHeight)));
    lb.textContent = Math.round(d.alt) + ' m';
  };
  addEventListener('pointerdown', e => {
    if (!VA.S || !VA.S.demo || inUI(e.target)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey });
    e.preventDefault();
  });
  addEventListener('pointermove', e => {
    const q = ptrs.get(e.pointerId); if (!q) return;
    const dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY;
    if (ptrs.size === 1 && !q.pan) {       // 1 Finger: links/rechts = drehen, hoch/runter = vorwärts/rückwärts
      const d = VA.demoPos(); d.hdg = (((d.hdg - dx / Math.max(200, innerWidth) * 90) % 360) + 360) % 360;
      forward(dy);
    } else climb(dy / ptrs.size);          // 2 Finger hoch/runter = Höhe (Mittelpunkt)
    VA.demoSave();
  });
  const up = e => { if (ptrs.delete(e.pointerId)) VA.demoSave(true); };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('contextmenu', e => { if (VA.S && VA.S.demo) e.preventDefault(); });
  VA.demoRefresh();
}

// Kompass (Magnetsensor): Richtung, in die das Handy zeigt. Flach gehalten zählt die Oberkante,
// aufrecht gehalten die Rückseite (Kamera); dazwischen gleitend. Bildschirmdrehung wird berücksichtigt.
VA.compass = null; VA.compassAt = 0;
let cmpX = 0, cmpY = 0, absSeen = false;
function onOrientation(e, absEvent) {
  let hd = null;
  if (e.webkitCompassHeading != null) hd = e.webkitCompassHeading;                 // iPhone
  else {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    if (absEvent) absSeen = true; else if (absSeen || !e.absolute) return;         // nur nordbezogene Werte
    const r = Math.PI / 180, cA = Math.cos(e.alpha * r), sA = Math.sin(e.alpha * r), cB = Math.cos(e.beta * r), sB = Math.sin(e.beta * r),
      cG = Math.cos(e.gamma * r), sG = Math.sin(e.gamma * r);
    // Geräteachsen in Welt-Koordinaten (e = Ost, n = Nord): X rechts, Y oben, B = Rückseite (-Z)
    const Xe = cA * cG - sA * sB * sG, Xn = sA * cG + cA * sB * sG;
    const Ye = -sA * cB, Yn = cA * cB;
    const Be = -cA * sG - sA * sB * cG, Bn = -sA * sG + cA * sB * cG;
    const sa = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * r;
    const Ue = Math.cos(sa) * Ye + Math.sin(sa) * Xe, Un = Math.cos(sa) * Yn + Math.sin(sa) * Xn;   // Bildschirm-Oberkante
    const fe = Ue + Be, fn = Un + Bn;
    if (Math.hypot(fe, fn) < 0.2) return;
    hd = Math.atan2(fe, fn) / r;
  }
  const rr = hd * Math.PI / 180;
  if (Date.now() - VA.compassAt > 1000) { cmpX = Math.sin(rr); cmpY = Math.cos(rr); }
  else { cmpX = cmpX * 0.85 + Math.sin(rr) * 0.15; cmpY = cmpY * 0.85 + Math.cos(rr) * 0.15; }   // glätten
  VA.compass = ((Math.atan2(cmpX, cmpY) * 180 / Math.PI) + 360) % 360; VA.compassAt = Date.now();
}
addEventListener('deviceorientationabsolute', e => onOrientation(e, true));
addEventListener('deviceorientation', e => onOrientation(e, false));
addEventListener('click', () => {                                                   // iPhone: Erlaubnis beim ersten Tippen
  if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) DeviceOrientationEvent.requestPermission().catch(() => {});
}, { once: true });

// ---------------- Gelände (wie Terrain.kt) ----------------
const Z = 11, tiles = new Map(), pending = new Set(), failed = new Map();
VA.tileXY = (lat, lon) => {
  const n = 1 << Z, r = lat * Math.PI / 180;
  return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n];
};
VA.terrainVersion = 0;
function loadTile(tx, ty) {
  const k = tx + ',' + ty;
  if (tiles.has(k) || pending.has(k) || Date.now() - (failed.get(k) || 0) < 60000) return;
  if (pending.size > 16) return;
  pending.add(k);
  const im = new Image();
  im.crossOrigin = 'anonymous';
  im.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, 256, 256).data, h = new Int16Array(65536);
    for (let i = 0; i < 65536; i++) h[i] = Math.max(-500, Math.min(9000, Math.round(d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768)));
    tiles.set(k, h); pending.delete(k); VA.terrainVersion++;
    if (tiles.size > 260) tiles.delete(tiles.keys().next().value);
  };
  im.onerror = () => { pending.delete(k); failed.set(k, Date.now()); };
  im.src = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${tx}/${ty}.png`;
}
VA.missing = 0;
VA.elev = function (lat, lon) {
  const n = 2048, r = lat * Math.PI / 180;
  const fx = (lon + 180) / 360 * n, fy = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n;
  const tx = Math.floor(fx), ty = Math.floor(fy);
  const h = tiles.get(tx + ',' + ty);
  if (!h) { loadTile(tx, ty); VA.missing++; return NaN; }
  const px = Math.min(255, Math.max(0, Math.floor((fx - tx) * 256))), py = Math.min(255, Math.max(0, Math.floor((fy - ty) * 256)));
  return h[py * 256 + px];
};

// ---------------- Lufträume (OpenAir wie OpenAir.kt) ----------------
VA.airspaces = [];
VA.aspVersion = 0;
const NM = 1852, R_EARTH = 6371000;
const KNOWN_TYPES = new Set(['CTR', 'TMA', 'CTA', 'AWY', 'TIZ', 'TIA', 'RMZ', 'TMZ', 'ATZ', 'FIZ', 'LTA', 'UTA', 'GLD', 'PJE', 'MATZ', 'FIR']);
const FREQ_END = /[\s(\[-]*\b(1[0-3]\d[.,]\d{1,3})\s*[)\]]?\s*(?:MHz)?\s*$/i;
const COORD = /(\d+):(\d+(?:\.\d+)?)(?::(\d+(?:\.\d+)?))?\s*([NS])\s*,?\s*(\d+):(\d+(?:\.\d+)?)(?::(\d+(?:\.\d+)?))?\s*([EW])/gi;
function toLL(m) {
  let la = +m[1] + m[2] / 60 + (m[3] ? +m[3] : 0) / 3600, lo = +m[5] + m[6] / 60 + (m[7] ? +m[7] : 0) / 3600;
  if (/s/i.test(m[4])) la = -la; if (/w/i.test(m[8])) lo = -lo;
  return [la, lo];
}
function coord(s) { COORD.lastIndex = 0; const m = COORD.exec(s); return m ? toLL(m) : null; }
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
function gDist(la1, lo1, la2, lo2) {
  const p1 = rad(la1), p2 = rad(la2), dp = p2 - p1, dl = rad(lo2 - lo1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.sqrt(a));
}
function gBearing(la1, lo1, la2, lo2) {
  const p1 = rad(la1), p2 = rad(la2), dl = rad(lo2 - lo1);
  return (deg(Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl))) + 360) % 360;
}
function gDest(la, lo, d, b) {
  const p1 = rad(la), l1 = rad(lo), br = rad(b), dr = d / R_EARTH;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(dr) + Math.cos(p1) * Math.sin(dr) * Math.cos(br));
  const l2 = l1 + Math.atan2(Math.sin(br) * Math.sin(dr) * Math.cos(p1), Math.cos(dr) - Math.sin(p1) * Math.sin(p2));
  return [deg(p2), deg(l2)];
}
function arc(cLat, cLon, r, a1, a2, cw, out) {
  if (isNaN(cLat)) return;
  let span = cw ? (a2 - a1 + 360) % 360 : (a1 - a2 + 360) % 360;
  if (span === 0) span = 360;
  const steps = Math.max(2, Math.floor(span / 5));
  for (let k = 0; k <= steps; k++) {
    if (span === 360 && k === steps) break;
    out.push(gDest(cLat, cLon, r, cw ? a1 + span * k / steps : a1 - span * k / steps));
  }
}
function parseAlt(s0) {
  const s = s0.toUpperCase().trim();
  if (!s) return { ref: 'GND', m: 0 };
  if (s.startsWith('UNL')) return { ref: 'UNL', m: 1e9 };
  let f = s.match(/FL\s*(\d+)/); if (f) return { ref: 'FL', m: +f[1] * 100 * 0.3048 };
  const m = s.match(/(\d+(?:\.\d+)?)\s*(MTR|FT|M|F)?(?![A-Z])/);
  if (!m || ((s.startsWith('GND') || s.startsWith('SFC')) && +m[1] === 0)) return { ref: 'GND', m: 0 };
  const v = +m[1], meters = (m[2] || '').startsWith('M') ? v : v * 0.3048;
  const agl = /AGL|GND|SFC|ASFC/.test(s);
  if (agl && v === 0) return { ref: 'GND', m: 0 };
  return { ref: agl ? 'AGL' : 'AMSL', m: meters };
}
VA.parseOpenAir = function (txt) {
  const out = [];
  let name = '', cls = '', type = '', low = { ref: 'GND', m: 0 }, high = { ref: 'UNL', m: 1e9 }, pts = [], cLat = NaN, cLon = NaN, cw = true, open = false;
  const finish = () => {
    if (open && pts.length >= 3) {
      const a = pts[0], b = pts[pts.length - 1];
      if (Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7) pts.pop();
      if (pts.length >= 3) out.push({ name: name || '?', cls, type, low, high, pts });
    }
    pts = []; name = ''; cls = ''; type = ''; low = { ref: 'GND', m: 0 }; high = { ref: 'UNL', m: 1e9 }; cw = true; open = false;
  };
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.split('*')[0].trim();
    if (line.length < 2) continue;
    const sp = line.indexOf(' '), cmd = (sp < 0 ? line : line.slice(0, sp)).toUpperCase(), arg = sp < 0 ? '' : line.slice(sp + 1).trim();
    try {
      if (cmd === 'AC') { finish(); open = true; cls = arg.toUpperCase(); }
      else if (cmd === 'AN') name = arg;
      else if (cmd === 'AY') type = arg.toUpperCase();
      else if (cmd === 'AL') low = parseAlt(arg);
      else if (cmd === 'AH') high = parseAlt(arg);
      else if (cmd === 'DP') { const c = coord(arg); if (c) pts.push(c); }
      else if (cmd === 'V') {
        const k = arg.split('=')[0].trim().toUpperCase(), v = arg.slice(arg.indexOf('=') + 1).trim();
        if (k === 'D') cw = !v.startsWith('-');
        if (k === 'X') { const c = coord(v); if (c) { cLat = c[0]; cLon = c[1]; } }
      }
      else if (cmd === 'DC') arc(cLat, cLon, parseFloat(arg.replace(',', '.')) * NM, 0, 360, true, pts);
      else if (cmd === 'DA') { const p = arg.split(',').map(x => parseFloat(x)); arc(cLat, cLon, p[0] * NM, p[1], p[2], cw, pts); }
      else if (cmd === 'DB') {
        COORD.lastIndex = 0; const ms = [...arg.matchAll(COORD)];
        if (ms.length === 2) {
          const a = toLL(ms[0]), b = toLL(ms[1]);
          arc(cLat, cLon, gDist(cLat, cLon, a[0], a[1]), gBearing(cLat, cLon, a[0], a[1]), gBearing(cLat, cLon, b[0], b[1]), cw, pts);
          pts.push(b);
        }
      }
    } catch (e) {}
  }
  finish();
  for (const a of out) {
    let s = 90, n = -90, w = 180, e = -180;
    for (const [la, lo] of a.pts) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo); }
    a.box = [s, n, w, e];
    a.typeText = VA.typeText(a);
    a.title = VA.titleText(a);
    a.short = VA.aspShort(a.title);
    a.kind = VA.kindOf(a);
    a.ccol = VA.clsColor(a.cls);          // Farbe in der Ansicht in Flugrichtung (Airspaces.color)
    a.kcol = VA.kindColor(a);             // Farbe in 3D (AspFilter.color)
  }
  return out;
};
VA.typeText = a => {
  if (a.type) return a.type.toUpperCase();
  const w = a.name.trim().split(' ')[0].toUpperCase();
  if (KNOWN_TYPES.has(w)) return w;
  return (a.cls.length === 1 && a.cls >= 'A' && a.cls <= 'G') ? '' : a.cls;
};
VA.titleText = a => {
  const t = a.typeText, s = a.name.trim(), m = s.match(FREQ_END);
  const n = (m ? s.slice(0, m.index).trim() : s) || s;
  return (!t || n.toUpperCase().startsWith(t)) ? n : t + ' ' + n;
};
// Kurzname wie AspShort.of (z. B. „CTA Zürich/Mittelland“ -> „CTA ZRH ML“)
const ABBR = { zurich: 'ZRH', zuerich: 'ZRH', kloten: 'ZRH', mittelland: 'ML', geneve: 'GVA', genf: 'GVA', geneva: 'GVA',
  bern: 'BRN', belp: 'BRN', basel: 'BSL', mulhouse: 'MLH', lugano: 'LUG', agno: 'LUG', sion: 'SIO', sitten: 'SIO',
  emmen: 'EMM', payerne: 'PAY', meiringen: 'MEI', grenchen: 'GRE', buochs: 'BUO', alpnach: 'ALP',
  locarno: 'LOC', samedan: 'SAM', altenrhein: 'ACH', dubendorf: 'DUB', duebendorf: 'DUB', lausanne: 'LSN',
  interlaken: 'INT', mollis: 'MOL', birrfeld: 'BIR', langenthal: 'LAN', bressaucourt: 'BRS', eplatures: 'EPL',
  nord: 'N', north: 'N', sud: 'S', sued: 'S', south: 'S', ost: 'E', east: 'E', est: 'E',
  west: 'W', ouest: 'W', ovest: 'W', sector: 'S', sektor: 'S', sankt: 'ST', saint: 'ST' };
const DROP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'di', 'da', 'der', 'die', 'das', 'von', 'and', 'et', 'und']);
VA.aspShort = title => {
  const clean = title.replace(/\([^)]*\)/g, ' ').trim(), out = [];
  for (const raw of clean.split(/[\s/,]+/)) {
    if (!raw) continue;
    if (/^[A-Z]{2}-[A-Z]\d*[A-Z]?$/.test(raw.toUpperCase())) { out.push(raw.toUpperCase()); continue; }
    for (const w of raw.split('-')) {
      if (!w) continue;
      const key = w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\.+$/, '');
      if (DROP.has(key)) {}
      else if (ABBR[key]) out.push(ABBR[key]);
      else if (!out.length && KNOWN_TYPES.has(w.toUpperCase())) out.push(w.toUpperCase());
      else if (/\d/.test(w) || w.length <= 4) out.push(w.toUpperCase());
      else out.push(key.slice(0, 3).toUpperCase());
    }
  }
  return out.join(' ') || title.trim();
};
const hex = c => '#' + (c & 0xFFFFFF).toString(16).padStart(6, '0');
VA.clsColor = cls => hex({ CTR: 0xD32F2F, R: 0xE65100, P: 0xE65100, Q: 0xE65100, DANGER: 0xE65100, PROHIBITED: 0xE65100, RESTRICTED: 0xE65100,
  A: 0x1565C0, B: 0x1565C0, C: 0x1565C0, D: 0x1565C0, TMA: 0x1565C0, CTA: 0x1565C0, E: 0x6A1B9A, F: 0x6A1B9A, G: 0x6A1B9A,
  W: 0x2E7D32, WILDLIFE: 0x2E7D32, GP: 0x2E7D32 }[cls] ?? 0x546E7A);

// Luftraumtypen wie AspFilter.Kind: Kennung, Name, Farbe, standardmässig sichtbar
VA.KINDS = [['CTR', 'CTR', 0xFF3B5C, true], ['TMA', 'TMA', 0x00D1FF, true], ['CTA', 'CTA / AWY', 0x9C7BFF, true], ['HELIPORT', 'Heliport', 0xFFA3DF, true],
  ['LSR', 'LS-R', 0xFF7A00, true], ['LSD', 'LS-D', 0xFFD400, true], ['ZONE', 'FIZ / RMZ', 0x00F5B8, true],
  ['GLIDER', 'Segelflug', 0x37E26B, false], ['WILDLIFE', 'Wildschutz', 0xB6E800, false]];
VA.kindOf = a => {
  const n = a.name.toUpperCase(), t = a.typeText, c = a.cls.toUpperCase();
  if (n.includes('WILD') || n.includes('VOGEL') || n.includes('WSZ')) return 'WILDLIFE';
  if (n.includes('HELI') || t === 'HELIPORT') return 'HELIPORT';
  if (c === 'CTR' || t === 'CTR' || t === 'AIRFIELD') return 'CTR';
  if (['FIZ', 'RMZ', 'TMZ'].includes(c) || ['FIZ', 'RMZ', 'TMZ'].includes(t)) return 'ZONE';
  if (['W', 'GSEC', 'GLIDING'].includes(c) || t === 'W') return 'GLIDER';
  if (['Q', 'DANGER'].includes(c) || t === 'Q') return 'LSD';
  if (['CTA', 'AWY'].includes(t) || ['CTA', 'AWY'].includes(c) || n.includes('AWY') || n.startsWith('CTA')) return 'CTA';
  if (['A', 'B', 'C', 'D', 'E', 'TMA'].includes(c) || t === 'TMA') return 'TMA';
  return 'LSR';
};
VA.kindColor = a => {
  const k = a.kind || VA.kindOf(a);
  if (k === 'TMA') return { D: 0x00D1FF, C: 0x4C8DFF }[a.cls.toUpperCase()] ?? 0x9C7BFF;
  return VA.KINDS.find(x => x[0] === k)[2];
};
// Einzeln ausgeblendete Lufträume (Liste im Einstellungs-Popup), gemeinsam für beide Widgets gespeichert
VA.aspId = a => a.title + '|' + a.low.ref + a.low.m + '|' + a.high.ref + a.high.m;
VA.hidden = new Set((() => { try { return JSON.parse(localStorage.getItem('va2-hidden') || '[]'); } catch (e) { return []; } })());
VA.hidVer = 0;
VA.setHidden = (a, off) => {
  const id = VA.aspId(a); if (off) VA.hidden.add(id); else VA.hidden.delete(id);
  try { localStorage.setItem('va2-hidden', JSON.stringify([...VA.hidden])); } catch (e) {}
  VA.hidVer++; VA.Sver++;
};
VA.shown = a => (!VA.S || !VA.S.kindsOff.includes(a.kind)) && !VA.hidden.has(VA.aspId(a));

VA.loadAirspaces = async function () {
  try {
    const r = await fetch('airspace.txt', { cache: 'no-cache' });
    VA.airspaces = VA.parseOpenAir(await r.text()); VA.aspVersion++;
  } catch (e) { VA.aspError = 'Luftraumdatei nicht geladen'; }
};
VA.contains = (a, lat, lon) => {
  if (lat < a.box[0] || lat > a.box[1] || lon < a.box[2] || lon > a.box[3]) return false;
  let ins = false; const p = a.pts;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i][0] > lat) !== (p[j][0] > lat) && lon < (p[j][1] - p[i][1]) * (lat - p[i][0]) / (p[j][0] - p[i][0]) + p[i][1]) ins = !ins;
  }
  return ins;
};
VA.boxDist = (a, la, lo) => {
  const dLat = la < a.box[0] ? a.box[0] - la : la > a.box[1] ? la - a.box[1] : 0;
  const dLon = lo < a.box[2] ? a.box[2] - lo : lo > a.box[3] ? lo - a.box[3] : 0;
  return Math.hypot(dLat * 110540, dLon * 111320 * Math.cos(rad(la)));
};
function edgeDist(a, la, lo, ky) {
  const kx = 111320 * Math.cos(rad(la)); let best = Infinity; const p = a.pts;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const ax = (p[j][1] - lo) * kx, ay = (p[j][0] - la) * ky, bx = (p[i][1] - lo) * kx, by = (p[i][0] - la) * ky;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l2));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
VA.distanceToEdge = (a, la, lo) => edgeDist(a, la, lo, 110540);
VA.dist = (a, la, lo) => VA.contains(a, la, lo) ? 0 : edgeDist(a, la, lo, 111320);     // AspFilter.distance
// Grenze in m ü. M. zum Zeichnen (FL über die QNH-Höhe korrigiert, wenn die Druckhöhe bekannt ist)
VA.limitMsl = (l, g, qnh, isa) => l.ref === 'GND' ? g : l.ref === 'AGL' ? g + l.m : l.ref === 'UNL' ? 1e9 :
  l.ref === 'FL' ? ((isNaN(qnh) || isNaN(isa)) ? l.m : l.m + (qnh - isa)) : l.m;

// Warnstufe wie AirspaceWarner (2 = drin, 1 = näher als 500 m horizontal / 100 m vertikal), nur für die gezeigten Lufträume
VA.WARN_H = 500; VA.WARN_V = 100; VA.WARN_OPACITY = 0.4;      // Einstellungen der App: 500 m, 100 m, Transparenz 60 %
VA.warnLevel = function (a, p) {
  if (isNaN(p.alt)) return 0;
  const qnh = p.alt, isa = p.isa, altFor = l => (l.ref === 'FL' && !isNaN(isa)) ? isa : qnh;
  const r = rad(isNaN(p.trk) ? 0 : p.trk), sp = isNaN(p.trk) ? 0 : (p.speed || 0);
  const la2 = p.lat + sp * Math.cos(r) * 30 / 110540, lo2 = p.lon + sp * Math.sin(r) * 30 / (111320 * Math.cos(rad(p.lat)));
  if (VA.boxDist(a, p.lat, p.lon) > Math.max(VA.WARN_H, sp * 30) + 300) return 0;
  const lowM = (a.low.ref === 'GND' || a.low.ref === 'AGL') ? 0 : a.low.ref === 'UNL' ? 1e9 : a.low.m;
  const highM = (a.high.ref === 'AGL' || a.high.ref === 'UNL') ? 1e9 : a.high.ref === 'GND' ? 0 : a.high.m;
  const below = lowM - altFor(a.low), above = altFor(a.high) - highM;
  const vIn = below <= 0 && above <= 0, vDist = vIn ? 0 : Math.max(below, above);
  const hIn = VA.contains(a, p.lat, p.lon), hDist = hIn ? 0 : VA.distanceToEdge(a, p.lat, p.lon);
  const ahead = !hIn && VA.contains(a, la2, lo2);
  if (hIn && vIn) return 2;
  if ((hIn && vDist < VA.WARN_V) || (vIn && (hDist < VA.WARN_H || ahead)) || (hDist < VA.WARN_H && vDist < VA.WARN_V)) return 1;
  return 0;
};
VA.LIGHT_RED = '255,138,128'; VA.LIGHT_YELLOW = '255,241,118';

// ---------------- Einstellungen (Zahnrad oben rechts) ----------------
// schema: {k, type:'range', min, max, step, def, fmt} | {k, type:'steps', values, def, fmt} | {k, type:'check', label, def} | {type:'kinds'}
// Reihenfolge: Standard < URL-Parameter (gleicher Name) < im Menü gespeichert (localStorage)
VA.Sver = 0;
VA.setup = function (page, title, schema) {
  schema = schema.concat([{ k: 'demo', type: 'check', label: 'Demo', def: false }]);
  const S ={ kindsOff: VA.KINDS.filter(k => !k[3]).map(k => k[0]) };
  for (const it of schema) if (it.k) {
    S[it.k] = it.def;
    if (VA.q.has(it.k)) { const v = VA.q.get(it.k); S[it.k] = it.type === 'check' ? v !== '0' : (isNaN(parseFloat(v)) ? it.def : parseFloat(v)); }
  }
  const key = 'va2-' + page;
  try { Object.assign(S, JSON.parse(localStorage.getItem(key) || '{}')); } catch (e) {}
  VA.S = S;
  const save = () => { try { localStorage.setItem(key, JSON.stringify(S)); } catch (e) {} VA.Sver++; if (VA.demoRefresh) VA.demoRefresh(); };

  const css = document.createElement('style');
  css.textContent = `#va-gear{position:fixed;top:4px;right:4px;width:44px;height:44px;border-radius:22px;border:0;padding:0;z-index:20;
background:rgba(255,255,255,.8);color:#333;font-size:28px;line-height:44px;box-shadow:0 1px 4px rgba(0,0,0,.45);cursor:pointer}
#va-panel{position:fixed;top:52px;right:4px;width:min(200px,calc(100vw - 8px));max-height:calc(100vh - 60px);z-index:30;display:none;
overflow-y:auto;background:rgba(21,23,28,.5);color:#fff;text-shadow:0 0 3px #000,0 0 2px #000;box-sizing:border-box;border-radius:10px;
padding:6px 10px 8px;font:12px Roboto,Arial,sans-serif;-webkit-overflow-scrolling:touch;touch-action:pan-y}
#va-panel .hd{display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:600;margin-bottom:2px}
#va-panel .hd b{cursor:pointer;font-size:18px;padding:0 4px;color:#8790A3}
#va-panel .rw{margin:3px 0 1px}#va-panel .rw div{line-height:14px}
#va-panel input[type=range]{width:100%;height:18px;margin:0;accent-color:#4FC3F7}
#va-panel label.ck{display:flex;align-items:center;gap:7px;padding:3px 0;line-height:14px}
#va-panel input[type=checkbox]{width:15px;height:15px;margin:0;accent-color:#4FC3F7;flex:none}
#va-panel .kh{padding:4px 0;cursor:pointer}
#va-panel .kg{grid-template-columns:1fr}
#va-panel button{background:transparent;color:#4FC3F7;border:1px solid #485063;border-radius:5px;padding:3px 10px;font-size:12px}
#va-panel .ft{display:flex;justify-content:space-between;margin-top:6px}
#va-panel .lb{display:flex;gap:6px;margin:2px 0 4px}
#va-panel .lb input{flex:1;min-width:0;font:12px Roboto,Arial,sans-serif;color:#fff;background:rgba(0,0,0,.35);border:1px solid #485063;border-radius:5px;padding:3px 6px}
#va-panel .ll{max-height:40vh;overflow-y:auto;-webkit-overflow-scrolling:touch}
#va-panel .ll .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#va-panel .km{color:#C9CED8;white-space:nowrap;font-size:11px}
#va-panel .nt{margin-top:6px;font-size:10px;line-height:13px;color:#C9CED8}#va-panel .nt a{color:#4FC3F7}`;
  document.head.appendChild(css);
  const gear = document.createElement('button'); gear.id = 'va-gear'; gear.textContent = '\u2699'; gear.title = 'Einstellungen';
  const pn = document.createElement('div'); pn.id = 'va-panel';
  document.body.append(gear, pn);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const close = () => { pn.style.display = 'none'; };

  let listOpen = false, listSort = 'dist', listQ = '';
  // Liste: nur Lufträume, die nach dem aktuellen Filter gezeichnet würden (Typ + Sichtweite der Seite), ausgeschaltete bleiben drin
  const listed = a => !S.kindsOff.includes(a.kind) && (!VA.inRange || VA.inRange(a, VA.pos || { lat: 0, lon: 0 }));
  function aspList() {                     // ausklappbare Luftraumliste: nach Distanz oder ABC, Suche, Haken = sichtbar
    const box = el('div'), kh = el('div', 'kh'), body = el('div'); body.style.display = listOpen ? 'block' : 'none';
    const head = () => { kh.textContent = (listOpen ? '\u25be ' : '\u25b8 ') + 'LR-Liste (' + VA.airspaces.filter(listed).length + ', ' +
      VA.airspaces.filter(a => listed(a) && VA.hidden.has(VA.aspId(a))).length + ' aus)'; };
    head(); kh.onclick = () => { listOpen = !listOpen; body.style.display = listOpen ? 'block' : 'none'; head(); if (listOpen) fill(); };
    const bar = el('div', 'lb'), q = document.createElement('input'), sb = el('button', '', '');
    q.type = 'search'; q.placeholder = 'Suchen …'; q.value = listQ;
    const sbt = () => { sb.textContent = listSort === 'dist' ? 'Distanz' : 'ABC'; };
    sbt(); sb.onclick = () => { listSort = listSort === 'dist' ? 'abc' : 'dist'; sbt(); fill(); };
    q.oninput = () => { listQ = q.value; fill(); };
    bar.append(q, sb);
    const ul = el('div', 'll');
    body.append(bar, ul); box.append(kh, body);
    function fill() {
      ul.innerHTML = '';
      const p = VA.pos || { lat: 0, lon: 0 }, s = listQ.trim().toUpperCase();
      let rows = VA.airspaces.filter(a => listed(a) && (!s || a.title.toUpperCase().includes(s)));
      rows = rows.map(a => [a, VA.dist(a, p.lat, p.lon)]);
      rows.sort(listSort === 'dist' ? (x, y) => x[1] - y[1] : (x, y) => x[0].title.localeCompare(y[0].title, 'de'));
      const more = rows.length - 150; rows = rows.slice(0, 150);
      for (const [a, d] of rows) {
        const lb = el('label', 'ck'), c = document.createElement('input'); c.type = 'checkbox'; c.checked = !VA.hidden.has(VA.aspId(a));
        c.onchange = () => { VA.setHidden(a, !c.checked); head(); };
        const nm = el('span', 'nm', a.title); nm.style.color = '#' + (a.kcol & 0xFFFFFF).toString(16).padStart(6, '0');
        lb.append(c, nm, el('span', 'km', d < 100 ? 'drin' : (d / 1000).toFixed(d < 10000 ? 1 : 0) + ' km'));
        ul.append(lb);
      }
      if (more > 0) ul.append(el('div', 'km', `… ${more} weitere, Suche verwenden`));
      if (!rows.length) ul.append(el('div', 'km', 'Keine Treffer'));
    }
    if (listOpen) fill();
    return box;
  }

  function build() {
    pn.innerHTML = '';
    const hd = el('div', 'hd'); hd.append(el('span', '', title));
    const ok = el('b', '', '\u2715'); ok.onclick = close; hd.append(ok); pn.append(hd);
    for (const it of schema) {
      if (it.type === 'range' || it.type === 'steps') {
        const rw = el('div', 'rw'), lb = el('div'), r = document.createElement('input'); r.type = 'range';
        if (it.type === 'range') { r.min = it.min; r.max = it.max; r.step = it.step; r.value = S[it.k]; }
        else {
          r.min = 0; r.max = it.values.length - 1; r.step = 1;
          let bi = 0; it.values.forEach((v, i) => { if (Math.abs(v - S[it.k]) < Math.abs(it.values[bi] - S[it.k])) bi = i; }); r.value = bi;
        }
        const val = () => it.type === 'range' ? +r.value : it.values[+r.value];
        lb.textContent = it.fmt(val());
        r.oninput = () => { S[it.k] = val(); lb.textContent = it.fmt(S[it.k]); save(); };
        rw.append(lb, r); pn.append(rw);
      } else if (it.type === 'check') {
        const lb = el('label', 'ck'), c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!S[it.k];
        c.onchange = () => { S[it.k] = c.checked; save(); };
        lb.append(c, el('span', '', it.label)); pn.append(lb);
      } else if (it.type === 'kinds') {
        const kh = el('div', 'kh'), kg = el('div', 'kg'); kg.style.display = 'none';
        const txt = () => (kg.style.display === 'none' ? '\u25b8 ' : '\u25be ') + 'LR-Typen (' +
          VA.KINDS.filter(k => !S.kindsOff.includes(k[0])).length + ' von ' + VA.KINDS.length + ')';
        kh.textContent = txt();
        kh.onclick = () => { kg.style.display = kg.style.display === 'none' ? 'grid' : 'none'; kh.textContent = txt(); };
        for (const [id, name] of VA.KINDS) {
          const lb = el('label', 'ck'), c = document.createElement('input'); c.type = 'checkbox'; c.checked = !S.kindsOff.includes(id);
          c.onchange = () => { S.kindsOff = S.kindsOff.filter(x => x !== id); if (!c.checked) S.kindsOff.push(id); kh.textContent = txt(); save(); };
          lb.append(c, el('span', '', name)); kg.append(lb);
        }
        pn.append(kh, kg);
        pn.append(aspList());
      }
    }
    const ft = el('div', 'ft'), rs = el('button', '', 'Standardwerte');
    rs.onclick = () => { try { localStorage.removeItem(key); } catch (e) {} location.reload(); };
    const ok2 = el('button', '', 'Fertig'); ok2.onclick = close; ft.append(rs, ok2); pn.append(ft);
    // Hinweis (Wunsch User): keine Garantie, aktuelle Aktivierungen im DABS
    const nt = el('div', 'nt'); nt.append('Keine Garantie auf Richtigkeit, keine zugelassene Navigationshilfe. Aktivierte Gebiete: ');
    const ln = el('a', '', 'DABS (skybriefing)'); ln.href = 'https://www.skybriefing.com/de/dabs'; ln.target = '_blank'; ln.rel = 'noopener';
    nt.append(ln); pn.append(nt);
  }
  gear.onclick = () => { if (pn.style.display === 'block') return close(); build(); pn.style.display = 'block'; pn.scrollTop = 0; };
  addEventListener('pointerdown', e => {          // Tippen neben das Popup schliesst es
    if (pn.style.display === 'block' && !(e.target.closest && e.target.closest('#va-panel,#va-gear'))) close();
  }, true);
  demoUI();
  return S;
};
