// Página de invitados de una compra conjunta: /compra/#<enlace>. El enlace va tras la almohadilla para que no quede en registros.
import { dataNote } from '/js/aviso-datos.js?v=1';
import { DONATE, PAYMENTS, PICKUP, STATUS, STEPS, euros, longDay, percent, plainEuros } from '/js/compra-textos.js?v=5';
import { face } from '/js/compra-cara.js?v=4';
import { FOUND, lookUp } from '/js/compra-producto.js?v=2';
import { linkField } from '/js/enlace-campo.js?v=1';
import { openPush } from '/js/push.js?v=3';

const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const links = (s) => esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]} ↗</a>`);
const app = $('#app');
let preview = null, token = '', data = null, editing = null, note = null, doubt = null; // doubt: { name, like } si el nombre escrito se parece a otros de la lista

// Si el navegador no deja guardar nada, la clave dura lo que esté abierta la página.
let memory = '';
const slot = () => `rg-buy-${token}`;
const getKey = () => { try { return localStorage.getItem(slot()) || memory; } catch { return memory; } };
function setKey(k) { memory = k; try { if (k) localStorage.setItem(slot(), k); else localStorage.removeItem(slot()); } catch { /* sin almacenamiento */ } }

async function call(path = '', method = 'GET', body, base = `p/${token}`) {
  const key = getKey();
  const r = await fetch(`/api/compras/${base}${path}`, { method, cache: 'no-store', headers: { ...(key ? { 'x-buy-key': key } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
  if (!r) throw new Error('No hay conexión. Vuelve a intentarlo.');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'No se ha podido completar. Inténtalo más tarde.'), { like: j.like });
  return j;
}

const message = () => (note ? `<p class="${note.bad ? 'bc-err' : 'bc-ok'}" role="${note.bad ? 'alert' : 'status'}">${esc(note.text)}</p>` : '');
const about = (b) => `<section class="bc-card"><h2>De qué va</h2><p class="bc-intro">${links(b.intro)}</p>
  <p><b>Portes:</b> ${esc(b.shipping)}</p><p><b>Descuento:</b> ${esc(b.discount)}</p>
  <p><b>Recogida:</b> ${esc(PICKUP)}</p><p><b>Organiza:</b> ${esc(b.organizer)}</p>
  ${b.supplier?.web ? `<p><a href="${esc(b.supplier.web)}" target="_blank" rel="noopener">Ver la tienda de ${esc(b.supplier.name)} ↗</a></p>` : ''}</section>`;

/** Antes de pedir acceso con un nombre parecido a uno de la lista: así no sale dos veces la misma persona. */
const sameOne = ({ name, like }) => `<section class="bc-card" id="doubt"><h2>${like.length === 1 ? `¿Eres ${esc(like[0].name)}?` : '¿Eres una de estas personas?'}</h2>
  <p>Has escrito «${esc(name)}» y en la lista hay ${like.length === 1 ? 'un nombre parecido' : 'nombres parecidos'}. Si eres tú, entra con ese nombre y podrás pedir ya.</p>
  <div class="bc-acts">${like.map((p) => `<button type="button" class="btn${like.length === 1 ? ' primary' : ''}" data-me="${p.id}">Sí, soy ${esc(p.name)}</button>`).join('')}<button type="button" class="btn" data-other>No, soy otra persona</button></div></section>`;
const who = (d) => (d.buy.open && doubt ? sameOne(doubt) : d.buy.open ? `<section class="bc-card"><h2>¿Quién eres?</h2>
  <p>Elige tu nombre para ver los pedidos y añadir el tuyo. Este móvil u ordenador lo recordará.</p>
  ${preview || document.querySelector('.acct-me') ? '' : '<p class="bc-muted">¿Tienes cuenta en la guía? <button type="button" class="btn-link" data-sign>Entra</button> y te reconoceremos en todos tus dispositivos.</p>'}
  ${d.people.length ? `<div class="bc-names">${d.people.map((p) => `<button type="button" class="btn" data-me="${p.id}"${p.taken ? ' disabled' : ''}><span>${esc(p.name)}${p.taken ? '<small>Ya elegido</small>' : ''}</span></button>`).join('')}</div>` : ''}
  <details${d.people.length ? '' : ' open'}><summary>No estoy en la lista, o mi nombre ya está elegido</summary>
    <form id="ask"><label>Tu nombre y apellido<input name="name" maxlength="60" autocomplete="name" required></label>${dataNote('compra')}<button class="btn primary">Pedir acceso</button></form></details></section>`
  : '<section class="bc-card"><h2>Esta compra ya no admite más gente</h2><p>Si ya habías pedido algo, abre el enlace en el mismo móvil u ordenador que usaste entonces.</p></section>');

/** Se abre en otra pestaña: lo que ya se ha escrito sigue aquí. */
const shop = (s) => (s?.web ? `<p class="bc-shop"><a class="btn" href="${esc(s.web)}" target="_blank" rel="noopener">Ver la tienda de ${esc(s.name)} ↗</a><span class="bc-muted">Busca el producto y, si quieres, copia su enlace para pegarlo aquí.</span></p>` : '');
const form = (x = {}) => `${shop(data.buy.supplier)}<form id="item" data-id="${x.id || ''}">
  <div class="bc-row"><label>Cantidad<input name="qty" type="number" inputmode="numeric" min="1" max="99" value="${x.qty || 1}" required></label>
  <label>¿Qué quieres?<input name="what" maxlength="200" value="${esc(x.what)}" required></label></div>
  <div class="bc-two"><label>Talla, color u otra variante (opcional)<input name="variant" maxlength="120" value="${esc(x.variant)}"></label>
  <label>Precio por unidad en euros (opcional)<input name="price" inputmode="decimal" maxlength="12" placeholder="59,99" value="${plainEuros(x.price)}"></label></div>
  <label>Enlace del producto en la web del proveedor (opcional)${linkField('url', x.url)}</label>${FOUND}
  <label>Comentarios (opcional)<textarea name="note" rows="2" maxlength="400">${esc(x.note)}</textarea></label>
  <div class="bc-acts"><button class="btn primary">${x.id ? 'Guardar los cambios' : 'Añadir a la lista'}</button>${x.id ? '<button type="button" class="btn" data-stop>Dejarlo como estaba</button>' : ''}</div></form>`;

const person = (x) => `${face(x)}<span>${esc(x.who)}${x.mine ? '<span class="mine">Lo tuyo</span>' : x.club ? '<span class="mine">Asociación</span>' : ''}${x.secret ? '<br><span class="bc-muted">No enseña su nombre a los demás</span>' : ''}</span>`;
/** Solo para quien organiza, una vez por persona: marcar si ha pagado y cómo. */
const payment = (x, i) => (!data.manage || preview || data.items[i - 1]?.person === x.person ? '' : `<details class="bc-pay${x.paid ? ' is-paid' : ''}"><summary aria-label="${x.paid ? `Pagado: ${PAYMENTS[x.paid]}. Cambiar el pago de ${esc(x.who)}` : `Marcar como pagado a ${esc(x.who)}`}">${x.paid ? `✓ Pagado · ${PAYMENTS[x.paid]}` : 'Marcar como pagado'}</summary>
    <span class="bc-acts" role="group" aria-label="Cómo ha pagado ${esc(x.who)}">${Object.entries(PAYMENTS).filter(([k]) => k !== x.paid).map(([k, t]) => `<button type="button" class="btn" data-paid="${k}" data-person="${x.person}">${t}</button>`).join('')}${x.paid ? `<button type="button" class="btn" data-paid="" data-person="${x.person}">No ha pagado</button>` : ''}</span></details>`);
/** Cada persona cambia lo suyo mientras está abierta; quien organiza, todo y siempre, menos lo de la asociación. */
const canEdit = (x) => !preview && (data.manage ? !x.club || data.manage === 'admin' : x.mine && data.buy.open);
const line = (x, i) => `<tr${x.mine ? ' class="is-mine"' : ''}><td class="wide"><span class="bc-who">${person(x)}</span></td>
  <td><span class="bc-who phone">${person(x)}</span><b>${esc(x.what)}</b>${x.variant ? `<br>${esc(x.variant)}` : ''}${x.note ? `<br><span class="bc-muted">${esc(x.note)}</span>` : ''}${x.url ? `<br><a href="${esc(x.url)}" target="_blank" rel="noopener">Ver el producto ↗</a>` : ''}
  ${canEdit(x) || (preview && x.mine) ? `<span class="bc-acts"><button type="button" class="btn" data-edit="${x.id}" aria-label="Cambiar ${esc(x.what)}, de ${esc(x.who)}">Cambiar</button><button type="button" class="btn" data-del="${x.id}" aria-label="Quitar ${esc(x.what)}, de ${esc(x.who)}">Quitar</button></span>` : ''}${payment(x, i)}</td>
  <td class="num">${x.qty}</td><td class="num wide">${x.price == null ? '—' : euros(x.price)}</td>
  <td class="num">${x.price == null ? '<span class="bc-muted">Sin precio</span>' : `<b>${euros(x.price * x.qty)}</b>${x.qty > 1 ? `<small class="phone">${euros(x.price)} c/u</small>` : ''}`}</td></tr>`;

const less = (c) => (c ? `−${euros(c)}` : euros(0));
const row = (t, v, cls = '') => `<div${cls ? ` class="${cls}"` : ''}><dt>${t}</dt><dd>${v}</dd></div>`;
/** Totales de la compra y lo que le toca a quien mira. */
function sums(t) {
  const wait = '<span class="bc-muted">por confirmar</span>', some = t.missing < t.units;
  const gap = (n) => `Falta el precio de ${n} ${n === 1 ? 'producto' : 'productos'}: el total será mayor.`;
  const m = t.mine;
  return `<div class="bc-kpis"><div><b>${t.people}</b>${t.people === 1 ? 'persona' : 'personas'}${t.club ? ' + asociación' : ''}</div><div><b>${t.units}</b>${t.units === 1 ? 'producto' : 'productos'}</div><div><b>${some ? euros(t.total) : '—'}</b>total estimado</div></div>
    <div class="bc-sums"><section><h3>Entre todos</h3><dl>${row('Productos', some ? euros(t.sum) : wait)}${row(`Descuento${t.disc == null ? '' : ` (${percent(t.disc)})`}`, t.discount == null ? wait : less(t.discount))}${row('Portes', t.shipping == null ? wait : euros(t.shipping))}${row('Total estimado', some ? euros(t.total) : wait, 'sum')}</dl>${t.missing ? `<p class="bc-muted">${gap(t.missing)}</p>` : ''}</section>
    ${m ? `<section><h3>Tu parte</h3><dl>${row('Tus productos', m.sum ? euros(m.sum) : wait)}${row('Tu descuento', m.discount == null ? wait : data.me.donate ? 'donado' : less(m.discount))}${row('Tus portes', m.shipping == null ? wait : euros(m.shipping))}${row('Te tocaría pagar', `${m.sum ? euros(m.total) : wait}<span aria-hidden="true">*</span>`, 'sum')}</dl>${m.missing ? `<p class="bc-muted">${gap(m.missing)}</p>` : ''}</section>` : ''}</div>
    <p class="bc-muted">Los portes se reparten a partes iguales${t.club ? ' entre las personas; la asociación no cuenta' : ''}. Son cálculos orientativos con los precios que ha puesto cada persona; el importe definitivo lo confirma quien organiza.</p>
    ${m ? '<p class="bc-muted">* El importe que te tocaría pagar puede cambiar, subir o bajar, cuando se confirmen los portes y el descuento.</p>' : ''}`;
}

const day = (s) => new Date(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
/** Por dónde va la compra, y si esta persona ha pagado y recogido lo suyo. */
function progress(d) {
  const at = STEPS.indexOf(d.buy.status === 'open' && !d.buy.open ? 'closed' : d.buy.status), mine = d.items.some((i) => i.mine);
  return `<section class="bc-card"><h2>Cómo va</h2>
    ${at < 0 ? `<p>${esc(STATUS[d.buy.status])}</p>` : `<ol class="bc-steps">${STEPS.map((k, i) => `<li class="${i < at ? 'past' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}>${STATUS[k]}</li>`).join('')}</ol>`}
    ${mine ? `<p><b>Tu pago:</b> ${d.me.paid ? `recibido (${PAYMENTS[d.me.paid]})` : 'pendiente'}</p><p><b>Tu entrega:</b> ${d.me.delivered ? `entregado el ${day(d.me.delivered)}` : 'pendiente'}</p>` : ''}
    ${d.buy.payinfo ? `<p class="bc-intro"><b>Cómo pagar:</b> ${links(d.buy.payinfo)}</p>` : ''}</section>`;
}

/** Donar el descuento: con el importe, sin marcar de antemano y fácil de quitar. */
function gift(d) {
  const off = d.totals.mine?.off, sum = off ? euros(off) : '';
  if (d.me.donate) return `<section class="bc-card bc-gift is-on"><h2>💚 ¡Gracias, ${esc(d.me.name)}!</h2><p>${sum ? `Donas <b>${sum}</b>, tu descuento, a Packrafting.cat.` : 'Donarás tu descuento a Packrafting.cat. Verás aquí el importe cuando se confirme.'} Cada detalle suma.</p>
    <p class="bc-acts"><button type="button" class="btn" data-donate="">Quitar la donación</button></p></section>`;
  return `<section class="bc-card bc-gift"><h2>💚 Un pequeño detalle para la asociación</h2><p>${esc(DONATE)}</p>
    <p class="bc-acts"><button type="button" class="btn primary" data-donate="1">${sum ? `Donar mi descuento: ${sum}` : 'Donar mi descuento'}</button></p>
    <p class="bc-muted">${sum ? 'Pagarías el precio sin descuento, más tus portes.' : 'Aún no sabemos el descuento. Te diremos cuánto es y podrás cambiar de idea.'} Es voluntario y solo lo ve quien organiza la compra. También puedes <a href="https://www.packrafting.cat/hazte-socio/" target="_blank" rel="noopener">hacerte socio ↗</a>.</p></section>`;
}

/** Los avisos van a la cuenta. Sin ella se puede pedir igual. */
const bell = (d) => `<section class="bc-card" id="avisos"><h2>🔔 Avisos de esta compra</h2>${d.me.account
    ? `<p>Te avisaremos en la campana cuando la compra avance, cuando se apunte tu pago y cuando puedas recoger tu pedido. Si quieres, también te puede llegar a este móvil u ordenador: marca «Compras conjuntas».</p><p class="bc-acts"><button type="button" class="btn" data-push-open>Elegir avisos en este dispositivo</button></p>`
    : `<p>Entra con tu cuenta de la guía y te avisaremos cuando la compra avance, cuando se apunte tu pago y cuando puedas recoger tu pedido. Para pedir no te hace falta.</p><p class="bc-acts"><button type="button" class="btn" data-sign>Entrar o crear una cuenta</button></p><p class="bc-muted">Si creas una cuenta nueva, vuelve después a abrir este enlace.</p>`}</section>`;

function inside(d) {
  const x = editing && d.items.find((i) => i.id === editing);
  return `${d.buy.open || x ? `<section class="bc-card" id="edit"><h2>${x ? (x.mine ? 'Cambia tu pedido' : `Cambia el pedido de ${esc(x.who)}`) : `${esc(d.me.name)}, ¿qué quieres pedir?`}</h2>${form(x || {})}</section>` : ''}
  <section class="bc-card"><h2>Lo que se ha pedido</h2>
    ${d.manage && !preview ? `<p class="bc-muted">Gestionas esta compra: puedes cambiar o quitar cualquier pedido y marcar quién ha pagado, también cuando esté cerrada. Cada persona solo ve su propio pago. <a href="${d.manage === 'admin' ? '/admin/compras/' : '/compras/'}">Ir al panel</a></p>` : ''}
    ${d.items.length ? `<table class="bc-table"><thead><tr><th scope="col" class="wide">Quién</th><th scope="col">Producto</th><th scope="col" class="num">Cant.</th><th scope="col" class="num wide">Precio</th><th scope="col" class="num">Importe</th></tr></thead><tbody>${d.items.map(line).join('')}</tbody></table>${sums(d.totals)}` : '<p>Todavía no hay nada. Puedes ser la primera persona en pedir.</p>'}</section>
  ${gift(d)}
  ${progress(d)}
  ${bell(d)}
  <section class="bc-card"><h2>Tus opciones</h2><p class="bc-muted">Has entrado como <b>${esc(d.me.name)}</b></p>
    <label class="chk"><input type="checkbox" data-opt="hidden"${d.me.hidden ? ' checked' : ''}><span>No enseñar mi nombre a los demás. Quien organiza la compra sí lo verá.</span></label>
    ${d.me.sure || d.items.some((i) => i.mine) ? '' : `<p><button type="button" class="btn" data-leave>No soy ${esc(d.me.name)}</button></p>`}</section>`;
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
        : s === 'archived' ? '<section class="bc-card"><h2>Ya no estás en esta compra</h2><p>Quien la organiza te ha quitado de la lista, pero tu pedido sigue guardado. Si es un error, escríbele y lo recuperará.</p></section>'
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
  if ('pushOpen' in v) { openPush(); return; }
  if ('sign' in v) { const go = document.querySelector('.acct-in'); if (go) go.click(); else load(); return; }
  if (v.person) { const who = data.items.find((i) => i.person === Number(v.person)).who; run(() => call(`/persona/${v.person}`, 'POST', { action: 'pay', method: v.paid }, data.manage), v.paid ? `Pago de ${who} guardado: ${PAYMENTS[v.paid]}.` : `${who}: marcado como no pagado.`, b); return; }
  if ('donate' in v) { run(() => call('/yo', 'PUT', { hidden: data.me.hidden, donate: !!v.donate }), '', b).then((ok) => { if (ok) { $('.bc-gift').scrollIntoView({ block: 'center' }); $('.bc-gift button').focus({ preventScroll: true }); } }); return; }
  if (v.me) run(async () => { setKey((await call('/entrar', 'POST', { member: Number(v.me) })).key); doubt = null; }, 'Ya estás dentro.', b);
  else if ('other' in v) run(async () => { setKey((await call('/acceso', 'POST', { name: doubt.name, other: true })).key); doubt = null; }, 'Hemos avisado a quien organiza la compra.', b);
  else if ('reload' in v) run(async () => {}, '', b);
  else if ('stop' in v) { editing = null; note = null; paint(); }
  else if (v.edit) { editing = Number(v.edit); note = null; paint(); $('#edit').scrollIntoView({ block: 'center' }); $('#item [name=what]').focus({ preventScroll: true }); }
  else if (v.del && confirm(data.items.find((i) => i.id === Number(v.del)).mine ? '¿Quitar este producto de tu pedido?' : `¿Quitar este producto del pedido de ${data.items.find((i) => i.id === Number(v.del)).who}?`)) run(async () => { await call(`/pedido/${v.del}`, 'DELETE', undefined, data.manage); if (editing === Number(v.del)) editing = null; }, 'Lo hemos quitado de la lista.', b);
  else if ('leave' in v) run(async () => { await call('/salir', 'POST', {}); setKey(''); }, 'Elige tu nombre.', b);
});
app.addEventListener('submit', (e) => {
  e.preventDefault();
  if (preview) return;
  const f = e.target, v = Object.fromEntries(new FormData(f)), b = $('button', f.querySelector('.bc-acts') || f);
  if (f.id === 'ask') {
    call('/acceso', 'POST', v).then((r) => run(async () => setKey(r.key), 'Hemos avisado a quien organiza la compra.', b), (err) => {
      if (!err.like?.length) return run(() => { throw err; }, '', b);
      doubt = { name: v.name, like: err.like }; note = null; paint();
      $('#doubt').scrollIntoView({ block: 'center' }); return $('#doubt button').focus({ preventScroll: true });
    });
  }
  else run(async () => { await call(`/pedido${f.dataset.id ? `/${f.dataset.id}` : ''}`, f.dataset.id ? 'PUT' : 'POST', { ...v, qty: Number(v.qty) }, f.dataset.id ? data.manage : undefined); editing = null; }, f.dataset.id ? 'Cambios guardados.' : 'Añadido a la lista.', b);
});
app.addEventListener('change', async (e) => {
  if (e.target.name === 'url' && !preview) { lookUp(e.target.form, async (u) => (await call(`/producto?url=${encodeURIComponent(u)}`)).product); return; }
  if (!e.target.dataset.opt || preview) return;
  const box = e.target;
  box.disabled = true;
  try { await call('/yo', 'PUT', { hidden: box.checked, donate: data.me.donate }); await load(); } catch (err) { box.checked = !box.checked; alert(err.message); }
  box.disabled = false;
});

async function start() {
  token = location.hash.slice(1).replace(/[^\w-].*$/, ''); editing = null; note = null; doubt = null; memory = '';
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
// Al entrar desde la cabecera, la compra se une a la cuenta. Con algo a medio escribir, no se repinta.
document.addEventListener('rg:sesion', () => { if (data && !preview && !$('#item [name=what]')?.value) load().catch(() => {}); });
start();
