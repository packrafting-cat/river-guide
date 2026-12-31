// Dibujo de las láminas del Wrapped (/wrapped/) en un canvas de 1080 × 1920 (historia de Instagram).
// Instagram tapa los primeros 250 px y los últimos 280 con su barra, el nombre y los comentarios: ahí solo va el río.
import { BACKDROP, FLAGS, MEDALS, METRICS, PERSONAS, RIVERS, goalOf, titleOf } from './wrapped-modelo.js';

import { fit, shapes, spots, zones } from './wrapped-mapa.js';

export const W = 1080, H = 1920;
const L = 84, R = W - 84, TOP = 268, BOTTOM = 1640;
/** bg: un fondo por lámina, en orden. ink: texto. a: cifras. b: segundo color. on: texto sobre «a». */
export const PALETTES = {
  noche: { name: 'Violeta y lima', bg: ['#14101f', '#05382f', '#22063a', '#14101f', '#2a0f52', '#05382f', '#22063a', '#55138a', '#14101f'], ink: '#ffffff', a: '#d4ff3f', b: '#b48bff', on: '#14101f' },
  rio: { name: 'Río', bg: ['#0b2230', '#0c4257', '#0a3436', '#0b2230', '#0c4257', '#0a3436', '#0b2230', '#0d5570', '#0b2230'], ink: '#ffffff', a: '#ffc43d', b: '#4fd0c6', on: '#0b2230' },
  canon: { name: 'Cañón', bg: ['#2b100c', '#5c1f12', '#3a1a12', '#2b100c', '#5c1f12', '#3a1a12', '#3a1a12', '#7d2c17', '#2b100c'], ink: '#fff6ec', a: '#ffc98a', b: '#ff8354', on: '#2b100c' },
  dia: { name: 'Claro', bg: ['#f4f2ec', '#e3efe8', '#e6eef7', '#f4f2ec', '#f7e9e2', '#e3efe8', '#f7e9e2', '#e6eef7', '#f4f2ec'], ink: '#10222b', a: '#c93a12', b: '#1b6fae', on: '#ffffff' },
};
const F = { black: '850 "RG Archivo"', text: '600 "RG Archivo Text"', italic: 'italic 850 "RG Archivo"' };
export const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** Idioma de las láminas: el de la página. */
let tr = (t) => t, locale = 'es-ES';
export function setLanguage(lang, translate) { locale = lang === 'es' ? 'es-ES' : lang; tr = translate; }
export const fmt = (n, d = 0) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString(locale, { maximumFractionDigits: d, useGrouping: 'always' });
const km = (n) => `${fmt(n, n < 100 ? 1 : 0)} km`;
const many = (n, one, more) => (n === 1 ? one : more);

export const loadFonts = () => Promise.all(Object.values(F).map((f) => document.fonts.load(f.replace(/(\d+) "/, '$1 60px "'), 'Añoł ń'))).catch(() => {});
const cache = new Map();
/** Copia de la foto al tamaño al que se dibuja: escalar la grande en cada fotograma del vídeo es lo más caro. */
const small = new WeakMap();
function scaled(img, w, h) {
  const n = Math.min(1, w * 1.05 / img.naturalWidth); if (n > 0.85) return img; const key = Math.round(w); let m = small.get(img); if (!m) small.set(img, m = new Map());
  if (!m.has(key)) { const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * n), height: Math.round(img.naturalHeight * n) }), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); if (m.size > 2) m.clear(); m.set(key, c); }
  return m.get(key);
}
/** Imagen lista para el lienzo, o null. Las de Google Fotos llegan por /api/resumen/foto: el navegador no puede leerlas de allí. */
export function loadImage(url) {
  if (!url) return Promise.resolve(null);
  if (!cache.has(url)) cache.set(url, new Promise((ok) => { const i = new Image(), late = setTimeout(() => { cache.delete(url); ok(null); }, 15000); i.onload = () => { clearTimeout(late); ok(i); }; i.onerror = () => { clearTimeout(late); cache.delete(url); ok(null); }; i.src = url; }));
  return cache.get(url);
}
export const photoUrl = (src) => (/^(blob:|\/api\/)/.test(src) ? src : `/api/resumen/foto?${new URLSearchParams({ u: src })}`);

