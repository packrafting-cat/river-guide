/** Crónicas de compañeros (artículos de sus blogs). Lo usan las páginas estáticas y la ficha del mapa. */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const chronicleTitle = (c) => (c.q ? `Todas sus entradas sobre «${c.q.replace(/^./, (x) => x.toUpperCase())}»` : c.title);

/** Miniatura con marco fijo; sin imagen, o si no carga, queda el icono de debajo. */
const thumbHtml = (img) => `<span class="cr-th" aria-hidden="true">📖${/^https:\/\//.test(img || '') ? `<img src="${esc(img)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>`;
/** Artículo en una línea. `meta` y `badge`: HTML ya escapado. */
export const articleHtml = ({ url, title, img, meta = '', badge = '' }) => `<li><a href="${esc(url)}" target="_blank" rel="noopener">${thumbHtml(img)}<span class="cr-t"><b>${esc(title)}</b>${badge}<small>${meta}</small></span></a></li>`;

/**
 * Una línea por crónica: { a: id, n: persona, b: blog, url, title, y: año, img } o, si es una búsqueda del blog, { q }.
 * `avatar(id)`: HTML ya preparado (opcional). `thumbs`: miniaturas de /data/blogs.json por dirección.
 * `note(c)`: línea de apoyo, p. ej. los tramos. A partir de `max`, plegadas.
 */
export function chroniclesHtml(list, { max = 4, avatar, thumbs, note, author = true } = {}) {
  const rows = (list || []).map((c) => {
    const line = (parts) => parts.filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(' · ');
    const extra = note?.(c);
    // Con autor, dos líneas: quién y cuándo, y debajo los tramos o el blog. En su propia ficha, una.
    const meta = author ? [`${avatar?.(c.a) || ''}${line([c.n, c.y])}`, line([extra || c.b])] : [line([c.y, extra])];
    return articleHtml({ url: c.url, title: chronicleTitle(c), img: c.img || thumbs?.[c.url]?.img, meta: meta.filter(Boolean).map((x) => `<span class="cr-l">${x}</span>`).join('') });
  });
  if (!rows.length) return '';
  const ul = (r) => `<ul class="cronicas">${r.join('')}</ul>`;
  const rest = rows.slice(max);
  return ul(rows.slice(0, max)) + (rest.length ? `<details class="cr-more"><summary>Ver más crónicas (${rest.length})</summary>${ul(rest)}</details>` : '');
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** Lo último de los blogs: fila de tarjetas que se desliza de lado. */
export const latestHtml = (list, { author = true } = {}) => (list?.length ? `<ul class="cronicas cr-row" tabindex="0">${list.map((c) => {
  const [y, m] = String(c.d || '').split('-');
  return articleHtml({ ...c, meta: [author && c.n, y && `${MONTHS[m - 1] || ''} ${y}`].filter(Boolean).map((x) => `<span class="cr-n">${esc(x)}</span>`).join(' · ') });
}).join('')}</ul>` : '');
