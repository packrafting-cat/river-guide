// Fotos favoritas: niveles, qué se esconde, qué se apila y a quién se propone. Sin DOM: lo prueba scripts/favoritas.test.mjs.
import { SEGUIDAS, misma, uso } from '../calendario/explorar/explorar-modelo.js';
import { BORROSA, avisos, medir } from '../calendario/calidad.js';

/** nivel → [signo, nombre, tecla]. -1 es «descartada» y 0, sin marcar. */
export const NIVELES = { 1: ['♥', 'Favorita', 'F'], 2: ['★', 'Top', 'T'], 3: ['★★', 'Imprescindible', 'I'] };
export const VER = { '': 'Todas', nuevas: 'Sin marcar', propuestas: 'Propuestas para ti', 1: '♥ Favoritas o mejores', 2: '★ Top o mejores', 3: '★★ Imprescindibles', packrafters: 'Calendario Packrafters', paisajes: 'Calendario Paisajes', '-1': 'Descartadas', 'defecto:borrosa': 'Marcadas borrosas', 'defecto:otro': 'Con otro defecto', ocultas: 'No se ven en la app', 'album:Carnage': 'Álbum Carnage' };
/** Lo que falla en una foto → [nombre, tecla]. Marcarlo la descarta, si no tiene nivel. */
export const DEFECTOS = { borrosa: ['Borrosa', 'B'], otro: ['Otro defecto', 'O'] };
/** Álbumes propios de la guía → tecla. Carnage: vuelcos, nados y trompazos. */
export const ALBUMES = { Carnage: 'C' };
/** Marcas de packraft que se ofrecen. La primera tiene botón propio y la tecla M. */
export const BARCOS = ['Mekong', 'Alpacka', 'Aoraki', 'Kokopelli', 'Rowild', 'Itiwit', 'MRS', 'Anfibio'];
/** Las vistas por marca: Mekong siempre; las demás, si hay alguna foto. → [[clave, nombre]] */
export const verBarcos = (marcas) => [...new Set([BARCOS[0], ...marcas.flatMap((r) => r.barcos).sort((a, b) => a.localeCompare(b, 'es'))])].map((b) => [`barco:${b}`, `Packraft ${b}`]);
/** «Todas», «Sin marcar» y «Propuestas» salen de los álbumes; las demás, de lo ya elegido. */
export const deAlbumes = (ver) => ['', 'nuevas', 'propuestas'].includes(ver);
export const FORMAS = { mosaico: 'Mosaico', cuadros: 'Cuadrícula', tiras: 'Una tira por día' };
/** Altos de miniatura, en px. */
export const ALTOS = [72, 112, 168, 240, 340];
/** La leyenda: [apartado, [[tecla, qué hace]]]. */
export const TECLAS = [
  ['En todas partes', [['F', '♥ Favorita'], ['T', '★ Top'], ['I', '★★ Imprescindible'], ['X', 'Descartar y pasar a la siguiente'], ['P', 'Calendario Packrafters'], ['S', 'Calendario Paisajes'], ['M', 'Sale un Mekong'], ['B', 'Está borrosa, y descartar'], ['O', 'Tiene otro defecto, y descartar'], ['C', 'Álbum Carnage'], ['H', 'No mostrar en la app'], ['Z', 'Deshacer'], ['J K', 'Día siguiente, día anterior'], ['N', 'Siguiente sin marcar'], ['E', 'Día revisado: plegarlo y seguir'], ['?', 'Esta leyenda']]],
  ['En las miniaturas', [['← → ↑ ↓', 'Moverse'], ['Intro', 'Ver en grande'], ['− +', 'Tamaño'], ['V', 'Cambiar de vista']]],
  ['En grande', [['← →', 'Foto anterior, siguiente'], ['↑ ↓', 'Entre las parecidas'], ['L', 'Lupa: ver si está nítida'], ['V', 'Tira de fotos'], ['Q', 'Buscar quién sale'], ['1 a 9', 'Poner o quitar a esa persona; el 0, a la décima'], ['R', 'Los mismos de antes'], ['Esc', 'Volver a las miniaturas']]],
];
/** La celda de arriba (-1) o de abajo (1) más cercana en horizontal. cajas: [{ x, y }], centros en orden de lectura. → índice o -1 */
export function vecina(cajas, i, hacia) {
  const yo = cajas[i], l = cajas.map((c, k) => ({ ...c, k })).filter((c) => (c.y - yo.y) * hacia > 4); if (!l.length) return -1;
  const y = l.reduce((m, c) => ((c.y - m) * hacia < 0 ? c.y : m), l[0].y);
  return l.filter((c) => Math.abs(c.y - y) <= 4).reduce((a, c) => (Math.abs(c.x - yo.x) < Math.abs(a.x - yo.x) ? c : a)).k;
}
const LEJOS = 11, RATO = 120;

