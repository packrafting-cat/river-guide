// De dónde llega una visita: red social, IA, buscador, web nuestra… Sin DOM: lo usan la guía, la API, el panel y las pruebas.
/** clave: [nombre, grupo, dominios] */
export const SOURCES = {
  instagram: ['Instagram', 'redes', ['instagram.com']], facebook: ['Facebook', 'redes', ['facebook.com', 'fb.com', 'messenger.com']], threads: ['Threads', 'redes', ['threads.net', 'threads.com']],
  whatsapp: ['WhatsApp', 'redes', ['whatsapp.com', 'wa.me', 'com.whatsapp']], telegram: ['Telegram', 'redes', ['t.me', 'telegram.org', 'org.telegram.messenger']], youtube: ['YouTube', 'redes', ['youtube.com', 'youtu.be', 'com.google.android.youtube']],
  tiktok: ['TikTok', 'redes', ['tiktok.com']], x: ['X (Twitter)', 'redes', ['x.com', 't.co', 'twitter.com']], bluesky: ['Bluesky', 'redes', ['bsky.app']], reddit: ['Reddit', 'redes', ['reddit.com', 'com.reddit.frontpage']],
  linkedin: ['LinkedIn', 'redes', ['linkedin.com', 'lnkd.in', 'com.linkedin.android']], pinterest: ['Pinterest', 'redes', ['pinterest.com', 'pinterest.es']], strava: ['Strava', 'redes', ['strava.com']],
  chatgpt: ['ChatGPT', 'ia', ['chatgpt.com', 'chat.openai.com', 'com.openai.chatgpt']], claude: ['Claude', 'ia', ['claude.ai', 'com.anthropic.claude']], gemini: ['Gemini', 'ia', ['gemini.google.com', 'bard.google.com', 'com.google.android.apps.bard']],
  perplexity: ['Perplexity', 'ia', ['perplexity.ai', 'ai.perplexity.app.android']], copilot: ['Copilot', 'ia', ['copilot.microsoft.com', 'copilot.cloud.microsoft']], grok: ['Grok', 'ia', ['grok.com', 'x.ai']], deepseek: ['DeepSeek', 'ia', ['chat.deepseek.com']],
  mistral: ['Mistral', 'ia', ['chat.mistral.ai']], metaai: ['Meta AI', 'ia', ['meta.ai']], notebooklm: ['NotebookLM', 'ia', ['notebooklm.google.com', 'notebooklm.google']],
  google: ['Google', 'buscador', ['com.google.android.googlequicksearchbox', 'news.google.com']], bing: ['Bing', 'buscador', ['bing.com']], duckduckgo: ['DuckDuckGo', 'buscador', ['duckduckgo.com']], ecosia: ['Ecosia', 'buscador', ['ecosia.org']],
  yahoo: ['Yahoo', 'buscador', ['search.yahoo.com', 'yahoo.com']], brave: ['Brave', 'buscador', ['search.brave.com']], qwant: ['Qwant', 'buscador', ['qwant.com']], yandex: ['Yandex', 'buscador', ['yandex.com', 'yandex.ru', 'ya.ru']], startpage: ['Startpage', 'buscador', ['startpage.com']],
  blog: ['Blog de Packrafting.cat', 'nuestras', ['blog.packrafting.cat', 'packrafting.exposure.co']], packrafting: ['Packrafting.cat', 'nuestras', ['packrafting.cat']],
  email: ['Correo', 'directo', ['mail.google.com', 'com.google.android.gm', 'outlook.live.com', 'outlook.office.com', 'mail.yahoo.com', 'mail.proton.me']], push: ['Notificación push', 'directo', []], directo: ['Directo o sin datos', 'directo', []], guia: ['Otra página de la guía', 'guia', []],
};
export const GROUPS = { redes: 'Redes y mensajería', ia: 'IA', buscador: 'Buscadores', nuestras: 'Nuestras webs', web: 'Otras webs', directo: 'Directo', guia: 'Dentro de la guía' };
export const GUIDE = 'kayak-whitewater-river-guide.packrafting.cat';
const HOST = /^(?=.{4,60}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/;

const byHost = Object.entries(SOURCES).flatMap(([k, [, , hosts]]) => hosts.map((h) => [h, k])).sort((a, b) => b[0].length - a[0].length);
/** «l.instagram.com» → instagram; una web que no está en la lista → «web:dominio»; vacío → directo. */
export function sourceOfHost(host) {
  const h = String(host || '').toLowerCase().replace(/^(www|m|l|lm|old|out|amp)\./, '').replace(/\.$/, '');
  if (!h) return 'directo';
  if (h === GUIDE) return 'guia';
  for (const [d, k] of byHost) if (h === d || h.endsWith(`.${d}`)) return k;
  if (/^google\.[a-z.]{2,6}$/.test(h)) return 'google';
  return HOST.test(h) ? `web:${h}` : 'directo';
}
/** Lo que se escribe en ?utm_source=…: «ig», «Instagram», «chatgpt.com». */
function sourceOfTag(tag) {
  const t = String(tag || '').trim().toLowerCase(), alias = { ig: 'instagram', insta: 'instagram', fb: 'facebook', wa: 'whatsapp', yt: 'youtube', twitter: 'x', openai: 'chatgpt', newsletter: 'email', mail: 'email', correo: 'email' }[t];
  if (!t) return '';
  if (alias || (Object.hasOwn(SOURCES, t) && t !== 'guia')) return alias || t;
  return t.includes('.') ? sourceOfHost(t) : '';
}
/** De más fiable a menos: la etiqueta del enlace, la página anterior y la app en la que se ha abierto. */
export function sourceOf({ url, referrer = '', agent = '' }) {
  const q = new URL(url).searchParams;
  if (q.has('leido')) return 'push';
  const tag = sourceOfTag(q.get('utm_source'));
  if (tag) return tag;
  let from = 'directo';
  try { from = sourceOfHost(new URL(referrer).hostname); } catch { /* sin página anterior */ }
  if (from !== 'directo') return from;
  // Instagram y Facebook abren los enlaces en su propio navegador y a menudo no dicen de dónde vienen.
  if (/Instagram/.test(agent) || q.has('igsh') || q.has('igshid')) return 'instagram';
  if (/Barcelona/.test(agent)) return 'threads';
  if (/FBAN|FBAV|FB_IAB/.test(agent) || q.has('fbclid')) return 'facebook';
  if (/musical_ly|BytedanceWebview|TikTok/i.test(agent)) return 'tiktok';
  if (/LinkedInApp/.test(agent)) return 'linkedin';
  return q.has('gclid') ? 'google' : 'directo';
}
export const isSource = (s) => typeof s === 'string' && (Object.hasOwn(SOURCES, s) || (s.startsWith('web:') && HOST.test(s.slice(4)) && sourceOfHost(s.slice(4)) === s));
export const nameOf = (s) => SOURCES[s]?.[0] || String(s).replace(/^web:/, '');
export const groupOf = (s) => SOURCES[s]?.[1] || 'web';
/** ¿Empieza aquí una visita? Recargar o volver atrás no cuenta; tampoco moverse por la guía. */
export const isArrival = ({ source, saved, nav }) => source !== 'guia' && nav !== 'reload' && nav !== 'back_forward' && (source !== 'directo' || !saved);
