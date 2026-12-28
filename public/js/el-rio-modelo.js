// «Remanso» (/remanso/): las salidas en orden, con otras tarjetas de la guía intercaladas. Solo cuentas, sin DOM: lo prueba scripts/el-rio.test.mjs.
import { nOf, kmOf, isDay } from './cifras.js';
import { condition } from './remar-hoy-modelo.js';
import { podiums } from './podios-model.js';
import { isOwnPhoto, bare } from './wrapped-modelo.js';
import { AND, LOCALE, T } from './idioma.js';

const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const uniq = (l) => [...new Set(l)];
const isAlbum = (u) => /^https:\/\/photos\.(app\.goo\.gl|google\.com)\//.test(u);
export const listOf = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} ${AND} ${l.at(-1)}`);
const fmtKm = (n) => (Math.round(n * 10) / 10).toLocaleString(LOCALE);

/** Un post por río y día: varios tramos del mismo río van juntos; dos ríos, nunca (ese día puede haber dos grupos distintos). Sin fotos propias no hay post. De la última a la primera. */
export function outings(cal, people) {
  const names = new Map(people.map((p) => [p.id, p])), days = new Map(), owner = people.find((p) => p.owner);
  for (const e of cal) if (!e.v && isDay(e.d)) { const k = `${e.d}|${e.c}|${plain(e.r)}`; if (!days.has(k)) days.set(k, []); days.get(k).push(e); }
  const out = [];
  for (const rows of days.values()) {
    const photos = uniq(rows.map((e) => e.im).filter(isOwnPhoto).map(bare)), albums = uniq(rows.flatMap((e) => (e.f || []).filter(isAlbum)));
    if (!photos.length && !albums.length) continue;
    const who = uniq(rows.flatMap((e) => [...(owner && !e.cm && nOf(e) ? [owner.id] : []), ...(e.p || [])])).filter((id) => names.has(id)), others = Math.max(0, ...rows.map((e) => e.po || 0));
    const rivers = uniq(rows.map((e) => e.r)), grades = rows.filter((e) => e.g1).sort((a, b) => b.g1 - a.g1), km = rows.reduce((a, e) => a + kmOf(e), 0);
    out.push({ kind: 'salida', id: `${rows[0].d}-${plain(rivers[0]).replace(/[^a-z0-9]+/g, '-')}`, d: rows[0].d, c: rows[0].c, rg: rows[0].rg || '', rivers, km, grade: grades[0]?.g || '', who, others, photos, albums, blog: rows.find((e) => e.u)?.u || '', sections: uniq(rows.filter((e) => e.id).map((e) => e.id)).map((id) => { const e = rows.find((x) => x.id === id); return { id, r: e.r, s: e.s }; }) });
  }
  const used = new Map(); for (const o of out) for (const u of o.albums) used.set(u, (used.get(u) || 0) + 1);
  for (const o of out) o.only = o.albums.length > 0 && o.albums.every((u) => used.get(u) === 1);
  return out.sort((a, b) => b.d.localeCompare(a.d) || a.id.localeCompare(b.id));
}
/** «el río Lor», sin adivinar si es masculino o femenino; un mar, un lago o un canal ya dicen lo que son. */
const isRiver = (l) => !(l.length > 1 || /^(mar|lago|llac|lac|lake|embalse|pantano|pantà|canal|costa|bah[ií]a|golfo|estany)\b/i.test(l[0]) || / y | \+ /.test(l[0]));
/** Frases enteras hasta un largo cómodo. */
export function brief(s, max = 170) { let o = ''; for (const f of String(s || '').split(/(?<=[.!?])\s+/)) { if (o && o.length + f.length > max) break; o += (o ? ' ' : '') + f; } return o; }
/** «hoy», «ayer», «27 dic» o, si es de otro año, «27 dic 2025»: cabe siempre en una línea. */
export function shortDay(d, today) {
  const ago = Math.round((Date.parse(today) - Date.parse(d)) / 864e5); if (ago === 0) return T('hoy'); if (ago === 1) return T('ayer');
  return new Date(`${d}T12:00:00Z`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', timeZone: 'UTC', ...(d.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });
}
/** El grado como cifra: «III-IV (IV)» entero; de «II-III (III-IV en eslalom según nivel)», solo «II-III». */
export const shortGrade = (g) => (g.length <= 12 ? g : g.split('(')[0].trim());
/** Texto con estructura fija: cuánto, dónde y con quién. */
export function caption(o, names) {
  const with_ = o.who.map((id) => names.get(id)?.name.split(' ')[0]).filter(Boolean), some = with_.slice(0, 4), rest = with_.length - some.length + o.others;
  const a = listOf(o.rivers), n = fmtKm(o.km), river = isRiver(o.rivers);
  return `${o.km ? T(river ? '{n} km en el río {a}' : '{n} km en {a}', { n, a }) : T(river ? 'Salida en el río {a}' : 'Salida en {a}', { a })}${some.length > 1 || rest ? T(', con {a}', { a: rest ? T('{a} y {n} más', { a: some.join(', '), n: rest }) : listOf(some) }) : ''}.`;
}
/** Diez fotos de esa salida, repartidas por sus álbumes. La foto del tramo (`own`) es la misma para todos los días que se ha bajado:
 *  solo se usa si no hay ninguna de la salida, y entonces `tramo` lo dice. Un álbum guarda a veces varios años: si nada es de ese
 *  día (cámara sin fecha o mal puesta), vale entero solo cuando es el álbum de esta salida y de ninguna otra (`only`). */
export function pickPhotos(album, day, own = [], max = 10, only = false) {
  const mine = album.filter((p) => !p.v && isOwnPhoto(bare(p.u))), dated = mine.filter((p) => p.t && new Date(p.t).toISOString().slice(0, 10) === day), l = uniq((dated.length || !only ? dated : mine).map((p) => bare(p.u)));
  if (!l.length) return { photos: own.slice(0, max), tramo: own.length > 0 };
  const step = Math.max(1, l.length / max);
  return { photos: Array.from({ length: Math.min(max, l.length) }, (_, i) => l[Math.floor(i * step)]), tramo: false };
}
/** Las fotos de una salida, leyendo sus álbumes una sola vez. */
const read = new Map();
export function photosOf(o, max = 10) {
  if (!read.has(o.id)) read.set(o.id, Promise.all(o.albums.slice(0, 3).map((u) => fetch(`/api/album?u=${encodeURIComponent(u)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null))).then((l) => l.flatMap((a) => a?.photos || [])));
  return read.get(o.id).then((l) => pickPhotos(l, o.d, o.photos, max, o.only));
}

