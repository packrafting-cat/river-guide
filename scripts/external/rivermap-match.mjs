// Cruce de RiverMap con la guía y semáforo de fiabilidad. Funciones puras (sin red ni ficheros).
//   verde   → datos completos y sin dudas: se puede validar en lote
//   naranja → utilizable, pero conviene mirarlo (prohibido, posible repetido, dato dudoso…)
//   rojo    → no se puede importar tal cual
// El semáforo mide la fiabilidad de los datos, NUNCA la seguridad ni la dificultad del tramo.

export const NEAR = 0.3, CLOSE = 1, OVERLAP = 1, SAME_RIVER_KM = 60, MAX_KM = 60;
const STOP = new Set(['rio', 'riu', 'river', 'riviere', 'fiume', 'torrente', 'reka', 'rijeka', 'potok', 'la', 'le', 'les', 'l', 'el', 'los', 'las', 'de', 'del', 'des', 'du', 'd', 'di', 'the', 'of']);
const GENERIC = new Set('tramo tramos puente ponte barrage presa central clasico classique classico upper lower middle alto basso medio inferior superior section camping playa rafting canyon canon gorge gorges gorgas garganta gargantas congosto integral slalom eslalom campo pantano embalse desde hasta aguas'.split(' '));
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/ø/g, 'o').replace(/[^a-z0-9]+/g, ' ').trim();

/** Nombres comparables de un río: «Isarco/Eisack» → ['isarco', 'eisack']; «Naßfelder Ache (Gasteiner Ache)» → dos. */
export function riverNames(s) {
  return [...new Set(String(s ?? '').split(/[/()+]| - /).map((x) => norm(x).split(' ').filter((w) => w && !STOP.has(w)).join(' ')).filter(Boolean))];
}
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** 2 = mismo nombre; 1 = parecido (una letra, o un nombre contenido en el otro); 0 = distinto. */
export function sameRiver(a, b) {
  let best = 0;
  for (const x of riverNames(a)) for (const y of riverNames(b)) {
    if (x === y) return 2;
    const wx = x.split(' '), wy = y.split(' ');
    const [s, l] = wx.length < wy.length ? [wx, wy] : [wy, wx];
    if (s.length < l.length && s.every((w) => l.includes(w)) && s.join('').length >= 4) best = 1;
    else if (Math.min(x.length, y.length) >= 6 && lev(x, y) <= 1) best = 1;
  }
  return best;
}

const rad = (d) => (d * Math.PI) / 180;
export function km(a, b) {
  if (!a || !b) return Infinity;
  const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Distancia (km) de un punto a una línea [[lat, lon], …]. */
export function kmToLine(p, line) {
  if (!p || !line?.length) return Infinity;
  if (line.length === 1) return km(p, line[0]);
  const kx = 111.32 * Math.cos(rad(p[0])), ky = 110.57;
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const ax = (line[i - 1][1] - p[1]) * kx, ay = (line[i - 1][0] - p[0]) * ky, bx = (line[i][1] - p[1]) * kx, by = (line[i][0] - p[0]) * ky;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
/** Km de la línea a que van a menos de tol km de la línea b. */
export function sharedKm(a, b, tol = 0.25) {
  let n = 0;
  for (let i = 1; i < (a || []).length; i++) {
    const L = km(a[i - 1], a[i]), k = Math.max(1, Math.ceil(L / 0.2));
    for (let j = 0; j < k; j++) {
      const t = (j + 0.5) / k, p = [a[i - 1][0] + (a[i][0] - a[i - 1][0]) * t, a[i - 1][1] + (a[i][1] - a[i - 1][1]) * t];
      if (kmToLine(p, b) <= tol) n += L / k;
    }
  }
  return n;
}
export const lineKm = (l) => (l || []).reduce((n, p, i) => (i ? n + km(l[i - 1], p) : 0), 0);

export const okPoint = (la, lo) => {
  if (la == null || lo == null || la === '' || lo === '') return null;
  const a = Number(la), b = Number(lo);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0) ? [a, b] : null;
};
export const PROHIBITED = /prohibit|illegal|forbidden|verboten|interdit|vietat|prohibid|zak[aá]z/i;

const NAMES = new Intl.DisplayNames(['es'], { type: 'region' });
const FIX = { BA: 'Bosnia y Herzegovina', MK: 'Macedonia del Norte', CZ: 'Chequia', US: 'Estados Unidos', GB: 'Reino Unido', TR: 'Turquía' };
export const countryName = (cc) => { if (!/^[A-Z]{2}$/.test(cc || '')) return ''; try { return FIX[cc] || NAMES.of(cc) || cc; } catch { return cc; } };

const GRADE = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, X: 6 };
export function gradeRange(g) {
  const n = String(g || '').toUpperCase().match(/VI|IV|V|I{1,3}|X/g);
  if (!n) return [null, null];
  const v = n.map((x) => GRADE[x]);
  return [Math.min(...v), Math.max(...v)];
}
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Registro del extracto → forma propia, sin tocar ni convertir unidades. */
export function normalize(r) {
  const c = r.calibration || null;
  const range = c && { lw: num(c.lw), mwMin: num(c.mwMin), mw: num(c.mw), mwMax: num(c.mwMax), hw: num(c.hw) };
  const has = range && Object.values(range).some((v) => v !== null);
  return {
    uuid: String(r.uuid || '').toLowerCase(), id: Number(r.id), river: String(r.river || '').trim(), section: String(r.section || '').trim(),
    type: r.type || 'section', cc: r.country || '', start: okPoint(r.latstart, r.lngstart), end: okPoint(r.latend, r.lngend),
    grade: String(r.generalGrade || '').trim(), spots: Array.isArray(r.spotGrades) ? r.spotGrades.join(', ') : String(r.spotGrades || '').trim(),
    flow: has ? { ...range, units: String(c.units || '').trim() } : null,
    station: c?.stationUuid || null, indirect: !!c?.isIndirect, url: `https://rivermap.org/map/?inf=${Number(r.id)}`,
  };
}

