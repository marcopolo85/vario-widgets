// Gemeinsamer Teil der Website-Widgets (Ansicht in Flugrichtung, Lufträume 3D).
// Position: XCTrack.getLocation() (XCTrack-Option „Allow web page to access XCTrack data“),
// sonst URL-Parameter lat/lng/alt/hdg, sonst Browser-Ortung, sonst Demo.
// Blickrichtung: Kompass (Magnetsensor) des Handys, sonst Flugrichtung.
// Lufträume: airspace.txt (SHV, OpenAir, Meter) neben der Seite. Gelände: Terrain Tiles (Terrarium, Zoom 11).
'use strict';
const VA = {};

VA.q = new URLSearchParams(location.search);
VA.num = (k, d) => { const v = parseFloat(VA.q.get(k)); return isNaN(v) ? d : v; };

// ---------------- Position und Richtung ----------------
// p.hdg = Blickrichtung: Kompass des Handys (Einstellung „Blickrichtung = Kompass“), sonst Flugrichtung (GPS-Kurs)
VA.pos = null;          // {lat, lon, alt, hdg, trk, hsrc, src}
let lastTrk = 0, geoOn = false;
VA.readPos = function () {
  let p = null;
  try {
    if (window.XCTrack && XCTrack.getLocation) {
      const j = JSON.parse(XCTrack.getLocation());
      if (j && j.lat != null && j.lon != null) {
        const spd = j.speedGps ?? 0;
        p = { lat: j.lat, lon: j.lon, alt: j.altGps ?? NaN, trk: (spd >= 1.5 && j.bearingGps != null) ? j.bearingGps : null, xhd: j.heading, src: 'XCTrack' };
      }
    }
  } catch (e) {}
  if (!p && VA.q.has('lat') && (VA.q.has('lng') || VA.q.has('lon')))
    p = { lat: VA.num('lat', 0), lon: VA.num('lng', VA.num('lon', 0)), alt: VA.num('alt', NaN), trk: VA.num('hdg', 0), src: 'URL' };
  if (!p && !geoOn && navigator.geolocation) {
    geoOn = true;
    try {
      navigator.geolocation.watchPosition(q => {
        const c = q.coords;
        VA.geo = { lat: c.latitude, lon: c.longitude, alt: c.altitude ?? NaN,
          trk: (c.heading != null && !isNaN(c.heading) && (c.speed ?? 0) >= 1.5) ? c.heading : null, src: 'GPS' };
      }, () => {}, { enableHighAccuracy: true, maximumAge: 2000 });
    } catch (e) {}
  }
  if (!p && VA.geo) p = Object.assign({}, VA.geo);
  if (!p) p = { lat: 47.135, lon: 9.10, alt: 1500, trk: 250, src: 'Demo (keine Position)' };
  if (p.trk != null) lastTrk = p.trk;
  const fresh = VA.compass != null && Date.now() - VA.compassAt < 3000;
  const comp = fresh ? VA.compass : (p.xhd != null ? p.xhd : null);
  if ((!VA.S || VA.S.cmp) && comp != null) { p.hdg = comp; p.hsrc = 'Blickrichtung'; }
  else { p.hdg = p.trk ?? lastTrk; p.hsrc = 'Flugrichtung'; }
  p.hdg = ((p.hdg % 360) + 360) % 360;
  VA.pos = p;
  return p;
};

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
    const v = +m[1] * (m[2] === 'M' ? 1 : 0.3048);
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
    a.kind = VA.kindOf(a);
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
// horizontale Distanz zum Luftraum in m (0 = darin), genähert über die Eckpunkte
VA.dist = (a, lat, lon) => {
  if (VA.contains(a, lat, lon)) return 0;
  const kx = 111320 * Math.cos(lat * Math.PI / 180); let d = Infinity;
  for (const [la, lo] of a.pts) d = Math.min(d, Math.hypot((la - lat) * 110540, (lo - lon) * kx));
  return d;
};
// Grenze in m ü. M.; g = Gelände an der Stelle
VA.limM = (l, g) => l.ref === 'GND' ? g : l.ref === 'AGL' ? g + l.m : l.ref === 'UNL' ? 1e6 : l.m;

// Luftraumtypen wie in der App (AspFilter.Kind): Kennung, Name, standardmässig sichtbar
VA.KINDS = [['CTR', 'CTR', true], ['TMA', 'TMA', true], ['CTA', 'CTA / AWY', true], ['HELI', 'Heliport', true], ['LSR', 'LS-R', true],
  ['LSD', 'LS-D', true], ['ZONE', 'FIZ / RMZ', true], ['GLIDER', 'Segelflug', false], ['WILD', 'Wildschutz', false]];
VA.kindOf = a => {
  const n = a.name.toUpperCase(), c = a.cls.toUpperCase();
  if (/WILDSCHUTZ|WILDRUHE|VOGEL|\bWSZ\b/.test(n)) return 'WILD';
  if (/HELI/.test(n)) return 'HELI';
  if (c === 'CTR') return 'CTR';
  if (['FIZ', 'RMZ', 'TMZ'].includes(c) || /\b(FIZ|RMZ|TMZ)\b/.test(n)) return 'ZONE';
  if (['W', 'GSEC', 'GLIDING'].includes(c)) return 'GLIDER';
  if (['Q', 'DANGER'].includes(c)) return 'LSD';
  if (['CTA', 'AWY'].includes(c) || /AWY/.test(n) || n.startsWith('CTA')) return 'CTA';
  if (['A', 'B', 'C', 'D', 'E', 'TMA'].includes(c)) return 'TMA';
  return 'LSR';
};
VA.shown = a => !VA.S || !VA.S.kindsOff.includes(a.kind);

