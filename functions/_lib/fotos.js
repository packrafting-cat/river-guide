/**
 * Fotos subidas desde la guía. Aquí nunca está la imagen: los archivos van del navegador a Google Drive y en la D1 queda solo la referencia.
 *   casa «socio»: el Drive del socio (su cuenta @packrafting.cat). Sube con su propio permiso, que el servidor no ve ni guarda.
 *   casa «app»: el Drive de la cuenta de la guía, para quien no tiene cuenta de socio o prefiere no entrar en ella. El servidor abre la subida y el navegador manda el archivo.
 * De cada foto hay dos archivos: el original, que no se comparte nunca, y una copia para la web, sin ubicación ni otros datos de la cámara.
 * Públicas por defecto (vis «si»): se comparte por enlace solo la copia. Con vis «no» no se comparte ninguna y solo la ve quien la subió.
 */
import { now, random, sha } from './auth.js';
import { accountId } from './accounts.js';
import { open, seal } from './emails.js';
import { CTX, DRIVE_ID, MAX_ORIGINAL, MAX_WEB, TIPOS } from '../../public/js/fotos-modelo.js';

const OAUTH = 'https://oauth2.googleapis.com/token', API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const TIED = 'fotos-app', DAY = 86400e3;
export const LIMITE = { cuenta: 400, sin: 60 };
const no = (error, status = 400, code) => ({ error, status, code });
const iso = (t = Date.now()) => new Date(t).toISOString();
const plain = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

const ready = new WeakSet();
export async function ensureFotos(db) {
  if (ready.has(db)) return;
  await db.batch([
    // quien: «u:<cuenta>» o la huella del navegador · estado: subiendo, rev (por revisar), ok, no · t: cuándo se hizo · ctx: a qué va (tramo:…, descenso:…)
    db.prepare("CREATE TABLE IF NOT EXISTS fotos (id TEXT PRIMARY KEY, quien TEXT, casa TEXT NOT NULL, orig TEXT NOT NULL DEFAULT '', web TEXT NOT NULL DEFAULT '', w INTEGER NOT NULL, h INTEGER NOT NULL, t INTEGER, ctx TEXT NOT NULL, vis TEXT NOT NULL, estado TEXT NOT NULL, autor TEXT NOT NULL DEFAULT '', pie TEXT NOT NULL DEFAULT '', ip TEXT NOT NULL DEFAULT '', created TEXT NOT NULL)"),
    db.prepare('CREATE INDEX IF NOT EXISTS fotos_ctx ON fotos (ctx, estado, vis)'), db.prepare('CREATE INDEX IF NOT EXISTS fotos_quien ON fotos (quien)'),
    db.prepare('CREATE TABLE IF NOT EXISTS fotos_app (id INTEGER PRIMARY KEY CHECK (id = 1), enc TEXT NOT NULL, address TEXT NOT NULL, folder TEXT NOT NULL, created INTEGER NOT NULL)'),
  ]);
  ready.add(db);
}
/** Al borrar la cuenta: fuera las privadas; las públicas se quedan sin nombre. Los archivos del Drive del socio son suyos y no se tocan. */
export const fotosOnDelete = ["DELETE FROM fotos WHERE quien = ? AND (vis = 'no' OR estado <> 'ok')", "UPDATE fotos SET quien = NULL, autor = '', ip = '' WHERE quien = ?"];