/** Huella de los datos: si cambia después de validar, el panel lo avisa. */
export function fingerprint(s) {
  const t = JSON.stringify([s.river, s.section, s.type, s.cc, s.start, s.end, s.grade, s.spots, s.flow, s.station, s.indirect]);
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}

/** Dudas sobre los propios datos. level: 2 = rojo, 1 = naranja, 0 = solo informa. */
export function quality(s, { path = null, countryAt = null } = {}) {
  const out = [];
  const add = (level, text) => out.push({ level, text });
  if (!s.uuid || !s.river) add(2, 'Falta el río o el identificador');
  if (!s.start) add(2, 'Sin coordenadas de embarque');
  const spot = s.type !== 'section';
  if (!spot && s.start && !s.end) add(1, 'Sin coordenadas de desembarque');
  if (s.start && s.end) {
    const d = km(s.start, s.end);
    if (d > MAX_KM) add(2, `Embarque y desembarque a ${Math.round(d)} km: coordenada errónea casi segura`);
    else if (!spot && d < 0.05) add(1, 'Embarque y desembarque en el mismo punto');
  }
  if (path?.length > 1 && s.start && s.end) {
    const a = kmToLine(s.start, path), b = kmToLine(s.end, path);
    if (Math.max(a, b) > 0.5) add(1, 'Algún extremo queda a más de 500 m del cauce');
  }
  if (PROHIBITED.test(`${s.section} ${s.river}`)) add(1, 'RiverMap lo señala como prohibido: se publica con aviso');
  if (spot) add(1, `No es un tramo normal (${s.type})`);
  if (!s.grade) add(1, 'Sin dificultad');
  if (!s.section) add(1, 'Sin nombre de tramo');
  if (!s.flow) add(0, 'Sin rango de caudal');
  else {
    if (!s.flow.units) add(1, 'Rango de caudal sin unidades');
    const seq = [s.flow.lw, s.flow.mwMin, s.flow.mw, s.flow.mwMax, s.flow.hw].filter((v) => v !== null);
    if (seq.some((v, i) => i && v < seq[i - 1])) add(1, 'Rango de caudal desordenado');
    if (s.indirect) add(0, 'Medidor indirecto (lejos o en otro río)');
  }
  let cc = s.cc;
  if (countryAt && s.start) {
    const real = [s.start, s.end].filter(Boolean).flatMap((p) => countryAt(p));
    if (real.length && !real.includes(s.cc)) {
      cc = countryAt(s.start)[0] || s.cc;
      add(1, `RiverMap dice ${countryName(s.cc) || 'sin país'}, pero está en ${countryName(cc)} (corregido)`);
    }
  }
  return { issues: out, cc, prohibited: PROHIBITED.test(`${s.section} ${s.river}`) };
}

/**
 * Relación con la guía. ours: [{ id, row, river, section, country, start, end, map, rmId, uuid }], todas las filas.
 * Devuelve { kind, action, targets, level, notes }.
 */
