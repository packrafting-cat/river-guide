// Compras conjuntas: proveedores, compras, participantes y pedidos. /admin/compras/#<id> abre una compra.
import { api as request, gate } from '/admin/session.js?v=1';
import { DISCOUNT, SHIPPING, STATUS, groupMessage, introFor, linkOf, longDay, supplierOrder } from '/js/compra-textos.js?v=1';

const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const say = (t, bad = false) => { const m = $('#msg'); m.textContent = t; m.className = t ? (bad ? 'bad' : 'good') : ''; };
const LANG = { es: 'Castellano', en: 'Inglés', fr: 'Francés' };
let list = { suppliers: [], buys: [], companions: [] }, cur = null, picked = new Map(), dirty = false;

async function call(path = '', method = 'GET', body) {
  const r = await request(`/api/compras/admin${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
  const j = await r?.json().catch(() => ({})) || {};
  if (!r?.ok) { say(j.error || 'No se ha podido guardar. Inténtalo más tarde.', true); $('#msg').scrollIntoView({ block: 'center' }); return null; }
  return j;
}
const opts = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}"${String(v) === k ? ' selected' : ''}>${esc(t)}</option>`).join('');
const supplierOf = (id) => list.suppliers.find((s) => s.id === id);

/* ---------- lista ---------- */
const buyCard = (b) => `<article class="item${b.status === 'open' ? ' live' : ''}"><a class="where" href="#${b.id}">${esc(b.title)}</a>
  <p class="meta">${esc(b.supplier_name)} · ${STATUS[b.status]}${b.deadline ? ` · hasta el ${longDay(b.deadline)}` : ''}</p>
  <p class="meta">${b.buyers} ${b.buyers === 1 ? 'persona ha' : 'personas han'} pedido · ${b.units} ${b.units === 1 ? 'unidad' : 'unidades'}${b.pending ? ` · <span class="late">${b.pending} ${b.pending === 1 ? 'pide' : 'piden'} acceso</span>` : ''}</p></article>`;
const supplierCard = (s) => `<article class="item"><b>${esc(s.name)}</b>${s.active ? '' : ' <span class="tag">Oculto</span>'}
  <p class="meta">${[s.contact, s.country, s.email].filter(Boolean).map(esc).join(' · ')}</p>${s.phone ? `<p class="meta">Teléfono: ${esc(s.phone)}</p>` : ''}${s.note ? `<p class="text">${esc(s.note)}</p>` : ''}
  <div class="acts">${s.web ? `<a class="btn" href="${esc(s.web)}" target="_blank" rel="noopener">Abrir la tienda</a>` : ''}<button type="button" data-supplier="${s.id}">Editar</button></div></article>`;
function home() {
  cur = null; delete view.dataset.buy;
  view.innerHTML = `<section><h2>Compras</h2>${list.buys.map(buyCard).join('') || '<p class="empty">Todavía no hay ninguna.</p>'}<button type="button" class="ok" data-new>Nueva compra</button></section>
    <section><h2>Proveedores</h2>${list.suppliers.map(supplierCard).join('')}<button type="button" data-supplier="">Añadir un proveedor</button><div id="editor"></div></section>`;
}
const supplierForm = (s = { lang: 'es', active: 1 }) => `<form class="item" id="supplier" data-id="${s.id || ''}"><b>${s.id ? `Editar: ${esc(s.name)}` : 'Proveedor nuevo'}</b>
  <label>Nombre<input name="name" maxlength="80" value="${esc(s.name)}" required></label>
  <div class="two"><label>Persona de contacto<input name="contact" maxlength="80" value="${esc(s.contact)}"></label><label>País<input name="country" maxlength="60" value="${esc(s.country)}"></label></div>
  <div class="two"><label>Tienda (dirección web)<input name="web" inputmode="url" value="${esc(s.web)}"></label><label>Email<input name="email" type="email" value="${esc(s.email)}"></label></div>
  <div class="two"><label>Teléfono o WhatsApp (solo se ve aquí)<input name="phone" maxlength="40" value="${esc(s.phone)}"></label><label>Idioma del pedido<select name="lang">${opts(LANG, s.lang)}</select></label></div>
  <label>Notas (solo se ven aquí)<textarea name="note" rows="3" maxlength="1000">${esc(s.note)}</textarea></label>
  <label class="chk"><input type="checkbox" name="active"${s.active ? ' checked' : ''}> Se puede elegir en compras nuevas</label>
  <div class="acts"><button class="ok">Guardar</button><button type="button" data-close>Cerrar</button></div></form>`;

/* ---------- una compra ---------- */
function buyForm(b) {
  const sup = Object.fromEntries(list.suppliers.filter((s) => s.active || s.id === b.supplier).map((s) => [s.id, s.name]));
  return `<form class="item" id="buy" data-id="${b.id || ''}">
  <label>Qué compramos<input name="title" maxlength="100" value="${esc(b.title)}" placeholder="Por ejemplo: bolsas de proa estancas" required></label>
  <div class="two"><label>Proveedor<select name="supplier">${opts(sup, b.supplier)}</select></label><label>Estado<select name="status">${opts(STATUS, b.status)}</select></label></div>
  <label>Fecha límite (opcional; ese día aún se puede pedir)<input name="deadline" type="date" value="${esc(b.deadline)}"></label>
  <label>Presentación<textarea name="intro" rows="10" maxlength="4000">${esc(b.intro)}</textarea></label>
  <button type="button" data-intro>Escribir la presentación de nuevo</button>
  <label>Portes (vacío: «${esc(SHIPPING)}»)<textarea name="shipping" rows="2" maxlength="400">${esc(b.shipping)}</textarea></label>
  <label>Descuento (vacío: «${esc(DISCOUNT)}»)<textarea name="discount" rows="2" maxlength="400">${esc(b.discount)}</textarea></label>
  <div class="acts"><button class="ok">${b.id ? 'Guardar' : 'Crear la compra'}</button></div></form>`;
}
const personRow = (p, n) => `<div class="person"><span><b>${esc(p.name)}</b><small class="meta"> ${p.status === 'pending' ? 'Pide acceso' : p.status === 'rejected' ? 'No aprobada' : p.linked ? 'Ha entrado' : 'Aún no ha entrado'}${n ? ` · ${n} ${n === 1 ? 'producto' : 'productos'}` : ''}${p.hidden ? ' · no enseña su nombre' : ''}${p.donate ? ' · dona su descuento' : ''}</small></span>
  <span class="acts">${p.status === 'pending' || p.status === 'rejected' ? `<button type="button" class="ok" data-act="approve" data-id="${p.id}">Aprobar</button>` : ''}${p.status === 'pending' ? `<button type="button" data-act="reject" data-id="${p.id}">No aprobar</button>` : ''}${p.status === 'joined' && p.linked ? `<button type="button" data-act="release" data-id="${p.id}">Liberar el nombre</button>` : ''}<button type="button" data-act="remove" data-id="${p.id}">Quitar</button></span></div>`;
const itemRow = (x, name) => `<div class="person"><span><b>${x.qty} × ${esc(x.what)}</b>${x.variant ? ` · ${esc(x.variant)}` : ''}<small class="meta"> ${esc(name)}</small>${x.note ? `<br>${esc(x.note)}` : ''}${x.url ? `<br><a href="${esc(x.url)}" target="_blank" rel="noopener">Ver el producto</a>` : ''}</span>
  <span class="acts"><button type="button" data-item="${x.id}">Cambiar</button><button type="button" data-drop="${x.id}">Quitar</button></span></div>`;
const itemForm = (x = {}) => `<form class="item" id="item" data-id="${x.id || ''}"><b>${x.id ? 'Cambiar un pedido' : 'Apuntar un pedido por otra persona'}</b>
  ${x.id ? '' : `<label>Para quién<select name="member" required><option value="">Elige…</option>${cur.people.filter((p) => ['invited', 'joined'].includes(p.status)).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>`}
  <div class="two"><label>Cantidad<input name="qty" type="number" min="1" max="99" value="${x.qty || 1}" required></label><label>Producto<input name="what" maxlength="200" value="${esc(x.what)}" required></label></div>
  <div class="two"><label>Talla, color u otra variante<input name="variant" maxlength="120" value="${esc(x.variant)}"></label><label>Enlace<input name="url" inputmode="url" value="${esc(x.url)}"></label></div>
  <label>Comentarios<input name="note" maxlength="400" value="${esc(x.note)}"></label>
  <div class="acts"><button class="ok">Guardar</button>${x.id ? '<button type="button" data-close>Cerrar</button>' : ''}</div></form>`;

function pickList() {
  const q = plain($('#q')?.value).trim(), inside = new Set(cur.people.map((p) => p.companion));
  const found = list.companions.filter((c) => !inside.has(c.id) && (!q || plain(c.name).includes(q)));
  $('#pick').innerHTML = found.map((c) => `<label><input type="checkbox" value="${esc(c.id)}"${picked.has(c.id) ? ' checked' : ''}> ${esc(c.name)}</label>`).join('') || '<p class="empty">Nadie más con ese nombre en la lista de compañeros.</p>';
  $('#invite').textContent = picked.size ? `Añadir a ${picked.size} ${picked.size === 1 ? 'persona' : 'personas'}` : 'Añadir';
  $('#invite').disabled = !picked.size;
  const typed = $('#q').value.trim();
  $('#byhand').hidden = typed.length < 2; $('#byhand').textContent = `Añadir a mano: «${typed}»`;
}
const share = (label, text) => `<details><summary>${label}</summary><pre>${esc(text)}</pre><div class="acts"><button type="button" data-copy>Copiar</button><a class="btn" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Abrir en WhatsApp</a></div></details>`;

function detail() {
  const { buy: b, people, items } = cur, s = supplierOf(b.supplier) || {}, name = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const { token } = b, link = linkOf(location.origin, token), m = { title: b.title, supplier: s.name, deadline: b.deadline, link };
  const count = (id) => items.filter((x) => x.member === id).length;
  const kinds = { open: 'Mensaje para abrirla', remind: 'Recordatorio', closed: 'Mensaje de cierre', received: 'Ha llegado' };
  // Al repintar tras un cambio, lo que estaba desplegado sigue desplegado.
  const unfolded = view.dataset.buy === String(b.id) ? [...view.querySelectorAll('details[open] > summary')].map((x) => x.textContent) : [];
  view.innerHTML = `<p><a href="#">← Todas las compras</a></p><h2>${esc(b.title)}</h2>
    ${b.status === 'draft' ? '<p class="bulk">Es un borrador: el enlace no funciona hasta que cambies el estado a «Abierta».</p>' : ''}
    <section><h2>Personas</h2><div class="item">${people.map((p) => personRow(p, count(p.id))).join('') || '<p class="empty">Todavía no has propuesto a nadie.</p>'}</div>
      <details class="item"${people.length ? '' : ' open'}><summary>Proponer personas</summary><label>Buscar en compañeros<input id="q" class="search" type="search" autocomplete="off"></label><div class="pick" id="pick"></div>
      <div class="acts"><button type="button" class="ok" id="invite"></button><button type="button" id="byhand" hidden></button></div></details></section>
    <section><h2>Enlace y mensajes</h2><div class="item"><pre>${esc(link)}</pre><div class="acts"><button type="button" data-copy>Copiar el enlace</button><button type="button" data-relink>Cambiar el enlace</button></div>
      ${Object.entries(kinds).map(([k, t]) => share(t, groupMessage(k, m))).join('')}</div></section>
    <section><h2>Pedidos · ${items.reduce((n, x) => n + x.qty, 0)} unidades</h2><div class="item">${items.map((x) => itemRow(x, name[x.member])).join('') || '<p class="empty">Todavía no hay pedidos.</p>'}</div>
      <div id="editor"></div><details><summary>Apuntar un pedido por otra persona</summary>${itemForm()}</details>
      ${items.length ? `<details class="item"><summary>Lista para ${esc(s.name)}</summary><p class="meta">Sin nombres. Lo que escribe cada persona sale tal cual.</p><pre>${esc(supplierOrder(items, s.lang))}</pre><div class="acts"><button type="button" data-copy>Copiar</button></div></details>` : ''}</section>
    <section><h2>Datos de la compra</h2>${buyForm(b)}</section>`;
  view.dataset.buy = b.id;
  for (const x of view.querySelectorAll('details > summary')) if (unfolded.includes(x.textContent)) x.parentElement.open = true;
  pickList();
}

/* ---------- navegación y acciones ---------- */
async function open() {
  const id = location.hash.slice(1); dirty = false;
  const l = await call();
  if (!l) return;
  list = l;
  if (/^\d+$/.test(id)) {
    if (cur?.buy.id !== Number(id)) picked = new Map();
    const d = await call(`/compra/${id}`);
    if (d) { cur = d; detail(); return; }
  }
  if (id === 'nueva') {
    cur = null;
    const s = list.suppliers.find((x) => x.active);
    view.innerHTML = `<p><a href="#">← Todas las compras</a></p><h2>Nueva compra</h2>${buyForm({ status: 'draft', supplier: s?.id, intro: introFor({ supplier: s?.name }) })}`;
    return;
  }
  home();
}
async function act(path, method, body, ok, b) {
  if (dirty && !confirm('Hay cambios sin guardar en esta página y se perderán. ¿Seguir?')) return;
  if (b) b.disabled = true;
  const r = await call(path, method, body);
  if (b) b.disabled = false;
  if (r) { const y = scrollY; say(ok); await open(); scrollTo(0, y); }
}
const buyIntro = (f) => introFor({ title: f.elements.title.value.trim(), supplier: supplierOf(Number(f.elements.supplier.value))?.name });

view.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || b.type === 'submit') return;
  const v = b.dataset;
  if ('new' in v) location.hash = 'nueva';
  else if ('supplier' in v) { $('#editor').innerHTML = supplierForm(supplierOf(Number(v.supplier))); $('#editor').scrollIntoView(); }
  else if ('close' in v) { $('#editor').innerHTML = ''; dirty = false; }
  else if ('intro' in v) { const f = $('#buy'); if (!f.elements.intro.value.trim() || confirm('¿Sustituir la presentación actual?')) { f.elements.intro.value = buyIntro(f); f.dataset.own = ''; dirty = true; } }
  else if ('copy' in v) { const t = b.closest('.acts').previousElementSibling.textContent; try { await navigator.clipboard.writeText(t); say('Copiado.'); } catch { getSelection().selectAllChildren(b.closest('.acts').previousElementSibling); say('Está seleccionado: cópialo desde el menú del navegador.'); } }
  else if ('relink' in v) { if (confirm('El enlace actual dejará de funcionar y tendrás que enviar el nuevo. Quien ya había entrado tendrá que volver a elegir su nombre, y antes tendrás que liberárselo. ¿Cambiarlo?')) act(`/compra/${cur.buy.id}/enlace`, 'POST', {}, 'Enlace cambiado.', b); }
  else if (v.act) {
    const ask = { remove: '¿Quitar a esta persona y todo lo que ha pedido?', release: 'Podrá volver a elegir el nombre desde otro móvil u ordenador. Sus pedidos se conservan. ¿Liberarlo?' }[v.act];
    if (!ask || confirm(ask)) act(`/persona/${v.id}`, 'POST', { action: v.act }, 'Hecho.', b);
  } else if (b.id === 'invite') { const people = [...picked].map(([id, name]) => ({ id, name })); picked = new Map(); act(`/compra/${cur.buy.id}/gente`, 'POST', { people }, 'Personas añadidas.', b); }
  else if (b.id === 'byhand') act(`/compra/${cur.buy.id}/gente`, 'POST', { people: [{ name: $('#q').value }] }, 'Persona añadida.', b);
  else if (v.item) { $('#editor').innerHTML = itemForm(cur.items.find((x) => x.id === Number(v.item))); $('#editor').scrollIntoView({ block: 'center' }); }
  else if (v.drop && confirm('¿Quitar este pedido?')) act(`/pedido/${v.drop}`, 'DELETE', null, 'Pedido quitado.', b);
});
view.addEventListener('input', (e) => {
  if (e.target.id === 'q') return pickList();
  if (e.target.closest('#pick')) { const c = list.companions.find((x) => x.id === e.target.value); if (e.target.checked) picked.set(c.id, c.name); else picked.delete(c.id); return pickList(); }
  dirty = true;
  const f = e.target.closest('#buy');
  if (!f) return undefined;
  if (e.target.name === 'intro') f.dataset.own = '1';
  // En una compra nueva, la presentación sigue al nombre y al proveedor mientras nadie la toque.
  else if (!f.dataset.id && !f.dataset.own) f.elements.intro.value = buyIntro(f);
  return undefined;
});
view.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, b = e.submitter, id = f.dataset.id, d = Object.fromEntries(new FormData(f)), to = id ? `/${id}` : '';
  dirty = false; b.disabled = true;
  const r = f.id === 'supplier' ? await call(`/proveedor${to}`, id ? 'PUT' : 'POST', { ...d, active: f.elements.active.checked })
    : f.id === 'item' ? await call(`/pedido${to}`, id ? 'PUT' : 'POST', { ...d, qty: Number(d.qty), member: Number(d.member) })
      : await call(`/compra${to}`, id ? 'PUT' : 'POST', d);
  b.disabled = false;
  if (!r) { dirty = true; return; }
  say('Guardado.');
  if (f.id === 'buy' && !id) location.hash = r.id; else { await open(); $('#msg').scrollIntoView({ block: 'center' }); }
});
addEventListener('hashchange', () => { say(''); open(); scrollTo(0, 0); });
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
gate('compras', open);
