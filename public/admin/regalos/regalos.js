// Regalos y canjes: qué se ofrece y qué hay que entregar.
import { api as request, gate } from '/admin/session.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (s) => (s || '').slice(0, 10).split('-').reverse().join('/');
const say = (t) => { $('#msg').textContent = t; };
const ST = { open: 'Pedido', ready: 'Preparado', done: 'Entregado', cancelled: 'Cancelado' };
let orders = [], gifts = [], state = null, dirty = false;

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

const STATES = [['on', 'Activados', (g) => g.active], ['off', 'Sin activar', (g) => !g.active], ['all', 'Todos', () => true]];
const FILTERS = {
  kind: { physical: (g) => g.physical, other: (g) => !g.physical },
  stock: { left: (g) => g.left > 0, out: (g) => g.left === 0, free: (g) => g.left == null },
  orders: { pending: (g) => g.pending > 0, some: (g) => g.used > 0, none: (g) => !g.used },
};
const SORT = { price: (a, b) => a.price - b.price, name: (a, b) => a.name.localeCompare(b.name, 'es'), used: (a, b) => b.used - a.used };
const field = (n) => $(`#filters [name=${n}]`);
const plain = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Los que cumplen todos los filtros menos el estado: así cada botón de estado dice cuántos enseñaría. */
const matching = () => {
  const q = plain(field('q').value).trim();
  return gifts.filter((g) => (!q || plain(`${g.name} ${g.about}`).includes(q)) && Object.entries(FILTERS).every(([n, by]) => by[field(n).value]?.(g) ?? true));
};
const stock = (g) => (g.left == null ? 'Sin límite' : g.left === 0 ? 'Agotado' : `${g.left} de ${g.units}`);
const tag = (g) => `<span class="tag${g.active ? ' yes' : ''}">${g.active ? 'Activado' : 'Sin activar'}</span>`;
const row = (g) => `<tr><td class="gift"><b>${esc(g.name)}</b>${g.about ? `<small>${esc(g.about)}</small>` : ''}<small class="phone">${tag(g)} <b>${g.price} gotas</b><br>${g.physical ? 'Para entregar' : 'Sin entrega'} · ${stock(g)} · Canjeados: ${g.used}${g.pending ? ` · Por entregar: ${g.pending}` : ''}</small></td>
  <td class="wide">${tag(g)}</td><td class="num wide">${g.price}</td>
  <td class="wide">${g.physical ? 'Para entregar' : 'Sin entrega'}</td><td class="wide nowrap">${stock(g)}</td><td class="num wide">${g.used}</td><td class="num wide">${g.pending}</td>
  <td class="num"><button type="button" data-edit="${g.id}" aria-label="Editar ${esc(g.name)}">Editar</button></td></tr>`;

function table() {
  const base = matching(), list = base.filter(STATES.find(([k]) => k === state)[2]).sort(SORT[field('sort').value]);
  $('#states').innerHTML = STATES.map(([k, t, is]) => `<button type="button" data-state="${k}" aria-pressed="${k === state}">${t} (${base.filter(is).length})</button>`).join('');
  $('#count').textContent = `${list.length} de ${gifts.length} regalos`;
  $('#gifts').innerHTML = list.length ? `<table><thead><tr><th scope="col">Regalo</th><th scope="col" class="wide">Estado</th><th scope="col" class="num wide">Gotas</th><th scope="col" class="wide">Tipo</th><th scope="col" class="wide">Quedan</th><th scope="col" class="num wide">Canjeados</th><th scope="col" class="num wide">Por entregar</th><th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>`
    : `<p class="empty">Ningún regalo cumple estos filtros.</p>${gifts.length ? '<button type="button" data-reset>Ver todos</button>' : ''}`;
}
function showAll() { state = 'all'; for (const n of ['q', ...Object.keys(FILTERS)]) field(n).value = ''; table(); }