/** Huella de lo que se ve: 64 bits con si cada trozo es más claro que el de al lado. Dos fotos parecidas cambian pocos. → 16 cifras hexadecimales */
export function huella(px, w, h) {
  const g = Array.from({ length: 72 }, (_, k) => {
    const c = k % 9, f = Math.floor(k / 9), x1 = Math.max(Math.floor((c + 1) * w / 9), 1), y1 = Math.max(Math.floor((f + 1) * h / 8), 1); let s = 0, n = 0;
    for (let y = Math.floor(f * h / 8); y < y1; y += 2) for (let x = Math.floor(c * w / 9); x < x1; x += 2) { const i = (y * w + x) * 4; s += px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114; n++; }
    return s / Math.max(n, 1);
  });
  let out = '';
  for (let f = 0; f < 8; f++) for (const de of [0, 4]) { let v = 0; for (let c = 0; c < 4; c++) v = v * 2 + (g[f * 9 + de + c] > g[f * 9 + de + c + 1]); out += v.toString(16); }
  return out;
}
export function distancia(a, b) { let n = 0; for (let i = 0; i < 16; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n; }
/**
 * medir(), también para las muy desenfocadas: sin detalle, medir() no las juzga, porque podrían ser cielo o agua lisa.
 * Se miran entonces cuatro veces más pequeñas: si así hay detalle por toda la foto y sigue sin ser nítido, están borrosas.
 */
export function medirBien(px, w, h) {
  const m = medir(px, w, h); if (m.borrosa != null) return m;
  const a = Math.floor(w / 4), b = Math.floor(h / 4), q = new Uint8ClampedArray(a * b * 4);
  for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += px[((y * 4 + j) * w + x * 4 + i) * 4 + c]; q[(y * a + x) * 4 + c] = s / 16; }
  const n = medir(q, a, b).borrosa; return { ...m, borrosa: n != null && n > BORROSA ? n : null };
}
/** Lo que se guarda de cada foto: { b: borrosa de 0 a 1 o null, a: 'borrosa' | 'oscura' | '', h: huella }. */
export const resumir = (m, h) => ({ b: m.borrosa == null ? null : Math.round(m.borrosa * 100) / 100, a: avisos(m)[0] || '', h });

