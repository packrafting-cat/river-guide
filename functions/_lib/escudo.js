/**
 * Freno a los envíos masivos sin cuenta (Sergi, 30/12/2026: «siempre hay que validar antes» y que tampoco puedan llenar la revisión).
 * Un tope por IP no basta: un robot cambia de IP en cada envío. Con la sesión abierta no se aplica nada de esto.
 *
 *   1. Pausa: el equipo puede cerrar los envíos sin cuenta desde /admin/revision/.
 *   2. Bloqueos: el navegador o la conexión de algo descartado con «Descartar y bloquear», 7 días.
 *   3. Turnstile (Cloudflare), si están TURNSTILE_SITEKEY y TURNSTILE_SECRET. La página lo resuelve una vez (public/js/humano.js), lo cambia
 *      en POST /api/humano por un pase de una hora y repite el envío.
 *   4. Topes de toda la guía, por hora y por día. Lo que pasa del tope se guarda en «apartados», sin sitio en la lista, o se rechaza. Solo avisan los peligros, agrupados.
 */
import { whoami } from './auth.js';
import { APARTADOS, noticeNew } from './avisos-equipo.js';
import { notifyAdmins } from './push.js';

/** [por hora, por día], entre todas las personas sin cuenta. */
export const TOPES = { peligro: [10, 30], texto: [30, 100], ligero: [60, 300], ruta: [10, 30], foto: [100, 300], ia: [60, 200], alta: [60, 300], correo: [20, 60], codigo: [60, 150] };
export const LIMITES = { apartados: 200, texto: 6000, pase: 3600, usos: 80, bloqueo: 7 * 864e5, guardar: 30 * 864e5, aviso: 12 * 3600e3 };
const HOUR = 3600e3, COOKIE = 'rg_pase', SIEMPRE = ['alta', 'correo', 'codigo']; // con los envíos en pausa hay que poder entrar

const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const ready = new WeakSet();
export async function ensureEscudo(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS escudo_uso (k TEXT NOT NULL, h INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (k, h))'),
    db.prepare('CREATE TABLE IF NOT EXISTS escudo_pases (h TEXT PRIMARY KEY, hasta INTEGER NOT NULL, usos INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS bloqueados (h TEXT PRIMARY KEY, hasta INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS apartados (id INTEGER PRIMARY KEY AUTOINCREMENT, ruta TEXT NOT NULL, body TEXT NOT NULL, cid TEXT, ip TEXT, created TEXT NOT NULL)'),
  ]);
  ready.add(db);
}
/** Estrellas, votos y paladas: vale = 0 hasta que el equipo los da por buenos. Lo de antes del 30/12/2026 y lo enviado con cuenta, 1. */
export async function conVale(db, table) { try { await db.prepare(`ALTER TABLE ${table} ADD COLUMN vale INTEGER NOT NULL DEFAULT 1`).run(); } catch { /* ya existe */ } }
export const anonimo = (cid) => !String(cid || '').startsWith('u:');

// ------------------------------------------------- lo apartado, al pasarlo a revisión
/** Un envío apartado se repite por el camino normal, con la huella de quien lo mandó. */
const repeticiones = new WeakMap();
export const repetir = (request, x) => { repeticiones.set(request, x); return request; };
export const repetida = (request) => repeticiones.get(request) || null;

export const ipHash = async (request) => {
  const again = repetida(request), ip = request.headers.get('cf-connecting-ip') || '';
  return again ? again.ip || '' : ip ? (await sha(`rg-ip:${ip}`)).slice(0, 24) : '';
};

