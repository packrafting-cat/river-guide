// Regalos y canjes: qué se ofrece y qué hay que entregar.
import { api as request, gate } from '/admin/session.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (s) => (s || '').slice(0, 10).split('-').reverse().join('/');
const say = (t) => { $('#msg').textContent = t; };
const ST = { open: 'Pedido', ready: 'Preparado', done: 'Entregado', cancelled: 'Cancelado' };
let orders = [];

async function call(path, method = 'GET', body) {
  const r = await request(`/api/regalos/admin${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
  const j = await r?.json().catch(() => ({})) || {};
  if (!r?.ok) { say(j.error || 'No se ha podido guardar. Inténtalo más tarde.'); return null; }
  return j;
}

const order = (o) => `<article class="item${o.status === 'ready' ? ' live' : ''}" data-id="${o.id}">
  <b>${esc(o.name)}</b> · <span class="code">${esc(o.code)}</span>
  <p class="meta">${esc(o.person || 'Cuenta borrada')} · ${day(o.created)} · ${o.price} gotas · ${ST[o.status]}</p>
  ${o.status === 'open' || o.status === 'ready' ? `<label class="meta">Mensaje para quien lo pidió (lo verá en Mi guía)<input class="note" maxlength="300" value="${esc(o.note || '')}" placeholder="Por ejemplo: recógelo en el próximo encuentro"></label>
  <div class="acts">${o.status === 'open' ? '<button type="button" class="ok" data-to="ready">Está preparado</button>' : ''}<button type="button" class="${o.status === 'ready' ? 'ok' : ''}" data-to="done">Entregado</button><button type="button" class="no" data-to="cancelled">Cancelar</button></div>` : o.note ? `<p class="text">${esc(o.note)}</p>` : ''}
</article>`;

const gift = (g) => `<form class="item${g.active ? ' live' : ''}" data-id="${g.id || ''}" novalidate>
  <label>Nombre<input name="name" maxlength="60" value="${esc(g.name)}"></label>
  <label>Descripción (opcional)<input name="about" maxlength="200" value="${esc(g.about)}"></label>
  <label>Precio en gotas<input name="price" type="number" inputmode="numeric" min="1" value="${esc(g.price)}"></label>
  <label>Unidades en total (vacío, sin límite)<input name="units" type="number" inputmode="numeric" min="0" value="${esc(g.units)}"></label>
  <label class="chk"><input name="physical" type="checkbox"${g.physical ? ' checked' : ''}> Es un objeto que hay que entregar (uno cada tres meses por persona)</label>
  <label class="chk"><input name="active" type="checkbox"${g.active ? ' checked' : ''}> Activado: se puede canjear</label>
  ${g.id ? `<p class="meta">Canjeados: ${g.used}${g.left != null ? ` · quedan ${g.left}` : ''}</p>` : ''}
  <div class="acts"><button class="ok">Guardar</button></div></form>`;

async function load() {
  const d = await call('');
  if (!d) return;
  orders = d.orders;
  const todo = orders.filter((o) => o.status === 'open' || o.status === 'ready'), rest = orders.filter((o) => !todo.includes(o));
  $('#orders').innerHTML = todo.map(order).join('') || '<p class="empty">No hay nada por entregar.</p>';
  $('#closed').hidden = !rest.length;
  $('#closed div').innerHTML = rest.map(order).join('');
  $('#gifts').innerHTML = d.gifts.map(gift).join('');
}

$('#orders').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-to]'), el = e.target.closest('.item');
  if (!b) return;
  const status = b.dataset.to;
  if (status === 'cancelled' && !confirm('¿Cancelar este canje? Las gotas vuelven a quien lo pidió y no se puede reabrir.')) return;
  b.disabled = true;
  if (await call(`/canje/${el.dataset.id}`, 'POST', { status, note: el.querySelector('.note').value })) { say(`${ST[status]}.`); await load(); } else b.disabled = false;
});
$('#gifts').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, v = f.elements, b = f.querySelector('button'), id = f.dataset.id;
  b.disabled = true;
  const ok = await call(`/regalo${id ? `/${id}` : ''}`, id ? 'PUT' : 'POST', { name: v.name.value, about: v.about.value, price: v.price.value === '' ? null : Number(v.price.value), units: v.units.value, physical: v.physical.checked, active: v.active.checked });
  b.disabled = false;
  if (ok) { say(`Guardado: ${v.name.value}.`); await load(); }
});
$('#add').onclick = () => { $('#gifts').insertAdjacentHTML('beforeend', gift({ name: '', about: '', price: '', units: '', physical: true, active: false })); $('#gifts').lastElementChild.querySelector('input').focus(); };
gate('regalos', load);