// ------------------------------------------------------------------ cuenta de la guía
async function oauth(env, body) {
  const r = await fetch(OAUTH, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...body }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`google: ${j.error || r.status}`), { google: j.error });
  return j;
}
let cached = null;
export const forgetToken = () => { cached = null; };
async function appToken(db, env) {
  const row = await db.prepare('SELECT enc FROM fotos_app WHERE id = 1').first();
  if (!row) return null;
  if (cached?.enc === row.enc && cached.until > Date.now()) return cached.token;
  const j = await oauth(env, { grant_type: 'refresh_token', refresh_token: await open(env, row.enc, TIED) });
  cached = { enc: row.enc, token: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 };
  return cached.token;
}
async function drive(token, path, { method = 'GET', body, raw } = {}) {
  const r = await fetch(`${API}/${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  if (raw) return r;
  if (!r.ok) throw new Error(`drive ${method} ${r.status}`);
  return r.status === 204 ? {} : r.json();
}
/** Conecta la cuenta de la guía con el código que da Google en la ventana emergente. El permiso duradero se guarda cifrado. */
export async function conectar(db, env, code) {
  if (typeof code !== 'string' || code.length > 1000) return no('Falta el código de Google.');
  let j;
  try { j = await oauth(env, { grant_type: 'authorization_code', code, redirect_uri: 'postmessage' }); } catch { return no('Google no ha aceptado la conexión. Vuelve a intentarlo.', 502); }
  if (!j.refresh_token) return no('Google no ha dado un permiso duradero. Quita el acceso de la guía en la cuenta de Google y repite.', 409);
  const { user } = await drive(j.access_token, 'about?fields=user(emailAddress)');
  if (!/@packrafting\.cat$/i.test(user?.emailAddress || '')) return no('Tiene que ser una cuenta de @packrafting.cat.', 409);
  const antes = await db.prepare('SELECT address, folder FROM fotos_app WHERE id = 1').first();
  const folder = antes?.address === user.emailAddress ? antes.folder : (await drive(j.access_token, 'files?fields=id', { method: 'POST', body: { name: 'The River Guide · fotos', mimeType: 'application/vnd.google-apps.folder' } })).id;
  await db.prepare('INSERT INTO fotos_app (id, enc, address, folder, created) VALUES (1, ?1, ?2, ?3, ?4) ON CONFLICT (id) DO UPDATE SET enc = ?1, address = ?2, folder = ?3, created = ?4').bind(await seal(env, j.refresh_token, TIED), user.emailAddress, folder, now()).run();
  forgetToken();
  return { ok: true, address: user.emailAddress };
}
export const cuentaApp = async (db) => (await db.prepare('SELECT address FROM fotos_app WHERE id = 1').first())?.address || '';

// ------------------------------------------------------------------ altas
const leer = (x) => {
  const w = Math.round(Number(x?.w)), h = Math.round(Number(x?.h)), t = Number.isFinite(x?.t) && x.t > 0 && x.t < Date.now() + DAY ? Math.round(x.t) : null;
  return w > 0 && h > 0 && w < 40000 && h < 40000 ? { w, h, t, vis: x.vis === 'no' ? 'no' : 'si', pie: plain(x.pie, 200) } : null;
};
export const ipOf = async (request) => { const ip = request.headers.get('cf-connecting-ip'); return ip ? (await sha(`rg-fotos:${ip}`)).slice(0, 24) : ''; };
async function cabe(db, { quien, cuenta, ip }, n) {
  const desde = iso(Date.now() - DAY);
  const r = cuenta ? await db.prepare('SELECT COUNT(*) AS n FROM fotos WHERE quien = ? AND created > ?').bind(quien, desde).first()
    : await db.prepare("SELECT COUNT(*) AS n FROM fotos WHERE (quien = ?1 OR (ip <> '' AND ip = ?2)) AND created > ?3").bind(quien, ip, desde).first();
  return r.n + n <= (cuenta ? LIMITE.cuenta : LIMITE.sin);
}
const insertar = (db, f) => db.prepare('INSERT INTO fotos (id, quien, casa, orig, web, w, h, t, ctx, vis, estado, autor, pie, ip, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .bind(f.id, f.quien, f.casa, f.orig || '', f.web || '', f.w, f.h, f.t, f.ctx, f.vis, f.estado, f.autor || '', f.pie, f.ip || '', iso());

/** El socio ya la ha subido a su Drive: solo se apunta. */
export async function apuntar(db, who, { ctx, fotos }) {
  if (!CTX.test(ctx || '')) return no('No sabemos a qué va esta foto.');
  if (!Array.isArray(fotos) || !fotos.length || fotos.length > 50) return no('De 1 a 50 fotos por envío.');
  const quien = accountId(who.id), list = fotos.map((x) => { const f = leer(x); return f && DRIVE_ID.test(x.orig || '') && DRIVE_ID.test(x.web || '') && x.orig !== x.web ? { ...f, orig: x.orig, web: x.web } : null; });
  if (list.includes(null)) return no('Una de las fotos no es válida.');
  if (!await cabe(db, { quien, cuenta: true }, list.length)) return no('Has llegado al límite de fotos de hoy. Sigue mañana.', 429);
  const out = list.map((f) => ({ ...f, id: random(12), quien, casa: 'socio', ctx, estado: 'ok', autor: who.name }));
  await db.batch(out.map((f) => insertar(db, f)));
  return { fotos: out.map(({ id }) => id) };
}
async function sesion(token, origin, folder, { name, type, size, id, parte }) {
  // Con Origin, Google deja que el navegador mande el archivo a esa dirección, que vale para este archivo y nada más.
  const r = await fetch(`${UP}/files?uploadType=resumable&fields=id`, { method: 'POST', headers: { authorization: `Bearer ${token}`, origin, 'content-type': 'application/json', 'x-upload-content-type': type, 'x-upload-content-length': String(size) }, body: JSON.stringify({ name, parents: [folder], appProperties: { rg: id, parte } }) });
  const url = r.headers.get('location');
  if (!r.ok || !url) throw new Error(`subida ${r.status}`);
  return url;
}
/** Quien no tiene cuenta de socio: el servidor abre la subida al Drive de la guía. Lo público espera a que lo revise el equipo, salvo si es de un socio. */
export async function abrir(db, env, { quien, who, ip, origin }, b) {
  const f = leer(b), size = Math.round(Number(b.size)), web = Math.round(Number(b.web));
  if (!CTX.test(b.ctx || '') || !f) return no('Esta foto no es válida.');
  if (!TIPOS.includes(b.type) || !(size > 0)) return no('Solo se admiten fotos JPG, PNG o WebP.');
  if (size > MAX_ORIGINAL || !(web > 0 && web <= MAX_WEB)) return no('Esta foto pesa demasiado.', 413);
  if (f.vis === 'no' && !who?.id) return no('Para guardar fotos solo para ti, crea una cuenta en la guía.', 401);
  if (!await cabe(db, { quien, cuenta: !!who?.id, ip }, 1)) return no('Has llegado al límite de fotos de hoy. Sigue mañana.', 429);
  const token = await appToken(db, env), app = await db.prepare('SELECT folder FROM fotos_app WHERE id = 1').first();
  if (!token) return no('Ahora no se pueden subir fotos.', 503, 'off');
  const id = random(12), ext = b.type.split('/')[1].replace('jpeg', 'jpg'), base = `${b.ctx.replace(/[^\w-]+/g, '_').slice(0, 80)}_${id}`;
  const [orig, copia] = await Promise.all([sesion(token, origin, app.folder, { name: `${base}.${ext}`, type: b.type, size, id, parte: 'o' }), sesion(token, origin, app.folder, { name: `${base}_web.jpg`, type: 'image/jpeg', size: web, id, parte: 'w' })]);
  await insertar(db, { ...f, id, quien, casa: 'app', ctx: b.ctx, estado: 'subiendo', autor: who?.name || plain(b.autor, 60), ip: who?.id ? '' : ip }).run();
  return { id, orig, web: copia };
}
/** Los dos archivos han llegado: se comprueba con Google que son los de esta foto antes de darla por buena. */
export async function cerrar(db, env, { quien, who, socio }, id, b) {
  const f = await db.prepare("SELECT * FROM fotos WHERE id = ? AND quien = ? AND casa = 'app' AND estado = 'subiendo'").bind(id, quien).first();
  if (!f) return no('No encontramos esta foto.', 404);
  if (!DRIVE_ID.test(b.orig || '') || !DRIVE_ID.test(b.web || '')) return no('La subida no ha terminado bien.');
  const token = await appToken(db, env);
  if (!token) return no('Ahora no se pueden subir fotos.', 503, 'off');
  for (const [file, parte, max] of [[b.orig, 'o', MAX_ORIGINAL], [b.web, 'w', MAX_WEB]]) {
    const x = await drive(token, `files/${file}?fields=size,mimeType,trashed,appProperties`).catch(() => null);
    if (!x || x.trashed || x.appProperties?.rg !== id || x.appProperties?.parte !== parte || !TIPOS.includes(x.mimeType) || !(Number(x.size) > 0 && Number(x.size) <= max)) return no('La subida no ha terminado bien.');
  }
  const estado = f.vis === 'no' || socio || (who && who.role !== 'user') ? 'ok' : 'rev';
  await db.prepare('UPDATE fotos SET orig = ?, web = ?, estado = ? WHERE id = ?').bind(b.orig, b.web, estado, id).run();
  if (estado === 'ok' && f.vis === 'si') await compartir(token, b.web, true);
  return { id, estado };
}
/** Da o quita el enlace público de la copia para la web. Solo en el Drive de la guía: en el suyo lo hace el socio. */
async function compartir(token, file, si) {
  if (si) return drive(token, `files/${file}/permissions?fields=id`, { method: 'POST', body: { role: 'reader', type: 'anyone' } });
  const r = await drive(token, `files/${file}/permissions/anyoneWithLink`, { method: 'DELETE', raw: true });
  if (!r.ok && r.status !== 404) throw new Error(`permiso ${r.status}`);
}

// ------------------------------------------------------------------ ver, cambiar y quitar
const src = (web) => `https://lh3.googleusercontent.com/d/${web}`;
const vista = (f) => ({ id: f.id, src: src(f.web), w: f.w, h: f.h, t: f.t, pie: f.pie, autor: f.autor });
export async function publicas(db, ctx) {
  if (!CTX.test(ctx || '')) return no('no encontrado', 404);
  return { fotos: (await db.prepare("SELECT * FROM fotos WHERE ctx = ? AND estado = 'ok' AND vis = 'si' ORDER BY COALESCE(t, 0) DESC, created DESC LIMIT 300").bind(ctx).all()).results.map(vista) };
}
const propia = (f) => ({ ...vista(f), src: f.vis === 'si' && f.estado === 'ok' ? src(f.web) : f.casa === 'app' ? `/api/fotos/ver/${f.id}` : '', web: f.web, orig: f.orig, ctx: f.ctx, casa: f.casa, vis: f.vis, estado: f.estado });
export const mias = async (db, quien) => ({ fotos: (await db.prepare("SELECT * FROM fotos WHERE quien = ? AND estado <> 'subiendo' ORDER BY created DESC LIMIT 500").bind(quien).all()).results.map(propia) });
const mia = (db, id, quien) => db.prepare("SELECT * FROM fotos WHERE id = ? AND quien = ? AND estado <> 'subiendo'").bind(id, quien).first();

export async function cambiar(db, env, { quien, who, socio }, id, b) {
  const f = await mia(db, id, quien);
  if (!f) return no('Esta foto ya no está.', 404);
  const vis = ['si', 'no'].includes(b.vis) ? b.vis : f.vis, pie = b.pie === undefined ? f.pie : plain(b.pie, 200);
  // Al esconderla, primero deja de salir en la guía y después se quita el enlace; al enseñarla, al revés.
  // Una privada del Drive de la guía no la ha revisado nadie: al hacerla pública, pasa por el equipo.
  const estado = f.casa === 'app' && f.vis === 'no' && vis === 'si' && !socio && !(who && who.role !== 'user') ? 'rev' : f.estado;
  const guardar = () => db.prepare('UPDATE fotos SET vis = ?, pie = ?, estado = ? WHERE id = ?').bind(vis, pie, estado, id).run();
  if (vis === 'no') await guardar();
  if (vis !== f.vis && f.casa === 'app' && estado === 'ok') await compartir(await appToken(db, env), f.web, vis === 'si');
  if (vis === 'si') await guardar();
  return { ok: true, estado };
}
export async function quitar(db, env, quien, id) {
  const f = await mia(db, id, quien);
  if (!f) return no('Esta foto ya no está.', 404);
  await db.prepare('DELETE FROM fotos WHERE id = ?').bind(id).run();
  if (f.casa === 'app') await papelera(db, env, f);
  return { ok: true };
}
async function papelera(db, env, f) {
  const token = await appToken(db, env);
  await compartir(token, f.web, false).catch((e) => console.error('fotos:', e.message));
  for (const x of [f.orig, f.web]) await drive(token, `files/${x}?fields=id`, { method: 'PATCH', body: { trashed: true } }).catch((e) => console.error('fotos:', e.message));
}
/** Las que no son públicas y están en el Drive de la guía: solo para quien las subió o para quien las revisa. */
export async function ver(db, env, id, { quien, equipo }) {
  const f = await db.prepare("SELECT * FROM fotos WHERE id = ? AND casa = 'app' AND web <> ''").bind(id).first();
  if (!f || !(f.quien === quien || (equipo && f.vis === 'si'))) return null;
  const r = await drive(await appToken(db, env), `files/${f.web}?alt=media`, { raw: true });
  return r.ok ? new Response(r.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' } }) : null;
}
export const pendientes = async (db) => ({ fotos: (await db.prepare("SELECT * FROM fotos WHERE estado = 'rev' AND vis = 'si' ORDER BY created LIMIT 200").all()).results.map((f) => ({ ...vista(f), src: `/api/fotos/ver/${f.id}`, ctx: f.ctx })) });
export async function revisar(db, env, id, si) {
  const f = await db.prepare("SELECT * FROM fotos WHERE id = ? AND estado = 'rev'").bind(id).first();
  if (!f) return no('Esta foto ya está revisada.', 404);
  if (si && f.vis === 'si') await compartir(await appToken(db, env), f.web, true);
  await db.prepare('UPDATE fotos SET estado = ? WHERE id = ?').bind(si ? 'ok' : 'no', id).run();
  if (!si) await papelera(db, env, f);
  return { ok: true };
}
/** El equipo puede quitar de la guía cualquier foto pública. La del Drive de un socio sigue en su Drive. */
export async function retirar(db, env, id) {
  const f = await db.prepare("SELECT * FROM fotos WHERE id = ? AND estado = 'ok' AND vis = 'si'").bind(id).first();
  if (!f) return no('Esta foto ya no está.', 404);
  await db.prepare("UPDATE fotos SET estado = 'no' WHERE id = ?").bind(id).run();
  if (f.casa === 'app') await papelera(db, env, f);
  return { ok: true };
}
