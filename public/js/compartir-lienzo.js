// Láminas de una salida (/compartir/): portada, fotos, datos con el trazado y cierre. En 9:16 (historia y reel) o 4:5 (post).
import { day, title, where } from './compartir-modelo.js';
import { LOCALE, T } from './idioma.js';

const W = 1080, L = 72, R = W - 72, INK = '#ffffff', A = '#ffc43d', B = '#4fd0c6', BG = '#0b2230';
const F = { black: ['850', 'RG Archivo'], text: ['600', 'RG Archivo Text'] };
const font = (x, [w, f], px) => { x.font = `${w} ${px}px "${f}", system-ui, sans-serif`; };
const ease = (u) => 1 - (1 - Math.min(1, Math.max(0, u))) ** 3, num = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString(LOCALE);
function lines(x, s, f, px, max, most, min = 30) { for (;;) { font(x, f, px); const out = []; let l = ''; for (const w of String(s).split(/\s+/)) { const n = l ? `${l} ${w}` : w; if (l && x.measureText(n).width > max) { out.push(l); l = w; } else l = n; } out.push(l); if ((out.length <= most && out.every((q) => x.measureText(q).width <= max)) || px <= min) return { out: out.slice(0, most), px }; px -= 2; } }
/** Texto apoyado en su última línea: `y` es la base de abajo. Devuelve dónde empieza. */
function up(x, s, f, px, y, color, { max = R - L, most = 2, lead = 1.04 } = {}) { const q = lines(x, s, f, px, max, most); x.fillStyle = color; q.out.forEach((l, i) => x.fillText(l, L, y - (q.out.length - 1 - i) * q.px * lead)); return y - (q.out.length - 1) * q.px * lead - q.px; }
function cover(x, img, H, zoom = 1, dx = 0, whole = false) {
  x.fillStyle = BG; x.fillRect(0, 0, W, H);
  if (!img) { x.strokeStyle = B; x.globalAlpha = 0.4; x.lineWidth = 14; for (let k = 1; k < 9; k++) { x.beginPath(); for (let i = 0; i <= W; i += 12) x.lineTo(i, H * k / 9 + Math.sin(i / 100 + k * 1.3) * 34); x.stroke(); } x.globalAlpha = 1; return; }
  const wide = whole && img.naturalWidth / img.naturalHeight > (W / H) * 1.6; // una foto muy apaisada recortada a lo alto pierde lo que cuenta: va entera, con ella misma de fondo
  const fill = Math.max(W / img.naturalWidth, H / img.naturalHeight), z = fill * zoom; x.imageSmoothingQuality = 'high';
  x.drawImage(img, (W - img.naturalWidth * z) / 2 + dx, (H - img.naturalHeight * z) / 2, img.naturalWidth * z, img.naturalHeight * z);
  if (wide) { x.fillStyle = '#0b2230b8'; x.fillRect(0, 0, W, H); const k = W / img.naturalWidth * (1 + (zoom - 1) / 2), h = img.naturalHeight * k; x.drawImage(img, (W - img.naturalWidth * k) / 2, (H - h) / 2, img.naturalWidth * k, h); }
}
const shade = (x, y0, y1, a0, a1) => { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, `${BG}${a0}`); g.addColorStop(1, `${BG}${a1}`); x.fillStyle = g; x.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); };
function face(x, img, name, cx, cy, r) { x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = '#17607a'; x.fill(); x.lineWidth = 5; x.strokeStyle = '#fff'; x.stroke(); x.clip(); if (img) { const z = Math.max(2 * r / img.naturalWidth, 2 * r / img.naturalHeight); x.drawImage(img, cx - img.naturalWidth * z / 2, cy - img.naturalHeight * z / 2, img.naturalWidth * z, img.naturalHeight * z); } else { font(x, F.black, r); x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(name.trim()[0].toUpperCase(), cx, cy + r * 0.36); x.textAlign = 'left'; } x.restore(); }

