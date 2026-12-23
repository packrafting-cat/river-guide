// Al poner el enlace de un producto, enseña qué es según la tienda y rellena el pedido si la persona lo confirma.
import { euros, plainEuros } from '/js/compra-textos.js?v=5';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const FOUND = '<div class="found" data-found hidden></div>';

/** ask(url) → producto o null. Se llama al cambiar el campo «url» de un formulario #item. */
export async function lookUp(form, ask) {
  const box = form.querySelector('[data-found]'), url = form.elements.url.value.trim();
  form.dataset.asked = url;
  if (!url) { box.hidden = true; return; }
  box.hidden = false; box.innerHTML = '<p role="status">Buscando el producto en la tienda…</p>';
  const p = await ask(url).catch(() => null);
  if (!box.isConnected || form.dataset.asked !== url) return; // han cambiado el enlace mientras tanto
  if (!p) { box.innerHTML = '<p role="status">No hemos podido leer este producto en la tienda. No pasa nada: escribe tú lo que quieres.</p>'; return; }
  const many = p.variants.length > 1;
  box.innerHTML = `<p role="status"><b>¿Es este el producto?</b><br>${esc(p.title)}</p>
    ${many ? `<label>Variante<select data-variant><option value="">Elige…</option>${p.variants.map((v) => `<option value="${esc(v.id)}"${v.id === p.variant ? ' selected' : ''}>${esc(v.name)}${v.price == null ? '' : ` · ${euros(v.price)}`}</option>`).join('')}</select></label>` : p.variants[0].price == null ? '' : `<p>${euros(p.variants[0].price)}</p>`}
    <button type="button" class="btn" data-use${many && !p.variant ? ' disabled' : ''}>Sí, es este</button>`;
  const pick = box.querySelector('[data-variant]'), use = box.querySelector('[data-use]');
  if (pick) pick.onchange = () => { use.disabled = !pick.value; };
  use.onclick = (e) => {
    e.stopPropagation();
    const v = p.variants.find((x) => x.id === (pick ? pick.value : p.variants[0].id)), f = form.elements;
    // Lo que ya haya escrito la persona en «qué quieres» se respeta; variante, precio y enlace pasan a ser los de la tienda.
    if (!f.what.value.trim()) f.what.value = p.title;
    if (v.name) f.variant.value = v.name;
    if (v.price != null) f.price.value = plainEuros(v.price);
    if (many) { f.url.value = `${p.page}?variant=${v.id}`; form.dataset.asked = f.url.value; f.url.dispatchEvent(new Event('input', { bubbles: true })); }
    box.innerHTML = '<p role="status">✓ Datos rellenados. Revísalos y guarda.</p>';
    f.what.focus();
  };
}
