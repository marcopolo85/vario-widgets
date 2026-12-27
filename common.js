// Gemeinsamer Teil der Website-Widgets (Ansicht in Flugrichtung, Lufträume 3D).
// Position: XCTrack.getLocation() (XCTrack-Option „Allow web page to access XCTrack data“),
// sonst URL-Parameter lat/lng/alt/hdg, sonst Browser-Ortung, sonst Demo.
// Lufträume: airspace.txt (SHV, OpenAir, Meter) neben der Seite. Gelände: Terrain Tiles (Terrarium, Zoom 11).
'use strict';
const VA = {};

VA.q = new URLSearchParams(location.search);
VA.num = (k, d) => { const v = parseFloat(VA.q.get(k)); return isNaN(v) ? d : v; };

// ---------------- Position ----------------
VA.pos = null;          // {lat, lon, alt, hdg, src}
let lastHdg = 0, geoOn = false;
VA.readPos = function () {
  try {
    if (window.XCTrack && XCTrack.getLocation) {
      const j = JSON.parse(XCTrack.getLocation());
      if (j && j.lat != null && j.lon != null) {
        const spd = j.speedGps ?? 0;
        let h = (spd >= 1.5 && j.bearingGps != null) ? j.bearingGps : (j.heading ?? lastHdg);
        lastHdg = h;
        VA.pos = { lat: j.lat, lon: j.lon, alt: j.altGps ?? NaN, hdg: h, src: 'XCTrack' };
        return VA.pos;
      }
    }
  } catch (e) {}
  if (VA.q.has('lat') && (VA.q.has('lng') || VA.q.has('lon'))) {
    VA.pos = { lat: VA.num('lat', 0), lon: VA.num('lng', VA.num('lon', 0)), alt: VA.num('alt', NaN), hdg: VA.num('hdg', 0), src: 'URL' };
    return VA.pos;
  }
  if (!geoOn && navigator.geolocation) {
    geoOn = true;
    try {
      navigator.geolocation.watchPosition(p => {
        const c = p.coords;
        if (c.heading != null && !isNaN(c.heading) && (c.speed ?? 0) >= 1.5) lastHdg = c.heading;
        VA.geo = { lat: c.latitude, lon: c.longitude, alt: c.altitude ?? NaN, hdg: lastHdg, src: 'GPS' };
      }, () => {}, { enableHighAccuracy: true, maximumAge: 2000 });
    } catch (e) {}
  }
  if (VA.geo) { VA.pos = VA.geo; return VA.pos; }
  VA.pos = { lat: 47.135, lon: 9.10, alt: 1500, hdg: 250, src: 'Demo (keine Position)' };
  return VA.pos;
};

