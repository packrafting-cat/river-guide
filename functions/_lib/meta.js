/**
 * Meta (Instagram y Facebook): pedir permiso, guardar la conexión y publicar. Lo usa _lib/redes.js.
 * Variables de Cloudflare: META_APP_ID y META_APP_SECRET. La clave de la página que da Meta se guarda cifrada en la D1:
 * sin META_APP_SECRET no se puede leer. Nunca se envía al navegador ni se escribe en los registros.
 */
import { b64u } from './auth.js';

export const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
export const BACK = `${SITE}/admin/redes/`; // tiene que estar igual en la app de Meta, como dirección de vuelta
const GRAPH = 'https://graph.facebook.com/v26.0', DIALOG = 'https://www.facebook.com/v26.0/dialog/oauth';
const NEED = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'], INSTAGRAM = ['instagram_basic', 'instagram_content_publish'];
const SCOPES = [...NEED, ...INSTAGRAM, 'business_management'];

export const configured = (env) => !!(env.META_APP_ID && env.META_APP_SECRET);

/** kind: «no» = Meta ha dicho que no; «duda» = no ha contestado o ha fallado a medias, y puede que sí lo haya hecho. */
export class MetaError extends Error { constructor(message, kind, code) { super(message); this.kind = kind; this.code = code; } }

