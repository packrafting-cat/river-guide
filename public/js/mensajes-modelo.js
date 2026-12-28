// Mensajes destacados: qué se enseña y qué cuenta como leído. Sin DOM: lo usan la web, el servidor y las pruebas.
export const KINDS = { importante: ['📣', 'Importante'], novedad: ['✨', 'Novedad'], funcion: ['🛠️', 'Nueva función'], correccion: ['🔧', 'Corrección'], evento: ['📅', 'Evento'] };
/** Avisos personales: no se escriben a mano, salen de los tramos que sigues de lo que envías de tus compras conjuntas y de los descensos en que te apuntan. */
export const PERSONAL = { tramos: ['🔔', 'Mis tramos'], aportaciones: ['🙌', 'Mis aportaciones'], compras: ['🛒', 'Compras conjuntas'], companeros: ['🛶', 'Descensos con compañeros'], quedadas: ['🛶', 'Quedadas'], calendario: ['📅', 'Calendario de socios'] };
/** Las correcciones se quedan en la lista: ni flotan ni suman al número de la campana. */
export const quiet = (kind) => kind === 'correccion';
export const LANGS = ['ca', 'en', 'fr', 'it', 'pl'];
/** text: lo que se lee del texto, sin contar las direcciones de sus enlaces · body: todo lo que se escribe. */
export const LIMITS = { title: 80, body: 1200, text: 400, cta: 40, url: 300, alt: 160 };
/** Formas de la imagen: ancho entre alto y nombre. */
export const SHAPES = { '16:9': [16 / 9, 'Apaisada (16:9)'], '5:2': [5 / 2, 'Panorámica (5:2)'], '4:3': [4 / 3, 'Alta (4:3)'] };

/** Solo páginas de la guía (/reto/) o enlaces https. Devuelve '' si no vale. */
export function safeUrl(v) {
  const s = String(v ?? '').trim();
  if (/^\/(?![/\\])[^\s\\]*$/.test(s)) return s;
  try { const u = new URL(s); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; }
}
/** Los enlaces del texto se escriben [Añadir un descenso](/proponer/?descenso). → trozos { text, url? }; lo que no es un enlace válido se queda tal cual. */
export function rich(body) {
  const s = String(body ?? ''), out = [];
  let at = 0;
  for (const m of s.matchAll(/\[([^[\]\n]+)\]\(([^\s()]+)\)/g)) {
    const url = safeUrl(m[2]);
    if (!url) continue;
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    out.push({ text: m[1], url }); at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}
/** Solo lo que se lee: para el push y para contar. */
export const plain = (body) => rich(body).map((x) => x.text).join('');
/** Qué falla en el texto, o ''. */
export function bodyError(body) {
  const t = plain(body);
  if (/\]\s*\(/.test(t)) return 'Revisa los enlaces del texto: [lo que se lee](/pagina/) o [lo que se lee](https://…), sin espacios en la dirección.';
  return t.length > LIMITS.text ? `El texto es demasiado largo: ${t.length} de ${LIMITS.text} caracteres, sin contar las direcciones de los enlaces.` : '';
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
 * list: del más nuevo al más antiguo, { id, kind, live, pop, rev? }. rev: cuántas veces se ha reactivado desde administración.
 * state: { r: leídos, f: ya no flotan (aunque sigan sin leer), v: última reactivación vista de cada uno } o null si es la primera visita.
 * Un mensaje reactivado vuelve a estar sin leer. back: los que se acaban de reactivar.
 * Nunca flota más de uno. En la primera visita, el resto se da por leído: nadie recibe una pila de mensajes antiguos.
 */
export function plan(list, state) {
  const pick = (l) => l.find((m) => m.kind === 'importante') || l[0] || null;
  const back = state ? list.filter((m) => (m.rev || 0) > (state.v?.[m.id] || 0)).map((m) => m.id) : [], keep = (a) => (a || []).filter((id) => !back.includes(id));
  const st = { r: keep(state?.r), f: keep(state?.f) }, v = Object.fromEntries(list.filter((m) => m.rev).map((m) => [m.id, m.rev]));
  if (Object.keys(v).length) st.v = v;
  const waiting = list.filter((m) => m.live && m.pop && !st.r.includes(m.id) && !st.f.includes(m.id));
  const show = pick(waiting);
  if (!state) st.r = list.filter((m) => m !== show).map((m) => m.id);
  return { show, back, state: st, unread: list.filter((m) => m.live && !quiet(m.kind) && !st.r.includes(m.id)).map((m) => m.id) };
}
/** Los que flotan o han flotado, del más nuevo al más antiguo: los que se pueden volver a leer desde el botón de la esquina. */
export const floated = (list) => list.filter((m) => m.pop && !quiet(m.kind));
const add = (a, ids) => [...new Set([...a, ...ids])].slice(-300);
/** Al cerrar el flotante (id) o al pasar a la lista (sin id): ese queda leído y los demás que esperaban ya no saltan; siguen con el punto en la campana. */
export const closed = (list, st, id) => ({ ...st, r: add(st.r, id ? [id] : []), f: add(st.f, list.filter((m) => m.live && m.pop).map((m) => m.id)) });
/** Al abrir una en la lista, o con lo leído en otro dispositivo de la misma cuenta. */
export const readSome = (st, ids) => ({ ...st, r: add(st.r, ids) });