/** Barajar siempre igual en un mismo día: al volver atrás no cambia todo de sitio. */
export function shuffle(list, seed) {
  const a = [...list]; let s = [...String(seed)].reduce((x, c) => (x * 31 + c.charCodeAt(0)) >>> 0, 7);
  for (let i = a.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) & 0x7fffffff; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Lo que cuentan las gotas (/gotas/). Si cambia allí, cambia aquí: lo vigila la prueba. */
export const DROPS = { descenso: 25, peligro: 50, rango: 40, gpx: 20, dato: 20 };

/** Tarjetas para intercalar, por tipo. Cada lista va ya en su orden. */
export function cards({ posts, cal, index, people, events, blogs, trips, levels, today, now = Date.now(), me = null }) {
  const mix = (l) => shuffle(l, today), byId = new Map(index.map((s) => [s.id, s])), photoOf = new Map();
  for (const p of posts) if (p.photos[0]) for (const s of p.sections) if (!photoOf.has(s.id)) photoOf.set(s.id, p.photos[0]);
  const out = {};
  // Caudal: mismo criterio que «Dónde remar hoy». Solo lectura reciente, dentro de rango, de grado conocido y hasta III.
  out.caudal = mix(index.filter((s) => s.t === 'river' && !s.at && !s.ban && s.ok !== 0 && s.g1 >= 1 && s.g1 <= 3 && condition(levels?.[s.id], now) === 'good')).sort((a, b) => photoOf.has(b.id) - photoOf.has(a.id)).slice(0, 8).map((s) => ({ kind: 'caudal', id: `caudal-${s.id}`, s, v: levels[s.id].v, on: levels[s.id].on, t: levels[s.id].t, photo: photoOf.get(s.id) || '' }));
  // Recuerdos: la misma semana de otros años.
  const y = Number(today.slice(0, 4)), noon = (d) => Date.parse(`${d}T12:00:00Z`);
  out.recuerdo = posts.filter((p) => { const n = y - Number(p.d.slice(0, 4)); return n > 0 && [y, y - 1, y + 1].some((q) => Math.abs(noon(`${q}-${p.d.slice(5)}`) - noon(today)) <= 4 * 864e5); }).map((p) => ({ kind: 'recuerdo', id: `recuerdo-${p.id}`, post: p, years: y - Number(p.d.slice(0, 4)) }));
  out.socio = mix(people.filter((p) => p.id !== me && (p.descents || 0) >= 3)).map((p) => ({ kind: 'socio', id: `socio-${p.id}`, p }));
  out.evento = events.filter((e) => e.start >= today && e.status !== 'cancelled' && !e.parentId).sort((a, b) => Number(!!b.own) - Number(!!a.own) || a.start.localeCompare(b.start)).slice(0, 6).map((e) => ({ kind: 'evento', id: `evento-${e.id}`, e, trip: trips.find((t) => t.id === e.expeditionId) || null }));
  out.blog = (blogs?.latest || []).slice(0, 8).map((b) => ({ kind: 'blog', id: `blog-${b.url}`, b }));
  const year = today.slice(0, 4), names = new Map(people.map((p) => [p.id, p]));
  out.medalla = mix(podiums(cal, trips, people, year).filter((p) => p.list.some((x) => x.place === 1))).map((p) => ({ kind: 'medalla', id: `medalla-${p.id}`, what: p.id, year, v: p.list[0].v, first: p.list.filter((x) => x.place === 1).map((x) => names.get(x.id)).filter(Boolean) }));
  // Aportar: lo que falta de verdad, con las gotas que da.
  const known = index.filter((s) => s.t === 'river' && photoOf.has(s.id)), noTrack = mix(known.filter((s) => !s.tr)).slice(0, 3), dry = mix(known.filter((s) => s.nr)).slice(0, 3), look = mix(known).slice(0, 4);
  const give = (id, title, text, href, cta, drops, photo = '') => ({ kind: 'aportar', id: `aportar-${id}`, title, text, href, cta, drops, photo });
  const nm = (s) => `${s.r} · ${s.s}`, q = encodeURIComponent;
  out.aportar = [
    give('descenso', '¿Y tu última salida?', 'Apúntala con fecha, caudal y fotos. Saldrá aquí cuando la aprobemos.', '/proponer/?descenso', 'Añadir mi salida', T('hasta {n}', { n: DROPS.descenso })),
    ...dry.map((s) => give(`rango-${s.id}`, '¿Con cuánta agua va bien?', T('Al tramo {a} le falta el rango de caudal. Si lo conoces, ponle nivel.', { a: nm(s) }), '/reto/', 'Ponerle nivel', `${DROPS.rango}`, photoOf.get(s.id))),
    ...look.slice(0, 2).map((s) => give(`dato-${s.id}`, '¿Está todo bien?', T('Repasa la ficha de {a}: accesos, grado o un sitio donde comer. Tú lo sabes mejor.', { a: nm(s) }), `/?t=${q(s.id)}`, 'Repasar la ficha', `${DROPS.dato}`, photoOf.get(s.id))),
    ...noTrack.map((s) => give(`gpx-${s.id}`, 'Falta el track', T('Nadie ha subido el GPX de {a}. ¿Lo llevas en el reloj?', { a: nm(s) }), `/?t=${q(s.id)}`, 'Subir el GPX', `${DROPS.gpx}`, photoOf.get(s.id))),
    give('peligro', '¿Has visto un árbol cruzado?', 'Un aviso a tiempo le evita un susto al siguiente. Es lo que más cuenta.', '/proponer/', 'Avisar de un peligro', `${DROPS.peligro}`),
  ];
  // Juego: ¿qué río es? Sin gotas: jugar no mejora la guía.
  const pool = uniq(posts.flatMap((p) => (p.rivers.length === 1 && p.photos[0] ? [p.rivers[0]] : [])));
  out.juego = pool.length < 3 ? [] : mix(posts.filter((p) => p.rivers.length === 1 && p.photos[0])).slice(0, 12).map((p) => ({ kind: 'juego', id: `juego-${p.id}`, photo: p.photos[0], answer: p.rivers[0], c: p.c, section: p.sections[0]?.id || '', options: shuffle([p.rivers[0], ...shuffle(pool.filter((r) => r !== p.rivers[0]), p.id).slice(0, 2)], p.id) }));
  out.wrapped = [{ kind: 'wrapped', id: 'wrapped' }];
  return out;
}
/** Una tarjeta cada `every` salidas. Se turnan los tipos: los primeros, los que caducan hoy. */
const TURN = ['caudal', 'aportar', 'recuerdo', 'juego', 'socio', 'evento', 'aportar', 'wrapped', 'blog', 'juego', 'medalla', 'caudal'];
export function weave(posts, sets, every = 3) {
  const left = Object.fromEntries(Object.entries(sets).map(([k, v]) => [k, [...v]])), out = []; let t = 0;
  const next = () => { for (let i = 0; i < TURN.length; i++) { const k = TURN[t++ % TURN.length]; if (left[k]?.length) return left[k].shift(); } return null; };
  posts.forEach((p, i) => { out.push(p); if (i % every === every - 1) { const c = next(); if (c) out.push(c); } });
  return out;
}
export const answers = (l) => l.reduce((a, x) => a + (x ? 1 : 0), 0);

/** Parada en la orilla: a las 15 salidas, y otra vez a las 45, una sola propuesta para dejar de deslizar. Cambia cada día. */
export const STOPS = [15, 45];
export function withStops(list, today, stops = STOPS) {
  const games = list.filter((x) => x.kind === 'juego'), game = games.at(-1), kinds = ['remar', 'juego', 'apuntar'].filter((w) => w !== 'juego' || game), day = Math.floor(Date.parse(today) / 864e5), what = kinds.map((_, i) => kinds[(day + i) % kinds.length]), out = []; let n = 0, k = 0;
  for (const x of list) {
    if (x === game && what.slice(0, stops.length).includes('juego') && list.filter((p) => p.kind === 'salida').length >= stops[what.indexOf('juego')]) continue; // se juega en la parada: no sale dos veces
    out.push(x); if (x.kind === 'salida' && ++n === stops[k]) { const w = what[k]; out.push({ ...(w === 'juego' ? game : { id: `pausa-${w}` }), kind: 'pausa', what: w, n }); k++; }
  }
  return out;
}
/** Dónde se quedó: solo si había bajado un rato, y entre media hora y una semana después. */
export const resume = (saved, list, now = Date.now()) => { const i = saved && saved.i >= 3 && now - saved.t > 18e5 && now - saved.t < 6048e5 ? list.findIndex((x) => x.id === saved.id && x.kind === 'salida') : -1; return i >= 3 ? i : -1; };
