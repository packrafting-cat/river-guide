// Mensajes destacados: qué se enseña y qué cuenta como leído. Sin DOM: lo usan la web, el servidor y las pruebas.
export const KINDS = { importante: ['📣', 'Importante'], novedad: ['✨', 'Novedad'], funcion: ['🛠️', 'Nueva función'], correccion: ['🔧', 'Corrección'], evento: ['📅', 'Evento'] };
/** Avisos personales: no se escriben a mano, salen de los tramos que sigues de lo que envías y de tus compras conjuntas. */
export const PERSONAL = { tramos: ['🔔', 'Mis tramos'], aportaciones: ['🙌', 'Mis aportaciones'], compras: ['🛒', 'Compras conjuntas'] };
/** Las correcciones se quedan en la lista: ni flotan ni suman al número de la campana. */
export const quiet = (kind) => kind === 'correccion';
export const LANGS = ['ca', 'en', 'fr', 'it'];
export const LIMITS = { title: 80, body: 400, cta: 40, url: 300, alt: 160 };
/** Formas de la imagen: ancho entre alto y nombre. */
export const SHAPES = { '16:9': [16 / 9, 'Apaisada (16:9)'], '5:2': [5 / 2, 'Panorámica (5:2)'], '4:3': [4 / 3, 'Alta (4:3)'] };

/** Solo páginas de la guía (/reto/) o enlaces https. Devuelve '' si no vale. */
export function safeUrl(v) {
  const s = String(v ?? '').trim();
  if (/^\/(?![/\\])[^\s\\]*$/.test(s)) return s;
  try { const u = new URL(s); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; }
}
/** El texto en el idioma de la página; lo que no esté traducido sale en castellano. */
export function inLang(m, lang) {
  const t = m.tr?.[lang] || {};
  return { ...m, title: t.title || m.title, body: t.body || m.body, cta: t.cta || m.cta };
}
/** De la fila publicada a lo que recibe la web. Hasta «ends» incluido flota; después solo queda en la lista. now: «2026-12-24T10:00», hora de España. */
export const begun = (m, now) => `${m.starts}T${m.hour || '00:00'}` <= now;
export const isLive = (m, now) => begun(m, now) && now.slice(0, 10) <= m.ends;

/**
 * list: del más nuevo al más antiguo, { id, kind, live, pop }.
 * state: { r: leídos, f: ya no flotan (aunque sigan sin leer) } o null si es la primera visita.
 * Nunca flota más de uno. En la primera visita, el resto se da por leído: nadie recibe una pila de mensajes antiguos.
 */
export function plan(list, state) {
  const pick = (l) => l.find((m) => m.kind === 'importante') || l[0] || null;
  const st = { r: [...(state?.r || [])], f: [...(state?.f || [])] };
  const waiting = list.filter((m) => m.live && m.pop && !st.r.includes(m.id) && !st.f.includes(m.id));
  const show = pick(waiting);
  if (!state) st.r = list.filter((m) => m !== show).map((m) => m.id);
  return { show, state: st, unread: list.filter((m) => m.live && !quiet(m.kind) && !st.r.includes(m.id)).map((m) => m.id) };
}
const add = (a, ids) => [...new Set([...a, ...ids])].slice(-300);
/** Al cerrar el flotante (id) o al pasar a la lista (sin id): ese queda leído y los demás que esperaban ya no saltan; siguen con el punto en la campana. */
export const closed = (list, st, id) => ({ r: add(st.r, id ? [id] : []), f: add(st.f, list.filter((m) => m.live && m.pop).map((m) => m.id)) });
/** Al abrir una en la lista, o con lo leído en otro dispositivo de la misma cuenta. */
export const readSome = (st, ids) => ({ r: add(st.r, ids), f: st.f });