const HUMAN = { 190: 'Meta ha cortado la conexión: vuelve a conectar la cuenta.', 10: 'Falta un permiso en Meta: vuelve a conectar la cuenta y acéptalos todos.', 200: 'Falta un permiso en Meta: vuelve a conectar la cuenta y acéptalos todos.', 4: 'Demasiadas peticiones a Meta. Prueba más tarde.', 9: 'Se ha llegado al tope diario de publicaciones de Instagram.', 32: 'Demasiadas peticiones a Meta. Prueba más tarde.' };
/** Los parámetros van en el cuerpo y la clave en la cabecera, para que no salgan en ninguna dirección. */
export async function graph(path, { token, method = 'GET', body } = {}) {
  let r, j;
  const q = method === 'GET' && body ? `?${new URLSearchParams(body)}` : '';
  try {
    r = await fetch(`${GRAPH}/${path}${q}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, ...(method === 'GET' ? {} : { body: new URLSearchParams(body || {}) }), signal: AbortSignal.timeout(25000) });
    j = await r.json();
  } catch { throw new MetaError('Meta no ha contestado.', 'duda'); }
  const e = j?.error;
  if (r.ok && !e) return j;
  const text = HUMAN[e?.code] || `Meta: ${String(e?.error_user_msg || e?.message || `error ${r.status}`).slice(0, 300)}`;
  throw new MetaError(text, !e || r.status >= 500 || e.is_transient || e.code === 1 || e.code === 2 ? 'duda' : 'no', e?.code);
}

// ---------------------------------------------------------------- la clave, cifrada
const enc = new TextEncoder();
const keyOf = async (env) => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(`redes:${env.META_APP_SECRET}`)), 'AES-GCM', false, ['encrypt', 'decrypt']);
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export async function seal(env, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return `${b64u(iv)}.${b64u(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(env), enc.encode(JSON.stringify(value))))}`;
}
/** null si no se puede leer (por ejemplo, si se ha cambiado META_APP_SECRET). */
export async function unseal(env, s) {
  try { const [iv, data] = s.split('.').map(bytes); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await keyOf(env), data))); } catch { return null; }
}

// ---------------------------------------------------------------- conectar
export const dialogUrl = (env, state) => `${DIALOG}?${new URLSearchParams({ client_id: env.META_APP_ID, redirect_uri: BACK, state, response_type: 'code', scope: SCOPES.join(',') })}`;
/** Del código de vuelta a las páginas que puede llevar esa persona → [{ id, name, token, ig: { id, name } | null }]. */
export async function pagesFrom(env, code) {
  const app = { client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET };
  const short = await graph('oauth/access_token', { method: 'POST', body: { ...app, redirect_uri: BACK, code } });
  // Con la clave larga de la persona, la de la página no caduca a fecha fija.
  const { access_token: token } = await graph('oauth/access_token', { method: 'POST', body: { ...app, grant_type: 'fb_exchange_token', fb_exchange_token: short.access_token } });
  const given = new Set(((await graph('me/permissions', { token })).data || []).filter((p) => p.status === 'granted').map((p) => p.permission));
  const missing = NEED.filter((p) => !given.has(p));
  if (missing.length) throw new MetaError(`Faltan permisos en Meta: ${missing.join(', ')}. Vuelve a conectar y acéptalos todos.`, 'no');
  const insta = INSTAGRAM.every((p) => given.has(p)), { data = [] } = await graph('me/accounts', { token, body: { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: 100 } });
  return data.filter((p) => p.access_token).map((p) => ({ id: p.id, name: p.name, token: p.access_token, ig: insta && p.instagram_business_account ? { id: p.instagram_business_account.id, name: p.instagram_business_account.username || '' } : null }));
}

// ---------------------------------------------------------------- publicar
// Cada red tiene dos pasos. `prepare` sube las imágenes y se puede repetir sin que se vea nada. `publish` es lo único
// que sale en público: se llama una sola vez. c: { page, ig, token } · e: { kind, text, urls } · box: lo ya preparado.
const instagram = {
  /** → { box, ready }. ready: ya se puede publicar. */
  async prepare(c, e, box) {
    const make = (body) => graph(`${c.ig.id}/media`, { token: c.token, method: 'POST', body }).then((r) => r.id);
    if (!box?.id && !box?.kids) {
      if (e.urls.length > 1) return { box: { kids: await Promise.all(e.urls.map((u) => make({ image_url: u, is_carousel_item: 'true' }))) }, ready: false };
      return { box: { id: await make({ image_url: e.urls[0], ...(e.kind === 'story' ? { media_type: 'STORIES' } : { caption: e.text }) }) }, ready: false };
    }
    const states = await Promise.all((box.id ? [box.id] : box.kids).map((id) => graph(id, { token: c.token, body: { fields: 'status_code' } }).then((r) => r.status_code)));
    if (states.some((s) => s === 'ERROR' || s === 'EXPIRED')) throw new MetaError('Instagram no ha aceptado alguna imagen.', 'no');
    if (states.some((s) => s !== 'FINISHED')) return { box, ready: false };
    if (box.id) return { box, ready: true };
    return { box: { ...box, id: await make({ media_type: 'CAROUSEL', children: box.kids.join(','), caption: e.text }) }, ready: false };
  },
  publish: async (c, e, box) => (await graph(`${c.ig.id}/media_publish`, { token: c.token, method: 'POST', body: { creation_id: box.id } })).id,
  link: async (c, id) => (await graph(id, { token: c.token, body: { fields: 'permalink' } })).permalink,
  /** Tras una duda: ¿llegó a salir? true, false o null si tampoco se sabe. */
  async sure(c, box) { const { status_code: s } = await graph(box.id, { token: c.token, body: { fields: 'status_code' } }); return s === 'PUBLISHED' ? true : s === 'FINISHED' ? false : null; },
};
const facebook = {
  async prepare(c, e) {
    const photos = await Promise.all(e.urls.map((url) => graph(`${c.page.id}/photos`, { token: c.token, method: 'POST', body: { url, published: 'false' } }).then((r) => r.id)));
    return { box: { photos }, ready: true };
  },
  async publish(c, e, box) {
    if (e.kind === 'story') return (await graph(`${c.page.id}/photo_stories`, { token: c.token, method: 'POST', body: { photo_id: box.photos[0] } })).post_id;
    return (await graph(`${c.page.id}/feed`, { token: c.token, method: 'POST', body: { message: e.text, ...Object.fromEntries(box.photos.map((id, i) => [`attached_media[${i}]`, JSON.stringify({ media_fbid: id })])) } })).id;
  },
  link: async (c, id, kind) => (kind === 'story' ? '' : (await graph(id, { token: c.token, body: { fields: 'permalink_url' } })).permalink_url),
  sure: async () => null,
};
export const CLIENTS = { instagram, facebook };
