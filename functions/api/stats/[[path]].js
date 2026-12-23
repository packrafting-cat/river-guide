/**
 * Estadísticas de visitas (tarea 75). Dos fuentes:
 *
 *  1. Cloudflare Web Analytics (sin cookies). Se activa en Pages → Metrics → Web Analytics, que
 *     inserta el script de medición en cada página. Aquí se leen sus datos con la API GraphQL.
 *     Variables en Cloudflare Pages (Settings → Variables and Secrets):
 *       CF_API_TOKEN     token de API con el permiso «Account · Account Analytics · Read»
 *       CF_ACCOUNT_ID    id de la cuenta de Cloudflare
 *       CF_WA_SITE_TAG   (opcional) «site tag» del sitio de Web Analytics; si falta, se filtra por el dominio
 *
 *  2. Contador propio de fichas de tramo en la D1 (binding DB). Web Analytics no ve qué tramo se abre
 *     en el mapa (va en ?t=…), así que el mapa y la ficha completa avisan aquí. Sin IP, sin cookies,
 *     sin identificador: solo día, tramo, vía y número de aperturas. Con la sesión abierta se apunta además en la
 *     actividad de esa cuenta, en otras tablas (_lib/activity.js).
 *
 *  3. De dónde vienen: tablas visit_sources (visitas por fuente) y tramo_sources (fichas por cómo se abren y fuente).
 *     El navegador manda solo el nombre de la fuente (public/js/origen-modelo.js), sin la dirección anterior.
 *
 *   POST /api/stats/hit        → { id, via: 'mapa' | 'ficha', from: 'fuera' | 'mapa' | 'guia', src }   (público)
 *   POST /api/stats/visit      → { src }                         (público)
 *   GET  /api/stats?days=30    → { web, tramos, config }         (zona «estadisticas»)
 */
import { deny, whoami } from '../../_lib/auth.js';
import { riverReader, seenSection } from '../../_lib/activity.js';
import { isSource } from '../../../public/js/origen-modelo.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const SID = /^[a-z0-9-]{1,140}$/;
const VIAS = new Set(['mapa', 'ficha']), FROM = new Set(['fuera', 'mapa', 'guia']);
const MAX_WEBS = 150; // webs distintas que se apuntan por su nombre cada día; el resto, juntas
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|httpclient|facebookexternalhit/i;
const HOST = 'kayak-whitewater-river-guide.packrafting.cat';
const day = (d) => d.toISOString().slice(0, 10);

