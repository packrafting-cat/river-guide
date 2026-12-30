/**
 * Quién gasta las peticiones a functions/ y la D1 (GET /api/uso). Cloudflare, en su plan sin registros por zona, no dice qué
 * robot abre qué. Aquí se apunta 1 de cada SAMPLE peticiones, sumadas por hora: grupo de dirección, robot o navegador,
 * y operador de red. Sin IP, sin cookies, sin la dirección completa ni el «user agent» entero. Se borra a los KEEP días.
 */
const SAMPLE = 20, KEEP = 7, DAY = 864e5;
const hourOf = (t) => new Date(t).toISOString().slice(0, 13);
const LANG = /^\/(en|ca|fr|it|pl)(?=\/|$)/;

/** «/en/rios/x/y/» → «/en/rios/»; «/pl/?t=x» → «/pl/?t»; «/api/flow/levels» → «/api/flow/levels»; una estación → «/api/flow/…». */
export function routeOf(url) {
  const u = new URL(url), p = u.pathname, lang = p.match(LANG)?.[0] || '', rest = p.slice(lang.length).split('/').filter(Boolean);
  if (rest[0] === 'api') {
    const known = /^(levels|refresh|rivermap|status|sources|day|me|stats|hazards|credits|tramo|descents|visit|hit|page|proximas|enviar)$/;
    return `/api/${[rest[1], rest[2] && (known.test(rest[2]) && (rest.length === 3 || rest[1] !== 'flow') ? rest[2] : '…')].filter(Boolean).join('/')}`.slice(0, 60);
  }
  const q = [...u.searchParams.keys()][0];
  return `${lang}/${rest[0] ? `${rest[0].slice(0, 30)}/` : ''}${q ? `?${q.slice(0, 20)}` : ''}`;
}
/** Nombre del robot, o «navegador» si dice serlo (un robot puede mentir: para eso está la red). */
export function agentOf(ua) {
  const s = String(ua || '');
  if (!s) return 'sin nombre';
  const bot = s.match(/[\w.-]*(?:bot|crawler|spider|slurp|externalagent|externalhit|fetcher|headless|lighthouse|preview|GoogleOther|Google-[A-Z][\w-]+|ChatGPT-User|Claude-\w+|Perplexity-\w+|TheRiverGuide-cron)[\w-]*/i);
  if (bot) return bot[0].slice(0, 40);
  if (/^Mozilla\/5\.0 .*(Chrome|Safari|Firefox|Gecko)/.test(s)) return 'navegador';
  return s.split(/[\s/(]/)[0].slice(0, 40) || 'otro';
}

const ready = new WeakSet();
async function ensure(db) {
  if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS uso (h TEXT, ruta TEXT, quien TEXT, red TEXT, n INTEGER, PRIMARY KEY (h, ruta, quien, red)) WITHOUT ROWID').run();
  ready.add(db);
}
async function save(db, request) {
  await ensure(db);
  const now = Date.now(), { asOrganization: org, asn, country } = request.cf || {};
  const red = `${String(org || '?').slice(0, 60)} (AS${asn || '?'}, ${country || '?'})`; // con el número y el país se puede frenar en Cloudflare
  await db.prepare('INSERT INTO uso (h, ruta, quien, red, n) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(h, ruta, quien, red) DO UPDATE SET n = n + ?5')
    .bind(hourOf(now), routeOf(request.url), agentOf(request.headers.get('user-agent')), red, SAMPLE).run();
  if (Math.random() < 0.01) await db.prepare('DELETE FROM uso WHERE h < ?1').bind(hourOf(now - KEEP * DAY)).run();
}
/** Apunta la petición, si le toca, sin hacerla esperar. Un fallo aquí nunca afecta a la respuesta. */
export function note({ request, env, waitUntil }, dice = Math.random) {
  if (!env.DB || dice() >= 1 / SAMPLE) return;
  waitUntil(save(env.DB, request).catch((e) => console.error('uso:', e?.message)));
}

/** Lo apuntado en las últimas `hours` horas. Es público: las redes con menos del 2 % salen juntas, para no señalar a nadie. */
export async function usage(db, hours = 24) {
  await ensure(db);
  const since = hourOf(Date.now() - hours * 36e5);
  const { results } = await db.prepare('SELECT h, ruta, quien, red, n FROM uso WHERE h >= ?1').bind(since).all();
  const total = results.reduce((a, r) => a + r.n, 0);
  const top = (key, min = 0) => {
    const m = new Map();
    for (const r of results) m.set(key(r), (m.get(key(r)) || 0) + r.n);
    const big = [...m].filter(([, n]) => n >= total * min).sort((a, b) => b[1] - a[1]), rest = total - big.reduce((a, [, n]) => a + n, 0);
    return Object.fromEntries([...big.slice(0, 40), ...(rest ? [['resto', rest]] : [])]);
  };
  return { desde: since, muestra: `1 de ${SAMPLE}`, total, horas: top((r) => r.h), robots: top((r) => r.quien), rutas: top((r) => r.ruta), redes: top((r) => `${r.red} · ${r.quien}`, 0.02), detalle: top((r) => `${r.quien} · ${r.ruta}`) };
}
