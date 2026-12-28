// «Yo también estuve»: a quién se enseña primero y qué se pregunta en la entrevista. Sin DOM: lo prueba scripts/estuve.test.mjs.
export const KEY = 'rg-estuve'; // salidas a las que se ha sumado este navegador: { id: nombre }

/** Quién puede ser: fuera quien ya sale; primero quien ha dicho ser, y después quien más ha remado con esa gente. */
export function rank(people, posts, o, me = '') {
  const crew = new Set(o.who), near = new Map();
  for (const p of posts) { const n = p.who.filter((id) => crew.has(id)).length; if (n) for (const id of p.who) near.set(id, (near.get(id) || 0) + n); }
  const score = (p) => [p.id === me ? 1 : 0, near.get(p.id) || 0, p.descents || 0];
  return people.filter((p) => !crew.has(p.id)).map((p) => [p, score(p)]).sort(([a, x], [b, y]) => y[0] - x[0] || y[1] - x[1] || y[2] - x[2] || a.name.localeCompare(b.name, 'es')).map(([p]) => p);
}

const WHAT = '¿Qué cambiarías?', WHERE = '¿Dónde? (opcional)';
/** Preguntas de un toque y siempre una abierta; al final, las fotos. options: [valor, texto, lo que se pregunta después]. */
export const questions = (o) => [
  ...(o.sections.length > 1 ? [{ id: 'tramo', q: '¿De qué tramo nos hablas?', options: o.sections.map((s) => [s.id, `${s.r} · ${s.s}`]) }] : []),
  { id: 'nota', q: '¿Qué te pareció?', stars: [['stars', 'En general'], ['scenery', 'El paisaje'], ['ww', 'Las aguas bravas']], open: 'Con tus palabras (opcional)', max: 1000 },
  { id: 'agua', q: '¿Cómo bajaba el río?', options: [['low', 'Con poca agua'], ['ok', 'En su punto'], ['high', 'Con mucha agua']], open: '¿Cómo bajaba?' },
  { id: 'porteo', q: '¿Hubo que portear?', options: [['0', 'No'], ['1', 'Una vez'], ['2', 'Dos veces'], ['yes', 'Más de dos']], open: 'Cuéntanos los porteos' },
  { id: 'peligro', q: '¿Viste algún peligro?', options: [['', 'Ninguno'], ['Árbol cruzado', 'Un árbol cruzado', WHERE], ['Presa o azud', 'Una presa o un azud', WHERE], ['Sifón', 'Un sifón', WHERE]], open: '¿Qué viste y dónde?' },
  { id: 'ficha', q: '¿Está bien la ficha del tramo?', options: [['', 'Todo bien'], ['El embarque o el desembarque', 'Embarque o desembarque', WHAT], ['El grado', 'El grado', WHAT], ['El caudal recomendado', 'El caudal recomendado', WHAT]], open: WHAT, max: 1500 },
  { id: 'fotos', q: '¿Tienes fotos de ese día?', photos: true },
];

/**
 * Lo contestado, repartido: rate (la valoración de la ficha), tell (completa el descenso enviado), told (lo mismo, en texto) y fix (corrección de la ficha).
 * before: la valoración que ya tenía ese navegador; sin estrellas nuevas no se toca.
 */
export function answersOf(got, o, { before } = {}) {
  const day = o.d.split('-').reverse().join('/'), out = {}, notes = [], s = got.nota?.stars || {}, text = got.nota?.text || '';
  const feel = got.agua?.v;
  if (s.stars) out.rate = { stars: s.stars, ...(s.scenery ? { scenery: s.scenery } : {}), ...(s.ww ? { ww: s.ww } : {}), ...(feel ? { feel } : {}), text: text || before?.text || '' };
  else if (text) notes.push(text);
  if (got.agua?.own && got.agua.text) notes.push(`Agua: ${got.agua.text}`);
  if (got.porteo?.own && got.porteo.text) notes.push(`Porteos: ${got.porteo.text}`);
  const n = got.porteo?.v, tell = {
    ...(feel ? { feel } : {}), ...(n === '0' ? { portage: 'no' } : n ? { portage: 'yes', ...(n === 'yes' ? {} : { portages: Number(n) }) } : {}),
    ...(got.peligro && (got.peligro.v || got.peligro.text) ? { hazards: [got.peligro.v, got.peligro.text].filter(Boolean).join('. ') } : {}), ...(notes.length ? { notes: notes.join('\n') } : {}),
  };
  if (Object.keys(tell).length) {
    out.tell = tell;
    out.told = [`Salida del ${day}, contado en el Remanso.`, feel && `Agua: ${{ low: 'poca', ok: 'en su punto', high: 'mucha' }[feel]}.`, tell.portage && `Porteos: ${tell.portage === 'no' ? 'no hubo' : tell.portages || 'más de dos'}.`, tell.hazards && `Peligro: ${tell.hazards}.`, tell.notes].filter(Boolean).join('\n');
  }
  const f = got.ficha; if (f && (f.v || f.text)) out.fix = [`Salida del ${day}, contado en el Remanso.`, f.v && `No cuadra: ${f.v.toLowerCase()}.`, f.text].filter(Boolean).join('\n');
  return out;
}
