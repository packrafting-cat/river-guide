/**
 * Fotos subidas desde la guía. Aquí nunca está la imagen: los archivos van del navegador a Google Drive y en la D1 queda solo la referencia.
 *   casa «socio»: el Drive del socio (su cuenta @packrafting.cat). Da el permiso una vez y se guarda cifrado hasta que lo quita; no se le vuelve a preguntar.
 *   casa «app»: el Drive de la cuenta de la guía, para quien no tiene cuenta de socio o prefiere no entrar en ella.
 * Con la delegación activada (google-socios.js) el socio no da ningún permiso ni entra en Google: basta con haber entrado en la guía.
 * En las dos, el servidor abre la subida y el navegador manda el archivo a Google. El permiso (drive.file) solo alcanza a lo subido con la guía.
 * De cada foto hay dos archivos: el original, que no se comparte nunca, y una copia para la web, sin ubicación ni otros datos de la cámara.
 * Públicas por defecto (vis «si»): se comparte por enlace solo la copia. Con vis «no» no se comparte ninguna y solo la ve quien la subió.
 */
import { now, random, sha } from './auth.js';
import { accountId } from './accounts.js';
import { googleOf } from './cuentas-google.js';
import { open, seal } from './emails.js';
import { LLAVE_TABLE, delegada, tokenSocio } from './google-socios.js';
import { ocultas } from './ocultas.js';
import { publicFichasOf } from './links.js';
import { CTX, DRIVE_ID, LADO_CAL, MAX_ORIGINAL, MAX_WEB, TIPOS, reducir } from '../../public/js/fotos-modelo.js';

const OAUTH = 'https://oauth2.googleapis.com/token', API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const DAY = 86400e3;
export const LIMITE = { cuenta: 400, sin: 60, bytes: 100e9 }; // fotos al día, con cuenta y sin ella, y espacio de cada socio
const no = (error, status = 400, code) => ({ error, status, code });
const iso = (t = Date.now()) => new Date(t).toISOString();
const plain = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

const ready = new WeakSet();
export async function ensureFotos(db) {
  if (ready.has(db)) return;
  await db.batch([
    // quien: «u:<cuenta>» o la huella del navegador · estado: subiendo, rev (por revisar), ok, no · t: cuándo se hizo · ctx: a qué va (tramo:…, descenso:…)
    db.prepare("CREATE TABLE IF NOT EXISTS fotos (id TEXT PRIMARY KEY, quien TEXT, casa TEXT NOT NULL, orig TEXT NOT NULL DEFAULT '', web TEXT NOT NULL DEFAULT '', w INTEGER NOT NULL, h INTEGER NOT NULL, t INTEGER, ctx TEXT NOT NULL, vis TEXT NOT NULL, estado TEXT NOT NULL, autor TEXT NOT NULL DEFAULT '', pie TEXT NOT NULL DEFAULT '', ip TEXT NOT NULL DEFAULT '', created TEXT NOT NULL, bytes INTEGER NOT NULL DEFAULT 0)"),
    db.prepare('CREATE INDEX IF NOT EXISTS fotos_ctx ON fotos (ctx, estado, vis)'), db.prepare('CREATE INDEX IF NOT EXISTS fotos_quien ON fotos (quien)'),
    db.prepare('CREATE TABLE IF NOT EXISTS fotos_app (id INTEGER PRIMARY KEY CHECK (id = 1), enc TEXT NOT NULL, address TEXT NOT NULL, folder TEXT NOT NULL, created INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS fotos_socios (quien TEXT PRIMARY KEY, enc TEXT NOT NULL, address TEXT NOT NULL, folder TEXT NOT NULL, webfolder TEXT NOT NULL, created INTEGER NOT NULL)'),
    db.prepare(LLAVE_TABLE),
  ]);
  try { await db.prepare('ALTER TABLE fotos ADD COLUMN bytes INTEGER NOT NULL DEFAULT 0').run(); } catch { /* ya existe */ }
  ready.add(db);
}
/** Al borrar la cuenta: fuera las privadas; las públicas se quedan sin nombre. Los archivos del Drive del socio son suyos y no se tocan. */
export const fotosOnDelete = ["DELETE FROM fotos WHERE quien = ? AND (vis = 'no' OR estado <> 'ok' OR ctx = 'calendario')", "UPDATE fotos SET quien = NULL, autor = '', ip = '' WHERE quien = ?"];

