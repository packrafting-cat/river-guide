// ¿Hay ya una fila de la hoja para esta propuesta? Se mira en los datos de la última sincronización:
// las fichas de la guía (index.json) y las filas con algo por corregir (/api/hoja). Solo avisa, nunca bloquea.
import { findSections, riverKey } from './tramo-existente.js?v=5';

/** Mismo tramo por el nombre: igual, o uno empieza por el otro («T1 El Inefable» y «T1 El Inefable. Navalosa…»). */
function sameName(a, b) {
  const x = riverKey(a), y = riverKey(b);
  if (!x || !y) return x === y;
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `);
}

/** → { name, row } de la fila que parece la de la propuesta, o null. row solo se sabe si viene de /api/hoja. */
export function findInSheet(fields, index = [], rows = []) {
  const river = riverKey(fields.river);
  if (!river) return null;
  const hit = (s) => riverKey(s.r) === river && sameName(s.s, fields.section);
  const label = (s) => [s.r, s.s].filter(Boolean).join(' · ');
  const row = rows.find(hit);
  if (row) return { name: label(row), row: row.row || null };
  const pt = (a, b) => (a && b ? [+a, +b] : null);
  const s = index.find(hit) || findSections(index, { start: pt(fields.startLat, fields.startLon), end: pt(fields.endLat, fields.endLon) }).same[0];
  return s ? { name: label(s), row: null } : null;
}

/** Pregunta que se hace antes de marcar la propuesta. checked = se han podido leer los datos. */
export function markQuestion(found, checked = true) {
  const tail = '\n\nEste botón NO escribe en la hoja: solo cambia la etiqueta de la propuesta. ';
  if (!checked) return `No se ha podido comprobar si el tramo está en la hoja.${tail}¿Ya has añadido los datos y quieres marcarla?`;
  if (!found) return `⚠️ Este tramo no aparece en la hoja (según la última sincronización).${tail}Si la fila aún no está, cancela y usa «Instrucciones para Claude».\n\n¿Marcarla de todas formas?`;
  return `En la hoja hay un tramo que parece este: «${found.name}»${found.row ? ` (fila ${found.row})` : ''}.${tail}¿Ya están en esa fila los datos de la propuesta?`;
}
