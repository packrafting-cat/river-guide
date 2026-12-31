/**
 * Fotos donde el equipo ha dicho que sale un compañero, en /admin/favoritas/ (foto_top.quien, puesto a mano; no se reconocen caras).
 * Van a la galería de su ficha pública, detrás de las elegidas para ella. Fuera: descartadas, con defecto, escondidas de la app,
 * subidas que ya no se comparten y las que se ha pedido retirar («fuera», en la selección de la ficha).
 */
import { ensureFoton, VIVA } from './foton.js';
import { ocultas } from './ocultas.js';
import { nameKey } from './descents.js';

const MAX = 60;
const base = (u) => String(u || '').replace(/=[^/=]*$/, '');
/**
 * Los nombres que son suyos y de nadie más, contando las fichas unidas a la suya. El nombre de una ficha manda sobre las
 * variantes de otra; una variante que vale para dos personas no vale para ninguna.
 */
export function nombresDe(id, companions = [], decisions = {}) {
  const de = (c) => decisions[c.id]?.mergeInto || c.id, propios = new Map(), otros = new Map();
  const pon = (m, n, quien) => { const k = nameKey(n); if (k) m.set(k, new Set([...(m.get(k) || []), quien])); };
  for (const c of companions) {
    if (decisions[c.id]?.deleted) continue;
    for (const n of [c.name, decisions[c.id]?.name]) pon(propios, n, de(c));
    for (const n of [c.variants, decisions[c.id]?.variants].flatMap((v) => (Array.isArray(v) ? v : []))) pon(otros, n, de(c));
  }
  const solo = (s) => s.size === 1 && s.has(id);
  return new Set([...[...propios].filter(([, s]) => solo(s)), ...[...otros].filter(([k, s]) => !propios.has(k) && solo(s))].map(([k]) => k));
}
const dia = (t) => (Number.isInteger(t) ? new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');
/** → [{ url, title }]: primero donde sale sin nadie más; después, por nivel y lo más reciente. No dice quién más sale. */
export async function salenEn(db, id, { companions, decisions, selection = {} }) {
  const nombres = nombresDe(id, companions, decisions);
  if (!nombres.size) return [];
  await ensureFoton(db);
  const [{ results }, oculta] = await Promise.all([
    db.prepare(`SELECT s.src, s.w, s.h, s.t, s.donde, s.nivel, s.quien FROM foto_top s WHERE s.quien <> '[]' AND s.nivel >= 0 AND s.defecto = '' AND s.oculta = 0 AND ${VIVA}`).all(),
    ocultas(db),
  ]);
  const vistas = new Set([...(selection.gallery || []).map((p) => p.url), ...(selection.fuera || [])].map(base));
  return results.map((f) => ({ ...f, quien: JSON.parse(f.quien) })).filter((f) => f.quien.some((n) => nombres.has(nameKey(n))) && !oculta(f))
    .sort((a, b) => a.quien.length - b.quien.length || b.nivel - a.nivel || (b.t || 0) - (a.t || 0))
    .filter((f) => { const k = f.t == null ? null : `${f.t}|${f.w}|${f.h}`; if (vistas.has(base(f.src)) || vistas.has(k)) return false; vistas.add(base(f.src)); if (k) vistas.add(k); return true; }) // la misma foto puede estar en dos álbumes
    .slice(0, MAX).map((f) => ({ url: f.src, title: [f.donde, dia(f.t)].filter(Boolean).join(' · ') }));
}
