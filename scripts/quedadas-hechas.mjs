/**
 * «Quedadas hechas» de /quedadas/: no se guardan en la base de datos, se calculan con los descensos de la hoja en cada sincronización.
 * Una expedición es una quedada; el resto, una por cada grupo de días seguidos. Solo nombres con ficha pública (los que ya trae calendar.json).
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { realImage } from '../public/js/config.js';

const FAR = 250; // km en línea recta: más lejos de un día para otro, y sin nadie en común, son dos salidas
/** Encuentros y pruebas con más gente, aunque en la hoja falten los nombres (primer día). Propuesta del 1/1/2027. */
const CROWD = new Set(['2003-08-18', '2025-03-28', '2026-09-12']);
const ME = 'sergi-tur'; // la hoja es su registro: no se apunta a sí mismo

const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export function kmBetween(a, b) {
  const r = (x) => x * Math.PI / 180, h = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const uniq = (l) => [...new Set(l)];
const names = (l) => uniq(l.flatMap((e) => e.p || []));

/** Salidas: días seguidos, salvo que no coincida nadie o que esté lejos y nadie repita. */
export function groupOutings(list, posOf = () => null) {
  const out = [];
  for (const e of [...list].sort((a, b) => a.d.localeCompare(b.d))) {
    const g = out.slice(-4).reverse().find((x) => {
      const last = x.at(-1), gap = days(last.d, e.d);
      if (gap > 1) return false;
      const was = names(x.filter((y) => y.d === last.d)), now = names([e]), same = now.some((n) => was.includes(n)), a = posOf(last), b = posOf(e);
      if (was.length && now.length && !same) return false;
      // Lo aportado por otra persona (cm) no es una salida del titular: solo se juntan si repite alguien.
      if (!same && x.filter((y) => y.d === last.d).every((y) => y.cm) !== !!e.cm) return false;
      return same || !a || !b || kmBetween(a, b) <= FAR;
    });
    if (g) g.push(e); else out.push([e]);
  }
  return out;
}

/** Foto de la lista: la de la expedición o la portada del primer tramo que tenga. No es una foto de ese día. */
const photoOf = (list, cover) => { const e = list.find((x) => x.im || cover(x.id)), u = e && (e.im || cover(e.id)); return u ? { im: u } : {}; };

export function pastMeets({ calendar, expeditions, sections, people, cover = () => null }) {
  const at = new Map(sections.map((s) => [s.id, s.p])), nameOf = new Map(people.map((c) => [c.id, c.name]));
  // Una visita sin remar no es un descenso de nadie (cp: lo remaron los compañeros).
  const rows = calendar.filter((e) => e.n || e.cp), done = expeditions.filter((x) => x.status === 'hecha' && x.start && x.end);
  // Por el país solo entra lo que remó el titular o alguien de la expedición: esos días otra persona pudo estar en otro río.
  const went = (x, e) => (e.n && !e.cm) || (e.p || []).some((p) => (x.companions || []).includes(p));
  const tripOf = (e) => done.find((x) => x.start <= e.d && e.d <= x.end && ((x.sections || []).some((s) => s.id === e.id) || (went(x, e) && (x.countries || []).some((c) => e.c.includes(c)))));
  const trips = new Map(), rest = [];
  for (const e of rows) { const x = tripOf(e); if (x) trips.set(x, [...(trips.get(x) || []), e]); else rest.push(e); }
  const make = (list, extra = [], all = list) => {
    const ids = uniq([...(all.some((e) => e.n && !e.cm) ? [ME] : []), ...names(all), ...extra]).filter((id) => nameOf.has(id));
    const seen = new Map();
    for (const e of [...list].sort((a, b) => a.d.localeCompare(b.d))) {
      const k = e.id || `${e.r}|${e.s}`, old = seen.get(k);
      if (old) old.f = uniq([...old.f, ...(e.f || [])]); else seen.set(k, { ...(e.ok && e.id ? { id: e.id } : {}), r: e.r, s: e.s, ...(e.g ? { g: e.g } : {}), f: [...(e.f || [])] });
    }
    const more = Math.max(0, ...all.map((e) => e.po || 0));
    return { c: uniq(list.map((e) => e.c)), r: uniq(list.map((e) => e.r)), p: ids.map((id) => [id, nameOf.get(id)]), ...(more ? { more } : {}), t: [...seen.values()].map(({ f, ...t }) => ({ ...t, ...(f.length ? { f } : {}) })) };
  };
  const out = [...trips].map(([x, list]) => ({ d: x.start, e: x.end, x: x.id, name: x.name, ...(x.image ? { im: x.image } : photoOf(list, cover)), ...make(list, x.companions || []) }));
  for (const g of groupOutings(rest, (e) => at.get(e.id))) {
    const crowd = CROWD.has(g[0].d);
    const m = make(g);
    if (!crowd && m.p.length + (m.more || 0) < 2) continue; // en solitario, o no se sabe si iba alguien más
    out.push({ d: g[0].d, e: g.at(-1).d, ...photoOf(g, cover), ...m, ...(crowd ? { crowd: 1 } : {}) });
  }
  return out.sort((a, b) => b.d.localeCompare(a.d) || b.e.localeCompare(a.e));
}

export async function writePastMeets(publicDir, writeIfChanged) {
  const read = (f) => readFile(path.join(publicDir, 'data', `${f}.json`), 'utf8').then(JSON.parse);
  const [calendar, expeditions, sections, people] = await Promise.all(['calendar', 'expediciones', 'index', 'companeros'].map(read));
  // Algún descenso llega sin la portada de su ficha (los aportados por otras personas): se mira en la ficha.
  const covers = new Map();
  for (const id of new Set(calendar.filter((e) => e.id && !e.im).map((e) => e.id))) {
    const im = realImage((await read(`sections/${id}`).catch(() => null))?.image);
    if (im) covers.set(id, /^https:\/\/lh3\.googleusercontent\.com\//.test(im) ? im.replace(/=[^/=]*$/, '') : im);
  }
  const list = pastMeets({ calendar, expeditions, sections, people, cover: (id) => covers.get(id) });
  // En texto: quien llama (index-pages.mjs) escribe tal cual lo que recibe, y con la lista dejaba el archivo vacío.
  await writeIfChanged(path.join(publicDir, 'data', 'quedadas-hechas.json'), JSON.stringify(list) + '\n');
  console.log(`Quedadas hechas: ${list.length} (${list.filter((m) => m.x).length} expediciones).`);
}
