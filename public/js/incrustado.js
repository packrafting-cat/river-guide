/**
 * Contenido de otras webs. Google y Wikiloc no se cargan hasta que se pulsan, porque pueden usar cookies y ven la dirección IP
 * de quien los abre. Spotify sí sale directamente (Sergi, 27/12/2026); /privacidad/ lo dice: si cambia aquí, cambia allí. Lo usan el navegador y scripts/section-pages.mjs. Un solo «escucha» vale para toda la página.
 */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SITES = {
  spotify: { direct: true, host: 'open.spotify.com' },
  google: { button: 'Ver el mapa aquí', note: 'Se carga de Google, que puede usar cookies.', open: 'Abrir en Google Maps', host: 'www.google.com' },
  wikiloc: { button: 'Ver el track aquí', note: 'Se carga de Wikiloc, que puede usar cookies.', open: 'Abrir en Wikiloc', host: 'www.wikiloc.com' },
};
/** src: lo que se incrusta · href: la misma página, para abrirla fuera · cls y height: del iframe. */
export function embedHtml({ site, src, href, title, cls = '', height = '' }) {
  const s = SITES[site];
  // «lazy»: no se pide hasta que está cerca de la pantalla.
  if (s.direct) return allowed(site, src) ? `<iframe src="${esc(src)}" title="${esc(title)}" width="100%" height="${esc(height)}" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe>` : '';
  return `<div class="emb" data-emb="${site}" data-src="${esc(src)}" data-title="${esc(title)}"${cls ? ` data-cls="${esc(cls)}"` : ''}${height ? ` data-height="${esc(height)}"` : ''}><p><button type="button" class="btn">${s.button}</button> <a href="${esc(href)}" target="_blank" rel="noopener">${s.open} ↗</a></p><small>${s.note}</small></div>`;
}
/** Solo se incrustan estas webs, aunque alguien cambiara la página. */
export function allowed(site, src) {
  try { const u = new URL(src); return u.protocol === 'https:' && u.hostname === SITES[site]?.host; } catch { return false; }
}
if (typeof document !== 'undefined') document.addEventListener('click', (e) => {
  const box = e.target.closest?.('[data-emb] button')?.closest('[data-emb]');
  if (!box || !allowed(box.dataset.emb, box.dataset.src)) return;
  const f = document.createElement('iframe');
  f.src = box.dataset.src; f.title = box.dataset.title; f.className = box.dataset.cls || '';
  if (box.dataset.height) { f.width = '100%'; f.height = box.dataset.height; }
  f.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
  box.replaceWith(f); f.focus();
});
