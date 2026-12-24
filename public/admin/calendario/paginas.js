// Qué se guarda de cada lámina y qué le falta para ir a imprenta. Sin DOM: lo usan la pantalla, la API y las pruebas.
export const TIPOS = { paisajes: 'Paisajes', packrafters: 'Packrafters' };
export const ANYOS = [2027];
/** Cómo se reparten las fotos: [cuántas, reparto, nombre]. */
export const FORMAS = { una: [1, 'columnas', 'Una foto'], columnas: [2, 'columnas', 'Dos al lado'], filas: [2, 'filas', 'Dos apiladas'], tres: [3, 'columnas', 'Tres'] };
export const PIE = 220, MAX_ZOOM = 4;
/** Puntos por pulgada: por debajo de JUSTA se avisa; por debajo de MINIMA no va a imprenta. */
export const JUSTA = 200, MINIMA = 150;
export const LH3 = /^https:\/\/lh3\.googleusercontent\.com\/(?:pw\/[\w-]{20,400}|d\/[\w-]{20,100})$/; // pw: Google Fotos · d: subida desde la guía
const ALBUM = /^https:\/\/(photos\.app\.goo\.gl\/\w{5,60}|photos\.google\.com\/share\/[\w-]{10,200}(\?key=[\w-]{5,200})?)$/;
export const esAlbum = (v) => ALBUM.test(String(v ?? '').trim());
export const vacia = () => ({ forma: 'una', fotos: [], pie: '', permiso: false });
const entre = (n, a, b) => (Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : null);

/** Lo que llega del formulario → { pagina } o { error }. */
export function leerPagina(x) {
  if (!x || typeof x !== 'object' || !Object.hasOwn(FORMAS, x.forma)) return { error: 'La lámina no es válida.' };
  const fotos = [];
  // Se guardan hasta tres aunque la forma enseñe menos: al volver a la forma anterior, la foto sigue ahí.
  for (const f of (Array.isArray(x.fotos) ? x.fotos : []).slice(0, 3)) {
    if (!f) { fotos.push(null); continue; }
    const w = entre(f.w, 1, 30000), h = entre(f.h, 1, 30000), fx = entre(f.fx, 0, 1), fy = entre(f.fy, 0, 1), fz = entre(f.fz, 1, MAX_ZOOM);
    if (typeof f.src !== 'string' || !LH3.test(f.src) || [w, h, fx, fy, fz].includes(null)) return { error: 'Una de las fotos no es válida.' };
    fotos.push({ src: f.src, w, h, fx, fy, fz, ...(esAlbum(f.album) ? { album: f.album } : {}) });
  }
  while (fotos.length && !fotos.at(-1)) fotos.pop();
  const pie = String(x.pie ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (pie.length > PIE) return { error: `El pie no puede pasar de ${PIE} letras.` };
  return { pagina: { forma: x.forma, fotos, pie, permiso: x.permiso === true } };
}
/** Las fotos que se ven, con null en los huecos vacíos. */
export const visibles = (p) => Array.from({ length: FORMAS[p.forma][0] }, (_, i) => p.fotos[i] || null);
/** Lo que impide mandarla a imprenta. ppp: resolución de cada foto en su hueco. */
export function faltas(p, ppp) {
  const f = visibles(p), out = [];
  if (f.some((x) => !x)) out.push(f.some(Boolean) ? 'falta una foto' : 'sin foto');
  if (!p.pie.trim()) out.push('sin pie');
  if (f.some(Boolean) && !p.permiso) out.push('permiso sin confirmar');
  if (ppp.some((n) => n < MINIMA)) out.push('foto con poca resolución');
  return out;
}
