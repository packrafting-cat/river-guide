/** Crónicas de compañeros (artículos de sus blogs). Lo usan las páginas estáticas y la ficha del mapa. */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const chronicleTitle = (c) => (c.q ? `Todas sus entradas sobre «${c.q.replace(/^./, (x) => x.toUpperCase())}»` : c.title);

/**
 * Una línea por crónica: { a: id, n: persona, b: blog, url, title, y: año } o, si es una búsqueda del blog, { q }.
 * `avatar(id)`: HTML ya preparado (opcional). `note(c)`: línea de apoyo, p. ej. los tramos. A partir de `max`, plegadas.
 */
export function chroniclesHtml(list, { max = 4, avatar, note, author = true } = {}) {
  const rows = (list || []).map((c) => {
    const by = [author && c.n, author && c.b, c.y].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(' · ');
    const extra = note?.(c);
    return `<li><a href="${esc(c.url)}" target="_blank" rel="noopener">${avatar?.(c.a) || ''}<span class="cr-t"><b>${esc(chronicleTitle(c))}</b><small>${by}${extra ? `${by ? ' · ' : ''}<span>${esc(extra)}</span>` : ''}</small></span></a></li>`;
  });
  if (!rows.length) return '';
  const ul = (r) => `<ul class="cronicas">${r.join('')}</ul>`;
  const rest = rows.slice(max);
  return ul(rows.slice(0, max)) + (rest.length ? `<details class="cr-more"><summary>Ver más crónicas (${rest.length})</summary>${ul(rest)}</details>` : '');
}
