// Descensos sin compañeros apuntados (pestaña «Faltan compañeros»). Solo reglas, sin DOM: las prueba scripts/companeros-faltan.test.mjs.
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const DAY = 864e5, NEAR = 3; // días de margen para proponer a quien remó en descensos cercanos

/** «Solitario», «Solitario. Soporte en tierra de…»: así se apunta en la columna «Compañeros» de la hoja. */
export const isSolo = (text) => /^\s*(en\s+)?solitari[oa]?\b/.test(norm(text));
// «(confirmado)»: el tramo cita a alguien, pero ya se ha dicho que fue en solitario; así no vuelve a preguntarse.
const CONFIRMED = /\s*\(confirmado\)\s*$/i;
export const soloText = (text) => { const t = String(text || '').trim(); return !t ? 'Solitario' : isSolo(t) ? `${t.replace(CONFIRMED, '')} (confirmado)` : `Solitario. ${t}`; };

/** Compañeros citados en el nombre del tramo o en el texto libre («… amb Cathy», «Soporte en tierra de Vanesa»). */
export function mentioned(r, people) {
  const t = ` ${norm(`${r.s || ''} ${r.text || ''}`).replace(/[^a-z0-9]+/g, ' ')} `;
  return people.filter((c) => [c.name, ...(c.variants || [])].some((v) => { const k = norm(v).replace(/[^a-z0-9]+/g, ' ').trim(); return k.length > 2 && t.includes(` ${k} `); }));
}

/** Un descenso (no una visita) sin nadie apuntado y sin decir que fue en solitario. Si dice «Solitario» pero el tramo cita a alguien, también falta. */
export function isMissing(r, people = []) {
  if (r.v || !r.d || r.list || r.ids?.length || r.unknown?.length) return false;
  return !isSolo(r.text) || !CONFIRMED.test(r.text) && mentioned({ s: r.s }, people).length > 0;
}

/** A quién proponer: primero los citados; después, quien remó en los días de alrededor, del más cercano al más lejano. */
export function suggest(r, rows, people, namesOf, max = 8) {
  const out = mentioned(r, people).map((c) => c.name), at = Date.parse(r.d), near = new Map();
  for (const x of rows) {
    if (x.row === r.row || !x.d) continue;
    const gap = Math.abs(Date.parse(x.d) - at) / DAY;
    if (!(gap <= NEAR)) continue;
    for (const n of namesOf(x)) near.set(n, Math.min(near.get(n) ?? 99, gap));
  }
  for (const [n] of [...near].sort((a, b) => a[1] - b[1])) if (!out.includes(n)) out.push(n);
  return out.slice(0, max);
}