// ------------------------------------------------------------------ ¿es una persona?
// La pública es la que recibe la página: también vale con el nombre TURNSTILE_SITE_KEY, y si por error lleva la secreta (es más larga) no se usa.
export const sitekey = (env) => [env.TURNSTILE_SITEKEY, env.TURNSTILE_SITE_KEY].map((v) => String(v || '').trim()).find((v) => v && v.length < 30) || '';
export const conTurnstile = (env) => !!(sitekey(env) && env.TURNSTILE_SECRET);
/** Solo se exige cuando alguien la ha superado con estas claves: mal configurada (otro dominio, otra clave), dejaría a todo el mundo sin poder enviar. */
const PROBADA = 'humano-probado';
export const probada = async (env, db) => { if (!conTurnstile(env)) return false; await ensureEscudo(db); return (await db.prepare('SELECT v FROM config WHERE k = ?').bind(PROBADA).first())?.v === sitekey(env); };
const leerPase = (request) => (request.headers.get('cookie') || '').match(/(?:^|;\s*)rg_pase=([\w-]{36,64})(?:;|$)/)?.[1] || '';
async function gastarPase(db, request) {
  const p = leerPase(request);
  return !!p && !!(await db.prepare('UPDATE escudo_pases SET usos = usos - 1 WHERE h = ? AND hasta > ? AND usos > 0').bind(await sha(`rg-pase:${p}`), Date.now()).run()).meta.changes;
}
/** POST /api/humano { token } → deja el pase en una cookie. */
export async function canjear(request, env, db, token) {
  if (!conTurnstile(env)) return json({ ok: true });
  if (typeof token !== 'string' || !token || token.length > 2048) return json({ error: 'Falta la comprobación.' }, 400);
  await ensureEscudo(db);
  let r = null;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET.trim(), response: token, remoteip: request.headers.get('cf-connecting-ip') || undefined }),
    });
    r = await res.json();
  } catch (e) { console.error('turnstile:', e?.message); }
  const mal = r?.['error-codes'] || [], prueba = /^[123]x0{10}/.test(env.TURNSTILE_SECRET);
  if (mal.some((x) => /secret/.test(x))) console.error('turnstile: la clave secreta no vale');
  // Si Cloudflare no contesta, o la clave está mal, no se cierra la puerta: un pase corto, y siguen los topes y la revisión.
  const caido = !r || mal.some((x) => /secret|internal-error/.test(x));
  if (!caido && (!r.success || (!prueba && (r.hostname !== new URL(request.url).hostname || r.action !== 'envio')))) return json({ error: 'No hemos podido comprobar que eres una persona. Vuelve a intentarlo o entra con tu cuenta.', code: 'robot' }, 403);
  if (!caido) await db.prepare('INSERT INTO config (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2 WHERE v <> ?2').bind(PROBADA, sitekey(env)).run();
  const pase = crypto.randomUUID();
  await db.prepare('INSERT INTO escudo_pases (h, hasta, usos) VALUES (?, ?, ?)').bind(await sha(`rg-pase:${pase}`), Date.now() + LIMITES.pase * 1000, caido ? 5 : LIMITES.usos).run();
  return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=${pase}; Path=/api/; Max-Age=${LIMITES.pase}; HttpOnly; Secure; SameSite=Strict` });
}

// ------------------------------------------------------------------ la puerta
const PAUSA = 'envios-sin-cuenta';
export const enPausa = async (db) => (await db.prepare('SELECT v FROM config WHERE k = ?').bind(PAUSA).first())?.v === 'no';
export const pausar = (db, si) => db.prepare('INSERT INTO config (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2').bind(PAUSA, si ? 'no' : 'si').run();

const lleno = async (db, cubo, now) => {
  const h = Math.floor(now / HOUR), r = await db.prepare('SELECT COALESCE(SUM(CASE WHEN h = ?2 THEN n END), 0) AS hora, COALESCE(SUM(n), 0) AS dia FROM escudo_uso WHERE k = ?1 AND h > ?3').bind(cubo, h, h - 24).first();
  return r.hora >= TOPES[cubo][0] || r.dia >= TOPES[cubo][1];
};
/** Un solo aviso cada 12 horas mientras dure. */
async function avisarAtaque(db, now) {
  const r = await db.prepare("INSERT INTO config (k, v) VALUES ('aviso-ataque', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1 WHERE CAST(v AS INTEGER) < ?2").bind(String(now), now - LIMITES.aviso).run();
  if (r.meta.changes) await notifyAdmins(db, { title: '🛡️ Muchos envíos seguidos sin cuenta', body: 'Lo que pasa del tope se aparta o se rechaza, sin más avisos. Míralo en la bandeja de revisión, donde también puedes pausar los envíos sin cuenta.', url: '/admin/revision/' }).catch(() => {});
}

/**
 * Se llama con los datos ya comprobados, justo antes de guardar. → null si puede seguir, o la respuesta que hay que devolver.
 * guardar: { ruta, body } si, al pasar del tope, el envío se puede apartar (rutas de APARTABLES, en api/community).
 */
export async function pasar(request, env, db, cubo, { cid = '', guardar = null } = {}) {
  if (repetida(request) || await whoami(request, env)) return null;
  await ensureEscudo(db);
  const now = Date.now(), ip = await ipHash(request);
  if (!SIEMPRE.includes(cubo) && await enPausa(db)) return json({ error: 'Ahora mismo solo se puede enviar con cuenta. Entra o créala en «Mi guía» y vuelve a enviarlo.', code: 'cuenta' }, 403);
  if ((cid || ip) && await db.prepare('SELECT 1 AS x FROM bloqueados WHERE h IN (?, ?) AND hasta > ?').bind(cid || '-', ip || '-', now).first()) return json({ error: 'No se puede enviar desde esta conexión. Si crees que es un error, escríbenos a info@packrafting.cat.', code: 'bloqueado' }, 403);
  const apartar = async (max) => {
    const body = JSON.stringify({ ...guardar.body, cid: undefined }); // el identificador del navegador, solo su huella
    if (body.length > LIMITES.texto) return false;
    const r = await db.prepare('INSERT INTO apartados (ruta, body, cid, ip, created) SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM apartados) < ?6 AND NOT EXISTS (SELECT 1 FROM apartados WHERE ruta = ?1 AND body = ?2)').bind(guardar.ruta, body, cid || '', ip, new Date(now).toISOString(), max).run();
    if (r.meta.changes && guardar.ruta === 'hazard') await noticeNew(db, { title: '⚠️ Aviso de peligro en «Apartados»', body: `Sin comprobar si lo envía una persona. No se ve en la guía. ${[guardar.body.place, guardar.body.text].filter((x) => typeof x === 'string' && x).join(' · ')}`.trim().slice(0, 200), url: APARTADOS }, 'apartado', now).catch((e) => console.error('aviso:', e?.message));
    return !!(r.meta.changes || await db.prepare('SELECT 1 AS x FROM apartados WHERE ruta = ? AND body = ?').bind(guardar.ruta, body).first());
  };
  if (await probada(env, db) && !await gastarPase(db, request)) {
    // Un bloqueador de anuncios (también por DNS) impide la comprobación: el texto se puede mandar igualmente, a «Apartados». Solo los peligros avisan y pueden llenarlo; el resto, la mitad.
    if (guardar && request.headers.get('x-sin-comprobar') === '1' && await apartar(LIMITES.apartados / (guardar.ruta === 'hazard' ? 1 : 2))) return json({ ok: true, pending: true });
    return json({ error: 'Falta comprobar que eres una persona. Vuelve a intentarlo o entra con tu cuenta.', code: 'humano', sitekey: sitekey(env), apartar: !!guardar }, 403);
  }
  if (!await lleno(db, cubo, now)) {
    await db.prepare('INSERT INTO escudo_uso (k, h, n) VALUES (?, ?, 1) ON CONFLICT(k, h) DO UPDATE SET n = n + 1').bind(cubo, Math.floor(now / HOUR)).run();
    return null;
  }
  await avisarAtaque(db, now);
  if (guardar && await apartar(LIMITES.apartados)) return json({ ok: true, pending: true });
  return json({ error: 'Estamos recibiendo muchos envíos. Prueba dentro de una hora o entra con tu cuenta y envíalo ahora.', code: 'tope' }, 429);
}

/** Navegadores y conexiones que no pueden enviar durante una semana. Nunca una cuenta. */
export async function bloquear(db, huellas, now = Date.now()) {
  await ensureEscudo(db);
  const list = [...new Set(huellas)].filter((h) => h && anonimo(h));
  for (const h of list) await db.prepare('INSERT INTO bloqueados (h, hasta) VALUES (?1, ?2) ON CONFLICT(h) DO UPDATE SET hasta = ?2').bind(h, now + LIMITES.bloqueo).run();
  return list.length;
}
/** Lo caducado. La llama la limpieza de cada seis horas. */
export async function limpiarEscudo(db, now = Date.now()) {
  await ensureEscudo(db);
  await db.batch([
    db.prepare('DELETE FROM escudo_uso WHERE h < ?').bind(Math.floor(now / HOUR) - 24),
    db.prepare('DELETE FROM escudo_pases WHERE hasta < ?').bind(now),
    db.prepare('DELETE FROM bloqueados WHERE hasta < ?').bind(now),
    db.prepare('DELETE FROM apartados WHERE created < ?').bind(new Date(now - LIMITES.guardar).toISOString()),
  ]);
}