async function ensure(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS tramo_views (
    day TEXT, id TEXT, via TEXT, n INTEGER, PRIMARY KEY (day, id, via))`).run();
}
async function ensureSources(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS visit_sources (day TEXT, src TEXT, n INTEGER, PRIMARY KEY (day, src))').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS tramo_sources (day TEXT, id TEXT, how TEXT, src TEXT, n INTEGER, PRIMARY KEY (day, id, how, src))').run();
}
/** La fuente, si es de las conocidas. Quien quiera llenar la tabla de webs inventadas se queda en «otras». */
async function cleanSource(db, src, today) {
  if (!isSource(src)) return null;
  if (!src.startsWith('web:') || await db.prepare('SELECT 1 AS n FROM visit_sources WHERE day = ? AND src = ?').bind(today, src).first()) return src;
  const { n } = await db.prepare("SELECT COUNT(*) AS n FROM visit_sources WHERE day = ? AND src LIKE 'web:%'").bind(today).first();
  return n < MAX_WEBS ? src : 'web:otras.webs';
}
async function visit(request, env) {
  if (!env.DB || BOT.test(request.headers.get('user-agent') || '')) return json({ ok: true });
  const b = await request.json().catch(() => ({})), today = day(new Date());
  await ensureSources(env.DB);
  const src = b?.src === 'guia' ? null : await cleanSource(env.DB, b?.src, today);
  if (!src) return json({ error: 'datos' }, 400);
  await env.DB.prepare('INSERT INTO visit_sources (day, src, n) VALUES (?, ?, 1) ON CONFLICT(day, src) DO UPDATE SET n = n + 1').bind(today, src).run();
  return json({ ok: true });
}
async function sources(env, since) {
  if (!env.DB) return { visits: [], opened: [], tramos: [], first: null };
  await ensureSources(env.DB);
  const all = async (q) => (await env.DB.prepare(q).bind(since).all()).results;
  return {
    visits: await all('SELECT src, SUM(n) AS n FROM visit_sources WHERE day >= ? GROUP BY src ORDER BY n DESC LIMIT 200'),
    opened: await all('SELECT src, SUM(n) AS n, SUM(CASE WHEN how = \'fuera\' THEN n ELSE 0 END) AS direct FROM tramo_sources WHERE day >= ? GROUP BY src ORDER BY n DESC LIMIT 200'),
    tramos: await all('SELECT id, how, src, SUM(n) AS n FROM tramo_sources WHERE day >= ?1 AND id IN (SELECT id FROM tramo_views WHERE day >= ?1 GROUP BY id ORDER BY SUM(n) DESC, id LIMIT 100) GROUP BY id, how, src'),
    first: (await env.DB.prepare('SELECT MIN(day) AS d FROM visit_sources').first())?.d || null,
  };
}

async function hit(request, env) {
  if (!env.DB) return json({ ok: false }, 200);
  if (BOT.test(request.headers.get('user-agent') || '')) return json({ ok: true });
  let b = {};
  try { b = JSON.parse(await request.text()); } catch { return json({ error: 'json' }, 400); }
  const id = String(b.id || ''); const via = String(b.via || '');
  if (!SID.test(id) || !VIAS.has(via)) return json({ error: 'datos' }, 400);
  await ensure(env.DB);
  await env.DB.prepare(`INSERT INTO tramo_views (day, id, via, n) VALUES (?, ?, ?, 1)
    ON CONFLICT(day, id, via) DO UPDATE SET n = n + 1`).bind(day(new Date()), id, via).run();
  if (FROM.has(b.from)) {
    await ensureSources(env.DB);
    const src = await cleanSource(env.DB, b.src, day(new Date()));
    if (src) await env.DB.prepare('INSERT INTO tramo_sources (day, id, how, src, n) VALUES (?, ?, ?, ?, 1) ON CONFLICT(day, id, how, src) DO UPDATE SET n = n + 1').bind(day(new Date()), id, b.from, src).run();
  }
  const who = await whoami(request, env);
  if (who?.id) await seenSection(env.DB, who.id, id, riverReader(env, request)).catch((e) => console.error('actividad:', e?.message));
  return json({ ok: true });
}

async function tramos(env, since) {
  if (!env.DB) return { error: 'Falta la base de datos D1 (binding DB)' };
  await ensure(env.DB);
  const top = await env.DB.prepare(`SELECT id, SUM(CASE WHEN via='mapa' THEN n ELSE 0 END) AS mapa,
      SUM(CASE WHEN via='ficha' THEN n ELSE 0 END) AS ficha, SUM(n) AS total
    FROM tramo_views WHERE day >= ? GROUP BY id ORDER BY total DESC, id LIMIT 100`).bind(since).all();
  const daily = await env.DB.prepare('SELECT day, SUM(n) AS n FROM tramo_views WHERE day >= ? GROUP BY day ORDER BY day').bind(since).all();
  const tot = await env.DB.prepare('SELECT COUNT(DISTINCT id) AS ids, COALESCE(SUM(n),0) AS n FROM tramo_views WHERE day >= ?').bind(since).first();
  return { top: top.results, daily: daily.results, distinct: tot?.ids || 0, total: tot?.n || 0 };
}

async function gql(env, query, variables) {
  const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.CF_API_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors?.length) throw new Error(j.errors?.map((e) => e.message).join('; ') || `HTTP ${r.status}`);
  return j.data;
}

/**
 * Filtro del sitio: por el dominio de la guía (no hace falta saber el «site tag» de Web Analytics).
 * Si se define CF_WA_SITE_TAG, se usa ese sitio en su lugar.
 */
const siteFilter = (env) => (env.CF_WA_SITE_TAG ? { siteTag: env.CF_WA_SITE_TAG } : { requestHost: HOST });

const GROUPS = {
  daily: 'date', pages: 'requestPath', countries: 'countryName', referers: 'refererHost',
  devices: 'deviceType', browsers: 'userAgentBrowser',
};

async function web(env, sinceDate, until) {
  if (!env.CF_API_TOKEN || !env.CF_ACCOUNT_ID) {
    return { error: 'Faltan las variables CF_API_TOKEN y CF_ACCOUNT_ID en Cloudflare Pages (pasos en /admin/estadisticas/ → «Cómo funciona»)' };
  }
  try {
    const site = siteFilter(env);
    const skipped = [];
    const out = Object.fromEntries(Object.keys(GROUPS).map((k) => [k, new Map()]));
    const totals = { views: 0, visits: 0 };
    // La API limita el intervalo de cada consulta: se pide en tramos de 30 días y se suman.
    for (let a = new Date(sinceDate); a < until; a = new Date(a.getTime() + 30 * 864e5)) {
      const b = new Date(Math.min(a.getTime() + 30 * 864e5, until.getTime()));
      const parts = Object.entries(GROUPS).map(([k, dim]) => `${k}: rumPageloadEventsAdaptiveGroups(limit: ${k === 'daily' ? 100 : 60}, filter: $f, orderBy: [${k === 'daily' ? 'date_ASC' : 'count_DESC'}]) { count sum { visits } dimensions { v: ${dim} } }`).join('\n');
      const q = `query($acc: string!, $f: AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject!) {
        viewer { accounts(filter: { accountTag: $acc }) {
          total: rumPageloadEventsAdaptiveGroups(limit: 1, filter: $f) { count sum { visits } }
          ${parts}
        } } }`;
      const f = { ...site, datetime_geq: a.toISOString(), datetime_lt: b.toISOString() };
      let acc;
      try {
        acc = (await gql(env, q, { acc: env.CF_ACCOUNT_ID, f })).viewer.accounts[0];
      } catch (e) {
        // Los datos antiguos pueden estar fuera de lo que guarda Web Analytics: se salta ese tramo y se avisa.
        // Si falla también el tramo más reciente, el problema es otro (permiso, token…).
        if (b.getTime() < until.getTime()) { skipped.push(`${day(a)}–${day(b)}: ${e.message}`); continue; }
        throw e;
      }
      const t = acc.total?.[0];
      if (t) { totals.views += t.count || 0; totals.visits += t.sum?.visits || 0; }
      for (const k of Object.keys(GROUPS)) {
        for (const g of acc[k] || []) {
          const key = g.dimensions?.v ?? '';
          const m = out[k]; const cur = m.get(key) || { views: 0, visits: 0 };
          cur.views += g.count || 0; cur.visits += g.sum?.visits || 0; m.set(key, cur);
        }
      }
    }
    const list = (m, sort = true) => {
      const arr = [...m.entries()].map(([k, v]) => ({ k, ...v }));
      return sort ? arr.sort((x, y) => y.views - x.views) : arr.sort((x, y) => (x.k < y.k ? -1 : 1));
    };
    return {
      site: env.CF_WA_SITE_TAG || HOST, totals, skipped,
      daily: list(out.daily, false), pages: list(out.pages).slice(0, 60), countries: list(out.countries).slice(0, 40),
      referers: list(out.referers).slice(0, 40), devices: list(out.devices), browsers: list(out.browsers).slice(0, 15),
    };
  } catch (e) {
    return { error: `Cloudflare Web Analytics: ${e.message}` };
  }
}

export async function onRequest({ request, env, params }) {
  const path = (params.path || []).join('/');
  if (path === 'hit') {
    if (request.method !== 'POST') return json({ error: 'método' }, 405);
    return hit(request, env);
  }
  if (path === 'visit') return request.method === 'POST' ? visit(request, env) : json({ error: 'método' }, 405);
  if (path !== '' || request.method !== 'GET') return json({ error: 'no encontrado' }, 404);
  const no = await deny(request, env, 'estadisticas');
  if (no) return no;
  const days = Math.min(Math.max(parseInt(new URL(request.url).searchParams.get('days'), 10) || 30, 1), 366);
  const until = new Date();
  const since = new Date(until.getTime() - days * 864e5);
  const [w, t, src] = await Promise.all([web(env, since, until), tramos(env, day(since)), sources(env, day(since))]);
  return json({
    days, since: day(since), web: w, tramos: t, sources: src,
    config: { token: !!env.CF_API_TOKEN, account: !!env.CF_ACCOUNT_ID, site: !!env.CF_WA_SITE_TAG, db: !!env.DB },
  });
}