/** s: { id, o, H, img, faces, track, n, t, story }. o: la salida. t: de 0 a 1 en el vídeo, null en las imágenes. */
export function paint(cv, s) {
  const x = cv.getContext('2d'), { o, H } = s, t = s.t ?? null, k = (a, len = 0.3) => (t === null ? 1 : ease((t - a) / len)), tall = H > 1500, top = tall ? 262 : 84, low = tall ? H - 330 : H - 84;
  x.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); x.globalAlpha = 1; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  const slow = t === null ? 1 : 1.02 + t * 0.07, brand = (y = top) => { font(x, F.text, 32); x.fillStyle = INK; x.fillText('app.packrafting.cat', L, y); };
  const fade = (a, fn) => { const q = k(a); if (q <= 0) return; x.save(); x.globalAlpha = q; x.translate(0, (1 - q) * 40); fn(); x.restore(); };
  const meta = [o.km ? [num(o.km), 'km'] : null, o.grade ? [o.grade, T('grado')] : null, o.crew.length + o.others > 1 ? [String(o.crew.length + o.others), T('en el agua')] : null].filter(Boolean);
  if (s.id === 'portada') {
    cover(x, s.img, H, slow); shade(x, 0, 420, 'b0', '00'); shade(x, low - 760, low - 130, '00', 'e8'); x.fillStyle = `${BG}e8`; x.fillRect(0, low - 131, W, H - low + 131); brand();
    fade(0.02, () => { let y = low; const row = meta; let cx = L; row.forEach(([v, u]) => { font(x, F.black, 76); x.fillStyle = A; x.fillText(v, cx, y); cx += x.measureText(v).width + 12; font(x, F.text, 34); x.fillStyle = INK; x.fillText(u, cx, y); cx += x.measureText(u).width + 44; });
      y = up(x, `${where(o)} · ${day(o.d, { month: 'short' })}`, F.text, 40, y - (row.length ? 116 : 0), INK, { most: 1 }); up(x, s.title || title(o), F.black, 156, y - 22, INK, { most: 3, lead: 0.98 }); });
  } else if (s.id === 'foto') {
    cover(x, s.img, H, slow, t === null ? 0 : (s.n % 2 ? 1 : -1) * t * 22, true); shade(x, 0, 380, '99', '00'); brand();
  } else if (s.id === 'datos') {
    x.fillStyle = BG; x.fillRect(0, 0, W, H); brand(); const tr = s.track; let y = top + 70;
    const many = Math.min(5, o.crew.length), box = low - y - 330 - (many ? 170 : 0);
    if (tr?.length > 4) {
      const c = Math.cos(tr[0][0] * Math.PI / 180), q = tr.map(([a, b]) => [b * c, -a]), xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 || 1e-6, h = Math.max(...ys) - y0 || 1e-6, z = Math.min((R - L - 40) / w, (box - 40) / h), ox = (W - w * z) / 2, oy = y + (box - h * z) / 2, P = q.map(([a, b]) => [ox + (a - x0) * z, oy + (b - y0) * z]), n = Math.max(2, Math.ceil(P.length * k(0.05, 0.7)));
      x.lineCap = x.lineJoin = 'round'; for (const [col, lw] of [[`${B}44`, 40], [A, 13]]) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); P.slice(0, n).forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); }
      x.fillStyle = INK; for (const p of [P[0], ...(n >= P.length ? [P.at(-1)] : [])]) { x.beginPath(); x.arc(p[0], p[1], 17, 0, 7); x.fill(); }
    } else { x.save(); x.beginPath(); x.roundRect(L, y, R - L, box, 30); x.clip(); x.translate(0, y - (H - box) / 2); cover(x, s.img, H, slow); x.restore(); }
    y += box + 40; if (many) { o.crew.slice(0, many).forEach((n, i) => fade(0.2 + i * 0.05, () => face(x, s.faces?.[i], n, L + 58 + i * 104, y + 60, 56))); font(x, F.text, 36); x.fillStyle = INK; const names = o.crew.map((n) => n.split(' ')[0]), rest = o.crew.length + o.others - many; const q = lines(x, rest > 0 ? T('{a} y {n} más', { a: names.slice(0, many).join(', '), n: rest }) : names.slice(0, many).join(', '), F.text, 36, R - L - many * 104 - 40, 3); q.out.forEach((l, i) => x.fillText(l, L + many * 104 + 36, y + 72 - (q.out.length - 1) * q.px * 0.6 + i * q.px * 1.2)); y += 170; }
    // Las cifras, a un mismo cuerpo y separadas por igual, sea «II» o «III-IV».
    let px = 124, ws; do { px -= 4; font(x, F.black, px); ws = meta.map(([v]) => x.measureText(v).width); font(x, F.text, 36); ws = ws.map((w, i) => Math.max(w, x.measureText(meta[i][1]).width)); } while (px > 50 && ws.reduce((a, b) => a + b, 0) + 60 * (meta.length - 1) > R - L);
    const gap = Math.min(130, (R - L - ws.reduce((a, b) => a + b, 0)) / Math.max(1, meta.length - 1)); let cx = L; meta.forEach(([v, u], i) => { const at = cx; cx += ws[i] + gap; fade(0.3 + i * 0.08, () => { x.fillStyle = A; font(x, F.black, px); x.fillText(v, at, y + 110); font(x, F.text, 36); x.fillStyle = INK; x.fillText(u, at, y + 162); }); });
    if (o.sections.length === 1 && o.sections[0].s) { x.globalAlpha = 0.85; const q = lines(x, o.sections[0].s, F.text, 40, R - L, 1, 24); x.fillStyle = INK; x.fillText(q.out[0], L, y + 240); x.globalAlpha = 1; }
  } else { // cierre
    cover(x, s.img, H, slow); x.fillStyle = `${BG}d0`; x.fillRect(0, 0, W, H);
    fade(0.05, () => { let y = up(x, 'app.packrafting.cat', F.black, 92, low - 60, A, { most: 1 }); y = up(x, T('Accesos, caudal en directo y track, en'), F.text, 44, y - 26, INK, { most: 1 }); up(x, T('¿Lo bajas tú?'), F.black, 170, y - 50, INK, { most: 2 }); });
  }
}