function font(x, f, px) { x.font = f.replace(/(\d+) "/, `$1 ${px}px "`) + ', system-ui, sans-serif'; }
/** Escribe en una línea, más pequeño si no cabe. Devuelve el ancho. */
function line(x, s, px0, y, { f = F.text, px = 40, color, max = R - px0, min = 20, align = 'left' } = {}) {
  let t = tr(String(s)); font(x, f, px);
  while (px > min && x.measureText(t).width > max) font(x, f, px -= 2);
  while (t.length > 2 && x.measureText(t).width > max) t = `${t.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
  x.fillStyle = color; x.textAlign = align; x.textBaseline = 'alphabetic'; x.fillText(t, px0, y); x.textAlign = 'left';
  return x.measureText(t).width;
}
function wrap(x, s, max) {
  const out = []; let l = '';
  for (const w of String(s).split(/\s+/)) { const n = l ? `${l} ${w}` : w; if (l && x.measureText(n).width > max) { out.push(l); l = w; } else l = n; }
  return l ? [...out, l] : out;
}
/** Párrafo o titular en varias líneas: baja de cuerpo hasta caber. Devuelve la línea de base siguiente. */
function block(x, s, px0, y, { f = F.text, px, color, max = R - L, lines = 3, lead = 1.3, min = 26 }) {
  s = tr(String(s)); let ls; for (;;) { font(x, f, px); ls = wrap(x, s, max); if ((ls.length <= lines && ls.every((l) => x.measureText(l).width <= max)) || px <= min) break; px -= 2; }
  for (let m = max - 20; ls.length > 1 && m > max * 0.5; m -= 20) { const t = wrap(x, s, m); if (t.length > ls.length || t.some((l) => x.measureText(l).width > m)) break; ls = t; } // líneas parejas, sin una palabra suelta
  x.fillStyle = color; ls.slice(0, lines).forEach((l, i) => x.fillText(l, px0, y + px * 0.78 + i * px * lead));
  return y + ls.length * px * lead;
}
const round = (x, a, b, w, h, r) => { r = Math.min(r, w / 2, h / 2); x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };

/** El río del año: su ancho en cada mes son los km de ese mes. En cada persona sale distinto. */
function river(x, months, y, h, colors, flip = 0) {
  const mx = Math.max(...months, 1), at = (v, i) => 0.16 + 0.84 * Math.sqrt((v[i] || 0) / mx);
  colors.forEach((c, k) => {
    const up = [], down = [];
    for (let i = 0; i <= 108; i++) {
      const t = i / 108 * 11, a = Math.floor(t), u = t - a, s = u * u * (3 - 2 * u), wide = at(months, a) * (1 - s) + at(months, Math.min(11, a + 1)) * s;
      const cy = y + h / 2 + Math.sin(t * 0.72 + flip + k * 1.5) * h * 0.2 + (k - (colors.length - 1) / 2) * h * 0.3, half = wide * h * 0.17 + 4;
      up.push([i * 10, cy - half]); down.unshift([i * 10, cy + half]);
    }
    x.fillStyle = c; x.beginPath(); [...up, ...down].forEach(([p, q], i) => (i ? x.lineTo(p, q) : x.moveTo(p, q))); x.closePath(); x.fill();
  });
}

/** Foto recortada a la caja. pos: { x, y, z } encuadre de 0 a 1 y zoom de 1 a 3. */
function photo(x, img, bx, by, bw, bh, pal, { pos = {}, tint = false, r = 0, bg } = {}) {
  x.save(); if (r) { round(x, bx, by, bw, bh, r); x.clip(); } else { x.beginPath(); x.rect(bx, by, bw, bh); x.clip(); }
  if (!img) { // sin foto propia: agua dibujada, nunca una foto de otro
    x.fillStyle = pal.b; x.globalAlpha = 0.28; x.fillRect(bx, by, bw, bh); x.globalAlpha = 0.55; x.strokeStyle = pal.b; x.lineWidth = Math.max(3, bh / 90);
    for (let k = 1; k < 7; k++) { x.beginPath(); for (let i = 0; i <= bw; i += 12) x.lineTo(bx + i, by + (bh * k) / 7 + Math.sin(i / (bw / 11) + k * 1.3) * bh * 0.035); x.stroke(); }
  } else {
    const z = Math.max(bw / img.naturalWidth, bh / img.naturalHeight) * (pos.z || 1), w = img.naturalWidth * z, h = img.naturalHeight * z;
    x.imageSmoothingQuality = 'high'; x.fillStyle = '#888'; x.fillRect(bx, by, bw, bh);
    x.drawImage(scaled(img, w, h), bx - (w - bw) * (pos.x ?? 0.5), by - (h - bh) * (pos.y ?? 0.45), w, h);
    if (tint) { x.globalCompositeOperation = 'color'; x.fillStyle = pal.b; x.fillRect(bx, by, bw, bh); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 0.12; x.fillStyle = bg || pal.bg[0]; x.fillRect(bx, by, bw, bh); }
  }
  x.restore();
}

/** Cara en redondo; sin foto, su inicial. */
function face(x, img, name, cx, cy, rad, pal, ring = 0) {
  x.save(); x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.closePath(); x.fillStyle = pal.b; x.fill(); x.clip();
  if (img) { const z = Math.max(2 * rad / img.naturalWidth, 2 * rad / img.naturalHeight), w = img.naturalWidth * z, h = img.naturalHeight * z; x.imageSmoothingQuality = 'high'; x.drawImage(scaled(img, w, h), cx - w / 2, cy - h / 2, w, h); }
  else { font(x, F.black, rad * 1.05); x.fillStyle = pal.bg[0]; x.textAlign = 'center'; x.fillText(String(name).trim().charAt(0).toUpperCase(), cx, cy + rad * 0.38); x.textAlign = 'left'; }
  x.restore(); if (ring) { x.strokeStyle = pal.a; x.lineWidth = ring; x.beginPath(); x.arc(cx, cy, rad + ring / 2 - 1, 0, Math.PI * 2); x.stroke(); }
}

const when = (a, all) => (all ? (a.years.length > 1 ? a.years.join(' – ') : `${tr(MONTHS_L[a.from])} ${a.years[0]}`) : a.from === a.to ? tr(MONTHS_L[a.from]) : `${tr(MONTHS_L[a.from])} – ${tr(MONTHS_L[a.to])}`);
/** En el vídeo cada cosa entra a su tiempo: k va de 0 a 1. En las láminas, siempre 1. */
const enter = (x, k, fn, dx = 46) => { if (k <= 0) return; if (k >= 1) { fn(); return; } x.save(); x.globalAlpha *= k; x.translate((1 - k) * dx, 0); fn(); x.restore(); };
/** Cifra grande que sube hasta su valor sin cambiar de tamaño. Devuelve lo que ocupa la final. */
function count(x, n, k, px0, y, { px, color, max, d = 0, tail = '', head = '' }) {
  const end = head + fmt(n, d) + tail; font(x, F.black, px); while (px > 20 && x.measureText(end).width > max) font(x, F.black, px -= 2);
  const w = x.measureText(end).width; x.fillStyle = color; x.textAlign = 'left'; const now = k >= 1 ? end : head + fmt(n * k, d) + tail; x.fillText(now, px0, y); return Math.max(w, x.measureText(now).width);
}
const big = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const muted = (pal, alpha = 'c8') => pal.ink + alpha;

/** Medalla en redondo, con su puesto. */
const METAL = { 1: ['#f5c542', '#3b2a00'], 2: ['#cfd6dc', '#22292e'], 3: ['#d08a4e', '#2f1700'] };
const MEDAL_SHORT = { descents: 'descensos', km: 'km', rivers: 'ríos', sections: 'tramos', countries: 'países', regions: 'regiones', expeditions: 'expediciones' };
function medal(x, place, cx, cy, rad, pal) {
  const on = METAL[place] || [pal.b, pal.bg[0]], ring = rad * 0.8; x.fillStyle = on[0]; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.fill(); x.strokeStyle = `${on[1]}55`; x.lineWidth = rad * 0.087; x.beginPath(); x.arc(cx, cy, ring, 0, Math.PI * 2); x.stroke();
  line(x, place, cx, cy + rad * 0.39, { f: F.black, px: Math.round(rad * 1.09), color: on[1], align: 'center', max: rad * 1.3 });
}

const DRAW = {
  portada(x, s) {
    const { w, pal, bg } = s, hPhoto = 1010;
    photo(x, s.imgs[0], 0, 0, W, hPhoto, pal, { pos: s.pos[0], tint: s.tint, bg });
    let g = x.createLinearGradient(0, 0, 0, 620); g.addColorStop(0, `${bg}e6`); g.addColorStop(0.62, `${bg}8c`); g.addColorStop(1, `${bg}00`); x.fillStyle = g; x.fillRect(0, 0, W, 620);
    g = x.createLinearGradient(0, 780, 0, hPhoto); g.addColorStop(0, `${bg}00`); g.addColorStop(1, bg); x.fillStyle = g; x.fillRect(0, 780, W, hPhoto - 780 + 1);
    s.head(); block(x, s.title, L, 350, { f: F.black, px: 96, color: pal.ink, lines: 2, lead: 1.04 });
    if (s.faces.me) face(x, s.faces.me, w.person.name, R - 118, 752, 118, pal, 10);
    river(x, w.months, 860, 230, [pal.b, pal.a], s.flow);
    const kw = count(x, w.km, s.k(0, 0.42), L - 6, 1270, { px: 236, color: pal.a, max: R - L - 130 });
    line(x, 'km', L + kw + 12, 1270, { f: F.black, px: 76, color: pal.a });
    const cells = [[w.n, many(w.n, 'descenso', 'descensos')], [w.days, many(w.days, 'día', 'días')], [w.rivers, many(w.rivers, 'río', 'ríos')], w.places.length > 1 ? [w.places.length, 'países'] : [w.active, many(w.active, 'mes', 'meses')]];
    const ten = w.medals.length ? [] : w.ranks.list.filter((r) => r.place <= 10), top = w.medals.length ? w.medals.slice(0, 3) : ten, up = top.length ? 1 : 0, num = up ? 94 : 104; // medallas o, sin ellas, sus puestos entre los diez primeros: las cifras se juntan un poco para dejarles sitio
    cells.forEach(([n, t], i) => enter(x, s.k(2 + i), () => { const cx = L + (i % 2) * 470, cy = 1320 - up * 26 + (i >> 1) * (160 - up * 32); x.fillStyle = `${pal.ink}40`; x.fillRect(cx, cy, 440, 2); line(x, fmt(n), cx, cy + num, { f: F.black, px: num, color: pal.ink, max: 230 }); font(x, F.black, num); const nw = Math.min(230, x.measureText(fmt(n)).width); line(x, t, cx + nw + 18, cy + num, { px: 36, color: muted(pal), max: 440 - nw - 18 }); }));
    if (!up) return;
    const rest = Math.max(0, w.medals.length - top.length), end = rest ? R - 100 : R, names = top.map((m) => tr(MEDAL_SHORT[m.id])), size = (px) => { font(x, F.text, px); return names.reduce((a, n) => a + 78 + x.measureText(n).width, 0) + 34 * (names.length - 1); };
    let px = 40; while (px > 24 && size(px) > end - L) px -= 1; size(px); const wide = names.map((n) => 78 + x.measureText(n).width + 34); // todos los nombres, del mismo tamaño
    enter(x, s.k(6), () => {
      x.fillStyle = `${pal.ink}40`; x.fillRect(L, 1546, R - L, 2); line(x, ten.length ? (w.all ? 'Entre los diez primeros' : `En el top 10 de ${w.year}`) : titleOf('podio', w), L, 1590, { px: 30, color: pal.b });
      let cx = L; top.forEach((m, i) => { medal(x, m.place, cx + 31, 1642, 31, pal); line(x, names[i], cx + 76, 1642 + px * 0.35, { px, color: pal.ink }); cx += wide[i]; });
      if (rest) line(x, `+${rest}`, R, 1658, { f: F.black, px: 44, color: pal.a, align: 'right', max: 90 });
    });
  },
  lugares(x, s) {
    const { w, pal } = s; let y = s.heading();
    const abroad = w.abroad >= 0.15, tight = w.places.length > 8;
    if (abroad) { const big = tight ? 150 : 230, yy = y + big * 0.8; count(x, w.abroad * 100, s.k(0, 0.42), L - 4, yy, { px: big, color: pal.a, max: R - L, tail: ' %' }); line(x, 'de mis kilómetros, fuera de España', L, yy + 62, { px: 40, color: pal.ink }); y = yy + (tight ? 104 : 130); } else y += 20;
    const has = (n) => w.places.some((p) => p.name === n), regions = w.communities.filter((c) => c !== 'Catalunya');
    const foot = regions.length > 1 ? 130 : 0, room = BOTTOM - y - foot, maxRows = Math.min(12, Math.max(4, Math.floor(room / 53)));
    let list = w.places; if (list.length > maxRows) { const keep = list.filter((p) => ['Catalunya', 'Escocia'].includes(p.name)), top = list.filter((p) => !keep.includes(p)).slice(0, maxRows - 1 - keep.length), main = list.filter((p) => keep.includes(p) || top.includes(p)), rest = list.filter((p) => !main.includes(p)); list = [...main, { name: `Y ${rest.length} más`, more: rest.map((p) => p.name), km: rest.reduce((a, p) => a + p.km, 0) }]; }
    const step = Math.min(150, room / list.length), fh = Math.min(54, step - 14), mx = Math.max(...list.map((p) => p.km), 1), bar = Math.min(24, step * 0.18), tx = L + 104;
    list.forEach((p, i) => enter(x, s.k(1 + i * 0.7), () => {
      const yy = y + i * step, fl = s.flags[p.name];
      if (fl) { x.save(); const fw = fh * 1.44; round(x, L, yy + 4, fw, fh, 8); x.clip(); x.drawImage(fl, L, yy + 4 - fh * 0.04, fw, fh * 1.08); x.restore(); }
      const tp = Math.min(38, step * 0.5), by = yy + tp + 14; const v = km(p.km); font(x, F.black, tp); const vw = x.measureText(v).width;
      line(x, p.more ? p.more.map((m) => tr(m)).join(', ') : p.name, tx, yy + tp, { px: tp, color: pal.ink, max: R - tx - vw - 24, min: 26 }); line(x, v, R, yy + tp, { f: F.black, px: tp, color: pal.ink, align: 'right', max: 400 });
      x.fillStyle = `${pal.ink}22`; round(x, tx, by, R - tx, bar, bar / 2); x.fill(); x.fillStyle = pal.a; round(x, tx, by, Math.max(bar, (R - tx) * p.km / mx * s.k(1 + i * 0.7, 0.36)), bar, bar / 2); x.fill();
    }));
    if (foot) block(x, `${has('Catalunya') ? 'Y también' : 'En España'}: ${regions.slice(0, 7).join(', ')}`, L, Math.min(BOTTOM - 96, y + list.length * step + 24), { px: 34, color: pal.b, lines: 2 });
  },
  meses(x, s) {
    const { w, pal } = s; let y = s.heading();
    line(x, w.all ? 'Todos mis años juntos, mes a mes.' : w.active === 12 ? 'He remado los doce meses del año.' : `He remado ${w.active} ${many(w.active, 'mes', 'meses')} del año.`, L, y + 26, { px: 42, color: muted(pal, 'e0') }); y += 90;
    const mx = Math.max(...w.months, 1), best = w.months.indexOf(mx), base = 1310, hh = base - y - 60, cw = (R - L) / 12;
    w.months.forEach((v, i) => {
      const h = v ? Math.max(12, hh * v / mx * s.k(i * 0.7, 0.36)) : 0, cx = L + i * cw;
      x.fillStyle = i === best ? pal.a : pal.b; if (h) { round(x, cx + 7, base - h, cw - 14, h, 12); x.fill(); } else { x.fillStyle = `${pal.ink}30`; x.fillRect(cx + 7, base - 4, cw - 14, 4); }
      if (v && s.k(i * 0.7) > 0) line(x, fmt(v), cx + cw / 2, base - h - 16, { f: F.black, px: 30, color: i === best ? pal.a : pal.ink, align: 'center', max: cw - 2 });
      line(x, MONTHS[i], cx + cw / 2, base + 46, { px: 30, color: muted(pal), align: 'center', max: cw });
    });
    const cards = [[`${big(MONTHS_L[best])}, el mes con más km`, km(mx), pal.a, pal.on], ['De media, cada día en el río', km(w.km / w.days), pal.b, pal.name === 'Claro' ? '#ffffff' : pal.bg[0]]];
    if (w.km) cards.forEach(([t, v, c, on], i) => enter(x, s.k(7 + i * 2), () => { const yy = 1410 + i * 118; x.fillStyle = c; round(x, L, yy, R - L, 98, 49); x.fill(); font(x, F.black, 46); const vw = x.measureText(v).width; line(x, t, L + 40, yy + 63, { px: 38, color: on, max: R - L - 110 - vw }); line(x, v, R - 40, yy + 65, { f: F.black, px: 46, color: on, align: 'right', max: 420 }); }));
  },
  aventuras(x, s) {
    const { w, pal } = s, y = s.heading() + 10, n = w.adventures.length, gap = 26, h = Math.min(330, (BOTTOM - y - gap * (n - 1)) / n);
    w.adventures.forEach((a, i) => enter(x, s.k(i * 1.8), () => {
      const yy = y + i * (h + gap), pw = Math.min(430, h * 1.75), tx = L + pw + 36, mid = yy + h / 2;
      photo(x, s.imgs[i], L, yy, pw, h, pal, { pos: s.pos[i], tint: s.tint, r: 22, bg: s.bg });
      line(x, big(when(a, w.all)), tx, mid - 62, { px: 32, color: pal.b }); line(x, a.name, tx, mid - 12, { f: F.black, px: 46, color: pal.ink, min: 28 });
      line(x, a.km ? km(a.km) : `${a.days} ${many(a.days, 'día', 'días')}`, tx - 2, mid + 58, { f: F.black, px: 68, color: pal.a });
      line(x, (a.trip ? a.rivers : a.places).slice(0, 4).join(', '), tx, mid + 104, { px: 30, color: muted(pal), min: 26 });
    }));
  },
  rios(x, s) {
    const { w, pal } = s; let y = s.heading() + 10; const ph = 430;
    photo(x, s.imgs[0], L, y, R - L, ph, pal, { pos: s.pos[0], tint: s.tint, r: 28, bg: s.bg }); y += ph + 50;
    const list = w.top.slice(0, 5), step = Math.min(128, (BOTTOM - y - 10) / list.length);
    list.forEach((r, i) => enter(x, s.k(1 + i * 1.6), () => {
      const yy = y + i * step; if (i) { x.fillStyle = `${pal.ink}30`; x.fillRect(L, yy, R - L, 2); }
      line(x, r.km ? km(r.km) : '', R, yy + 76, { f: F.black, px: 50, color: pal.a, align: 'right', max: 320 }); font(x, F.black, 50);
      const vw = Math.min(320, x.measureText(km(r.km)).width); line(x, r.name, L, yy + 62, { f: F.black, px: 54, color: pal.ink, max: R - L - vw - 40, min: 32 });
      line(x, r.n === 1 ? 'una vez' : `${r.n} veces`, L, yy + 100, { px: 30, color: muted(pal), max: 500 });
    }));
  },
  equipo(x, s) {
    const { w, pal } = s; let y = s.heading(); const n = w.crew.length;
    const nw = count(x, n, s.k(0, 0.42), L - 4, y + 200, { px: 236, color: pal.a, max: 520 });
    block(x, many(n, 'persona ha compartido río conmigo', 'personas han compartido río conmigo'), L + nw + 30, y + 88, { px: 44, color: pal.ink, max: R - L - nw - 30, lines: 3, lead: 1.2 }); y += 280;
    const list = w.crew.slice(0, 8), step = Math.min(112, (BOTTOM - y) / list.length), mx = list[0].days;
    list.forEach((c, i) => enter(x, s.k(2 + i), () => {
      const yy = y + i * step, d = `${c.days} ${many(c.days, 'día', 'días')}`; font(x, F.black, 38); const vw = x.measureText(d).width;
      face(x, s.faces[c.id], c.name, L + 32, yy + 32, 32, pal); line(x, c.name, L + 82, yy + 40, { px: 42, color: pal.ink, max: R - L - 82 - vw - 30 }); line(x, d, R, yy + 40, { f: F.black, px: 38, color: pal.a, align: 'right', max: 300 });
      x.fillStyle = `${pal.ink}22`; round(x, L + 82, yy + 56, R - L - 82, 12, 6); x.fill(); x.fillStyle = pal.b; round(x, L + 82, yy + 56, Math.max(12, (R - L - 82) * c.days / mx * s.k(2 + i, 0.36)), 12, 6); x.fill();
    }));
  },
  antes(x, s) {
    const { w, pal } = s, p = w.prev; let y = s.heading() + 10; const up = METRICS.map(([id]) => id).find((id) => w[id] > p[id]), unit = { km: 'km', n: 'descensos', days: 'días', rivers: 'ríos' }[up];
    const bw = count(x, w[up] - p[up], s.k(0, 0.42), L - 4, y + 180, { px: 220, color: pal.a, max: R - L - 250, head: '+' }); line(x, unit, L + bw + 16, y + 180, { f: F.black, px: 60, color: pal.a });
    line(x, `más que en ${p.y}`, L, y + 246, { px: 44, color: pal.ink }); y += 330;
    const step = (BOTTOM - 20 - y) / 4;
    METRICS.forEach(([id, name], i) => enter(x, s.k(2 + i), () => {
      const yy = y + i * step, mx = Math.max(w[id], p[id], 1), g = s.k(2 + i, 0.36), h = 24; line(x, name, L, yy + 40, { px: 40, color: pal.ink, max: 560 }); line(x, fmt(w[id]), R, yy + 40, { f: F.black, px: 46, color: pal.a, align: 'right', max: 320 });
      x.fillStyle = pal.a; round(x, L, yy + 56, Math.max(h, (R - L) * w[id] / mx * g), h, 12); x.fill();
      const b = Math.max(h, (R - L) * p[id] / mx * g), in_ = b > R - L - 260; x.fillStyle = pal.b; round(x, L, yy + 88, b, h, 12); x.fill(); line(x, `${p.y}: ${fmt(p[id])}`, in_ ? L + b - 14 : L + b + 14, yy + 109, { px: in_ ? 24 : 30, color: in_ ? pal.bg[0] : muted(pal), max: 260, align: in_ ? 'right' : 'left' });
    }));
  },
  estrenos(x, s) {
    const { w, pal } = s, f = w.firsts, n = f.rivers.length; let y = s.heading() + 6;
    const nw = count(x, n, s.k(0, 0.42), L - 4, y + 196, { px: 236, color: pal.a, max: 520 }); block(x, many(n, 'río nuevo en mi registro', 'ríos nuevos en mi registro'), L + nw + 30, y + 88, { px: 46, color: pal.ink, max: R - L - nw - 30, lines: 3, lead: 1.2 }); y += 250;
    if (f.places.length) {
      line(x, many(f.places.length, 'Y un país nuevo', 'Y países nuevos'), L, y + 38, { px: 38, color: pal.b }); y += 62; const show = f.places.slice(0, 4), cw = (R - L) / 2;
      show.forEach((p, i) => { const px = L + (i % 2) * cw, py = y + (i >> 1) * 76, fl = s.flags[p]; let tx = px; if (fl) { x.save(); round(x, px, py + 4, 72, 50, 8); x.clip(); x.drawImage(fl, px, py + 2, 72, 54); x.restore(); tx += 88; } line(x, p, tx, py + 43, { f: F.black, px: 36, color: pal.ink, max: px + cw - tx - 14, min: 22 }); }); y += Math.ceil(show.length / 2) * 76 + 22;
    }
    const list = f.rivers.slice(0, 7), more = n - list.length, step = Math.min(104, (BOTTOM - y - (more ? 56 : 0)) / list.length);
    list.forEach((q, i) => enter(x, s.k(2 + i), () => { const yy = y + i * step; x.fillStyle = `${pal.ink}30`; x.fillRect(L, yy, R - L, 2); font(x, F.text, 34); const pw = Math.min(360, x.measureText(tr(q.places[0] || '')).width); line(x, q.places[0] || '', R, yy + step * 0.66, { px: 34, color: muted(pal), align: 'right', max: 360 }); line(x, q.name, L, yy + step * 0.68, { f: F.black, px: Math.min(48, step * 0.5), color: pal.ink, max: R - L - pw - 40 }); }));
    if (more > 0) line(x, `y ${more} más`, L, BOTTOM - 4, { px: 36, color: pal.b });
  },
  mejor(x, s) {
    const { w, pal } = s, { row, km: k, crew, places } = w.best; let y = s.heading() + 10; const ph = 500, [yy, m, d] = row.d.split('-').map(Number);
    photo(x, s.imgs[0], L, y, R - L, ph, pal, { pos: s.pos[0], tint: s.tint, r: 28, bg: s.bg }); river(x, w.months, y + ph - 120, 180, [pal.a], s.flow); y += ph + 90;
    const date = new Date(Date.UTC(yy, m - 1, d)).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); line(x, places[0] ? `${date} · ${tr(places[0])}` : date, L, y + 34, { px: 38, color: pal.b }); y += 60;
    line(x, row.r, L, y + 66, { f: F.black, px: 72, color: pal.ink, min: 36 }); if (row.s) line(x, row.s, L, y + 116, { px: 34, color: muted(pal), min: 26 }); y += 140;
    const kw = count(x, k, s.k(1, 0.4), L - 4, y + 160, { px: 190, color: pal.a, max: R - L - 130, d: k < 100 ? 1 : 0 }); line(x, 'km', L + kw + 12, y + 160, { f: F.black, px: 72, color: pal.a }); y += 200;
    if (crew.length) { const some = crew.slice(0, 5), rest = crew.length - some.length; block(x, rest ? `Con ${some.join(', ')} y ${rest} más` : `En compañía de ${some.join(', ')}`, L, y, { px: 38, color: pal.ink, lines: 2, min: 28 }); }
  },
  iguala(x, s) {
    const { w, pal } = s, y = s.heading() + 20, rv = RIVERS.filter(([, k]) => k <= w.km).at(-1), items = [];
    if (rv) items.push(['Como bajar', rv[0], w.km - rv[1] >= 1 ? `${km(rv[1])} de río, y aún sobran ${km(w.km - rv[1])}` : `${km(rv[1])} de río`, null]);
    items.push(['O correr', w.km / 42.195, 'maratones, uno detrás de otro', w.km / 42.195 < 10 ? 1 : 0]); items.push(['O nadar', w.km * 20, 'largos de piscina olímpica', 0]);
    const step = (BOTTOM - y) / items.length;
    items.forEach(([a, b, c, d], i) => enter(x, s.k(i * 3), () => {
      const yy = y + i * step + Math.max(0, (step - 330) / 2); if (i) { x.fillStyle = `${pal.ink}30`; x.fillRect(L, y + i * step - 14, R - L, 2); }
      line(x, a, L, yy + 60, { px: 42, color: pal.b });
      if (d === null) line(x, b, L - 2, yy + 172, { f: F.black, px: 110, color: pal.a, min: 48 }); else count(x, b, s.k(i * 3, 0.42), L - 4, yy + 196, { px: 160, color: pal.a, max: R - L, d });
      line(x, c, L, yy + (d === null ? 236 : 256), { px: 42, color: pal.ink, min: 28 });
    }));
  },
  reto(x, s) {
    const { w, pal } = s, g = goalOf(w, s.goal); let y = s.heading() + 10; const ph = 560;
    photo(x, s.imgs[0], L, y, R - L, ph, pal, { pos: s.pos[0], tint: s.tint, r: 28, bg: s.bg }); river(x, w.months, y + ph - 130, 190, [pal.a], s.flow); y += ph + 110;
    if (g.kind === 'destino') { block(x, g.value || 'Un río nuevo', L, y + 20, { f: F.italic, px: 130, color: pal.a, lines: 3, lead: 1.04, min: 50 }); return; }
    const unit = { km: 'km', days: 'días', rivers: 'ríos' }[g.kind], kw = count(x, g.value, s.k(1, 0.42), L - 4, y + 210, { px: 240, color: pal.a, max: R - L - 210 }); line(x, unit, L + kw + 14, y + 210, { f: F.black, px: 76, color: pal.a });
    line(x, w.all ? `Mi récord: ${fmt(Math.max(...w.ever.years.map((q) => q.km)))} km en un año` : `En ${w.year}: ${fmt(w[g.kind])} ${tr(unit)}`, L, y + 300, { px: 46, color: pal.ink }); line(x, '¿Quién se apunta?', L, y + 372, { px: 46, color: pal.b });
  },
  mapa(x, s) {
    const { w, pal, geo } = s; let y = s.heading() - 6; if (!geo) return; const { panels, list, lost } = geo.mapa, N = Math.max(1, list.length), seen = (i) => (s.t === null ? 1 : Math.min(1, Math.max(0, (s.t - 0.06 - 0.74 * i / N) / 0.05)));
    const now = list.filter((p, i) => seen(i) > 0).at(-1) || list[0], months = [...new Set(list.map((p) => (w.all ? p.d.slice(0, 4) : MONTHS_L[Number(p.d.slice(5, 7)) - 1])))];
    // En el vídeo va diciendo el mes (o el año); en la lámina, de cuándo a cuándo.
    line(x, s.t !== null && s.t < 0.86 ? big(tr(w.all ? now.d.slice(0, 4) : MONTHS_L[Number(now.d.slice(5, 7)) - 1])) : months.length > 1 ? `${big(tr(months[0]))} – ${tr(months.at(-1))}` : big(tr(months[0])), L, y + 40, { f: F.black, px: 44, color: pal.a, max: 520 });
    line(x, `${list.length} ${many(list.length, 'tramo', 'tramos')}`, R, y + 40, { px: 38, color: muted(pal), align: 'right', max: 360 }); y += 74;
    const order = new Map(list.map((p, i) => [p, i])), mx = Math.max(...list.map((p) => p.km), 1), foot = lost ? 46 : 0;
    for (const q of panels) {
      const px = L + q.x, py = y + q.y * (BOTTOM - y - foot) / q.H, pw = q.w, ph = q.h * (BOTTOM - y - foot) / q.H; x.save(); round(x, px, py, pw, ph, 22); x.clip(); x.fillStyle = `${pal.b}24`; x.fillRect(px, py, pw, ph);
      x.translate(px, py); const f = q.view(pw, ph); x.fillStyle = pal.name === 'Claro' ? '#ffffff' : `${pal.ink}1f`; x.fill(f.land, 'evenodd'); x.strokeStyle = `${pal.ink}55`; x.lineWidth = 2; x.lineJoin = 'round'; x.stroke(f.land);
      const pts = q.group.map((p) => ({ p, at: f.to(p.lat, p.lon), k: seen(order.get(p)), rad: 9 + 15 * Math.sqrt(p.km / mx) })).filter((o) => o.k > 0).sort((a, b) => b.rad - a.rad);
      for (const { p, at: [cx, cy], k, rad } of pts) { x.globalAlpha = 0.42 * k; x.fillStyle = pal.b; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.fill(); if (k < 1) { x.globalAlpha = 1 - k; x.strokeStyle = pal.a; x.lineWidth = 5; x.beginPath(); x.arc(cx, cy, rad + 70 * k, 0, Math.PI * 2); x.stroke(); } x.globalAlpha = 1; if (p.line.length > 1) { x.strokeStyle = pal.a; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); p.line.slice(0, Math.max(2, Math.ceil(p.line.length * k))).forEach(([la, lo], i) => { const v = f.to(la, lo); if (i) x.lineTo(...v); else x.moveTo(...v); }); x.stroke(); } }
      for (const { at: [cx, cy], k } of pts) { x.globalAlpha = k; x.fillStyle = pal.a; x.beginPath(); x.arc(cx, cy, 6, 0, Math.PI * 2); x.fill(); } x.globalAlpha = 1;
      // Nombres de los ríos con más km, si caben sin pisarse.
      const label = `${q.places.map((v) => tr(v)).join(', ')}`, boxes = []; if (label) { font(x, F.black, q.main ? 30 : 26); const lw = Math.min(pw - 24, x.measureText(label).width + 28); boxes.push([12, 12, lw, 46]); }
      const said = new Set(), halo = pal.name === 'Claro' ? '#ffffffd0' : `${s.bg}d8`; let shown = 0;
      for (const { p, at: [cx, cy], k } of [...pts].sort((a, b) => b.p.km - a.p.km)) { if (shown >= (q.main ? 9 : 2) || said.has(p.r)) continue; font(x, F.text, 26); const tw = x.measureText(p.r).width; const spot = [[cx + 16, cy - 16], [cx - 16 - tw, cy - 16], [cx - tw / 2, cy - 48], [cx - tw / 2, cy + 16]].find(([a, b]) => a > 8 && a + tw < pw - 8 && b > 8 && b + 32 < ph - 8 && !boxes.some(([c, d, e, g]) => a < c + e + 6 && a + tw > c - 6 && b < d + g + 2 && b + 32 > d - 2)); if (!spot) continue; boxes.push([spot[0], spot[1], tw, 32]); said.add(p.r); shown++; x.globalAlpha = k; x.font = x.font; x.lineWidth = 7; x.strokeStyle = halo; x.strokeText(p.r, spot[0], spot[1] + 25); x.fillStyle = pal.ink; x.fillText(p.r, spot[0], spot[1] + 25); x.globalAlpha = 1; }
      if (label) { x.fillStyle = `${s.bg}e0`; round(x, ...boxes[0], 23); x.fill(); line(x, label, 26, 45, { f: F.black, px: q.main ? 30 : 26, color: pal.ink, max: boxes[0][2] - 28, min: 18 }); }
      x.restore();
    }
    if (lost) line(x, lost === 1 ? 'Falta un descenso que no está situado en la guía.' : `Faltan ${lost} descensos que no están situados en la guía.`, L, BOTTOM - 4, { px: 28, color: muted(pal) });
  },
  formas(x, s) {
    const { pal, geo } = s, y = s.heading() + 10; if (!geo) return; const list = geo.formas, cols = list.length <= 4 ? 2 : 3, rows = Math.ceil(list.length / cols), cw = (R - L) / cols, ch = Math.min(400, (BOTTOM - y) / rows);
    list.forEach((q, i) => {
      const cx = L + (i % cols) * cw, cy = y + Math.floor(i / cols) * ch, bw = cw - 50, bh = ch - 118, z = Math.min(bw / (q.w || 1e-6), bh / (q.h || 1e-6)), ox = cx + (bw - q.w * z) / 2, oy = cy + (bh - q.h * z) / 2, k = s.k(i * 0.9, 0.42); if (k <= 0) return;
      const n = Math.max(2, Math.ceil(q.pts.length * k)), path = () => { x.beginPath(); q.pts.slice(0, n).forEach(([a, b], j) => (j ? x.lineTo(ox + a * z, oy + b * z) : x.moveTo(ox + a * z, oy + b * z))); };
      x.lineCap = x.lineJoin = 'round'; x.strokeStyle = `${pal.b}50`; x.lineWidth = 20; path(); x.stroke(); x.strokeStyle = pal.a; x.lineWidth = 7; path(); x.stroke();
      const [a, b] = q.pts[0]; x.fillStyle = pal.ink; x.beginPath(); x.arc(ox + a * z, oy + b * z, 10, 0, Math.PI * 2); x.fill();
      line(x, q.r, cx, cy + ch - 60, { f: q.r.length > 12 ? F.text : F.black, px: 34, color: pal.ink, max: cw - 26, min: 20 }); line(x, km(q.km), cx, cy + ch - 22, { px: 30, color: muted(pal), max: cw - 26 });
    });
  },
  invita(x, s) {
    const { w, pal } = s; let y = s.heading() + 40; const all = [['me', w.person.name], ...w.crew.slice(0, 11).map((c) => [c.id, c.name])].filter(([id]) => s.faces[id]).slice(0, 7);
    if (all.length > 1) { const gap = Math.min(136, (R - L - 150) / (all.length - 1)); all.forEach(([id, n], i) => enter(x, s.k(i * 0.6), () => face(x, s.faces[id], n, L + 80 + i * gap, y + 80, 74, pal, 8))); y += 250; }
    y = block(x, 'Apunta tus descensos y haz tu Wrapped con tus fotos, tus km y tu música.', L, y, { px: 54, color: pal.ink, lines: 4, lead: 1.28 }) + 50;
    river(x, w.months, y, 230, [pal.b, pal.a], s.flow + 1); y += 290;
    line(x, 'Entra en', L, y + 40, { px: 46, color: pal.b }); line(x, 'app.packrafting.cat', L - 2, y + 134, { f: F.black, px: 100, color: pal.a, min: 40 });
    line(x, 'La guía de ríos de packraft y kayak de Packrafting.cat', L, y + 200, { px: 36, color: muted(pal), min: 26 });
  },
  podio(x, s) {
    const { w, pal } = s; let y = s.heading() + 6; const list = w.medals.slice(0, 6), now = !w.all && Number(w.year) >= new Date().getFullYear();
    list.forEach((m, i) => enter(x, s.k(i), () => {
      const cx = L + (i % 2) * 470, cy = y + (i >> 1) * 128; medal(x, m.place, cx + 46, cy + 50, 46);
      line(x, fmt(m.v), cx + 112, cy + 46, { f: F.black, px: 48, color: pal.ink, max: 320 }); line(x, MEDALS[m.id], cx + 112, cy + 88, { px: 32, color: muted(pal), max: 320 });
    }));
    if (list.length) { y += Math.ceil(list.length / 2) * 128 + 10; if (now) { line(x, 'Provisional hasta que acabe el año.', L, y + 24, { px: 30, color: muted(pal) }); y += 50; } y += 20; }
    if (!w.versus) return;
    const best = [...w.versus].sort((a, b) => b.beats - a.beats)[0], from = list.length;
    if (list.length < 5 && best.beats >= 0.5) {
      const px = list.length ? 130 : 170; line(x, METRICS.find(([id]) => id === best.id)[2], L, y + 34, { px: 42, color: pal.ink }); y += 50;
      const bw = count(x, Math.floor(best.beats * 100), s.k(from, 0.4), L - 4, y + px * 0.82, { px, color: pal.a, max: 620, tail: ' %' }); block(x, 'de mis compañeros', L + bw + 26, y + px * 0.82 - 84, { px: 40, color: pal.ink, lines: 2, lead: 1.15, max: R - L - bw - 26 }); y += px * 0.82 + 56;
    }
    const step = Math.min(168, (BOTTOM - 50 - y) / w.versus.length);
    w.versus.forEach((v, i) => enter(x, s.k(from + 1 + i), () => {
      const yy = y + i * step, mx = Math.max(v.mine, v.mean, 1), g = s.k(from + 1 + i, 0.36), px = Math.min(40, step * 0.27), h = Math.min(24, step * 0.16), dec = v.mean < 10 ? 1 : 0;
      line(x, METRICS.find(([id]) => id === v.id)[1], L, yy + px, { px, color: pal.ink, max: 520 }); line(x, fmt(v.mine), R, yy + px, { f: F.black, px: px + 4, color: pal.a, align: 'right', max: 320 });
      x.fillStyle = pal.a; round(x, L, yy + px + 12, Math.max(h, (R - L) * v.mine / mx * g), h, h / 2); x.fill();
      const by = yy + px + 18 + h, bw = Math.max(h, (R - L) * v.mean / mx * g); x.fillStyle = pal.b; round(x, L, by, bw, h, h / 2); x.fill(); line(x, `media ${fmt(v.mean, dec)}`, bw > R - L - 230 ? R - 14 : L + bw + 14, by + h * 0.92, { px: Math.max(26, h * 1.3), color: bw > R - L - 230 ? pal.bg[0] : muted(pal), max: 230, align: bw > R - L - 230 ? 'right' : 'left' });
    }));
    line(x, 'Media: compañeros con descensos en la guía.', L, BOTTOM - 4, { px: 28, color: muted(pal) });
  },
  persona(x, s) {
    const { w, pal } = s; let y = s.heading() + 10; const p = PERSONAS.find((q) => q.id === s.persona) || PERSONAS.at(-1), ph = 520;
    photo(x, s.imgs[0], L, y, R - L, ph, pal, { pos: s.pos[0], tint: s.tint, r: 28, bg: s.bg });
    river(x, w.months, y + ph - 130, 190, [pal.a], s.flow); if (s.faces.me) face(x, s.faces.me, w.person.name, R - 130, y + ph - 60, 120, pal, 10); y += ph + 100;
    x.save(); x.globalAlpha = s.k(3, 0.3);
    y = block(x, p.name, L, y, { f: F.italic, px: 116, color: pal.a, lines: 2, lead: 1.02 }) + 34;
    y = block(x, p.text, L, y, { px: 44, color: pal.ink, lines: 4 }) + 26;
    const sum = [[w.active, 'mes', 'meses'], [w.places.length, 'país', 'países'], [w.rivers, 'río', 'ríos']].filter(([n]) => n > 1).map(([n, a, b]) => `${n} ${many(n, a, b)}`).join(' · ');
    if (sum && y < BOTTOM - 40) line(x, sum, L, y + 36, { f: F.black, px: 44, color: pal.b }); x.restore();
  },
  siempre(x, s) {
    const { w, pal } = s, e = w.ever; let y = s.heading();
    line(x, `En el río con Packrafting.cat desde ${e.since}.`, L, y + 26, { px: 42, color: muted(pal, 'e0') }); y += 60;
    const vw = count(x, e.km, s.k(0, 0.42), L - 5, y + 200, { px: 220, color: pal.a, max: R - L - 130 }); line(x, 'km', L + vw + 12, y + 200, { f: F.black, px: 76, color: pal.a }); y += 250;
    [[e.n, 'descensos'], [e.days, 'días'], [e.rivers, 'ríos'], [e.places, many(e.places, 'país', 'países')]].forEach(([n, t], i) => { const cw = (R - L) / 4, cx = L + i * cw; line(x, fmt(n), cx, y + 78, { f: F.black, px: 76, color: pal.ink, max: cw - 16 }); line(x, t, cx, y + 124, { px: 34, color: muted(pal), max: cw - 12 }); }); y += 200;
    const ys = e.years.slice(-12), mx = Math.max(...ys.map((q) => q.km), 1), base = BOTTOM - 60, cw = Math.min(180, (R - L) / ys.length), hh = base - y - 60;
    ys.forEach((q, i) => { const h = Math.max(10, hh * q.km / mx * s.k(3 + i * 0.6, 0.36)), cx = L + i * cw, on = w.all ? q.km === mx : q.y === w.year; x.fillStyle = on ? pal.a : pal.b; round(x, cx + 7, base - h, cw - 14, h, 12); x.fill(); line(x, fmt(q.km), cx + cw / 2, base - h - 16, { f: F.black, px: 32, color: on ? pal.a : pal.ink, align: 'center', max: cw - 2 }); line(x, ys.length > 8 ? `’${q.y.slice(2)}` : q.y, cx + cw / 2, base + 46, { px: 32, color: muted(pal), align: 'center', max: cw }); });
  },
};

