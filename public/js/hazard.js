// Aviso de rápidos y peligros: flotante junto al botón «⚠️», con el texto de la hoja
// y enlaces para saber más (artículo del blog) o preguntar a Packrafting.cat.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let pop = null;
let owner = null;

function close() {
  if (!pop) return;
  pop.remove();
  pop = null;
  owner?.setAttribute('aria-expanded', 'false');
  owner = null;
  document.removeEventListener('click', outside, true);
  document.removeEventListener('keydown', onKey);
}
const outside = (e) => { if (pop && !pop.contains(e.target) && e.target !== owner && !owner?.contains(e.target)) close(); };
const onKey = (e) => { if (e.key === 'Escape') close(); };

/**
 * Pone el botón a la derecha del nombre del río si caben los dos en una línea; si no, lo deja en su sitio.
 * Se vuelve a mirar cuando cambia el ancho de la ficha o el del botón (al traducirse).
 */
export function placeHazard(btn, title) {
  if (!btn || !title) return;
  const row = document.createElement('div');
  row.className = 'title-row';
  title.before(row);
  row.append(title);
  const home = document.createComment('peligros');
  btn.before(home);
  const place = () => {
    if (!row.clientWidth) return;
    const text = document.createRange();
    text.selectNodeContents(title);
    // Con el botón fuera, el nombre ocupa las líneas que necesita: si ya son dos, no hay sitio.
    if (btn.parentNode === row) home.after(btn);
    const box = text.getBoundingClientRect();
    const oneLine = box.height < parseFloat(getComputedStyle(title).fontSize) * 2;
    if (oneLine && box.width + 10 + btn.offsetWidth <= row.clientWidth) row.append(btn);
  };
  place();
  const seen = new ResizeObserver(place);
  seen.observe(row);
  seen.observe(btn);
}

/**
 * @param {HTMLElement} btn  botón que abre el aviso
 * @param {{text: string, blog?: string, draft?: boolean, title?: string}} info
 */
export function toggleHazard(btn, info) {
  if (pop && owner === btn) { close(); return; }
  close();
  owner = btn;
  btn.setAttribute('aria-expanded', 'true');
  pop = document.createElement('div');
  pop.className = 'hazard-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Rápidos y peligros');
  pop.innerHTML = `
    <button type="button" class="hz-close" aria-label="Cerrar">×</button>
    <h4>⚠️ Rápidos, peligros y puntos de interés</h4>
    <p>${esc(info.text)}</p>
    <p class="hz-note">Información de la experiencia de los socios de Packrafting.cat: los ríos cambian con cada crecida. Revisa los pasos dudosos desde la orilla y no dudes en portear.</p>
    <div class="hz-links">
      ${info.blog ? `<a href="${esc(info.blog)}" target="_blank" rel="noopener">Leer más en el blog${info.draft ? ' (en construcción)' : ''} ↗</a>` : ''}
      <a href="https://www.instagram.com/packrafting_cat/" target="_blank" rel="noopener">Preguntar a Packrafting.cat ↗</a>
    </div>`;
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect();
  const w = Math.min(360, window.innerWidth - 16);
  pop.style.width = `${w}px`;
  pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left))}px`;
  const below = r.bottom + 8 + pop.offsetHeight < window.innerHeight || r.top < pop.offsetHeight + 16;
  pop.style.top = `${below ? r.bottom + 8 : r.top - pop.offsetHeight - 8}px`;
  pop.querySelector('.hz-close').addEventListener('click', close);
  setTimeout(() => document.addEventListener('click', outside, true), 0);
  document.addEventListener('keydown', onKey);
  window.addEventListener('scroll', close, { once: true, capture: true });
}
