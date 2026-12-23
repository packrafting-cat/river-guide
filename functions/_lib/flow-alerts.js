/**
 * 54 · Avisos por caudal: «el tramo está en su punto».
 *
 * Quien sigue un tramo (🔔 Seguir) puede activar además el aviso por caudal (follows.flow = 1). Cada hora,
 * después de recoger los caudales, el workflow «Recoger caudales en tiempo real» llama a
 * POST /api/push/flow-alerts. Aquí se mira, solo para los tramos que alguien vigila, la última lectura de sus
 * estaciones y el rango de navegación (/data/flow-alerts.json, generado por la sincronización con los mismos
 * rangos que el resumen de la ficha). Si el tramo acaba de ENTRAR en su punto (nivel ideal o, si la fuente no
 * da zona ideal, dentro del rango), se prepara un mensaje; el workflow lo envía con /api/push/notify
 * (topic = tramo, flow = true), solo a los dispositivos con el aviso por caudal.
 *
 * Reglas para no molestar:
 *   · solo se avisa al pasar de «fuera» a «en su punto», nunca mientras sigue igual;
 *   · la primera vez que se ve un tramo solo se apunta su estado (no se avisa);
 *   · como mucho un aviso cada 12 h por tramo (si el caudal baila en el límite del rango);
 *   · lecturas de hace más de 3 h no cuentan (ni para avisar ni para cambiar el estado).
 */
const HOUR = 36e5;
export const STALE = 3 * HOUR;
export const COOLDOWN = 12 * HOUR;
const IN = new Set(['good', 'in']);

/** Mismo criterio que levelOf de public/js/flow-live.js. */
export function levelOf(v, r) {
  if (v == null || !r) return null;
  if (r.min != null && v < r.min) return 'vlow';
  if (r.max != null && v > r.max) return 'vhigh';
  if (r.gmin != null && v < r.gmin) return 'low';
  if (r.gmax != null && v > r.gmax) return 'high';
  // Sin ningún tope conocido no se puede decir que esté bien: podría ir en crecida.
  if (r.max == null && r.gmax == null) return null;
  if (r.gmin != null || r.gmax != null) return 'good';
  return 'in';
}
export const isIn = (lv) => IN.has(lv);

const nf = (n) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 });
const fmt = (v, on) => (v == null ? '' : on === 'q' ? `${nf(v)} m³/s` : `${nf(v)} m`);

/**
 * Magnitud y rango como en la ficha: caudal si hay (preferido), salvo que los rangos solo estén en nivel
 * y haya nivel; el rango es el primero de esa magnitud (el que la ficha enseña por defecto).
 * Si el primero es el de Packrafting.cat, manda también en la magnitud, siempre que haya lectura de ella.
 */
export function judge(last, ranges) {
  if (!last || (last.q == null && last.h == null)) return null;
  const qR = ranges.filter((r) => r.on === 'q'), hR = ranges.filter((r) => r.on === 'h');
  const lead = ranges[0]?.src === 'Packrafting.cat' && last[ranges[0].on] != null ? ranges[0].on : null;
  const on = lead || (last.q != null && (qR.length || !hR.length || last.h == null) ? 'q' : 'h');
  const r = (on === 'q' ? qR : hR)[0] || null;
  const v = on === 'q' ? last.q : last.h;
  const t = (on === 'q' ? last.tq : last.th) || last.t;
  return { on, v, t, r, level: levelOf(v, r) };
}

/** ¿Hay que avisar? prev = fila de flow_alerts (o null), j = resultado de judge. */
export function decide(prev, j, now = Date.now()) {
  if (!j || !j.level || now - j.t > STALE) return { save: false, send: false };
  const send = !!prev && isIn(j.level) && !isIn(prev.level) && (!prev.notified || now - prev.notified > COOLDOWN);
  return { save: true, send };
}

/** Texto del aviso. */
export function message(tr, j, trend) {
  const name = tr.section ? `${tr.river} · ${tr.section}` : tr.river;
  const r = j.r;
  const range = r.gmin != null ? (r.gmin === r.gmax ? `ideal ${fmt(r.gmin, j.on)}` : `ideal ${nf(r.gmin)}–${fmt(r.gmax, j.on)}`)
    : [r.min != null && `mín. ${fmt(r.min, j.on)}`, r.max != null && `máx. ${fmt(r.max, j.on)}`].filter(Boolean).join(' · ');
  const tdir = trend === 'up' ? ' y subiendo' : trend === 'down' ? ' y bajando' : '';
  return {
    title: `🌊 ${name}`.slice(0, 118),
    body: `Está en su punto: ${j.on === 'q' ? 'caudal' : 'nivel'} ${fmt(j.v, j.on)}${tdir} (${range}, según ${r.src}). Mira la ficha y la previsión antes de salir.`,
    url: tr.url || `/?t=${encodeURIComponent(tr.id)}`,
  };
}

// ------------------------------------------------------------------ acceso a datos