/** Pilas de fotos parecidas, en orden de hora: ráfagas, y seguidas en menos de dos minutos que se ven casi igual. medida(f) → resumir() o undefined. */
export function apilar(fotos, medida = () => undefined) {
  const out = [], sueltas = fotos.filter((f) => f.t == null);
  for (const f of fotos.filter((x) => x.t != null).sort((a, b) => a.t - b.t)) {
    const g = out.at(-1), u = g?.at(-1), s = u ? (f.t - u.t) / 1000 : Infinity, a = medida(f)?.h, b = u && medida(u)?.h, forma = u && f.w > f.h === u.w > u.h;
    const parecida = a && b ? distancia(a, b) <= LEJOS : s <= SEGUIDAS && f.w === u?.w && f.h === u?.h; // sin huella, solo las ráfagas
    if (forma && s <= RATO && parecida) g.push(f); else out.push([f]);
  }
  return [...out, ...sueltas.map((f) => [f])];
}
/** La que se enseña de una pila: la de más nivel; si no hay ninguna marcada, la más nítida. */
export function mejor(pila, medida, nivel) {
  const b = (f) => medida(f)?.b ?? 0.45;
  return [...pila].sort((x, y) => nivel(y) - nivel(x) || b(x) - b(y))[0];
}
/** Por qué se esconde: 'borrosa', 'oscura', 'captura', 'pequeña', 'muy alargada' o ''. */
export function pega(f, medida, { borrosas = true, imprenta = true } = {}) {
  if (imprenta) { const u = uso(f); if (!u.forma) return u.motivo; }
  return borrosas ? medida(f)?.a || '' : '';
}
/** Cuántas hay de cada, en palabras: «3 borrosas · 1 captura». */
export function contar(pegas) {
  const t = { borrosa: ['borrosa', 'borrosas'], oscura: ['oscura', 'oscuras'], captura: ['captura', 'capturas'], pequeña: ['pequeña', 'pequeñas'], 'muy alargada': ['muy alargada', 'muy alargadas'] };
  return Object.keys(t).map((k) => [pegas.filter((p) => p === k).length, t[k]]).filter(([n]) => n).map(([n, l]) => `${n} ${l[n > 1 ? 1 : 0]}`).join(' · ');
}

const llave = (f) => (f.t == null ? '' : `${f.t}|${f.w}|${f.h}`);
/** Lo elegido, por foto. La misma foto en otro álbum tiene otra dirección: también se reconoce por hora y medidas. */
export function crearMarcas({ fotos = [], cals = [] } = {}) {
  const porSrc = new Map(), porHora = new Map(), todas = new Set();
  const de = (f) => porSrc.get(f.src) || (llave(f) && porHora.get(llave(f))) || null;
  const meter = (f) => { let r = de(f); if (!r) { r = { src: f.src, w: f.w, h: f.h, t: f.t ?? null, album: f.album || '', donde: f.donde || '', nivel: 0, quien: [], barcos: [], defecto: '', oculta: false, listas: [], cal: '', fija: false }; todas.add(r); if (llave(r)) porHora.set(llave(r), r); } porSrc.set(f.src, r); return r; };
  for (const f of fotos) Object.assign(meter(f), { src: f.src, nivel: f.nivel, quien: f.quien || [], barcos: f.barcos || [], defecto: f.defecto || '', oculta: !!f.oculta, listas: f.listas || [] });
  for (const c of cals) Object.assign(meter(c), { cal: c.tipo, fija: c.estado === 'si' || !!c.socio });
  return { de, meter, nivel: (f) => de(f)?.nivel || 0, lista: () => [...todas] };
}
/** Un día revisado sale plegado, salvo que se abra; solo donde se repasan los álbumes, no en las propuestas ni en lo ya elegido. */
export const plegado = (x, revisados, ver) => ['', 'nuevas'].includes(ver) && !!x.d && revisados.has(x.d) && !x.abierto;
/** Si una marca entra en lo que se quiere ver. */
export function entra(r, ver) {
  if (!r) return deAlbumes(ver);
  if (ver === '') return r.nivel !== -1;
  if (ver === 'propuestas') return !r.nivel;
  if (ver === 'nuevas') return !r.nivel && !r.cal;
  if (ver.startsWith('album:')) return r.listas.includes(ver.slice(6));
  if (ver === 'ocultas') return r.oculta;
  if (ver.startsWith('defecto:')) return r.defecto === ver.slice(8);
  if (ver.startsWith('barco:')) return r.barcos.includes(ver.slice(6));
  if (ver === '-1') return r.nivel === -1;
  return ver in NIVELES ? r.nivel >= Number(ver) : r.cal === ver;
}
/** A quién se ofrece de un toque: quien iba ese día y, detrás, los que ya están puestos y no iban. */
export const ofrecer = (iban, puestos = []) => [...new Set([...iban, ...puestos])];
export { misma };