const gift = (g) => `<form class="item${g.active ? ' live' : ''}" data-id="${g.id || ''}" novalidate>
  <b>${g.id ? `Editar: ${esc(g.name)}` : 'Regalo nuevo'}</b>
  <label>Nombre<input name="name" maxlength="60" value="${esc(g.name)}"></label>
  <label>Descripción (opcional)<input name="about" maxlength="200" value="${esc(g.about)}"></label>
  <label>Precio en gotas<input name="price" type="number" inputmode="numeric" min="1" value="${esc(g.price)}"></label>
  <label>Unidades en total (vacío, sin límite)<input name="units" type="number" inputmode="numeric" min="0" value="${esc(g.units)}"></label>
  <label class="chk"><input name="physical" type="checkbox"${g.physical ? ' checked' : ''}> Es un objeto que hay que entregar (uno cada tres meses por persona)</label>
  <label class="chk"><input name="active" type="checkbox"${g.active ? ' checked' : ''}> Activado: se puede canjear</label>
  ${g.id ? `<p class="meta">Canjeados: ${g.used}${g.left != null ? ` · quedan ${g.left}` : ''}. Cambiar el precio no afecta a lo ya canjeado.</p>` : ''}
  <p class="meta late" role="alert"></p>
  <div class="acts"><button class="ok">Guardar</button><button type="button" data-close>Cerrar</button></div></form>`;

async function load() {
  const d = await call('');
  if (!d) return;
  orders = d.orders;
  const todo = orders.filter((o) => o.status === 'open' || o.status === 'ready'), rest = orders.filter((o) => !todo.includes(o));
  $('#orders').innerHTML = todo.map(order).join('') || '<p class="empty">No hay nada por entregar.</p>';
  $('#closed').hidden = !rest.length;
  $('#closed div').innerHTML = rest.map(order).join('');
  gifts = d.gifts;
  // Se empieza por los activados; si aún no hay ninguno, por todos, para no abrir con la tabla vacía.
  state ??= gifts.some((g) => g.active) ? 'on' : 'all';
  table();
}

$('#orders').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-to]'), el = e.target.closest('.item');
  if (!b) return;
  const status = b.dataset.to;
  if (status === 'cancelled' && !confirm('¿Cancelar este canje? Las gotas vuelven a quien lo pidió y no se puede reabrir.')) return;
  b.disabled = true;
  if (await call(`/canje/${el.dataset.id}`, 'POST', { status, note: el.querySelector('.note').value })) { say(`${ST[status]}.`); await load(); } else b.disabled = false;
});
const leave = () => !dirty || confirm('Hay cambios sin guardar en el regalo abierto. ¿Descartarlos?');
function close() { $('#editor').innerHTML = ''; dirty = false; }
function edit(g) {
  if (!leave()) return;
  $('#editor').innerHTML = gift(g); dirty = false;
  $('#editor').scrollIntoView({ block: 'start' });
  $('#editor [name=name]').focus({ preventScroll: true });
}
$('#states').addEventListener('click', (e) => {
  const k = e.target.closest('[data-state]')?.dataset.state;
  if (k) { state = k; table(); $(`[data-state=${k}]`).focus(); }
});
$('#filters').addEventListener('input', () => { if (state) table(); });
$('#gifts').addEventListener('click', (e) => {
  if (e.target.closest('[data-reset]')) return showAll();
  const id = e.target.closest('[data-edit]')?.dataset.edit;
  if (id) edit(gifts.find((g) => g.id === Number(id)));
});
$('#editor').addEventListener('input', () => { dirty = true; });
$('#editor').addEventListener('click', (e) => { if (e.target.closest('[data-close]') && leave()) close(); });
$('#editor').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, v = f.elements, b = f.querySelector('button.ok'), name = v.name.value, note = f.querySelector('[role=alert]');
  b.disabled = true; note.textContent = '';
  const ok = await call(`/regalo${f.dataset.id ? `/${f.dataset.id}` : ''}`, f.dataset.id ? 'PUT' : 'POST', { name, about: v.about.value, price: v.price.value === '' ? null : Number(v.price.value), units: v.units.value, physical: v.physical.checked, active: v.active.checked });
  b.disabled = false;
  if (!ok) { note.textContent = $('#msg').textContent; return; }
  const id = Number(f.dataset.id) || ok.id;
  close(); say(`Guardado: ${name}.`);
  await load();
  // Que lo recién guardado no desaparezca por los filtros puestos.
  if (!$(`[data-edit="${id}"]`)) showAll();
  $(`[data-edit="${id}"]`)?.focus();
});
$('#add').onclick = () => edit({ name: '', about: '', price: '', units: '', physical: true, active: false });
gate('regalos', load);
