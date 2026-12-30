// Bandeja de revisión (/admin/revision/): junta lo pendiente, lo ordena por importancia y pasa comprobaciones automáticas.
// Sin DOM: se prueba con node --test.

const near = (a, b) => {
  const rad = Math.PI / 180, dy = (b[0] - a[0]) * rad, dx = (b[1] - a[1]) * rad * Math.cos(((a[0] + b[0]) / 2) * rad);
  return 6371 * Math.hypot(dx, dy);
};
const plain = (v) => String(v || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const point = (p) => (Array.isArray(p) && p.length > 1 && p.every((x) => Number.isFinite(Number(x))) ? p.map(Number) : null);
const kmText = (n) => `${n.toLocaleString('es-ES', { maximumFractionDigits: 1 })} km`;

/** Palabras que suelen avisar de un peligro, en los seis idiomas de la guía. Al principio de palabra: «empresa» no es «presa». */
const HAZARD = /(?<!\p{L})(peligr|perill|pericol|danger|hazard|arbol|arbre|alber[oi]|tree|tronco|strainer|sifon|siphon|syphon|presa|azud|weir|ferralla|cable|atrap|derrumb|despren|accident|ahog|drown|rappel|niebezpiecz|zagroz|drzew|kłod|syfon|zapor|jazu?(?!\p{L})|odwoj|odwój|uton)/u;
export const isHazard = (...t) => HAZARD.test(plain(t.join(' ')));

export const LEVELS = ['Posible peligro', 'Correcciones y mejoras', 'Rutas nuevas', 'Descensos', 'Comentarios', 'Salidas acompañadas'];
/** Plazo que se quiere cumplir, en días. */
export const TARGET_DAYS = 7;
export const REASONS = [
  'Ya estaba en la guía.',
  'Falta información para poder comprobarlo. ¿Nos lo envías con más detalle?',
  'No hemos podido confirmar el dato con otra fuente.',
  'Parece que es de otro tramo o de otro río.',
  'La fecha o los datos no cuadran. Revísalos y vuelve a enviarlo.',
  'No encaja con lo que publicamos en la guía.',
];

function descent(x, ctx) {
  const e = x.extra || {}, s = ctx.index.get(x.sid), c = [];
  const bad = (text, soft) => c.push({ ok: false, text, ...(soft ? { soft } : {}) });
  if (!s) bad('El tramo ya no está en la guía.');
  if (!x.day) bad('No lleva fecha.', true);
  else if (x.day < '1980') bad('La fecha es muy antigua.');
  if (x.day.length === 10) {
    const crew = (y) => y.companions.map(plain).sort().join('|');
    if (ctx.descents.some((y) => y.id !== x.id && y.status !== 'rejected' && y.sid === x.sid && y.day === x.day && crew(y) === crew(x))) bad('Parece repetido: hay otro igual, del mismo día y tramo.');
    else if (ctx.calendar.has(`${x.sid}|${x.day}`)) c.push({ ok: true, text: 'Ese día ya tiene un descenso en la ficha: se completarán sus datos.' });
  }
  if (e.flow?.check && !e.flow.check.ok) bad('El caudal no cuadra con el histórico del medidor.');
  if (e.minutes && s?.k > 0) {
    const v = s.k / (e.minutes / 60);
    if (v > 20) bad(`La duración no cuadra: saldrían ${Math.round(v)} km/h de media.`);
  }
  // «Yo también estuve»: sin cuenta, cualquiera puede tocar el nombre de otro. No se aprueba en bloque.
  if (e.estuve?.how === 'lista') bad('Se ha elegido en la lista, sin entrar con su cuenta: comprueba que es esa persona.');
  if (x.albums?.length) bad('Trae enlaces: ábrelos antes de publicar.', true);
  const urgent = isHazard(e.hazards, e.notes) || !!e.hazards;
  if (urgent) bad('Habla de obstáculos: mira si hay que avisar en la ficha.', true);
  return { level: urgent ? 0 : 3, checks: c, bulk: true };
}
function comment(x, ctx) {
  const c = [];
  if (!ctx.index.has(x.sid)) c.push({ ok: false, text: 'El tramo ya no está en la guía.' });
  if (/https?:|www\./i.test(x.text)) c.push({ ok: false, text: 'Trae enlaces: ábrelos antes de publicar.', soft: true });
  const urgent = isHazard(x.text);
  if (urgent) c.push({ ok: false, text: 'Puede hablar de un peligro: mira si hay que avisar en la ficha.', soft: true });
  return { level: urgent ? 0 : 4, checks: c, bulk: true };
}
function correction(x, ctx) {
  return { level: isHazard(x.text) ? 0 : 1, checks: ctx.index.has(x.sid) ? [] : [{ ok: false, text: 'El tramo ya no está en la guía.' }], bulk: false };
}
function proposal(x, ctx) {
  const c = [], f = x.fields || {}, st = point(x.stats?.start), en = point(x.stats?.end);
  if (x.kind === 'edit') {
    const s = ctx.index.get(x.sid);
    if (!s) c.push({ ok: false, text: 'El tramo ya no está en la guía.' });
    else if (x.gpx && st) {
      const a = point(s.p), b = point(s.e);
      const far = Math.max(a ? near(a, st) : 0, b && en ? near(b, en) : 0);
      c.push(far > 1 ? { ok: false, text: `El GPX empieza o acaba a ${kmText(far)} de la ficha.` } : { ok: true, text: 'El GPX cuadra con el embarque y el desembarque.' });
    }
  } else {
    const p = st || point([f.startLat, f.startLon].map((v) => (v ? Number(v) : NaN)));
    if (!p) c.push({ ok: false, text: 'No lleva punto de embarque.' });
    const same = [...ctx.index.values()].find((s) => plain(s.r) === plain(f.river) && (p && point(s.p) ? near(point(s.p), p) < 0.3 : plain(s.s) === plain(f.section)));
    if (Object.keys(x.orig || {}).length) c.push({ ok: false, text: 'Ya estaba aprobada: su autor la ha cambiado después.', soft: true });
    if (same) c.push({ ok: false, text: `Puede estar repetida: ${same.r} · ${same.s}.` });
  }
  const text = Object.entries(f).filter(([k]) => !['descent', 'privateNotes'].includes(k)).map(([, v]) => v);
  // En una ruta nueva es normal que se hable de presas o árboles; en una mejora suele ser el cambio.
  return { level: x.kind === 'edit' ? (isHazard(...text) ? 0 : 1) : 2, checks: c, bulk: false };
}
const hazard = (x, ctx) => ({ level: 0, checks: ctx.index.has(x.sid) ? [] : [{ ok: false, text: 'El tramo ya no está en la guía.' }], bulk: false });
const outing = (x, ctx) => ({ level: 5, checks: [
  ...(ctx.index.has(x.sid) ? [] : [{ ok: false, text: 'El tramo ya no está en la guía.' }]),
  ...(x.people.length ? [] : [{ ok: false, text: 'Nadie la ha confirmado todavía: espera antes de aprobarla.' }]),
], bulk: false });
/**
 * Lo que impide publicar sin revisar algo de una persona de confianza (functions/_lib/confianza.js). Los avisos «soft» solo
 * piden que alguien lo mire: no indican que el dato esté mal.
 */
export const conflicts = (type, x, ctx) => RULES[type](x, ctx).checks.filter((c) => !c.ok && !c.soft).map((c) => c.text);
const RULES = { outing, hazard, descent, comment, note: comment, correction, proposal };

/**
 * community: GET /api/community/admin · proposals: GET /api/propuestas · index: /data/index.json · calendar: [{ id, d }]
 * → [{ type, id, sid, date, days, level, checks, clean, x }] · clean: se puede publicar en bloque. Lo enviado sin cuenta (anon), nunca.
 */
export function reviewQueue({ community = {}, proposals = [], outings = [], index = [], calendar = [] }, now = Date.now()) {
  const ctx = {
    index: new Map(index.map((s) => [s.id, s])),
    calendar: new Set(calendar.map((e) => `${e.id}|${e.d}`)),
    descents: [...(community.descents || []), ...(community.descentsClosed || [])],
  };
  const all = [
    ...(community.hazards || []).map((x) => ['hazard', x]),
    ...(community.descents || []).map((x) => ['descent', x]),
    ...(community.corrections || []).map((x) => ['correction', x]),
    ...(community.comments || []).map((x) => ['comment', x]),
    ...(community.notes || []).map((x) => ['note', x]),
    ...outings.map((x) => ['outing', x]),
    ...proposals.filter((x) => x.status === 'pending').map((x) => ['proposal', { ...x, date: x.created }]),
  ];
  return all.map(([type, x]) => {
    const r = RULES[type](x, ctx);
    return { type, id: x.id, sid: x.sid || null, date: x.date, days: Math.max(0, Math.floor((now - Date.parse(x.date)) / 864e5)) || 0, level: r.level, checks: r.checks, clean: r.bulk && !x.anon && r.checks.every((c) => c.ok), x };
  }).sort((a, b) => a.level - b.level || (b.x.status === 'rev') - (a.x.status === 'rev') || String(a.date).localeCompare(String(b.date)));
}

const PLACES = { '/admin/comunidad/': 'Comunidad', '/admin/galeria/': 'Galería', '/admin/regalos/': 'Regalos', '/admin/compras/': 'Compras' };
/**
 * Reparte lo pendiente para que la bandeja cuadre con la barra (GET /api/pendiente).
 * → { here: se puede revisar en la lista, waiting: salidas que nadie ha confirmado (la barra no las cuenta), elsewhere: lo de otras páginas }
 */
export function pendingSplit(queue, work = []) {
  const waiting = queue.filter((q) => q.type === 'outing' && !q.x.people.length).length;
  return { here: queue.length - waiting, waiting, elsewhere: work.filter((w) => w.url !== '/admin/revision/').map((w) => ({ ...w, place: PLACES[w.url] || 'otra página' })) };
}