export function relate(s, ours, { path = null } = {}) {
  const line = path?.length > 1 ? path : [s.start, s.end].filter(Boolean);
  const name = (o) => `${o.river} · ${o.section}`;
  const T = (list) => list.slice(0, 6).map((o) => ({ id: o.id, row: o.row, name: name(o), map: !!o.map, a: o.start || null, b: o.end || null }));
  const fmt = (d) => (d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`);

  // Parte del tramo de RiverMap que cubre el nuestro, y al revés (0–1). Sin trazado se usa la recta, con más margen.
  const lineOf = (o) => (o.line?.length > 1 ? o.line : [o.start, o.end].filter(Boolean));
  const cover = (o) => {
    const l = lineOf(o);
    if (l.length < 2 || line.length < 2) return null;
    const tol = o.line?.length > 1 && path?.length > 1 ? 0.25 : OVERLAP;
    const sk = sharedKm(line, l, tol), ok = sharedKm(l, line, tol);
    return { km: sk, min: tol === OVERLAP ? 1.5 : 0.6, s: sk / (lineKm(line) || 1), o: ok / (lineKm(l) || 1) };
  };
  const ends = (o) => Math.max(o.start ? km(o.start, s.start) : 0, o.end && s.end ? km(o.end, s.end) : 0);

  const linked = ours.filter((o) => (o.uuid && o.uuid === s.uuid) || (!o.uuid && o.rmId === s.id));
  if (linked.length) {
    // Las filas repetidas (mismo río y tramo, otros descensos) son una sola ficha en la web: basta con la primera publicada.
    const seen = new Set();
    const fit = linked.filter((o) => o.start && (!s.end || o.end) && ends(o) <= CLOSE).sort((a, b) => !!b.web - !!a.web)
      .filter((o) => { const k = `${norm(o.river)}|${norm(o.section)}`; return !seen.has(k) && seen.add(k); });
    if (fit.length === 1) return { kind: 'enlazado', action: 'same', targets: T(fit), level: 0,
      notes: [`Ya enlazado y los extremos coinciden${linked.length > 1 ? ` (hay ${linked.length - 1} ${linked.length === 2 ? 'fila más enlazada' : 'filas más enlazadas'})` : ''}`] };
    if (fit.length) return { kind: 'enlazado', action: 'same', targets: T(fit), level: 1, notes: [`${fit.length} tramos nuestros enlazan a este y coinciden: elige la buena`] };
    const near = linked.filter((o) => o.start).sort((a, b) => ends(a) - ends(b));
    if (!near.length) return { kind: 'enlazado', action: 'same', targets: T(linked), level: 1, notes: ['Ya enlazado; nuestra fila no tiene coordenadas para comprobarlo'] };
    if (ends(near[0]) <= CLOSE) return { kind: 'enlazado', action: 'same', targets: T(near), level: 1, notes: ['Ya enlazado y el embarque coincide; nuestra fila no tiene desembarque para comparar'] };
    const c = cover(near[0]);
    return { kind: 'enlazado', action: 'same', targets: T(near), level: 1,
      notes: [`Ya enlazado, pero los extremos no coinciden (hasta ${fmt(ends(near[0]))}${c ? `; compartimos el ${Math.round(Math.min(1, c.s) * 100)} % de su recorrido` : ''})`] };
  }
  const placed = ours.filter((o) => o.start).map((o) => {
    const a = km(o.start, s.start), b = o.end && s.end ? km(o.end, s.end) : null;
    return { o, a, b, r: a <= SAME_RIVER_KM ? sameRiver(o.river, s.river) : 0 };
  });
  const both = placed.filter((x) => x.a <= CLOSE && (x.b === null || x.b <= CLOSE)).sort((x, y) => (x.a + (x.b ?? 9)) - (y.a + (y.b ?? 9)));
  const named = both.filter((x) => x.r);
  if (named.length) {
    const x = named[0];
    const sure = x.r === 2 && x.a <= NEAR && x.b !== null && x.b <= NEAR && named.length === 1;
    return { kind: 'mismo', action: 'same', targets: T(named.map((y) => y.o)), level: sure ? 0 : 1,
      notes: [`Mismo río; embarque a ${fmt(x.a)}${x.b === null ? ', sin desembarque para comparar' : ` y desembarque a ${fmt(x.b)}`}${named.length > 1 ? `; ${named.length} fichas posibles` : ''}`] };
  }
  if (both.length && both[0].b !== null) return { kind: 'mismo', action: 'same', targets: T(both.map((y) => y.o)), level: 1, notes: ['Los extremos coinciden, pero el río tiene otro nombre'] };

  // Solape real a lo largo del río. Dos tramos seguidos que solo se tocan en el extremo no cuentan.
  const over = placed.filter((x) => x.a <= SAME_RIVER_KM * 2).map((x) => ({ ...x, c: x.r || x.a < 5 || x.b < 5 ? cover(x.o) : null }))
    .filter((x) => x.c && x.c.km > x.c.min && (x.c.s > 0.15 || x.c.o > 0.15) && (x.r || (x.o.line?.length > 1 && path?.length > 1)))
    .sort((x, y) => (y.c.s + y.c.o) - (x.c.s + x.c.o));
  if (over.length) {
    const pc = (v) => `${Math.round(Math.min(1, v) * 100)} %`;
    const x = over[0], same = x.c.s > 0.85 && x.c.o > 0.85;
    return { kind: same ? 'mismo' : 'variante', action: same ? 'same' : 'variant', targets: T(over.map((y) => y.o)), level: 1,
      notes: [`${same ? 'Casi el mismo recorrido que' : 'Coincide en parte con'} un tramo nuestro (el ${pc(x.c.s)} del suyo y el ${pc(x.c.o)} del nuestro)${x.r ? '' : ', con otro nombre de río'}`] };
  }
  // Tramo corto de RiverMap que cae entero dentro del nuestro, aunque los trazados no se superpongan bien.
  const inside = placed.filter((x) => x.r && s.end && x.o.line?.length > 1 && Math.max(kmToLine(s.start, x.o.line), kmToLine(s.end, x.o.line)) <= 1.2);
  if (inside.length) return { kind: 'variante', action: 'variant', targets: T(inside.map((x) => x.o)), level: 1, notes: ['Cae dentro de un tramo nuestro: puede ser una parte de él'] };
  const touch = placed.filter((x) => x.r && !x.o.end && kmToLine(x.o.start, line) <= OVERLAP);
  if (touch.length) return { kind: 'variante', action: 'variant', targets: T(touch.map((x) => x.o)), level: 1, notes: ['Un embarque nuestro sin desembarque cae en este tramo: puede ser el mismo'] };
  const loose = ours.filter((o) => !o.start && sameRiver(o.river, s.river) && (!o.country || !s.countryName || norm(o.country) === norm(s.countryName) || /catalunya|escocia/i.test(o.country)));
  if (loose.length) return { kind: 'sin-coordenadas', action: 'add', targets: T(loose), level: 1, notes: [`Tenemos ${loose.length} ${loose.length === 1 ? 'fila' : 'filas'} de este río sin coordenadas: puede ser ${loose.length === 1 ? 'esa' : 'una de ellas'}`] };
  const words = (v) => new Set(norm(v).split(' ').filter((w) => w.length >= 5 && !GENERIC.has(w) && !riverNames(s.river).join(' ').includes(w)));
  const mine = words(s.section);
  // Nombre parecido sin solape: puede ser una coordenada nuestra equivocada. El pueblo donde se unen dos tramos seguidos no cuenta.
  const alike = placed.filter((x) => x.r && !(x.o.end && s.end && Math.min(km(x.o.end, s.start), km(x.o.start, s.end)) <= OVERLAP && [...words(x.o.section)].filter((w) => mine.has(w)).length < 2)
    && [...words(x.o.section)].some((w) => mine.has(w)));
  if (alike.length) return { kind: 'tramo-nuevo', action: 'add', targets: T(alike.map((x) => x.o)), level: 1, notes: ['Tenemos un tramo de este río con un nombre parecido: comprueba que no sea el mismo'] };
  if (placed.some((x) => x.r)) return { kind: 'tramo-nuevo', action: 'add', targets: [], level: 0, notes: ['Tramo nuevo en un río que ya tenemos'] };
  return { kind: 'rio-nuevo', action: 'add', targets: [], level: 0, notes: ['Río nuevo'] };
}

export const LIGHT = ['verde', 'naranja', 'rojo'];
/** Candidato completo para el panel. */
export function candidate(raw, ours, { path = null, countryAt = null } = {}) {
  const s = normalize(raw);
  const q = quality(s, { path, countryAt });
  s.countryName = countryName(q.cc);
  const rel = s.start ? relate(s, ours, { path }) : { kind: 'sin-datos', action: 'discard', targets: [], level: 2, notes: [] };
  const [g0, g1] = gradeRange(s.grade);
  const level = Math.max(rel.level, ...q.issues.map((i) => i.level), 0);
  return {
    uuid: s.uuid, id: s.id, r: s.river, s: s.section, c: s.countryName, type: s.type, g: s.grade, g0, g1, spots: s.spots, p: s.start, e: s.end,
    flow: s.flow, station: s.station, indirect: s.indirect, url: s.url, km: path?.length > 1 ? Math.round(lineKm(path) * 10) / 10 : null,
    prohibited: q.prohibited, kind: rel.kind, action: level === 2 ? 'discard' : rel.action, targets: rel.targets,
    light: LIGHT[level], why: [...rel.notes, ...q.issues.map((i) => i.text)], hash: fingerprint(s),
  };
}

/** Douglas-Peucker en metros, para que los trazados pesen poco. */
export function simplify(line, tol = 0.02) {
  if (!line || line.length < 3) return line || [];
  const keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1;
  const st = [[0, line.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    let best = 0, at = -1;
    for (let i = a + 1; i < b; i++) { const d = kmToLine(line[i], [line[a], line[b]]); if (d > best) { best = d; at = i; } }
    if (best > tol) { keep[at] = 1; st.push([a, at], [at, b]); }
  }
  return line.filter((_, i) => keep[i]);
}