// ---------------- Gelände ----------------
const Z = 11, tiles = new Map(), pending = new Set(), failed = new Map();
VA.tileXY = (lat, lon) => {
  const n = 1 << Z, r = lat * Math.PI / 180;
  return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n];
};
VA.terrainVersion = 0;
function loadTile(tx, ty) {
  const k = tx + ',' + ty;
  if (tiles.has(k) || pending.has(k) || Date.now() - (failed.get(k) || 0) < 60000) return;
  if (pending.size > 12) return;
  pending.add(k);
  const im = new Image();
  im.crossOrigin = 'anonymous';
  im.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, 256, 256).data, h = new Int16Array(65536);
    for (let i = 0; i < 65536; i++) h[i] = Math.max(-500, Math.min(9000, d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768));
    tiles.set(k, h); pending.delete(k); VA.terrainVersion++;
    if (tiles.size > 260) tiles.delete(tiles.keys().next().value);
  };
  im.onerror = () => { pending.delete(k); failed.set(k, Date.now()); };
  im.src = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${tx}/${ty}.png`;
}
VA.missing = 0;
VA.elev = function (lat, lon) {
  const t = VA.tileXY(lat, lon), tx = Math.floor(t[0]), ty = Math.floor(t[1]);
  const h = tiles.get(tx + ',' + ty);
  if (!h) { loadTile(tx, ty); VA.missing++; return NaN; }
  const px = Math.min(255, Math.max(0, Math.floor((t[0] - tx) * 256))), py = Math.min(255, Math.max(0, Math.floor((t[1] - ty) * 256)));
  return h[py * 256 + px];
};

// ---------------- Lufträume (OpenAir) ----------------
VA.airspaces = [];
VA.aspVersion = 0;
function parseLL(s) {
  const m = s.match(/(\d+):(\d+):(\d+(?:\.\d+)?)\s*([NS])\s*(\d+):(\d+):(\d+(?:\.\d+)?)\s*([EW])/);
  if (!m) return null;
  let la = +m[1] + m[2] / 60 + m[3] / 3600, lo = +m[5] + m[6] / 60 + m[7] / 3600;
  if (m[4] === 'S') la = -la; if (m[8] === 'W') lo = -lo;
  return [la, lo];
}
function parseLim(s) {
  s = s.trim().toUpperCase();
  if (/^(GND|SFC)/.test(s)) return { ref: 'GND', m: 0, t: 'GND' };
  if (/^UNL/.test(s)) return { ref: 'UNL', m: 1e6, t: 'UNL' };
  let m = s.match(/^FL\s*(\d+)/); if (m) return { ref: 'FL', m: +m[1] * 30.48, t: 'FL' + m[1] };
  m = s.match(/^(\d+(?:\.\d+)?)\s*(M|FT|F)?\s*(AGL|GND|AMSL|MSL)?/);
  if (m) {
    const v = +m[1] * (m[2] === 'M' ? 1 : (m[2] ? 0.3048 : 0.3048));
    const agl = m[3] === 'AGL' || m[3] === 'GND';
    return { ref: agl ? 'AGL' : 'AMSL', m: v, t: Math.round(v) + 'm' + (agl ? ' AGL' : '') };
  }
  return { ref: 'AMSL', m: 0, t: s };
}
function arcPts(c, a, b, dir, out) {          // Bogen um c von a nach b (dir +1 = Uhrzeigersinn)
  const kx = 111320 * Math.cos(c[0] * Math.PI / 180), ky = 110540;
  const ang = p => Math.atan2((p[1] - c[1]) * kx, (p[0] - c[0]) * ky);   // 0 = Nord, im Uhrzeigersinn
  const r = Math.hypot((a[1] - c[1]) * kx, (a[0] - c[0]) * ky);
  let a0 = ang(a), a1 = ang(b), d = a1 - a0;
  if (dir > 0) { while (d <= 0) d += 2 * Math.PI; } else { while (d >= 0) d -= 2 * Math.PI; }
  const n = Math.max(4, Math.ceil(Math.abs(d) / (Math.PI / 36)));
  for (let i = 0; i <= n; i++) { const t = a0 + d * i / n; out.push([c[0] + r * Math.cos(t) / ky, c[1] + r * Math.sin(t) / kx]); }
}
VA.parseOpenAir = function (txt) {
  const list = []; let cur = null, center = null, dir = 1;
  const flush = () => { if (cur && cur.pts.length >= 3) list.push(cur); cur = null; };
  for (let line of txt.split(/\r?\n/)) {
    line = line.trim(); if (!line || line[0] === '*') continue;
    const cmd = line.split(/\s+/)[0], rest = line.slice(cmd.length).trim();
    if (cmd === 'AC') { flush(); cur = { cls: rest, name: '', low: null, high: null, pts: [] }; center = null; dir = 1; }
    else if (!cur) continue;
    else if (cmd === 'AN') cur.name = rest.replace(/\s+\d{3}\.\d{2,3}.*$/, '');
    else if (cmd === 'AL') cur.low = parseLim(rest);
    else if (cmd === 'AH') cur.high = parseLim(rest);
    else if (cmd === 'DP') { const p = parseLL(rest); if (p) cur.pts.push(p); }
    else if (cmd === 'V') {
      if (/^D\s*=\s*-/.test(rest)) dir = -1; else if (/^D\s*=\s*\+/.test(rest)) dir = 1;
      else if (/^X\s*=/.test(rest)) center = parseLL(rest);
    }
    else if (cmd === 'DB' && center) { const [s, e] = rest.split(','); const a = parseLL(s), b = parseLL(e); if (a && b) arcPts(center, a, b, dir, cur.pts); }
    else if (cmd === 'DC' && center) {
      const r = parseFloat(rest) * 1852, kx = 111320 * Math.cos(center[0] * Math.PI / 180);
      for (let i = 0; i < 72; i++) { const t = i / 72 * 2 * Math.PI; cur.pts.push([center[0] + r * Math.cos(t) / 110540, center[1] + r * Math.sin(t) / kx]); }
    }
  }
  flush();
  for (const a of list) {
    a.low = a.low || { ref: 'GND', m: 0, t: 'GND' }; a.high = a.high || { ref: 'UNL', m: 1e6, t: 'UNL' };
    let s = 90, n = -90, w = 180, e = -180;
    for (const [la, lo] of a.pts) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo); }
    a.box = [s, n, w, e];
    a.label = VA.short(a);
    a.color = VA.color(a.cls, a.name);
  }
  return list;
};
VA.loadAirspaces = async function () {
  try {
    const r = await fetch('airspace.txt', { cache: 'no-cache' });
    VA.airspaces = VA.parseOpenAir(await r.text()); VA.aspVersion++;
  } catch (e) { VA.aspError = 'Luftraumdatei nicht geladen'; }
};
VA.color = (cls, name) => {
  if (cls === 'CTR' || /^CTR/.test(name)) return '#d32f2f';
  if (['R', 'P', 'Q'].includes(cls)) return '#e65100';
  if (/AWY|CTA/.test(name)) return '#7e57c2';
  return '#1565c0';
};
const ABBR = { zurich: 'ZRH', mittelland: 'ML', geneva: 'GVA', geneve: 'GVA', bern: 'BRN', basel: 'BSL', lugano: 'LUG', sion: 'SIO',
  emmen: 'EMM', payerne: 'PAY', meiringen: 'MEI', grenchen: 'GRE', buochs: 'BUO', alpnach: 'ALP', locarno: 'LOC', samedan: 'SAM',
  altenrhein: 'ACH', dubendorf: 'DUB', lausanne: 'LSN', alps: 'Alps', jura: 'J', plateau: 'PL' };
VA.short = a => {
  const pre = ['R', 'P', 'Q', 'D'].includes(a.cls) ? a.cls + ' ' : '';
  return pre + a.name.split(/\s+/).map(w => ABBR[w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')] || w).join(' ').replace(/\//g, ' ');
};
VA.inBox = (a, lat, lon, m) => {
  const dl = m / 110540, dk = m / (111320 * Math.cos(lat * Math.PI / 180));
  return lat >= a.box[0] - dl && lat <= a.box[1] + dl && lon >= a.box[2] - dk && lon <= a.box[3] + dk;
};
VA.contains = (a, lat, lon) => {
  if (lat < a.box[0] || lat > a.box[1] || lon < a.box[2] || lon > a.box[3]) return false;
  let ins = false; const p = a.pts;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i][0] > lat) !== (p[j][0] > lat) && lon < (p[j][1] - p[i][1]) * (lat - p[i][0]) / (p[j][0] - p[i][0]) + p[i][1]) ins = !ins;
  }
  return ins;
};
// Grenze in m ü. M.; g = Gelände an der Stelle
VA.limM = (l, g) => l.ref === 'GND' ? g : l.ref === 'AGL' ? g + l.m : l.ref === 'UNL' ? 1e6 : l.m;

// ---------------- Hilfen ----------------
VA.fmtKm = m => m < 999.5 ? Math.round(m) + ' m' : (m / 1000).toFixed(m < 9950 ? 1 : 0) + ' km';
VA.status = function (el) {
  const p = VA.pos; if (!el || !p) return;
  el.textContent = p.src === 'XCTrack' ? '' : p.src;
};
