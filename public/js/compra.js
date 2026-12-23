// Página de invitados de una compra conjunta: /compra/#<enlace>. El enlace va tras la almohadilla para que no quede en registros.
import { DONATE, PAYMENTS, PICKUP, STATUS, STEPS, longDay } from '/js/compra-textos.js?v=2';

const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const links = (s) => esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]} ↗</a>`);
const app = $('#app');
let preview = null, token = '', data = null, editing = null, note = null;

// Si el navegador no deja guardar nada, la clave dura lo que esté abierta la página.
let memory = '';
const slot = () => `rg-buy-${token}`;
const getKey = () => { try { return localStorage.getItem(slot()) || memory; } catch { return memory; } };
function setKey(k) { memory = k; try { if (k) localStorage.setItem(slot(), k); else localStorage.removeItem(slot()); } catch { /* sin almacenamiento */ } }

async function call(path = '', method = 'GET', body) {
  const key = getKey();
  const r = await fetch(`/api/compras/p/${token}${path}`, { method, cache: 'no-store', headers: { ...(key ? { 'x-buy-key': key } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
  if (!r) throw new Error('No hay conexión. Vuelve a intentarlo.');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'No se ha podido completar. Inténtalo más tarde.');
  return j;
}

const message = () => (note ? `<p class="${note.bad ? 'bc-err' : 'bc-ok'}" role="${note.bad ? 'alert' : 'status'}">${esc(note.text)}</p>` : '');
const about = (b) => `<section class="bc-card"><h2>De qué va</h2><p class="bc-intro">${links(b.intro)}</p>
  <p><b>Portes:</b> ${esc(b.shipping)}</p><p><b>Descuento:</b> ${esc(b.discount)}</p>
  <p><b>Recogida:</b> ${esc(PICKUP)}</p><p><b>Organiza:</b> ${esc(b.organizer)}</p>
  ${b.supplier?.web ? `<p><a href="${esc(b.supplier.web)}" target="_blank" rel="noopener">Ver la tienda de ${esc(b.supplier.name)} ↗</a></p>` : ''}</section>`;

const who = (d) => (d.buy.open ? `<section class="bc-card"><h2>¿Quién eres?</h2>
  <p>Elige tu nombre para ver los pedidos y añadir el tuyo. Este móvil u ordenador lo recordará.</p>
  ${d.people.length ? `<div class="bc-names">${d.people.map((p) => `<button type="button" class="btn" data-me="${p.id}"${p.taken ? ' disabled' : ''}><span>${esc(p.name)}${p.taken ? '<small>Ya elegido</small>' : ''}</span></button>`).join('')}</div>` : ''}
  <details${d.people.length ? '' : ' open'}><summary>No estoy en la lista, o mi nombre ya está elegido</summary>
    <form id="ask"><label>Tu nombre y apellido<input name="name" maxlength="60" autocomplete="name" required></label><button class="btn primary">Pedir acceso</button></form></details></section>`
  : '<section class="bc-card"><h2>Esta compra ya no admite más gente</h2><p>Si ya habías pedido algo, abre el enlace en el mismo móvil u ordenador que usaste entonces.</p></section>');

/** Se abre en otra pestaña: lo que ya se ha escrito sigue aquí. */
const shop = (s) => (s?.web ? `<p class="bc-shop"><a class="btn" href="${esc(s.web)}" target="_blank" rel="noopener">Ver la tienda de ${esc(s.name)} ↗</a><span class="bc-muted">Busca el producto y, si quieres, copia su enlace para pegarlo aquí.</span></p>` : '');
const form = (x = {}) => `${shop(data.buy.supplier)}<form id="item" data-id="${x.id || ''}">
  <div class="bc-row"><label>Cantidad<input name="qty" type="number" inputmode="numeric" min="1" max="99" value="${x.qty || 1}" required></label>
  <label>¿Qué quieres?<input name="what" maxlength="200" value="${esc(x.what)}" required></label></div>
  <label>Talla, color u otra variante (opcional)<input name="variant" maxlength="120" value="${esc(x.variant)}"></label>
  <label>Enlace del producto en la web del proveedor (opcional)<input name="url" inputmode="url" maxlength="500" value="${esc(x.url)}"></label>
  <label>Comentarios (opcional)<textarea name="note" rows="2" maxlength="400">${esc(x.note)}</textarea></label>
  <div class="bc-acts"><button class="btn primary">${x.id ? 'Guardar los cambios' : 'Añadir a la lista'}</button>${x.id ? '<button type="button" class="btn" data-stop>Dejarlo como estaba</button>' : ''}</div></form>`;

const line = (x) => `<li><span><b>${x.qty} × ${esc(x.what)}</b>${x.variant ? ` · ${esc(x.variant)}` : ''}</span>
  <span class="who">${esc(x.who)}${x.mine ? '<span class="mine">Lo tuyo</span>' : ''}</span>
  ${x.note ? `<span>${esc(x.note)}</span>` : ''}${x.url ? `<span><a href="${esc(x.url)}" target="_blank" rel="noopener">Ver el producto ↗</a></span>` : ''}
  ${x.mine && data.buy.open ? `<span class="bc-acts"><button type="button" class="btn" data-edit="${x.id}">Cambiar</button><button type="button" class="btn" data-del="${x.id}">Quitar</button></span>` : ''}</li>`;

const day = (s) => new Date(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
/** Por dónde va la compra, y si esta persona ha pagado y recogido lo suyo. */
function progress(d) {
  const at = STEPS.indexOf(d.buy.status === 'open' && !d.buy.open ? 'closed' : d.buy.status), mine = d.items.some((i) => i.mine);
  return `<section class="bc-card"><h2>Cómo va</h2>
    ${at < 0 ? `<p>${esc(STATUS[d.buy.status])}</p>` : `<ol class="bc-steps">${STEPS.map((k, i) => `<li class="${i < at ? 'past' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}>${STATUS[k]}</li>`).join('')}</ol>`}
    ${mine ? `<p><b>Tu pago:</b> ${d.me.paid ? `recibido (${PAYMENTS[d.me.paid]})` : 'pendiente'}</p><p><b>Tu entrega:</b> ${d.me.delivered ? `entregado el ${day(d.me.delivered)}` : 'pendiente'}</p>` : ''}
    ${d.buy.payinfo ? `<p class="bc-intro"><b>Cómo pagar:</b> ${links(d.buy.payinfo)}</p>` : ''}</section>`;
}

function inside(d) {
  const x = editing && d.items.find((i) => i.id === editing);
  const units = d.items.reduce((n, i) => n + i.qty, 0);
  return `${d.buy.open ? `<section class="bc-card" id="edit"><h2>${x ? 'Cambia tu pedido' : `${esc(d.me.name)}, ¿qué quieres pedir?`}</h2>${form(x || {})}</section>` : ''}
  <section class="bc-card"><h2>Lo que se ha pedido${units ? ` · ${units} ${units === 1 ? 'unidad' : 'unidades'}` : ''}</h2>
    ${d.items.length ? `<ul class="bc-list">${d.items.map(line).join('')}</ul>` : '<p>Todavía no hay nada. Puedes ser la primera persona en pedir.</p>'}</section>
  ${progress(d)}
  <section class="bc-card"><h2>Tus opciones</h2><p class="bc-muted">Has entrado como <b>${esc(d.me.name)}</b></p>
    <label class="chk"><input type="checkbox" data-opt="hidden"${d.me.hidden ? ' checked' : ''}><span>No enseñar mi nombre a los demás. Quien organiza la compra sí lo verá.</span></label>
    <label class="chk"><input type="checkbox" data-opt="donate"${d.me.donate ? ' checked' : ''}><span>Donar mi descuento a Packrafting.cat. <span class="bc-muted">${esc(DONATE)}</span></span></label>
    ${d.items.some((i) => i.mine) ? '' : `<p><button type="button" class="btn" data-leave>No soy ${esc(d.me.name)}</button></p>`}</section>`;
}

function paint() {
  const d = data, b = d.buy;
  document.title = `${b.title} · Compra conjunta · Packrafting.cat`;
  $('#title').textContent = b.title;
  $('#lead').textContent = [b.supplier?.name, b.open ? (b.deadline ? `Abierta hasta el ${longDay(b.deadline)}` : 'Abierta') : b.status === 'open' ? 'Cerrada: ha pasado la fecha límite' : STATUS[b.status]].filter(Boolean).join(' · ');
  const s = d.me?.status;
  const bar = preview ? `<section class="bc-card bc-view"><h2>Vista previa</h2><p>Así lo ven los invitados. Aquí no se guarda nada.</p><p class="bc-acts"><button type="button" class="btn" data-view="before" aria-pressed="${s !== 'joined'}">Al abrir el enlace</button><button type="button" class="btn" data-view="inside" aria-pressed="${s === 'joined'}">Una vez dentro</button></p></section>` : '';
  app.innerHTML = bar + message() + (s === 'joined' ? inside(d) + about(b)
    : s === 'pending' ? `<section class="bc-card"><h2>Has pedido acceso como ${esc(d.me.name)}</h2><p>Cuando quien organiza la compra lo apruebe, podrás ver los pedidos y añadir el tuyo desde este mismo enlace.</p><button type="button" class="btn primary" data-reload>Comprobar si ya puedo entrar</button></section>${about(b)}`
      : s === 'rejected' ? '<section class="bc-card"><h2>No se ha aprobado tu acceso</h2><p>Si crees que es un error, escribe a quien te pasó el enlace.</p></section>'
        : about(b) + who(d));
}

async function load() {
  data = await call();
  // La clave guardada ya no vale (han liberado el nombre): se empieza de nuevo.
  if (!data.me && getKey()) setKey('');
  paint();
}
/** Hace un cambio y vuelve a leerlo todo. En un error no se repinta: lo escrito en el formulario sigue ahí. */
async function run(fn, ok, button) {
  if (button) button.disabled = true;
  try { await fn(); note = ok ? { text: ok } : null; await load(); if (note) app.firstElementChild.scrollIntoView({ block: 'center' }); return true; } catch (e) {
    $('.bc-err, .bc-ok', app)?.remove();
    note = { text: e.message, bad: true };
    const near = button?.closest('.bc-card') || app;
    near.insertAdjacentHTML(near === app ? 'afterbegin' : 'beforeend', message());
    $('.bc-err', near).scrollIntoView({ block: 'nearest' });
    note = null;
    if (button) button.disabled = false;
    return false;
  }
}

app.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.type === 'submit') return;
  const v = b.dataset;
  if (v.view) { data = preview[v.view]; editing = null; paint(); $(`[data-view=${v.view}]`).focus(); return; }
  if (preview) return;
  if (v.me) run(async () => setKey((await call('/entrar', 'POST', { member: Number(v.me) })).key), 'Ya estás dentro.', b);
  else if ('reload' in v) run(async () => {}, '', b);
  else if ('stop' in v) { editing = null; note = null; paint(); }
  else if (v.edit) { editing = Number(v.edit); note = null; paint(); $('#edit').scrollIntoView({ block: 'center' }); $('#item [name=what]').focus({ preventScroll: true }); }
  else if (v.del && confirm('¿Quitar este producto de tu pedido?')) run(async () => { await call(`/pedido/${v.del}`, 'DELETE'); if (editing === Number(v.del)) editing = null; }, 'Lo hemos quitado de la lista.', b);
  else if ('leave' in v) run(async () => { await call('/salir', 'POST', {}); setKey(''); }, 'Elige tu nombre.', b);
});
app.addEventListener('submit', (e) => {
  e.preventDefault();
  if (preview) return;
  const f = e.target, v = Object.fromEntries(new FormData(f)), b = $('button', f.querySelector('.bc-acts') || f);
  if (f.id === 'ask') run(async () => setKey((await call('/acceso', 'POST', v)).key), 'Hemos avisado a quien organiza la compra.', b);
  else run(async () => { await call(`/pedido${f.dataset.id ? `/${f.dataset.id}` : ''}`, f.dataset.id ? 'PUT' : 'POST', { ...v, qty: Number(v.qty) }); editing = null; }, f.dataset.id ? 'Cambios guardados.' : 'Añadido a la lista.', b);
});
app.addEventListener('change', async (e) => {
  if (!e.target.dataset.opt || preview) return;
  const box = e.target, on = (k) => $(`[data-opt=${k}]`).checked;
  box.disabled = true;
  try { await call('/yo', 'PUT', { hidden: on('hidden'), donate: on('donate') }); data.me.hidden = on('hidden'); data.me.donate = on('donate'); } catch (err) { box.checked = !box.checked; alert(err.message); }
  box.disabled = false;
});

async function start() {
  token = location.hash.slice(1).replace(/[^\w-].*$/, ''); editing = null; note = null; memory = '';
  preview = null;
  try {
    // /compra/#vista=<id>: solo para quien gestiona la compra, con su sesión abierta.
    const view = (location.hash.match(/^#vista=(\d+)$/) || [])[1];
    if (view) {
      const r = await fetch(`/api/compras/vista/${view}`, { cache: 'no-store' }), j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'No se puede abrir la vista previa.');
      preview = j; data = j.before; paint(); return;
    }
    if (!token) throw new Error('Falta el enlace de la compra. Ábrelo tal como te llegó por WhatsApp.');
    await load();
  } catch (e) {
    $('#title').textContent = 'Compra conjunta'; $('#lead').textContent = '';
    app.innerHTML = `<section class="bc-card"><h2>No se puede abrir</h2><p>${esc(e.message)}</p><button type="button" class="btn primary" id="again">Reintentar</button></section>`;
    $('#again').onclick = start;
  }
}
addEventListener('hashchange', start);
start();