// ---------------- Einstellungen (Zahnrad oben rechts) ----------------
// schema: {k, type:'range', min, max, step, def, fmt} | {k, type:'steps', values, def, fmt} | {k, type:'check', label, def} | {type:'kinds'}
// Reihenfolge: Standard < URL-Parameter (gleicher Name) < im Menü gespeichert (localStorage)
VA.Sver = 0;
VA.setup = function (page, title, schema) {
  const S = { kindsOff: VA.KINDS.filter(k => !k[2]).map(k => k[0]) };
  for (const it of schema) if (it.k) {
    S[it.k] = it.def;
    if (VA.q.has(it.k)) { const v = VA.q.get(it.k); S[it.k] = it.type === 'check' ? v !== '0' : (isNaN(parseFloat(v)) ? it.def : parseFloat(v)); }
  }
  const key = 'va-' + page;
  try { Object.assign(S, JSON.parse(localStorage.getItem(key) || '{}')); } catch (e) {}
  VA.S = S;
  const save = () => { try { localStorage.setItem(key, JSON.stringify(S)); } catch (e) {} VA.Sver++; };

  const css = document.createElement('style');
  css.textContent = `#va-gear{position:fixed;top:4px;right:4px;width:44px;height:44px;border-radius:22px;border:0;padding:0;z-index:20;
background:rgba(255,255,255,.8);color:#333;font-size:28px;line-height:44px;box-shadow:0 1px 4px rgba(0,0,0,.45);cursor:pointer}
#va-panel{position:fixed;inset:0;z-index:30;display:none;overflow-y:auto;background:#1e1e1e;color:#eee;box-sizing:border-box;
padding:10px 16px 60px;font:16px Roboto,Arial,sans-serif;-webkit-overflow-scrolling:touch}
#va-panel .hd{display:flex;justify-content:space-between;align-items:center;font-size:20px;margin-bottom:6px}
#va-panel .rw{margin:12px 0}#va-panel .rw div{margin-bottom:2px}
#va-panel input[type=range]{width:100%;height:30px;accent-color:#4caf50}
#va-panel label.ck{display:flex;align-items:center;gap:12px;padding:9px 0}
#va-panel input[type=checkbox]{width:22px;height:22px;accent-color:#4caf50;flex:none}
#va-panel .kh{padding:11px 0;border-top:1px solid #444;border-bottom:1px solid #444;margin:10px 0;cursor:pointer}
#va-panel .kg{grid-template-columns:1fr 1fr;column-gap:10px}
#va-panel button{background:#2e7d32;color:#fff;border:0;border-radius:6px;padding:10px 18px;font-size:16px}
#va-panel button.sec{background:#444}#va-panel .ft{display:flex;justify-content:space-between;margin-top:18px}
#va-panel .nt{color:#aaa;font-size:13px;margin-top:14px}`;
  document.head.appendChild(css);
  const gear = document.createElement('button'); gear.id = 'va-gear'; gear.textContent = '\u2699'; gear.title = 'Einstellungen';
  const pn = document.createElement('div'); pn.id = 'va-panel';
  document.body.append(gear, pn);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const close = () => { pn.style.display = 'none'; };

  function build() {
    pn.innerHTML = '';
    const hd = el('div', 'hd'); hd.append(el('span', '', title));
    const ok = el('button', '', 'Fertig'); ok.onclick = close; hd.append(ok); pn.append(hd);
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
        const txt = () => (kg.style.display === 'none' ? '\u25b8 ' : '\u25be ') + 'Luftraumtypen (' +
          VA.KINDS.filter(k => !S.kindsOff.includes(k[0])).length + ' von ' + VA.KINDS.length + ')';
        kh.textContent = txt();
        kh.onclick = () => { kg.style.display = kg.style.display === 'none' ? 'grid' : 'none'; kh.textContent = txt(); };
        for (const [id, name] of VA.KINDS) {
          const lb = el('label', 'ck'), c = document.createElement('input'); c.type = 'checkbox'; c.checked = !S.kindsOff.includes(id);
          c.onchange = () => { S.kindsOff = S.kindsOff.filter(x => x !== id); if (!c.checked) S.kindsOff.push(id); kh.textContent = txt(); save(); };
          lb.append(c, el('span', '', name)); kg.append(lb);
        }
        pn.append(kh, kg);
      }
    }
    const ft = el('div', 'ft'), rs = el('button', 'sec', 'Standardwerte');
    rs.onclick = () => { try { localStorage.removeItem(key); } catch (e) {} location.reload(); };
    const ok2 = el('button', '', 'Fertig'); ok2.onclick = close; ft.append(rs, ok2); pn.append(ft);
    pn.append(el('div', 'nt', 'Die Einstellungen werden in diesem Browser gespeichert.'));
  }
  gear.onclick = () => { build(); pn.style.display = 'block'; pn.scrollTop = 0; };
  return S;
};

// ---------------- Hilfen ----------------
VA.fmtKm = m => m < 999.5 ? Math.round(m) + ' m' : (m / 1000).toFixed(m < 9950 ? 1 : 0) + ' km';
VA.dirTxt = p => `${p.hsrc} · ${Math.round(p.hdg) % 360}°`;