/** Última lectura de cada magnitud de una estación (como /api/flow), y la de ~3 h antes para la tendencia. */
async function lastOf(db, key) {
  const lq = await db.prepare('SELECT t, q FROM flow_readings WHERE key = ?1 AND q IS NOT NULL ORDER BY t DESC LIMIT 1').bind(key).first();
  const lh = await db.prepare('SELECT t, h FROM flow_readings WHERE key = ?1 AND h IS NOT NULL ORDER BY t DESC LIMIT 1').bind(key).first();
  if (!lq && !lh) return null;
  return { key, t: Math.max(lq?.t || 0, lh?.t || 0), q: lq?.q ?? null, tq: lq?.t ?? null, h: lh?.h ?? null, th: lh?.t ?? null };
}
async function trendOf(db, key, j) {
  const col = j.on === 'q' ? 'q' : 'h';
  const p = await db.prepare(`SELECT ${col} AS v FROM flow_readings WHERE key = ?1 AND ${col} IS NOT NULL AND t BETWEEN ?2 AND ?3 ORDER BY ABS(t - ?4) LIMIT 1`)
    .bind(key, j.t - 6 * HOUR, j.t - 1.5 * HOUR, j.t - 3 * HOUR).first();
  if (!p) return null;
  const d = j.v - p.v;
  const moving = j.on === 'q' ? Math.abs(d) > 0.05 && Math.abs(d) / Math.max(Math.abs(p.v), 0.01) > 0.05 : Math.abs(d) > 0.02;
  return moving ? (d > 0 ? 'up' : 'down') : 'flat';
}

let list = null, listAt = 0;
async function alertList(env, request) {
  if (list && Date.now() - listAt < 5 * 60e3) return list;
  const r = await env.ASSETS.fetch(new URL('/data/flow-alerts.json', request.url));
  list = new Map((r.ok ? await r.json() : []).map((x) => [x.id, x]));
  listAt = Date.now();
  return list;
}

/**
 * Cómo está ahora el tramo, para decírselo a quien acaba de activar el aviso (no envía nada ni cambia el
 * estado guardado). Devuelve { level, inRange, value, on, unit, range, t, stale } o null si no hay datos.
 */
export async function flowNow(db, env, request, sid) {
  const tr = (await alertList(env, request)).get(sid);
  if (!tr) return null;
  let last = null;
  for (const key of tr.stations) {
    const l = await lastOf(db, key);
    if (l && (!last || l.t > last.t)) last = l;
  }
  const j = judge(last, tr.ranges);
  if (!j || !j.level) return null;
  const r = j.r;
  return {
    level: j.level, inRange: isIn(j.level), value: j.v, on: j.on, unit: j.on === 'q' ? 'm³/s' : 'm', t: j.t,
    stale: Date.now() - j.t > STALE, src: r.src,
    range: r.gmin != null ? `ideal ${nf(r.gmin)}–${fmt(r.gmax, j.on)}` : [r.min != null && `mín. ${fmt(r.min, j.on)}`, r.max != null && `máx. ${fmt(r.max, j.on)}`].filter(Boolean).join(' · '),
  };
}

/** Evalúa los tramos con aviso por caudal y guarda los mensajes que toca enviar. */
export async function flowAlerts(db, env, request) {
  const dry = new URL(request.url).searchParams.get('dry') === '1';
  const now = Date.now();
  const { results: watched } = await db.prepare('SELECT sid, COUNT(*) AS n FROM follows WHERE flow = 1 GROUP BY sid').all();
  if (!watched.length) return { watched: 0, alerts: [] };
  const tramos = await alertList(env, request);
  const prevRows = new Map(((await db.prepare('SELECT * FROM flow_alerts').all()).results || []).map((r) => [r.sid, r]));
  const alerts = [], checked = [];
  for (const { sid, n } of watched.slice(0, 300)) {
    const tr = tramos.get(sid);
    if (!tr) { checked.push({ sid, skip: 'sin estación con API o sin rango' }); continue; }
    // La estación con la lectura más reciente (como la ficha cuando hay varias).
    let last = null;
    for (const key of tr.stations) {
      const l = await lastOf(db, key);
      if (l && (!last || l.t > last.t)) last = l;
    }
    const j = judge(last, tr.ranges);
    const prev = prevRows.get(sid) || null;
    const d = decide(prev, j, now);
    checked.push({ sid, followers: n, level: j?.level || null, value: j?.v ?? null, prev: prev?.level || null, send: d.send, ...(j && now - j.t > STALE ? { skip: 'lectura antigua' } : {}) });
    if (!d.save || dry) continue;
    if (d.send) {
      const m = message(tr, j, await trendOf(db, last.key, j));
      const r = await db.prepare('INSERT INTO messages (created, title, body, url) VALUES (?, ?, ?, ?) RETURNING id').bind(new Date(now).toISOString(), m.title, m.body.slice(0, 300), m.url).first();
      alerts.push({ sid, messageId: r.id, title: m.title, followers: n });
    }
    await db.prepare('INSERT INTO flow_alerts (sid, level, t, notified) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(sid) DO UPDATE SET level = ?2, t = ?3, notified = COALESCE(?4, notified)')
      .bind(sid, j.level, j.t, d.send ? now : null).run();
  }
  return { watched: watched.length, dry, alerts, checked };
}
