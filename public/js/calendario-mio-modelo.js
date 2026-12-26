// El calendario personalizado de un socio: qué se guarda y cómo se junta con el común. Sin DOM.
import { faltas as faltasComunes, leerPagina } from '../admin/calendario/paginas.js';
import { esClave, texto } from './calendario-fotos-modelo.js';

export const MAX_FECHAS = 60, MAX_TEXTO = 40, MAX_TITULO = 48;
const dia = (s) => typeof s === 'string' && /^2027-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
/** tipo: la clave de la versión de la que parte. */
export const nuevo = (tipo) => ({ tipo, titulo: '', paginas: {}, fechas: [] });

/** Lo que llega del formulario → { mio } o { error }. paginas: solo las láminas que ha cambiado. */
export function leerMio(b) {
  if (!b || !esClave(b.tipo)) return { error: 'Elige de qué calendario partes.' };
  const paginas = {};
  for (const [m, p] of Object.entries(b.paginas && typeof b.paginas === 'object' ? b.paginas : {})) {
    if (!/^(\d|1[0-2])$/.test(m)) return { error: 'La lámina no es válida.' };
    const { pagina, error } = leerPagina(p);
    if (error) return { error };
    paginas[m] = pagina;
  }
  const fechas = [];
  for (const f of Array.isArray(b.fechas) ? b.fechas : []) {
    const t = texto(f?.texto, MAX_TEXTO), fin = f?.fin || f?.dia;
    if (!t) return { error: 'Falta el texto de una fecha.' };
    if (!dia(f?.dia) || !dia(fin) || fin < f.dia) return { error: `Revisa las fechas de «${t}»: tienen que ser de 2027.` };
    fechas.push({ dia: f.dia, ...(fin !== f.dia ? { fin } : {}), texto: t });
  }
  if (fechas.length > MAX_FECHAS) return { error: `Como mucho, ${MAX_FECHAS} fechas.` };
  return { mio: { tipo: b.tipo, titulo: texto(b.titulo, MAX_TITULO), paginas, fechas: fechas.sort((x, y) => x.dia.localeCompare(y.dia)) } };
}
/** Las fechas propias, como eventos de la lámina: tienen sitio antes que los demás y salen de otro color. */
export const comoEventos = (fechas) => fechas.map((f, i) => ({ id: `mio-${i}`, name: f.texto, country: 'ES', start: f.dia, end: f.fin || f.dia, status: 'confirmed', own: true, mio: true, featured: true, type: 'encuentro', discipline: 'packraft' }));
/** Para uno mismo no hace falta pie; sí que haya fotos y que se impriman bien. */
export const faltas = (p, ppp) => faltasComunes({ ...p, pie: 'x', permiso: true }, ppp);
