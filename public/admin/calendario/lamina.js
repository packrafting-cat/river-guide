// Lámina A3 vertical en milímetros → lista de elementos. La dibujan svg.js (pantalla), pdf.js (imprenta) y lienzo.js (JPG).
import { DIAS, MESES, discontinua } from './modelo.js';
export const A3 = { w: 297, h: 420, sangrado: 3 };
const C = { tinta: '#111111', gris: '#6b7280', linea: '#4b5563', rojo: '#d62828', autonomico: '#a13d3d', propio: '#0e7c86', mio: '#9a3412', barra: '#d5eef0', textoBarra: '#0b4a52' };

/** Letra de eventos y festivos, en mm: 4,4 mm son 12,5 pt; 2,75 mm, 7,8 pt. */
const LETRAS = [4.4, 4.1, 3.8, 3.5, 3.2, 2.95, 2.75];

/** Reduce la letra hasta que quepa y, si no llega, corta con puntos suspensivos. */
function cabe(medir, str, ancho, max, min, negrita) {
  let s = max;
  while (s > min && medir(str, s, negrita) > ancho) s -= 0.05;
  if (medir(str, s, negrita) <= ancho) return { str, s };
  let t = str;
  while (t.length > 3 && medir(t + '…', s, negrita) > ancho) t = t.slice(0, -1).trimEnd();
  return { str: t + '…', s };
}
export function lineas(medir, str, ancho, s) {
  const out = [];
  for (const p of str.split(/ +/)) {
    const j = out.length ? out[out.length - 1] + ' ' + p : p;
    if (out.length && medir(j, s) <= ancho) out[out.length - 1] = j; else out.push(p);
  }
  return out;
}
/** 1, 2 o 3 fotos en el hueco, como en las láminas de siempre. Devuelve los huecos. */
export function huecos(n, tipo, x, y, w, h, g = 1.4) {
  const m = (w - g) / 2, k = (h - g) / 2;
  if (n === 1) return [[x, y, w, h]];
  if (n === 2) return tipo === 'filas' ? [[x, y, w, k], [x, y + k + g, w, k]] : [[x, y, m, h], [x + m + g, y, m, h]];
  return [[x, y, w, k], [x, y + k + g, m, k], [x + m + g, y + k + g, m, k]];
}
function foto(L, fotos, tipo, ...caja) {
  huecos(fotos.length, tipo, ...caja).forEach(([x, y, w, h], i) => {
    const f = fotos[i];
    L.push(f?.src ? { t: 'img', x, y, w, h, i, src: f.src, fx: f.fx ?? 0.5, fy: f.fy ?? 0.5, fz: f.fz ?? 1 } : { t: 'rect', x, y, w, h, i, fill: '#dfe6ea' });
  });
}
/** Dónde queda la imagen entera, en mm, para que llene su hueco. k: mm por píxel. */
export function encaje(e, ancho, alto) {
  const k = Math.max(e.w / ancho, e.h / alto) * (e.fz ?? 1), w = ancho * k, h = alto * k;
  return { k, w, h, x: e.x - (w - e.w) * (e.fx ?? 0.5), y: e.y - (h - e.h) * (e.fy ?? 0.5) };
}
export function portada({ fotos, tipo = 'columnas', pie, titulo }, medir) {
  const L = [{ t: 'rect', x: -3, y: -3, w: A3.w + 6, h: A3.h + 6, fill: '#ffffff' }];
  foto(L, fotos, tipo, 11, 17, 275, 343.75);
  L.push({ t: 'texto', x: A3.w / 2, y: 368.5, s: 4.2, str: cabe(medir, pie, 262, 4.2, 3).str, fill: C.tinta, ancla: 'medio' });
  const f = cabe(medir, titulo, 272, 14, 8, true);
  L.push({ t: 'texto', x: A3.w / 2, y: 393, s: f.s, str: f.str, fill: C.tinta, negrita: true, ancla: 'medio' });
  return L;
}
const corto = (x) => {
  const e = { ...x, start: x._s || x.start, end: x._e || x.end };
  const d = (s) => Number(s.slice(8)), m = (s) => MESES[Number(s.slice(5, 7)) - 1].slice(0, 3).toLowerCase();
  const f = e.end && e.end !== e.start ? (e.start.slice(0, 7) === e.end.slice(0, 7) ? `${d(e.start)}–${d(e.end)} ${m(e.end)}` : `${d(e.start)} ${m(e.start)} – ${d(e.end)} ${m(e.end)}`) : `${d(e.start)} ${m(e.start)}`;
  return `${e.name} (${f.trim()})`;
};
export function laminaMes(M, { fotos, tipo = 'columnas', pie, sello }, medir) {
  const L = [{ t: 'rect', x: -3, y: -3, w: A3.w + 6, h: A3.h + 6, fill: '#ffffff' }];
  // La foto llega al borde: incluye el sangrado por arriba y por los lados.
  foto(L, fotos, tipo, -3, -3, A3.w + 6, 213);
  const X = 12, W = A3.w - 24, cw = W / 7, Y = 258, HH = 148.5, rh = HH / M.semanas.length, seis = M.semanas.length > 5;
  lineas(medir, pie, 262, 3.9).slice(0, 2).forEach((str, i) => L.push({ t: 'texto', x: A3.w / 2, y: 217 + i * 5.2, s: 3.9, str, fill: C.tinta, ancla: 'medio' }));
  L.push({ t: 'texto', x: X, y: 242, s: 10.5, str: M.nombre, fill: C.tinta, negrita: true });
  if (sello) L.push({ t: 'img', x: A3.w / 2 - 62, y: Y + HH / 2 - 62, w: 124, h: 124, src: sello, opacidad: 0.09 });
  DIAS.forEach((d, i) => L.push({ t: 'texto', x: X + (i + 0.5) * cw, y: Y - 2.2, s: 4.3, str: d, fill: C.tinta, ancla: 'medio' }));
  for (let r = 0; r <= M.semanas.length; r++) L.push({ t: 'linea', x1: X, y1: Y + r * rh, x2: X + W, y2: Y + r * rh, stroke: C.linea, g: 0.25 });
  for (let c = 0; c <= 7; c++) L.push({ t: 'linea', x1: X + c * cw, y1: Y, x2: X + c * cw, y2: Y + HH, stroke: C.linea, g: 0.25 });
  const fuera = []; // no han cabido: van al pie
  M.semanas.forEach((S, r) => {
    const y = Y + r * rh;
    L.push({ t: 'texto', x: X + 1, y: y + 3.2, s: 2.8, str: String(S.n), fill: C.gris });
    const nums = seis ? 6.4 : 7.6, techo = y + rh - 2 - nums * 0.76 - 0.5; // encima del número del día
    // Se prueba de la letra más grande a la más pequeña: la primera con la que cabe todo entero.
    // Los días unidos por alguna barra comparten letra; un lunes apretado no encoge el fin de semana.
    const grupos = [];
    for (let i = 0; i < 7; i++) { const g = grupos.at(-1); if (g && S.barras.some((b) => b.a < i && b.b >= i)) g.push(i); else grupos.push([i]); }
    const probar = (z, ultima, G, sin = []) => {
      const zf = Math.min(z, 3.8), pf = zf * 1.16;
      const fest = S.dias.map((d, i) => (d.dentro && G.includes(i) ? d.festivos : []).flatMap((f) =>
        lineas(medir, f.nombre + (f.donde ? ` (${f.donde})` : ''), cw - (i === 0 ? 7 : 2.4), zf).map((str) => ({ str, f }))));
      const paso = z * 1.27, y0 = y + 1.1;
      const caben = Math.max(0, Math.floor((techo - y0) / paso)), usadas = Array.from({ length: caben }, () => Array(7));
      // Cada festivo ocupa solo su casilla; el lunes se guarda el sitio del número de semana.
      const libre = () => usadas.forEach((u, f) => fest.forEach((x, i) => { u[i] = f * paso < (x.length ? x.length * pf : i === 0 ? 2.8 : 0) - 0.2; }));
      const hueco = (b, k) => { for (let f = 0; f + k <= caben; f++) if (usadas.slice(f, f + k).every((u) => u.slice(b.a, b.b + 1).every((x) => !x))) return f; return -1; };
      const datos = S.barras.filter((b) => G.includes(b.a) && !sin.includes(b.e.id)).map((b) => {
        const e = b.e, est = discontinua(e), bw = (b.b - b.a + 1) * cw - (b.viene ? 0 : 0.9) - (b.sigue ? 0 : 0.9);
        const str = (est ? '≈\u00a0' : '') + e.name + (e.country && e.country !== 'ES' ? `\u00a0·\u00a0${e.country}` : ''), ls = lineas(medir, str, bw - 2, z);
        return { ...b, est, bw, str, ls, x: X + b.a * cw + (b.viene ? 0 : 0.9), entra: ls.every((t) => medir(t, z) <= bw - 2) };
      });
      const colocar = (max) => {
        libre(); const out = [];
        for (const d of datos) for (let k = Math.min(d.ls.length, max); k >= 1; k--) {
          const f = hueco(d, k); if (f < 0) continue;
          for (let i = f; i < f + k; i++) usadas[i].fill(true, d.a, d.b + 1);
          out.push({ ...d, f, k }); break;
        }
        return out;
      };
      let puestas = []; for (const max of ultima ? [4, 3, 2, 1] : [4]) { const p = colocar(max); if (p.length > puestas.length) puestas = p; }
      const bien = puestas.length === datos.length && puestas.every((p) => p.entra && p.k === p.ls.length) && fest.every((x, i) => y + 1.1 + x.length * pf <= techo + 0.5 && x.every((t) => medir(t.str, zf) <= cw - (i === 0 ? 7 : 2.4)));
      return { z, zf, pf, paso, y0, fest, datos, puestas, bien };
    };
    for (const G of grupos) {
    let P; for (const z of LETRAS) { P = probar(z, z === LETRAS.at(-1), G); if (P.bien) break; }
    // Si alguno no cabe ni en pequeño, va al pie y el resto vuelve a crecer.
    const sobran = P.datos.filter((d) => !P.puestas.some((p) => p.e.id === d.e.id)).map((d) => d.e);
    if (sobran.length) for (const z of LETRAS) { P = probar(z, z === LETRAS.at(-1), G, sobran.map((e) => e.id)); if (P.bien) break; }
    if (P.datos.length) (L.letras ||= []).push(P.z);
    S.dias.forEach((d, i) => {
      if (!d.dentro || !G.includes(i)) return;
      L.push({ t: 'texto', x: X + (i + 1) * cw - 1.8, y: y + rh - 2, s: nums, str: String(d.n), fill: d.festivos.some((f) => !f.donde) || i === 6 ? C.rojo : C.tinta, ancla: 'fin' });
      P.fest[i].forEach(({ str, f }, k) => L.push({ t: 'texto', x: X + i * cw + (i === 0 ? 5.8 : 1.2), y: y + 0.6 + P.zf * 0.95 + k * P.pf, s: P.zf, str, fill: f.donde ? C.autonomico : C.rojo }));
    });
    sobran.forEach((x) => { if (!fuera.some((e) => e.id === x.id)) fuera.push(x); });
    for (const d of P.puestas) {
      const by = P.y0 + d.f * P.paso, bh = d.k * P.paso - 0.45, own = d.e.own && !d.est;
      L.push({ t: 'rect', x: d.x, y: by, w: d.bw, h: bh, fill: d.est ? '#ffffff' : d.e.mio ? C.mio : own ? C.propio : C.barra, ...(d.est ? { stroke: C.propio, g: 0.25, raya: 1 } : {}) });
      const una = d.k === 1 ? cabe(medir, d.str, d.bw - 2, P.z, 2.1) : null;
      let ls = una ? [una.str] : d.ls;
      if (ls.length > d.k) ls = [...ls.slice(0, d.k - 1), cabe(medir, ls.slice(d.k - 1).join(' '), d.bw - 2, P.z, P.z).str];
      const s = una?.s ?? P.z, dy = s * 1.2, ly = by + (bh - (ls.length - 1) * dy) / 2 + s * 0.36;
      ls.forEach((str, i) => L.push({ t: 'texto', x: d.x + 1, y: ly + i * dy, s, str, fill: own ? '#ffffff' : C.textoBarra }));
    }
    }
  });
  const hayEst = M.semanas.some((s) => s.barras.some((b) => discontinua(b.e)));
  const nota = [hayEst && '≈ Fecha estimada o por confirmar.', fuera.length && 'También: ' + fuera.map(corto).join(' · ') + '.', M.pie.length && 'Fechas por confirmar: ' + M.pie.map(corto).join(' · ') + '.', 'Cambios de última hora: kayak-whitewater-river-guide.packrafting.cat/calendario'].filter(Boolean).join('  ');
  lineas(medir, nota, W, 2.75).slice(0, 2).forEach((str, i) => L.push({ t: 'texto', x: X, y: 410.4 + i * 3.6, s: 2.75, str, fill: C.gris }));
  L.fuera = fuera;
  return L;
}
/** Resolución real de cada foto en su hueco, para avisar antes de imprimir. */
export const resolucion = (L, medidas) => L.filter((e) => e.t === 'img' && !e.opacidad).map((e) => {
  return { i: e.i, src: e.src, ppp: Math.round(25.4 / encaje(e, ...medidas[e.src]).k) };
});