/** Prepara el mapa de una persona una sola vez: puntos, zonas y tierra de cada recuadro. `polys`, `index` y `tracks` son los datos de la guía. */
export function prepareMap(w, { polys, index, tracks }) {
  const { list, lost } = spots(w.rows, index, tracks), all = zones(list), H0 = 1000, main = all[0] || [], rest = all.slice(1, 7), cols = Math.min(3, rest.length), lines = rest.length ? Math.ceil(rest.length / 3) : 0, gap = 16, low = lines ? (lines === 1 ? 300 : 500) : 0;
  const placeOf = (g) => { const m = new Map(); for (const p of g) for (const e of w.rows) if (e.id === p.key || `rio:${e.r.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()}` === p.key) for (const c of w.placesOf(e)) m.set(c, (m.get(c) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).map(([c]) => c); };
  const panel = (group, x, y, wd, h, isMain) => { const memo = new Map(); return { group, x, y, w: wd, h, H: H0, main: isMain, places: (all.length === 1 || placeOf(group).length > 2) && isMain ? [] : placeOf(group).slice(0, 2), view(pw, ph) { const key = `${Math.round(pw)}x${Math.round(ph)}`; if (!memo.has(key)) { const f = fit(group, pw, ph, 0.14, isMain ? 4.5 : 5), land = new Path2D(), [a, b, c, d] = f.box; for (const q of polys) if (q.box[0] < c && q.box[2] > a && q.box[1] < d && q.box[3] > b) for (const r of q.rings) { let was = null, cut = false; r.forEach(([lo, la]) => { const v = f.to(la, lo); if (was !== null && Math.abs(lo - was) > 180) cut = true; if (was === null || Math.abs(lo - was) > 180) land.moveTo(...v); else land.lineTo(...v); was = lo; }); if (!cut) land.closePath(); } memo.set(key, { ...f, land }); } return memo.get(key); } }; };
  const full = R - L, cw = cols ? (full - gap * (cols - 1)) / cols : 0, lh = lines ? (low - gap * lines) / lines : 0;
  return { mapa: { list, lost, panels: list.length ? [panel(main, 0, 0, full, H0 - low, true), ...rest.map((g, i) => { const row = Math.floor(i / 3), inRow = Math.min(3, rest.length - row * 3), w2 = (full - gap * (inRow - 1)) / inRow; return panel(g, (i % 3) * (w2 + gap), H0 - low + gap + row * (lh + gap), w2, lh, false); })] : [] }, formas: shapes(list) };
}

/** Dibuja una lámina. s: { id, w, palette, tint, title, persona, imgs, pos, flags, index }. */
export function draw(cv, s0) {
  const x = cv.getContext('2d'), t = s0.t ?? null, flow = s0.flow || 0, pal = PALETTES[s0.palette] || PALETTES.noche, bg = pal.bg[BACKDROP[s0.id]], { w } = s0;
  const s = { ...s0, pal, bg, title: s0.title || titleOf(s0.id, w), pos: s0.pos || [], imgs: s0.imgs || [], flags: s0.flags || {}, faces: s0.faces || {}, flow, t };
  s.k = (i, len = 0.2) => { if (t === null) return 1; const u = Math.min(1, Math.max(0, (t - 0.05 - i * 0.045) / len)); return 1 - (1 - u) ** 3; };
  x.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = bg; x.fillRect(0, 0, W, H);
  s.head = () => { const f = s.faces.me ? 68 : 0; if (f) face(x, s.faces.me, w.person.name, L + 27, TOP + 14, 27, pal, 3); const n = f + line(x, w.person.name, L + f, TOP + 26, { f: F.black, px: 34, color: pal.a, max: 440 }); line(x, `app.packrafting.cat · ${w.all ? `${w.ever.since}–${w.ever.years.at(-1).y}` : w.year}`, R, TOP + 26, { px: 30, color: pal.ink, align: 'right', max: R - L - n - 30 }); };
  s.heading = () => { s.head(); return block(x, s.title, L, 348, { f: F.black, px: 88, color: pal.ink, lines: 2, lead: 1.06, min: 48 }) + 34; };
  if (s.id !== 'portada') river(x, w.months, -40, 230, [pal.b, pal.a], s.index * 0.9 + flow);
  river(x, w.months, 1690, 260, [pal.b, pal.a], s.index * 1.3 + 2 + flow);
  DRAW[s.id](x, s);
}
export const flagUrl = (name) => (FLAGS[name] ? `/img/banderas/${FLAGS[name]}.png` : '');
