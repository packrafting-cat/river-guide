/**
 * Reto «Pon nivel a tu río»: tramos con caudal en directo pero sin rango, que son los que no se pueden pintar de color.
 * Escribe public/data/reto-niveles.json: { ids, left }. ids: todos los que han entrado en el reto; left: los que faltan.
 * Un tramo que deja la guía deja también el reto. Fechas en public/js/reto-datos.js.
 */
import path from 'node:path';
import { readFile } from 'node:fs/promises';

/** Los medidores orientativos no miden el tramo: con ellos un rango no sirve. */
export const needsRange = (s) => s.verified && (!s.kind || s.kind === 'river') && !s.flow?.ranges?.length && !!s.flow?.stations?.some((x) => x.api && !x.reference && x.src !== 'rivermap');

export function challengeData(sections, prev = {}) {
  const alive = new Set(sections.map((s) => s.id)), left = sections.filter(needsRange).map((s) => s.id).sort();
  return { ids: [...new Set([...(prev.ids || []).filter((x) => alive.has(x)), ...left])].sort(), left };
}
export async function writeChallenge(sections, { publicDir, writeIfChanged }) {
  const file = path.join(publicDir, 'data', 'reto-niveles.json');
  const prev = await readFile(file, 'utf8').then(JSON.parse).catch(() => ({}));
  return writeIfChanged(file, JSON.stringify(challengeData(sections, prev)) + '\n');
}
