// Propone el pie de una lámina con lo que ya se sabe de sus fotos: el descenso de ese día, el título del álbum y la candidata. Sin DOM: lo prueba scripts/calendario-pie.test.mjs.
import { MESES } from './modelo.js';
import { PIE } from './paginas.js';

const limpio = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().replace(/[.,;:\s]+$/, ''), unicos = (l) => [...new Set(l.filter(Boolean))];
/** «t» lleva la hora de allí: el día se lee en UTC. */
export const dia = (t) => (Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '');
const y = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`);
/** En España, la zona; fuera, el país. */
const zona = (r) => limpio(r.c === 'España' ? r.rg || r.c : r.c);

/**
 * Lo que se sabe de una foto. f: { t, album, titulo, autor, vista, donde, quien } · rows: descensos de calendar.json · nombres: Map id → nombre
 * → { dia, lugar, tramos, personas, salen, mas, autor, vista, titulo, de }. salen: los que alguien ha dicho que salen («Fotos favoritas»); el resto solo iba en el descenso. de: «dia» (hay descenso ese día), «album» (solo lo dice su álbum) o ''.
 */
export function pistas(f, rows, nombres = new Map()) {
  const d = dia(f.t), delAlbum = f.album ? rows.filter((r) => [r.f || []].flat().includes(f.album)) : [], hoy = d ? rows.filter((r) => r.d === d && !r.v) : [];
  // Ese día puede haber descensos de dos grupos en ríos distintos: manda el que lleva este álbum.
  const mios = hoy.filter((r) => delAlbum.includes(r)), rios = unicos(delAlbum.map((r) => r.r));
  const l = mios.length ? mios : hoy.length ? hoy : rios.length === 1 ? delAlbum : [], de = hoy.length ? 'dia' : l.length ? 'album' : '';
  const sitios = new Map(l.map((r) => [limpio(r.r), zona(r)])), zonas = unicos([...sitios.values()]);
  const ids = de === 'dia' ? unicos(l.flatMap((r) => r.p || [])) : [], iban = unicos(ids.map((i) => nombres.get(i))), salen = unicos(f.quien || []);
  return {
    dia: d, de, lugar: sitios.size ? `${y([...sitios.keys()])}${zonas.length === 1 ? `, ${zonas[0]}` : ''}` : limpio(f.donde),
    tramos: de === 'dia' ? unicos(l.map((r) => limpio(r.s))) : [], personas: unicos([...salen, ...iban]), salen, mas: ids.length - iban.length,
    autor: limpio(f.autor), vista: limpio(f.vista), titulo: limpio(f.titulo),
  };
}
/** Las piezas que se pueden poner o quitar → [{ k, t, si, x }]: si, puesta de entrada; x, aviso. */
export function piezas(p) {
  const l = [], [a, m] = p.dia.split('-');
  if (p.lugar) l.push({ k: 'lugar', t: p.lugar, si: true });
  if (p.titulo) l.push({ k: 'titulo', t: p.titulo, si: !p.lugar, x: 'álbum' });
  p.tramos.forEach((t, i) => l.push({ k: `tramo-${i}`, t, si: false, x: 'tramo' }));
  p.personas.forEach((t, i) => l.push({ k: `persona-${i}`, t, si: p.salen.includes(t) }));
  if (p.vista) l.push({ k: 'vista', t: p.vista, si: false, x: 'IA' });
  if (p.dia) l.push({ k: 'fecha', t: `${MESES[m - 1]} de ${a}`, si: true });
  if (p.autor) l.push({ k: 'autor', t: `Foto: ${p.autor}`, si: true });
  return l;
}
/** Las piezas puestas, en el orden de los calendarios de otros años: dónde, quién, cuándo y de quién es la foto. */
export function redactar(l, puestas) {
  const hay = l.filter((x) => puestas.has(x.k)), de = (k) => hay.filter((x) => x.k.startsWith(k)).map((x) => x.t);
  return [y(de('lugar')), ...de('titulo'), ...de('tramo'), y(de('persona')), ...de('vista'), ...de('fecha'), ...de('autor')].filter(Boolean).join('. ');
}
/** Varias fotos en la lámina: una frase si dicen lo mismo; si no, cada una con su lado. */
export function juntar(frases) {
  const l = frases.filter(Boolean), t = unicos(l).length < 2 ? l[0] || '' : l.length === 2 && frases.length === 2 ? `Izquierda: ${l[0]}. Derecha: ${l[1]}` : unicos(l).join('. ');
  return t.length <= PIE ? t : `${t.slice(0, t.lastIndexOf(' ', PIE - 1)).replace(/[.,;:\s]+$/, '')}…`;
}