// ------------------------------------------------------------------ cuentas de Google: la de la guía («app») y la de cada socio («u:…»)
async function oauth(env, body) {
  const r = await fetch(OAUTH, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...body }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`google: ${j.error || r.status}`), { google: j.error });
  return j;
}
const revocar = (token) => fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) }).catch(() => {});
const tied = (de) => (de === 'app' ? 'fotos-app' : `fotos:${de}`);
const fila = (db, de) => (de === 'app' ? db.prepare('SELECT enc, address, folder, folder AS webfolder FROM fotos_app WHERE id = 1') : db.prepare('SELECT enc, address, folder, webfolder FROM fotos_socios WHERE quien = ?').bind(de)).first();
const cached = new Map();
export const forgetToken = () => cached.clear();
/** → { token, folder, webfolder } o null si no está conectada. Si Google ya no acepta el permiso, se olvida y habrá que darlo otra vez. */
async function llave(db, env, de) {
  if (de !== 'app' && await delegada(db)) {
    try { const k = await porDelegacion(db, env, de); if (k) return k; } catch (e) { console.error('fotos, delegación:', e.message); } // si falla, queda el permiso que hubiera dado la persona
  }
  const row = await fila(db, de);
  if (!row?.enc) return null;
  let c = cached.get(row.enc);
  if (!c || c.until <= Date.now()) {
    try {
      const j = await oauth(env, { grant_type: 'refresh_token', refresh_token: await open(env, row.enc, tied(de)) });
      c = { token: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 };
      if (cached.size > 200) cached.clear();
      cached.set(row.enc, c);
    } catch (e) {
      if (e.google !== 'invalid_grant') throw e;
      await (de === 'app' ? db.prepare('DELETE FROM fotos_app WHERE enc = ?') : db.prepare('DELETE FROM fotos_socios WHERE enc = ?')).bind(row.enc).run();
      return null;
    }
  }
  return { token: c.token, folder: row.folder, webfolder: row.webfolder };
}
async function drive(token, path, { method = 'GET', body, raw } = {}) {
  const r = await fetch(`${API}/${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  if (raw) return r;
  if (!r.ok) throw new Error(`drive ${method} ${r.status}`);
  return r.status === 204 ? {} : r.json();
}
/** El Drive de quien ha entrado en la guía, sin que tenga que entrar en Google. Las carpetas se crean la primera vez. */
async function porDelegacion(db, env, quien) {
  const address = (await googleOf(db, env, quien.replace(/^u:/, '')))?.address;
  if (!address) return null;
  const token = await tokenSocio(db, env, address), row = await fila(db, quien);
  if (row?.address === address) return { token, folder: row.folder, webfolder: row.webfolder };
  const { folder, web } = await carpetas(token);
  await db.prepare("INSERT INTO fotos_socios (quien, enc, address, folder, webfolder, created) VALUES (?1, '', ?2, ?3, ?4, ?5) ON CONFLICT (quien) DO UPDATE SET enc = '', address = ?2, folder = ?3, webfolder = ?4, created = ?5").bind(quien, address, folder, web, now()).run();
  return { token, folder, webfolder: web };
}
const FOLDER = 'application/vnd.google-apps.folder';
async function carpeta(token, name, rg, parent) {
  const q = `appProperties has { key='rg' and value='${rg}' } and mimeType='${FOLDER}' and trashed=false`, { files } = await drive(token, `files?fields=files(id)&pageSize=1&q=${encodeURIComponent(q)}`);
  return files[0]?.id || (await drive(token, 'files?fields=id', { method: 'POST', body: { name, mimeType: FOLDER, appProperties: { rg }, ...(parent ? { parents: [parent] } : {}) } })).id;
}
const carpetas = async (token) => { const folder = await carpeta(token, 'The River Guide', 'carpeta'); return { folder, web: await carpeta(token, 'Copias para la web', 'carpeta-web', folder) }; };
/** Cambia el código de la ventana de Google por un permiso duradero, que se guarda cifrado. de: 'app' o la cuenta «u:…», que tiene que ser la suya (address). */
export async function conectar(db, env, code, de = 'app', address = '') {
  if (typeof code !== 'string' || !code || code.length > 1000) return no('Falta el código de Google.');
  let j;
  try { j = await oauth(env, { grant_type: 'authorization_code', code, redirect_uri: 'postmessage' }); } catch { return no('Google no ha aceptado la conexión. Vuelve a intentarlo.', 502); }
  const { user } = await drive(j.access_token, 'about?fields=user(emailAddress)'), mail = String(user?.emailAddress || '').toLowerCase();
  if (de === 'app' ? !/@packrafting\.cat$/.test(mail) : mail !== address) {
    await revocar(j.access_token);
    return no(de === 'app' ? 'Tiene que ser una cuenta de @packrafting.cat.' : `Has entrado con ${mail}. Elige tu cuenta ${address}.`, 409);
  }
  // Google solo da el permiso duradero la primera vez que se acepta. Si ya se había aceptado antes sin guardarlo, se quita y se pide de nuevo.
  if (!j.refresh_token) { await revocar(j.access_token); return no('Falta un último toque: pulsa «Continuar» otra vez.', 409, 'repite'); }
  const enc = await seal(env, j.refresh_token, tied(de));
  if (de === 'app') {
    const folder = await carpeta(j.access_token, 'The River Guide · fotos', 'carpeta-app');
    await db.prepare('INSERT INTO fotos_app (id, enc, address, folder, created) VALUES (1, ?1, ?2, ?3, ?4) ON CONFLICT (id) DO UPDATE SET enc = ?1, address = ?2, folder = ?3, created = ?4').bind(enc, mail, folder, now()).run();
  } else {
    const { folder, web } = await carpetas(j.access_token);
    await db.prepare('INSERT INTO fotos_socios (quien, enc, address, folder, webfolder, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (quien) DO UPDATE SET enc = ?2, address = ?3, folder = ?4, webfolder = ?5, created = ?6').bind(de, enc, mail, folder, web, now()).run();
  }
  return { ok: true, address: mail };
}
export const cuentaApp = async (db) => (await fila(db, 'app'))?.address || '';
/** ¿Ha dado ya el permiso, y con la cuenta que consta ahora en la lista de socios? */
export async function conectado(db, quien, address) {
  if (!address) return false;
  if (await delegada(db)) return true;
  const row = await fila(db, quien);
  return !!row?.enc && row.address === address;
}
/** Quita el permiso, también en Google. Las fotos siguen en su Drive y en la guía. */
export async function desconectar(db, env, quien) {
  const row = await fila(db, quien);
  if (row) { await db.prepare('DELETE FROM fotos_socios WHERE quien = ?').bind(quien).run(); if (row.enc) await revocar(await open(env, row.enc, tied(quien)).catch(() => '')); }
  return { ok: true };
}

// ------------------------------------------------------------------ altas
const leer = (x) => {
  const w = Math.round(Number(x?.w)), h = Math.round(Number(x?.h)), t = Number.isFinite(x?.t) && x.t > 0 && x.t < Date.now() + DAY ? Math.round(x.t) : null;
  return w > 0 && h > 0 && w < 40000 && h < 40000 ? { w, h, t, vis: x.vis === 'no' ? 'no' : 'si', pie: plain(x.pie, 200) } : null;
};
export const ipOf = async (request) => { const ip = request.headers.get('cf-connecting-ip'); return ip ? (await sha(`rg-fotos:${ip}`)).slice(0, 24) : ''; };
/** Lo que ha subido en las últimas 24 horas y lo que ocupa en su Drive lo que sigue en la guía. */
const gasto = (db, quien) => db.prepare("SELECT COALESCE(SUM(created > ?2), 0) AS hoy, COALESCE(SUM(CASE WHEN casa = 'socio' THEN bytes ELSE 0 END), 0) AS bytes FROM fotos WHERE quien = ?1").bind(quien, iso(Date.now() - DAY)).first();
/** El motivo por el que no cabe, o null. */
async function tope(db, { quien, cuenta, ip, casa }, bytes) {
  const g = cuenta ? await gasto(db, quien) : { bytes: 0, hoy: (await db.prepare("SELECT COUNT(*) AS n FROM fotos WHERE (quien = ?1 OR (ip <> '' AND ip = ?2)) AND created > ?3").bind(quien, ip, iso(Date.now() - DAY)).first()).n };
  if (g.hoy >= (cuenta ? LIMITE.cuenta : LIMITE.sin)) return no('Has llegado al límite de fotos de hoy. Sigue mañana.', 429);
  return casa === 'socio' && g.bytes + bytes > LIMITE.bytes ? no('Has llenado tu espacio para fotos. Quita alguna en «Mi guía» o escríbenos.', 413, 'lleno') : null;
}
const insertar = (db, f) => db.prepare('INSERT INTO fotos (id, quien, casa, orig, web, w, h, t, ctx, vis, estado, autor, pie, ip, created, bytes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .bind(f.id, f.quien, f.casa, f.orig || '', f.web || '', f.w, f.h, f.t, f.ctx, f.vis, f.estado, f.autor || '', f.pie, f.ip || '', iso(), f.bytes);

async function sesion(token, origin, folder, { name, type, size, id, parte }) {
  // Con Origin, Google deja que el navegador mande el archivo a esa dirección, que vale para este archivo y nada más.
  const r = await fetch(`${UP}/files?uploadType=resumable&fields=id`, { method: 'POST', headers: { authorization: `Bearer ${token}`, origin, 'content-type': 'application/json', 'x-upload-content-type': type, 'x-upload-content-length': String(size) }, body: JSON.stringify({ name, parents: [folder], appProperties: { rg: id, parte } }) });
  const url = r.headers.get('location');
  if (!r.ok || !url) throw new Error(`subida ${r.status}`);
  return url;
}
/** Abre la subida: en el Drive del socio si ha dado el permiso (club) y no pide otra cosa; si no, en el de la guía. */
export async function abrir(db, env, { quien, who, ip, origin, club }, b) {
  const f = leer(b), size = Math.round(Number(b.size)), web = Math.round(Number(b.web)), casa = club && b.casa !== 'app' ? 'socio' : 'app';
  if (!CTX.test(b.ctx || '') || !f) return no('Esta foto no es válida.');
  if (!TIPOS.includes(b.type) || !(size > 0)) return no('Solo se admiten fotos JPG, PNG o WebP.');
  if (size > MAX_ORIGINAL || !(web > 0 && web <= MAX_WEB)) return no('Esta foto pesa demasiado.', 413);
  if (f.vis === 'no' && !who?.id) return no('Para guardar fotos solo para ti, crea una cuenta en la guía.', 401);
  const lleno = await tope(db, { quien, cuenta: !!who?.id, ip, casa }, size + web);
  if (lleno) return lleno;
  const k = await llave(db, env, casa === 'app' ? 'app' : quien);
  if (!k) return casa === 'app' ? no('Ahora no se pueden subir fotos.', 503, 'off') : no('Hay que volver a conectar tu cuenta del club.', 409, 'club');
  const id = random(12), ext = b.type.split('/')[1].replace('jpeg', 'jpg'), fecha = f.t ? iso(f.t).slice(0, 10) : 'sin-fecha';
  const base = `${fecha}_${b.ctx.replace(/[^\w-]+/g, '_').slice(0, 80)}_${id.slice(0, 6)}`;
  const [orig, copia] = await Promise.all([sesion(k.token, origin, k.folder, { name: `${base}.${ext}`, type: b.type, size, id, parte: 'o' }), sesion(k.token, origin, k.webfolder, { name: `${base}_web.jpg`, type: 'image/jpeg', size: web, id, parte: 'w' })]);
  await insertar(db, { ...f, id, quien, casa, ctx: b.ctx, estado: 'subiendo', autor: typeof b.firma === 'string' ? plain(b.firma, 60) : who?.name || '', ip: who?.id ? '' : ip, bytes: size + web }).run();
  return { id, orig, web: copia };
}
/** Los dos archivos han llegado: se comprueba con Google que son los de esta foto antes de darla por buena. */
export async function cerrar(db, env, { quien, who, socio, suya = async () => false, aviso = () => {} }, id, b) {
  const f = await db.prepare("SELECT * FROM fotos WHERE id = ? AND quien = ? AND estado = 'subiendo'").bind(id, quien).first();
  if (!f) return no('No encontramos esta foto.', 404);
  if (!DRIVE_ID.test(b.orig || '') || !DRIVE_ID.test(b.web || '')) return no('La subida no ha terminado bien.');
  const token = await deFoto(db, env, f);
  if (!token) return no('La subida no ha terminado bien.', 409);
  for (const [file, parte, max] of [[b.orig, 'o', MAX_ORIGINAL], [b.web, 'w', MAX_WEB]]) {
    const x = await drive(token, `files/${file}?fields=size,mimeType,trashed,appProperties`).catch(() => null);
    if (!x || x.trashed || x.appProperties?.rg !== id || x.appProperties?.parte !== parte || !TIPOS.includes(x.mimeType) || !(Number(x.size) > 0 && Number(x.size) <= max)) return no('La subida no ha terminado bien.');
  }
  // Las de una ficha de compañero esperan siempre: se revisan con su propuesta, en /admin/comunidad/.
  const estado = f.ctx.startsWith('persona:') ? 'rev' : f.vis === 'no' || f.casa === 'socio' || socio || (who && who.role !== 'user') || await suya(f.ctx) ? 'ok' : 'rev';
  await db.prepare('UPDATE fotos SET orig = ?, web = ?, estado = ? WHERE id = ?').bind(b.orig, b.web, estado, id).run();
  if (estado === 'ok' && f.vis === 'si') { await compartir(token, b.web, true); await aviso(f); }
  return { id, estado };
}
/** El permiso para el Drive donde está esta foto, o null si su dueño lo ha quitado. */
const deFoto = async (db, env, f) => (f.casa === 'app' ? (await llave(db, env, 'app'))?.token : f.quien && (await llave(db, env, f.quien))?.token) || null;
/** Da o quita el enlace público de la copia para la web. */
async function compartir(token, file, si) {
  if (si) return drive(token, `files/${file}/permissions?fields=id`, { method: 'POST', body: { role: 'reader', type: 'anyone' } });
  const r = await drive(token, `files/${file}/permissions/anyoneWithLink`, { method: 'DELETE', raw: true });
  if (!r.ok && r.status !== 404) throw new Error(`permiso ${r.status}`);
}

/** La ruta propuesta ya está en la guía: sus fotos pasan a la ficha del tramo. */
export const fotosDePropuesta = (db, id, sid) => db.prepare('UPDATE fotos SET ctx = ? WHERE ctx = ?').bind(`tramo:${sid}`, `propuesta:${id}`).run().catch(() => {}); // sin tabla, no hay fotos

/** Las que un socio acaba de subir para el calendario, tal como las guarda cal_fotos. La copia tiene como mucho LADO_CAL de lado. */
export async function paraCalendario(db, quien, ids) {
  const l = (Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string').slice(0, 50);
  const f = await Promise.all(l.map((id) => db.prepare("SELECT * FROM fotos WHERE id = ? AND quien = ? AND ctx = 'calendario' AND estado = 'ok'").bind(id, quien).first()));
  // La cámara solo da segundos: sin el milisegundo de más, dos de una ráfaga parecerían la misma.
  return f.filter(Boolean).map((x, i) => { const [w, h] = reducir(x.w, x.h, LADO_CAL); return { src: src(x.web), w, h, t: x.t && x.t + i }; });
}
/** Retirada del calendario: deja de estar compartida, pero sigue en el Drive de quien la subió. Si es de un álbum, no hay nada que hacer. */
export async function dejarDeCompartir(db, env, quien, dir) {
  const web = dir.split('/d/')[1], f = web && await db.prepare("SELECT * FROM fotos WHERE web = ? AND quien = ? AND ctx = 'calendario'").bind(web, quien).first();
  if (!f) return;
  await db.prepare("UPDATE fotos SET estado = 'no' WHERE id = ?").bind(f.id).run();
  const token = await deFoto(db, env, f); if (token) await compartir(token, f.web, false);
}

/** Una foto subida para la ficha de un compañero → { foto, url } o null. */
export async function fotoDePersona(db, id, { quien, companion }) {
  const f = await db.prepare("SELECT id, web FROM fotos WHERE id = ? AND quien = ? AND ctx = ? AND estado = 'rev'").bind(id, quien, `persona:${companion}`).first();
  return f && { foto: f.id, url: src(f.web) };
}
/** Su propuesta se ha aprobado o descartado. Descartada, no se comparte; el archivo sigue en el Drive donde esté. */
export async function resolverPersona(db, env, id, si) {
  const f = await db.prepare("SELECT * FROM fotos WHERE id = ? AND ctx LIKE 'persona:%'").bind(String(id || '')).first();
  if (!f) return si ? no('Quien la subió ya la ha quitado. Descarta la propuesta.', 409) : { ok: true };
  if (si) { const token = await deFoto(db, env, f); if (!token) return no('Ahora no se puede abrir el Drive donde está la foto.', 503); await compartir(token, f.web, true); }
  await db.prepare('UPDATE fotos SET estado = ? WHERE id = ?').bind(si ? 'ok' : 'no', f.id).run();
  return { ok: true };
}
/** Ha salido de la ficha: deja de estar compartida. Si no se subió desde la guía, no hace nada. */
export async function soltar(db, env, url) {
  const web = String(url).split('googleusercontent.com/d/')[1];
  const f = web && await db.prepare("SELECT * FROM fotos WHERE web = ? AND ctx LIKE 'persona:%' AND estado = 'ok'").bind(web).first().catch(() => null);
  if (!f) return;
  await db.prepare("UPDATE fotos SET estado = 'no' WHERE id = ?").bind(f.id).run();
  const token = await deFoto(db, env, f); if (token) await compartir(token, f.web, false);
}

// ------------------------------------------------------------------ ver, cambiar y quitar
const src = (web) => `https://lh3.googleusercontent.com/d/${web}`;
const vista = (f) => ({ id: f.id, src: src(f.web), w: f.w, h: f.h, t: f.t, pie: f.pie, autor: f.autor });
export async function publicas(db, ctx) {
  if (!CTX.test(ctx || '') || /^(?:propuesta:|persona:|calendario$)/.test(ctx)) return no('no encontrado', 404);
  return { fotos: (await db.prepare("SELECT * FROM fotos WHERE ctx = ? AND estado = 'ok' AND vis = 'si' ORDER BY COALESCE(t, 0) DESC, created DESC LIMIT 300").bind(ctx).all()).results.filter(((es) => (f) => !es({ src: src(f.web), t: f.t, w: f.w, h: f.h }))(await ocultas(db))).map(vista) };
}
const propia = (f) => ({ ...vista(f), src: f.vis === 'si' && f.estado === 'ok' ? src(f.web) : `/api/fotos/ver/${f.id}`, ctx: f.ctx, casa: f.casa, vis: f.vis, estado: f.estado });
export const mias = async (db, quien) => ({ uso: (await gasto(db, quien)).bytes, max: LIMITE.bytes, fotos: (await db.prepare("SELECT * FROM fotos WHERE quien = ? AND estado <> 'subiendo' ORDER BY created DESC LIMIT 500").bind(quien).all()).results.map(propia) });
const mia = (db, id, quien) => db.prepare("SELECT * FROM fotos WHERE id = ? AND quien = ? AND estado <> 'subiendo'").bind(id, quien).first();

export async function cambiar(db, env, { quien, who, socio, suya = async () => false, aviso = () => {} }, id, b) {
  const f = await mia(db, id, quien);
  if (!f) return no('Esta foto ya no está.', 404);
  const vis = ['si', 'no'].includes(b.vis) && f.ctx !== 'calendario' && !f.ctx.startsWith('persona:') ? b.vis : f.vis, pie = b.pie === undefined ? f.pie : plain(b.pie, 200);
  // Al esconderla, primero deja de salir en la guía y después se quita el enlace; al enseñarla, al revés.
  // Una privada del Drive de la guía no la ha revisado nadie: al hacerla pública, pasa por el equipo.
  const estado = f.casa === 'app' && f.vis === 'no' && vis === 'si' && !socio && !(who && who.role !== 'user') && !await suya(f.ctx) ? 'rev' : f.estado;
  const guardar = () => db.prepare('UPDATE fotos SET vis = ?, pie = ?, estado = ? WHERE id = ?').bind(vis, pie, estado, id).run();
  if (vis === 'no') await guardar();
  if (vis !== f.vis && estado === 'ok') {
    const token = await deFoto(db, env, f);
    if (!token) return no('Hay que volver a conectar tu cuenta del club.', 409, 'club');
    await compartir(token, f.web, vis === 'si');
  }
  if (vis === 'si') await guardar();
  if (f.vis === 'no' && vis === 'si' && estado === 'ok') await aviso(f);
  return { ok: true, estado };
}
export async function quitar(db, env, quien, id) {
  const f = await mia(db, id, quien);
  if (!f) return no('Esta foto ya no está.', 404);
  await db.prepare('DELETE FROM fotos WHERE id = ?').bind(id).run();
  await papelera(db, env, f);
  return { ok: true, ...(f.ctx === 'calendario' ? { calendario: src(f.web) } : f.ctx.startsWith('persona:') ? { persona: f.ctx.slice(8), url: src(f.web) } : {}) };
}
async function papelera(db, env, f) {
  const token = await deFoto(db, env, f);
  if (!token) return;
  await compartir(token, f.web, false).catch((e) => console.error('fotos:', e.message));
  for (const x of [f.orig, f.web]) await drive(token, `files/${x}?fields=id`, { method: 'PATCH', body: { trashed: true } }).catch((e) => console.error('fotos:', e.message));
}
/** Las que no son públicas: solo para quien las subió o para quien las revisa. */
export async function ver(db, env, id, { quien, equipo, comunidad }) {
  const f = await db.prepare("SELECT * FROM fotos WHERE id = ? AND web <> ''").bind(id).first();
  if (!f || !(f.quien === quien || (equipo && f.vis === 'si') || (comunidad && f.ctx.startsWith('persona:')))) return null;
  const token = await deFoto(db, env, f), r = token && await drive(token, `files/${f.web}?alt=media`, { raw: true });
  return r?.ok ? new Response(r.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' } }) : null;
}
/** Para el equipo: las que esperan revisión y las últimas publicadas, por si hay que retirar alguna. De estas, también de quién son
 *  (cuenta, y ficha si es pública), salvo que se subieran sin nombre: quien no quiso firmar tampoco sale aquí. */
export async function pendientes(db) {
  const [ult, rev] = await Promise.all([
    db.prepare("SELECT * FROM fotos WHERE estado = 'ok' AND vis = 'si' AND ctx NOT IN ('prueba', 'calendario') AND ctx NOT LIKE 'persona:%' ORDER BY created DESC LIMIT 60").all(),
    db.prepare("SELECT * FROM fotos WHERE estado = 'rev' AND vis = 'si' AND ctx NOT LIKE 'persona:%' ORDER BY created LIMIT 200").all()]);
  const cuenta = (f) => (f.autor && f.quien?.startsWith('u:') ? f.quien.slice(2) : ''), fichas = await publicFichasOf(db, ult.results.map(cuenta).filter(Boolean));
  return { ultimas: ult.results.map((f) => ({ ...vista(f), ctx: f.ctx, cuenta: cuenta(f), ficha: fichas.get(cuenta(f)) || '' })), fotos: rev.results.map((f) => ({ ...vista(f), src: `/api/fotos/ver/${f.id}`, ctx: f.ctx })) };
}
export async function revisar(db, env, id, si) {
  const f = await db.prepare("SELECT * FROM fotos WHERE id = ? AND estado = 'rev'").bind(id).first();
  if (!f) return no('Esta foto ya está revisada.', 404);
  if (si && f.vis === 'si') await compartir(await deFoto(db, env, f), f.web, true);
  await db.prepare('UPDATE fotos SET estado = ? WHERE id = ?').bind(si ? 'ok' : 'no', id).run();
  if (!si) await papelera(db, env, f);
  return { ok: true };
}
/** El equipo puede quitar de la guía cualquier foto pública. La del Drive de un socio deja de estar compartida, pero sigue en su Drive. */
export async function retirar(db, env, id) {
  const f = await db.prepare("SELECT * FROM fotos WHERE id = ? AND estado = 'ok' AND vis = 'si'").bind(id).first();
  if (!f) return no('Esta foto ya no está.', 404);
  await db.prepare("UPDATE fotos SET estado = 'no' WHERE id = ?").bind(id).run();
  if (f.casa === 'app') await papelera(db, env, f);
  else { const token = await deFoto(db, env, f); if (token) await compartir(token, f.web, false); }
  return { ok: true };
}
