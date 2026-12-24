// Gestión de compras conjuntas: compras, participantes, pedidos, pagos y entregas. #<id> abre una compra.
// En /admin/compras/ salen todas (all); en /compras/, solo las que organiza la cuenta que ha entrado.
import { CLUB, DISCOUNT, PAYMENTS, SHIPPING, STATUS, accounts, euros, NEEDS, groupMessage, introFor, linkOf, longDay, missing, percent, personMessage, plainEuros, priced, supplierOrder } from '/js/compra-textos.js?v=6';
import { showPhone, waLink } from '/js/telefono.js?v=1';
import { face } from '/js/compra-cara.js?v=4';
import { FOUND, lookUp } from '/js/compra-producto.js?v=2';
import { linkField } from '/js/enlace-campo.js?v=1';
import { alike, fichasFor } from '/js/nombres-ficha.js?v=2';

const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const say = (t, bad = false) => { const m = $('#msg'); m.textContent = t; m.className = t ? (bad ? 'bad' : 'good') : ''; };
const LANG = { en: 'Inglés', fr: 'Francés', ca: 'Catalán', es: 'Castellano' };
const HELD = ['proposed', 'rejected'];
let request = fetch, base = '', all = false, published = null; // compañeros con ficha pública
let list = { suppliers: [], buys: [], companions: [] }, cur = null, picked = new Map(), dirty = false;

async function call(path = '', method = 'GET', body) {
  const r = await request(`${base}${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
  const j = await r?.json().catch(() => ({})) || {};
  if (!r?.ok) { say(j.error || 'No se ha podido guardar. Inténtalo más tarde.', true); $('#msg').scrollIntoView({ block: 'center' }); return null; }
  return j;
}
const opts = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}"${String(v) === k ? ' selected' : ''}>${esc(t)}</option>`).join('');
const states = Object.fromEntries(Object.entries(STATUS).filter(([k]) => !HELD.includes(k)));
const supplierOf = (id) => list.suppliers.find((s) => s.id === id);

/* ---------- lista ---------- */
const buyCard = (b) => `<article class="item${b.status === 'proposed' ? ' l0' : b.status === 'open' ? ' live' : ''}"><a class="where" href="#${b.id}">${esc(b.title)}</a>
  <p class="meta">${esc(b.supplier_name)} · ${STATUS[b.status]}${b.deadline ? ` · hasta el ${longDay(b.deadline)}` : ''}${all && b.organizer_name ? ` · organiza ${esc(b.organizer_name)}` : ''}</p>
  <p class="meta">${b.buyers} ${b.buyers === 1 ? 'persona ha' : 'personas han'} pedido · ${b.units} ${b.units === 1 ? 'unidad' : 'unidades'}${b.pending ? ` · <span class="late">${b.pending} ${b.pending === 1 ? 'pide' : 'piden'} acceso</span>` : ''}</p></article>`;
const supplierCard = (s) => `<article class="item"><b>${esc(s.name)}</b>${s.active ? '' : ' <span class="tag">Oculto</span>'}
  <p class="meta">${[s.contact, s.country, s.email].filter(Boolean).map(esc).join(' · ')}</p>${s.phone ? `<p class="meta">Teléfono: ${esc(s.phone)}</p>` : ''}${s.note ? `<p class="text">${esc(s.note)}</p>` : ''}
  <div class="acts">${s.web ? `<a class="btn" href="${esc(s.web)}" target="_blank" rel="noopener">Abrir la tienda</a>` : ''}<button type="button" data-supplier="${s.id}">Editar</button></div></article>`;
function home() {
  cur = null; delete view.dataset.buy;
  const wait = list.buys.filter((b) => b.status === 'proposed').length;
  const buys = `<section><h2>${all ? 'Compras' : 'Mis compras'}</h2>${all && wait ? `<p class="bulk"><b>${wait === 1 ? 'Hay una compra por validar.' : `Hay ${wait} compras por validar.`}</b> Ábrela para aprobarla o no.</p>` : ''}
    ${list.buys.map(buyCard).join('') || '<p class="empty">Todavía no hay ninguna.</p>'}${list.can ? `<button type="button" class="ok" data-new>${all ? 'Nueva compra' : 'Proponer una compra'}</button>` : ''}</section>`;
  view.innerHTML = all ? `${buys}<section><h2>Proveedores</h2>${list.suppliers.map(supplierCard).join('')}<button type="button" data-supplier="">Añadir un proveedor</button><div id="editor"></div></section>`
    : `${buys}${list.can ? '<p class="meta">Revisamos cada propuesta antes de que se pueda abrir. Después la gestionas tú: personas, pedidos, pagos y entregas.</p>' : '<p class="bulk">Proponer compras es para socios de Packrafting.cat. Si ya lo eres, escríbenos a <a href="mailto:info@packrafting.cat">info@packrafting.cat</a> con el nombre de tu cuenta y la activamos. Si no, puedes <a href="https://www.packrafting.cat/hazte-socio/" target="_blank" rel="noopener">hacerte socio</a>.</p>'}`;
}
const supplierForm = (s = { lang: 'es', active: 1 }) => `<form class="item" id="supplier" data-id="${s.id || ''}"><b>${s.id ? `Editar: ${esc(s.name)}` : 'Proveedor nuevo'}</b>
  <label>Nombre<input name="name" maxlength="80" value="${esc(s.name)}" required></label>
  <div class="two"><label>Persona de contacto<input name="contact" maxlength="80" value="${esc(s.contact)}"></label><label>País<input name="country" maxlength="60" value="${esc(s.country)}"></label></div>
  <div class="two"><label>Tienda (dirección web)${linkField('web', s.web)}</label><label>Email<input name="email" type="email" value="${esc(s.email)}"></label></div>
  <div class="two"><label>Teléfono o WhatsApp (solo se ve aquí)<input name="phone" maxlength="40" value="${esc(s.phone)}"></label><label>Idioma de los mensajes<select name="lang">${opts(LANG, s.lang)}</select></label></div>
  <label>Notas (solo se ven aquí)<textarea name="note" rows="3" maxlength="1000">${esc(s.note)}</textarea></label>
  <label class="chk"><input type="checkbox" name="active"${s.active ? ' checked' : ''}> Se puede elegir en compras nuevas</label>
  <div class="acts"><button class="ok">Guardar</button><button type="button" data-close>Cerrar</button></div></form>`;

/* ---------- una compra ---------- */
function buyForm(b) {
  const sup = Object.fromEntries(list.suppliers.filter((s) => s.active || s.id === b.supplier).map((s) => [s.id, s.name]));
  if (!all && !b.id) sup.new = 'Otro proveedor…';
  const org = Object.fromEntries((list.organizers || []).map((o) => [o.id, o.name]));
  return `<form class="item" id="buy" data-id="${b.id || ''}">
  <label>Qué compramos<input name="title" maxlength="100" value="${esc(b.title)}" placeholder="Por ejemplo: bolsas de proa estancas" required></label>
  <div class="two"><label>Proveedor<select name="supplier">${opts(sup, b.supplier)}</select></label>${all && list.organizers?.length ? `<label>Quién la organiza<select name="organizer">${opts(org, b.organizer || list.me.id)}</select></label>` : ''}</div>
  <div class="two" id="other" hidden><label>Nombre del proveedor<input name="newName" maxlength="80"></label><label>Dirección de su tienda${linkField('newWeb', '')}</label></div>
  <label>Fecha límite (opcional; ese día aún se puede pedir)<input name="deadline" type="date" value="${esc(b.deadline)}"></label>
  <label>Presentación<textarea name="intro" rows="10" maxlength="4000">${esc(b.intro)}</textarea></label>
  <button type="button" data-intro>Escribir la presentación de nuevo</button>
  <div class="two"><label>Portes en total, en euros (opcional)<input name="ship" inputmode="decimal" maxlength="12" placeholder="15,00" value="${plainEuros(b.ship_cents)}"></label><label>Descuento del proveedor, en % (opcional)<input name="disc" inputmode="decimal" maxlength="6" placeholder="10" value="${esc(String(b.disc ?? '').replace('.', ','))}"></label></div>
  <p class="meta">Con estos dos datos, la app calcula el total y lo que le toca a cada persona.</p>
  <label>Texto sobre los portes (vacío: «${esc(SHIPPING)}»)<textarea name="shipping" rows="2" maxlength="400">${esc(b.shipping)}</textarea></label>
  <label>Texto sobre el descuento (vacío: «${esc(DISCOUNT)}»)<textarea name="discount" rows="2" maxlength="400">${esc(b.discount)}</textarea></label>
  <label>Cómo pagar (opcional; solo lo ve quien ya ha entrado)<textarea name="payinfo" rows="3" maxlength="600" placeholder="Por ejemplo: a qué cuenta o a qué número de Bizum, y qué poner en el concepto">${esc(b.payinfo)}</textarea></label>
  <div class="acts"><button class="ok">${b.id ? 'Guardar' : all ? 'Crear la compra' : 'Enviar la propuesta'}</button>${b.status === 'rejected' ? '<button type="submit" value="resend">Guardar y volver a proponerla</button>' : ''}</div></form>`;
}
const things = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** Un producto en una línea: cantidad, qué es, importe y botones. El precio por unidad solo sale si hay más de una. */
const itemRow = (x, locked) => `<li><span class="who-what">${x.qty} × <b>${esc(x.what)}</b>${x.variant ? ` · ${esc(x.variant)}` : ''}${x.url ? ` · <a href="${esc(x.url)}" target="_blank" rel="noopener" aria-label="Ver el producto: ${esc(x.what)}">Ver ↗</a>` : ''}${x.note ? `<small>${esc(x.note)}</small>` : ''}${x.ref?.name || x.ref?.sku ? `<small>En la tienda: ${esc([x.ref.name, x.ref.sku].filter(Boolean).join(' · '))}</small>` : ''}</span>
  <span class="num">${x.price == null ? '<span class="meta">Sin precio</span>' : `<b>${euros(x.price * x.qty)}</b>${x.qty > 1 ? `<small>${euros(x.price)} c/u</small>` : ''}`}</span>
  ${locked ? '' : `<span class="who-acts"><button type="button" data-item="${x.id}" aria-label="Cambiar ${esc(x.what)}" title="Cambiar"><i aria-hidden="true">✎</i><span>Cambiar</span></button><button type="button" data-drop="${x.id}" aria-label="Quitar ${esc(x.what)}" title="Quitar"><i aria-hidden="true">✕</i><span>Quitar</span></button></span>`}</li>`;
/** Los pedidos por persona, con su pago y su entrega, y los totales de la compra. */
function orders({ people, items, buy }) {
  const who = people.filter((p) => items.some((x) => x.member === p.id)).sort((a, b) => (a.companion === CLUB) - (b.companion === CLUB));
  if (!who.length) return '<div class="item"><p class="empty">Todavía no hay pedidos.</p></div>';
  const sum = accounts(items, buy, new Set(people.filter((p) => p.donate).map((p) => p.id)), people.find((p) => p.companion === CLUB)?.id), club = who.some((p) => p.companion === CLUB), n = who.length;
  const paid = who.filter((p) => p.paid), given = who.filter((p) => p.delivered_at).length;
  const cash = paid.reduce((t, p) => t + sum.each[p.id].total, 0), owed = who.reduce((t, p) => t + sum.each[p.id].total, 0) - cash;
  const gap = (k) => `Falta el precio de ${things(k, 'producto', 'productos')}`;
  const block = (p) => {
    const isClub = p.companion === CLUB, e = sum.each[p.id], tags = [isClub && 'Asociación', p.hidden && 'No enseña su nombre', p.donate && 'Dona su descuento'].filter(Boolean);
    // El desglose solo aporta algo si hay descuento, portes o precios que faltan: si no, es el mismo importe del total.
    const parts = [e.discount != null && `descuento ${p.donate ? 'donado' : e.discount ? `−${euros(e.discount)}` : euros(0)}`, e.shipping != null && `portes ${euros(e.shipping)}`, e.missing && `<span class="late">${gap(e.missing)}</span>`].filter(Boolean);
    const info = [parts.length && `Productos ${euros(e.sum)} · ${parts.join(' · ')}`, p.paid && `Pago: ${esc(PAYMENTS[p.paid] || p.paid)}${p.paid_at ? `, marcado el ${date(p.paid_at)}` : ''}`].filter(Boolean).join(' · ');
    return `<article class="item who${p.paid ? ' live' : ''}"><header class="who-head">${face({ who: p.name, avatar: p.avatar, club: isClub })}<span class="who-name"><b>${esc(p.name)}</b>${tags.map((t) => ` <span class="tag">${t}</span>`).join('')}</span>
      <span class="who-set"><select data-pay="${p.id}" aria-label="Pago de ${esc(p.name)}">${opts({ '': 'No ha pagado', ...PAYMENTS }, p.paid)}</select><button type="button" class="${p.delivered_at ? 'ok' : ''}" data-deliver="${p.id}" data-on="${p.delivered_at ? '' : '1'}" aria-pressed="${!!p.delivered_at}">${p.delivered_at ? `✓ Entregado el ${date(p.delivered_at)}` : 'Marcar como entregado'}</button></span>
      <span class="who-due">${e.sum ? `<b>${euros(e.total)}</b>` : '<b>—</b>'}<small>le toca pagar</small></span></header>
      ${info ? `<p class="who-info">${info}</p>` : ''}<ul>${items.filter((x) => x.member === p.id).map((x) => itemRow(x, isClub && !all)).join('')}</ul></article>`;
  };
  const wait = 'por confirmar', line = (t, v, c = '') => `<div${c ? ` class="${c}"` : ''}><dt>${t}</dt><dd>${v}</dd></div>`;
  return `<div class="kpis"><div><b>${n - (club ? 1 : 0)}</b>${n - (club ? 1 : 0) === 1 ? 'persona' : 'personas'}${club ? ' + asociación' : ''}</div><div><b>${sum.units}</b>${sum.units === 1 ? 'producto' : 'productos'}</div><div><b>${paid.length} de ${n}</b>han pagado</div><div><b>${given} de ${n}</b>entregados</div></div>
    ${who.map(block).join('')}
    <div class="item sums"><section><h3>Total de la compra</h3><dl>${line('Productos', euros(sum.sum))}${line(`Descuento${buy.disc == null ? '' : ` (${percent(buy.disc)})`}`, sum.discount == null ? wait : sum.discount ? `−${euros(sum.discount)}` : euros(0))}${line('Portes', sum.shipping == null ? wait : euros(sum.shipping))}${line('Total estimado', euros(sum.total), 'sum')}</dl></section>
      <section><h3>Cobros</h3><dl>${line('Cobrado', euros(cash))}${line('Pendiente de cobrar', euros(owed), 'sum')}${sum.donated ? line('Donado a la asociación', euros(sum.donated)) : ''}</dl></section></div>
    ${sum.missing ? `<p class="meta late">${gap(sum.missing)}: el total será mayor.</p>` : ''}<p class="meta">Los importes pueden cambiar cuando se confirmen los portes y el descuento. Los pones en «Datos de la compra».</p>`;
}
const date = (s) => new Date(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'numeric', year: 'numeric' });
const profile = (c, text) => `<a href="/companeros/${encodeURIComponent(c.id)}/" target="_blank" rel="noopener">${text}</a>`;
/**
 * Quién puede ser alguien sin enlazar, lo más probable primero: personas que ya están en esta compra ({ with } o { ficha }) y fichas de compañero.
 * De dos filas sueltas parecidas, solo lo pregunta la más nueva.
 */
function maybe(p) {
  if (p.companion || p.status === 'archived') return [];
  const near = (l) => l.map((x) => ({ x, n: alike(p.name, x.name) })).filter((c) => c.n).sort((a, b) => b.n - a.n).map((c) => c.x);
  const here = near(cur.people.filter((x) => x.id !== p.id && x.companion !== CLUB && ['invited', 'joined', 'pending'].includes(x.status) && (x.companion || x.id < p.id))).sort((a, b) => !!b.companion - !!a.companion);
  const inside = new Set(cur.people.map((x) => x.companion)), rest = list.companions.filter((x) => !inside.has(x.id)), sure = fichasFor(p.name, rest);
  return [...here.map((x) => ({ name: x.name, id: x.companion, ...(x.companion ? { ficha: x.companion } : { with: x.id }), here: true })), ...(here.some((x) => x.companion && alike(p.name, x.name) >= 100) ? [] : sure.length ? sure : near(rest)).map((x) => ({ name: x.name, id: x.id, ficha: x.id }))].slice(0, 3);
}
/** Quién es: enlace a su ficha si es pública y, si no está enlazada, a las que pueden ser la suya. */
function whois(p) {
  const c = published.find((x) => x.id === p.companion);
  if (c) return `${[c.socio && 'Socio', c.descents && `${things(c.descents, 'descenso', 'descensos')}${c.last ? `, el último el ${date(`${c.last}T12:00`)}` : ''}`].filter(Boolean).join(' · ')}${c.socio || c.descents ? ' · ' : ''}${profile(c, 'Ver su ficha ↗')}`;
  if (p.companion) return 'Compañero sin ficha pública';
  const like = maybe(p), show = (x) => (published.some((y) => y.id === x.id) ? profile(x, `${esc(x.name)} ↗`) : esc(x.name));
  return `<span class="late">Sin enlazar con su ficha.</span>${like.length ? ` ¿Es ${like.map(show).join(' o ')}?` : ''}`;
}
const personRow = (p, n) => `<div class="person"><span class="bc-who">${face({ who: p.name, avatar: p.avatar })}<span><b>${esc(p.name)}</b><small class="meta"> ${p.status === 'pending' ? '<span class="late">Pide acceso</span>' : p.status === 'rejected' ? 'No aprobada' : p.linked ? 'Ha entrado' : 'Aún no ha entrado'}${n ? ` · ${things(n, 'producto', 'productos')}` : ''}${p.paid ? ' · ha pagado' : ''}${p.hidden ? ' · no enseña su nombre' : ''}${p.donate ? ' · dona su descuento' : ''}</small><br><small class="meta">${whois(p)}</small>${p.joined ? `<br><small class="meta">${p.joined.link ? 'Enlazada' : `Unida con «${esc(p.joined.name)}»`} el ${date(p.joined.at)} · <button type="button" class="link" data-act="undo" data-id="${p.id}" aria-label="${p.joined.link ? `Quitar el enlace de ${esc(p.name)} con su ficha` : `Deshacer la unión con ${esc(p.joined.name)}`}">${p.joined.link ? 'Quitar el enlace' : 'Deshacer'}</button></small>` : ''}</span></span>
  <span class="acts">${personActs(p)}</span></div>`;
/** Una petición que se parece a alguien se une antes que aprobarse: el botón destacado es «Es…». */
function personActs(p) {
  const like = maybe(p), asks = ['pending', 'rejected'].includes(p.status), btn = (cls, data, text) => `<button type="button"${cls ? ` class="${cls}"` : ''} ${data} data-id="${p.id}">${text}</button>`;
  return [
    ...like.map((x, i) => btn(i ? '' : 'ok', x.with ? `data-with="${x.with}"` : `data-ficha="${esc(x.ficha)}"`, like.length > 1 || asks ? `Es ${esc(x.name)}` : 'Es esta persona')),
    p.companion || like.length || !['pending', 'joined'].includes(p.status) ? '' : `<select data-ficha-of="${p.id}" aria-label="Ficha de ${esc(p.name)}"><option value="">Enlazar con una ficha…</option>${list.companions.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>`,
    asks ? btn(like.length ? '' : 'ok', 'data-act="approve"', like.length ? 'Es otra persona: aprobar' : 'Aprobar') : '',
    p.status === 'pending' ? btn('', 'data-act="reject"', 'No aprobar') : '',
    p.status === 'joined' && p.linked ? btn('', 'data-act="release"', 'Liberar el nombre') : '',
    btn('', 'data-act="remove"', 'Quitar'),
  ].join('');
}
/** Quitadas con pedidos o un pago: no cuentan en nada, pero no se ha borrado nada. */
const archived = (l) => (l.length ? `<details class="item"><summary>Archivadas (${l.length})</summary><p class="meta">No salen en la compra ni cuentan en los totales. Sus pedidos y su pago siguen guardados.</p>${l.map((p) => `<div class="person"><span class="bc-who">${face({ who: p.name, avatar: p.avatar })}<span><b>${esc(p.name)}</b><small class="meta"> ${things(p.things, 'producto', 'productos')}${p.paid ? ' · ha pagado' : ''}</small></span></span>
  <span class="acts"><button type="button" class="ok" data-act="restore" data-id="${p.id}">Recuperar</button><button type="button" data-act="purge" data-id="${p.id}">Borrar del todo</button></span></div>`).join('')}</details>` : '');
const itemForm = (x = {}, club = false) => `<form class="item" id="item" data-id="${x.id || ''}" data-club="${club ? 1 : ''}"><b>${x.id ? 'Cambiar un pedido' : club ? 'Añadir un producto para la asociación' : 'Apuntar un pedido por otra persona'}</b>
  ${supplierOf(cur.buy.supplier)?.web ? `<a href="${esc(supplierOf(cur.buy.supplier).web)}" target="_blank" rel="noopener">Ver la tienda de ${esc(supplierOf(cur.buy.supplier).name)} ↗</a>` : ''}
  ${club ? '<p class="meta">Saldrá en la lista a nombre de Packrafting.cat. No cuenta al repartir los portes.</p>' : ''}${x.id || club ? '' : `<label>Para quién<select name="member" required><option value="">Elige…</option>${cur.people.filter((p) => ['invited', 'joined'].includes(p.status) && p.companion !== CLUB).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>`}
  <div class="two"><label>Cantidad<input name="qty" type="number" min="1" max="99" value="${x.qty || 1}" required></label><label>Producto<input name="what" maxlength="200" value="${esc(x.what)}" required></label></div>
  <div class="two"><label>Talla, color u otra variante<input name="variant" maxlength="120" value="${esc(x.variant)}"></label><label>Precio por unidad en euros (opcional)<input name="price" inputmode="decimal" maxlength="12" value="${plainEuros(x.price)}"></label></div>
  <label>Enlace${linkField('url', x.url)}</label>${FOUND}
  <label>Comentarios<input name="note" maxlength="400" value="${esc(x.note)}"></label>
  <div class="acts"><button class="ok">Guardar</button>${x.id ? '<button type="button" data-close>Cerrar</button>' : ''}</div></form>`;

function pickList() {
  const q = plain($('#q')?.value).trim(), inside = new Set(cur.people.map((p) => p.companion));
  const found = list.companions.filter((c) => !inside.has(c.id) && (!q || plain(c.name).includes(q)));
  $('#pick').innerHTML = found.map((c) => `<label><input type="checkbox" value="${esc(c.id)}"${picked.has(c.id) ? ' checked' : ''}> ${esc(c.name)}${published.some((x) => x.id === c.id) ? ` ${profile(c, 'ficha ↗')}` : ''}</label>`).join('') || '<p class="empty">Nadie más con ese nombre en la lista. Puedes añadirlo a mano.</p>';
  $('#invite').textContent = picked.size ? `Añadir a ${picked.size} ${picked.size === 1 ? 'persona' : 'personas'}` : 'Añadir';
  $('#invite').disabled = !picked.size;
  const typed = $('#q').value.trim();
  $('#byhand').hidden = typed.length < 2; $('#byhand').textContent = `Añadir a mano: «${typed}»`;
}
const share = (label, text) => `<details><summary>${label}</summary><pre>${esc(text)}</pre><div class="acts"><button type="button" data-copy>Copiar</button><a class="btn" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Abrir en WhatsApp</a></div></details>`;

/** Los dos mensajes para el proveedor, en el idioma elegido. */
function mails(lang) {
  const s = supplierOf(cur.buy.supplier) || {}, from = list.buys.find((x) => x.id === cur.buy.id)?.organizer_name;
  return [['quote', 'Pedir oferta'], ['order', 'Confirmar el pedido']].map(([kind, t]) => {
    const text = supplierOrder(cur.items, { lang, kind, contact: s.contact, from });
    return `<details data-mail="${kind}"><summary>${t}</summary>${kind === 'order' ? '<p class="meta">Pon la dirección de envío antes de enviarlo.</p>' : ''}<pre lang="${lang}">${esc(text)}</pre><div class="acts"><button type="button" data-copy>Copiar</button>${s.email ? `<a class="btn" href="mailto:${esc(s.email)}?body=${encodeURIComponent(text)}">Abrir en el correo</a>` : ''}</div></details>`;
  }).join('');
}

/** Quién falta según el estado, con dos formas de avisarle. m: datos de la compra para los mensajes. */
function lacking(m) {
  const { buy: b, people, items } = cur;
  if (['draft', 'cancelled', ...HELD].includes(b.status)) return '';
  const who = new Map(people.map((p) => [p.id, p])), rows = missing(cur).map((x) => ({ ...x, p: who.get(x.id) })).filter((x) => !x.p.boss), can = rows.filter((x) => x.p.account);
  const wait = b.status !== 'open' && !priced(b) && people.some((p) => !p.paid && items.some((i) => i.member === p.id));
  if (!rows.length && !wait) return `<section><h2>Quién falta</h2><p class="meta">${b.status === 'open' && !b.open ? 'Ha terminado el plazo. Cambia el estado a «Cerrada».' : '✓ Nadie: está todo al día.'}</p></section>`;
  const seen = (t) => [t?.app && `avisado por la guía el ${date(t.app)}`, t?.wa && `WhatsApp abierto el ${date(t.wa)}`].filter(Boolean).join(' · ');
  const row = ({ p, ...x }) => { const text = personMessage(x, m); return `<div class="miss" data-id="${p.id}"><span class="miss-who"><b>${esc(p.name)}</b> <span class="late">${x.needs.map((k) => (k === 'pay' ? `${NEEDS.pay} (${euros(x.total)})` : NEEDS[k])).join(' · ')}</span><small class="meta">${[p.tel && `<a href="tel:+${esc(p.tel)}">${esc(showPhone(p.tel))}</a>`, !p.account && 'sin cuenta en la guía'].filter(Boolean).join(' · ')} <span data-told>${seen(p.told)}</span></small></span>
    <span class="acts">${p.account ? `<button type="button" data-nudge="${p.id}" aria-label="Avisar por la guía a ${esc(p.name)}">Avisar</button>` : ''}<a class="btn" data-wa="${p.id}" href="${esc(waLink(p.tel, text))}" target="_blank" rel="noopener" aria-label="Escribir por WhatsApp a ${esc(p.name)}">WhatsApp ↗</a></span>
    <details><summary>Mensaje para ${esc(p.name)}</summary><textarea class="note" rows="8" data-text="${p.id}" aria-label="Mensaje para ${esc(p.name)}">${esc(text)}</textarea><div class="acts"><button type="button" data-copytext>Copiar</button></div></details></div>`; };
  return `<section><h2>Quién falta${rows.length ? ` (${rows.length})` : ''}</h2>
    ${wait ? '<p class="bulk">Para reclamar los pagos, pon antes los portes y el descuento en «Datos de la compra» (0 si no hay). Así cada mensaje lleva su importe.</p>' : ''}
    ${rows.length ? `<div class="item">${can.length > 1 ? `<div class="acts"><button type="button" class="ok" data-nudge="${can.map((x) => x.id).join(',')}">Avisar a ${can.length} por la guía</button></div>` : ''}
      <p class="meta">${rows.length > can.length ? `${rows.length - can.length === 1 ? 'Una persona no tiene cuenta en la guía: escríbele' : `${rows.length - can.length} no tienen cuenta en la guía: escríbeles`} por WhatsApp. ` : ''}${rows.some((x) => !x.p.tel) ? `WhatsApp te dejará elegir el chat si no tenemos el teléfono.${all ? ' Se añade en <a href="/admin/socios/">Socios</a>.' : ''}` : ''}</p>${rows.map(row).join('')}</div>` : ''}
    <label class="chk miss-auto"><input type="checkbox" id="auto"${b.auto ? ' checked' : ''}><span><b>Recordar solo, por la guía</b><small class="meta">Con fecha límite, dos días antes. Después, a quien no haya pagado o recogido: a los 3 días y cada semana, 3 veces como mucho.</small></span></label></section>`;
}
function detail() {
  const { buy: b, people, items } = cur, s = supplierOf(b.supplier) || {};
  const active = people.filter((p) => p.status !== 'archived');
  const { token } = b, link = linkOf(location.origin, token), m = { title: b.title, supplier: s.name || 'un proveedor', deadline: b.deadline, link, payinfo: b.payinfo };
  const club = people.find((p) => p.companion === CLUB)?.id;
  const count = (id) => items.filter((x) => x.member === id).length;
  const kinds = { open: 'Mensaje para abrirla', remind: 'Recordatorio', closed: 'Mensaje de cierre', ordered: 'Pedido hecho al proveedor', shipped: 'El proveedor ha confirmado el envío', received: 'Ha llegado' };
  const held = HELD.includes(b.status);
  const state = b.status === 'proposed' ? (all ? `<div class="bulk"><p><b>${esc(list.buys.find((x) => x.id === b.id)?.organizer_name || 'Un socio')} propone esta compra.</b> Si la apruebas, podrá abrirla y gestionarla. Mira antes la vista previa.</p><div class="acts"><button type="button" class="ok" data-ok="1">Aprobar</button><button type="button" class="no" data-ok="">No aprobar</button></div></div>` : '<p class="bulk"><b>Pendiente de validar.</b> Te avisaremos cuando la revisemos. Mientras tanto puedes completar los datos y proponer personas.</p>')
    : held ? `<p class="bulk"><b>No se ha aprobado.</b> ${esc(b.review || '')} ${all ? '' : 'Puedes cambiar los datos y volver a proponerla.'}</p>`
      : `<form class="item state" id="state"><label>Estado<select name="status">${opts(states, b.status)}</select></label><button class="ok">Cambiar el estado</button></form>`;
  // Al repintar tras un cambio, lo que estaba desplegado sigue desplegado.
  const unfolded = view.dataset.buy === String(b.id) ? [...view.querySelectorAll('details[open] > summary')].map((x) => x.textContent) : [];
  view.innerHTML = `<p><a href="#">← Todas las compras</a></p><h2>${esc(b.title)}</h2>
    ${state}${b.status === 'draft' ? '<p class="bulk">Es un borrador: el enlace no funciona hasta que cambies el estado a «Abierta».</p>' : ''}
    <p><a class="btn" href="/compra/#vista=${b.id}" target="_blank" rel="noopener">👁 Vista previa de lo que ven los invitados</a></p>
    ${lacking(m)}
    <section><h2>Personas</h2>${people.length ? `<p class="meta">Han entrado ${people.filter((p) => p.linked && p.status === 'joined').length} de ${people.filter((p) => ['invited', 'joined'].includes(p.status) && p.id !== club).length}. Quien no está en la lista puede pedir acceso desde el enlace y sale aquí para que lo apruebes.</p>` : ''}<div class="item">${active.filter((p) => p.id !== club).map((p) => personRow(p, count(p.id))).join('') || '<p class="empty">Todavía no has propuesto a nadie.</p>'}</div>
      ${archived(people.filter((p) => p.status === 'archived'))}
      <details class="item"${people.length ? '' : ' open'}><summary>Proponer personas</summary><label>Buscar en compañeros<input id="q" class="search" type="search" autocomplete="off"></label><div class="pick" id="pick"></div>
      <div class="acts"><button type="button" class="ok" id="invite"></button><button type="button" id="byhand" hidden></button></div></details></section>
    ${held ? '' : `<section><h2>Enlace y mensajes</h2><div class="item"><pre>${esc(link)}</pre><div class="acts"><button type="button" data-copy>Copiar el enlace</button><button type="button" data-relink>Cambiar el enlace</button></div>
      ${Object.entries(kinds).map(([k, t]) => share(t, groupMessage(k, m))).join('')}</div></section>`}
    <section><h2>Pedidos, pagos y entregas</h2>${orders(cur)}
      <div id="editor"></div><details><summary>Apuntar un pedido por otra persona</summary>${itemForm()}</details>${all ? `<details><summary>Añadir un producto para la asociación</summary>${itemForm({}, true)}</details>` : ''}
      ${items.length ? `<div class="item"><b>Mensajes para ${esc(s.name)}</b><p class="meta">Sin nombres ni precios. Si el enlace de un producto se reconoce en su tienda, sale con su nombre y su referencia; si no, sale lo que escribió cada persona.</p>
        <label class="meta">Idioma de los mensajes<select id="tongue">${opts(LANG, s.lang)}</select></label><div id="mails">${mails(s.lang)}</div></div>` : ''}</section>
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
  // Quien no administra elige entre los compañeros que ya son públicos.
  published ??= await fetch('/data/companeros.json').then((r) => r.json()).catch(() => []);
  if (!all) list.companions = published.map(({ id: i, name }) => ({ id: i, name })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  if (/^\d+$/.test(id)) {
    if (cur?.buy.id !== Number(id)) picked = new Map();
    const d = await call(`/compra/${id}`);
    if (d) { cur = d; detail(); return; }
  }
  if (id === 'nueva' && list.can) {
    cur = null;
    const s = list.suppliers.find((x) => x.active);
    view.innerHTML = `<p><a href="#">← Todas las compras</a></p><h2>${all ? 'Nueva compra' : 'Proponer una compra'}</h2>${all ? '' : '<p class="meta">La revisamos antes de que se pueda abrir. Tú serás quien la organiza: recoges los pedidos, llevas los pagos y entregas las compras.</p>'}${buyForm({ status: 'draft', supplier: s?.id, intro: introFor({ supplier: s?.name }) })}`;
    return;
  }
  home();
}
async function act(path, method, body, ok, b) {
  if (dirty && !confirm('Hay cambios sin guardar en esta página y se perderán. ¿Seguir?')) return;
  if (b) b.disabled = true;
  const r = await call(path, method, body);
  if (b) b.disabled = false;
  if (r) { const y = scrollY; say(typeof ok === 'function' ? ok(r) : ok); await open(); scrollTo(0, y); }
}
/** «Es esta persona». Si ya estaba en la compra, con ficha o sin ella (other), avisa de que se juntan las dos filas. */
function joinPerson(id, ficha, b, other) {
  const p = cur.people.find((x) => x.id === id), c = list.companions.find((x) => x.id === ficha), twin = cur.people.find((x) => (other ? x.id === other : x.companion === ficha));
  const text = twin ? `«${p.name}» y «${twin.name}» quedarán en una sola persona, con sus pedidos y su pago. Después lo puedes deshacer. ¿Seguir?` : `«${p.name}» quedará enlazado con la ficha de ${c.name} en esta compra. ¿Seguir?`;
  if (!confirm(text)) return false;
  act(`/persona/${id}`, 'POST', other ? { action: 'join', with: other } : { action: 'ficha', companion: ficha }, twin ? 'Ya es una sola persona, con todo lo que había pedido.' : 'Enlazado con su ficha.', b);
  return true;
}
const buyIntro = (f) => introFor({ title: f.elements.title.value.trim(), supplier: f.elements.supplier.value === 'new' ? f.elements.newName.value.trim() : supplierOf(Number(f.elements.supplier.value))?.name });

view.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || b.type === 'submit') return;
  const v = b.dataset;
  if ('new' in v) location.hash = 'nueva';
  else if ('supplier' in v) { $('#editor').innerHTML = supplierForm(supplierOf(Number(v.supplier))); $('#editor').scrollIntoView(); }
  else if ('close' in v) { $('#editor').innerHTML = ''; dirty = false; }
  else if ('intro' in v) { const f = $('#buy'); if (!f.elements.intro.value.trim() || confirm('¿Sustituir la presentación actual?')) { f.elements.intro.value = buyIntro(f); f.dataset.own = ''; dirty = true; } }
  else if ('copy' in v) { const t = b.closest('.acts').previousElementSibling.textContent; try { await navigator.clipboard.writeText(t); say('Copiado.'); } catch { getSelection().selectAllChildren(b.closest('.acts').previousElementSibling); say('Está seleccionado: cópialo desde el menú del navegador.'); } }
  else if ('copytext' in v) { const t = b.closest('details').querySelector('textarea'); try { await navigator.clipboard.writeText(t.value); say('Copiado.'); } catch { t.select(); say('Está seleccionado: cópialo desde el menú del navegador.'); } }
  else if (v.nudge) {
    const ids = v.nudge.split(',').map(Number);
    if (ids.length < 2 || confirm(`Se avisará a ${ids.length} personas, cada una con lo que le falta. ¿Enviar?`)) act(`/compra/${cur.buy.id}/avisar`, 'POST', { ids }, told, b);
  }
  else if ('relink' in v) { if (confirm('El enlace actual dejará de funcionar y tendrás que enviar el nuevo. Quien ya había entrado tendrá que volver a elegir su nombre, y antes tendrás que liberárselo. ¿Cambiarlo?')) act(`/compra/${cur.buy.id}/enlace`, 'POST', {}, 'Enlace cambiado.', b); }
  else if ('ok' in v) {
    const note = v.ok ? '' : prompt('¿Por qué no se aprueba? Lo verá quien la propone.', '');
    if (note !== null) act(`/compra/${cur.buy.id}/validar`, 'POST', { ok: !!v.ok, note }, v.ok ? 'Compra aprobada.' : 'Hecho: verá el motivo.', b);
  } else if (v.deliver) act(`/persona/${v.deliver}`, 'POST', { action: 'deliver', on: !!v.on }, v.on ? 'Marcado como entregado.' : 'Marcado como no entregado.', b);
  else if (v.ficha) joinPerson(Number(v.id), v.ficha, b);
  else if (v.with) joinPerson(Number(v.id), '', b, Number(v.with));
  else if (v.act) {
    const p = cur.people.find((x) => x.id === Number(v.id)), keep = p.things || p.paid, like = maybe(p)[0], what = [p.things && things(p.things, 'producto', 'productos'), p.paid && 'un pago'].filter(Boolean).join(' y ');
    const ask = { remove: keep ? `«${p.name}» tiene ${what}. No se borrará: quedará en «Archivadas», fuera de la compra y de los totales, y la podrás recuperar.${like ? `\n\nSi es la misma persona que «${like.name}», cancela y pulsa «Es…» para unirlas.` : ''}\n\n¿Quitarla?` : `¿Quitar a «${p.name}»? No tiene pedidos ni pagos.`,
      purge: `Se borrarán para siempre «${p.name}» y ${what || 'sus datos en esta compra'}. No se puede deshacer. ¿Borrar?`,
      undo: p.joined?.link ? `«${p.name}» dejará de estar enlazado con su ficha en esta compra. ¿Seguir?` : `«${p.joined?.name}» y «${p.name}» volverán a estar por separado, cada una con sus pedidos. Lo pedido después de unirlas se queda en «${p.name}». ¿Deshacer?`,
      release: 'Podrá volver a elegir el nombre desde otro móvil u ordenador. Sus pedidos se conservan. ¿Liberarlo?' }[v.act];
    if (!ask || confirm(ask)) act(`/persona/${v.id}`, 'POST', { action: v.act }, { remove: keep ? 'Archivada, con todo lo que había pedido.' : 'Quitada.', restore: 'Recuperada.', purge: 'Borrada.', undo: p.joined?.link ? 'Enlace quitado.' : 'Unión deshecha.' }[v.act] || 'Hecho.', b);
  } else if (b.id === 'invite') { const people = [...picked].map(([id, name]) => ({ id, name })); picked = new Map(); act(`/compra/${cur.buy.id}/gente`, 'POST', { people }, 'Personas añadidas.', b); }
  else if (b.id === 'byhand') act(`/compra/${cur.buy.id}/gente`, 'POST', { people: [{ name: $('#q').value }] }, 'Persona añadida.', b);
  else if (v.item) { $('#editor').innerHTML = itemForm(cur.items.find((x) => x.id === Number(v.item))); $('#editor').scrollIntoView({ block: 'center' }); }
  else if (v.drop && confirm('¿Quitar este pedido?')) act(`/pedido/${v.drop}`, 'DELETE', null, 'Pedido quitado.', b);
});
/** Lo que ha pasado al avisar por la guía. */
const told = ({ sent, recent, off }) => [sent ? `${sent === 1 ? 'Aviso enviado a una persona' : `Avisos enviados a ${sent} personas`}.` : 'No se ha enviado ningún aviso.', recent && `${recent === 1 ? 'A una ya se la ha' : `A ${recent} ya se les ha`} avisado hace menos de un día.`, off && `${off} sin cuenta en la guía.`].filter(Boolean).join(' ');
view.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-wa]');
  if (!a) return;
  // Solo se apunta que se ha abierto. No se repinta, para no perder un mensaje a medias.
  request(`${base}/persona/${a.dataset.wa}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"action":"wa"}', keepalive: true }).then((r) => { if (r.ok) a.closest('.miss').querySelector('[data-told]').textContent = `WhatsApp abierto el ${date(new Date())}`; }).catch(() => {});
});
view.addEventListener('change', (e) => {
  if (e.target.id !== 'auto') return;
  const box = e.target; box.disabled = true;
  call(`/compra/${cur.buy.id}/auto`, 'POST', { on: box.checked }).then((r) => { box.disabled = false; if (r) { cur.buy.auto = box.checked ? 1 : 0; say(box.checked ? 'Avisará sola a quien falte.' : 'Ya no avisará sola.'); } else box.checked = !box.checked; });
});
view.addEventListener('change', (e) => { const id = e.target.dataset.fichaOf; if (id && e.target.value && !joinPerson(Number(id), e.target.value, e.target)) e.target.value = ''; });
view.addEventListener('input', (e) => {
  if (e.target.dataset.text) { const a = e.target.closest('.miss').querySelector('a[data-wa]'), p = cur.people.find((x) => x.id === Number(e.target.dataset.text)); a.href = waLink(p.tel, e.target.value); return undefined; }
  if (e.target.id === 'auto') return undefined;
  if (e.target.id === 'q') return pickList();
  if (e.target.closest('#pick')) { const c = list.companions.find((x) => x.id === e.target.value); if (e.target.checked) picked.set(c.id, c.name); else picked.delete(c.id); return pickList(); }
  if (e.target.dataset.fichaOf || e.target.dataset.pay || e.target.id === 'tongue' || e.target.closest('#state')) return undefined;
  dirty = true;
  const f = e.target.closest('#buy');
  if (f && e.target.name === 'supplier') $('#other').hidden = e.target.value !== 'new';
  if (!f) return undefined;
  if (e.target.name === 'intro') f.dataset.own = '1';
  // En una compra nueva, la presentación sigue al nombre y al proveedor mientras nadie la toque.
  else if (!f.dataset.id && !f.dataset.own) f.elements.intro.value = buyIntro(f);
  return undefined;
});
view.addEventListener('change', async (e) => {
  if (e.target.id === 'tongue') {
    const open = [...view.querySelectorAll('[data-mail][open]')].map((x) => x.dataset.mail);
    $('#mails').innerHTML = mails(e.target.value);
    for (const k of open) $(`[data-mail=${k}]`).open = true;
    return;
  }
  if (e.target.name === 'url' && e.target.form.id === 'item') { lookUp(e.target.form, async (u) => (await call(`/compra/${cur.buy.id}/producto?url=${encodeURIComponent(u)}`))?.product); return; }
  const id = e.target.dataset.pay;
  if (!id) return;
  const old = cur.people.find((p) => p.id === Number(id)).paid;
  await act(`/persona/${id}`, 'POST', { action: 'pay', method: e.target.value }, 'Pago guardado.', e.target);
  if (e.target.isConnected) e.target.value = old; // no se ha guardado
});
view.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, b = e.submitter, id = f.dataset.id, d = Object.fromEntries(new FormData(f)), to = id ? `/${id}` : '';
  if (f.id === 'state') { act(`/compra/${cur.buy.id}`, 'PUT', { ...cur.buy, status: d.status }, `Estado: ${STATUS[d.status]}.`, b); return; }
  if (f.id === 'buy') {
    d.status = cur?.buy.status; d.resend = b.value === 'resend';
    if (d.supplier === 'new') d.newSupplier = { name: d.newName, web: d.newWeb };
  }
  dirty = false; b.disabled = true;
  const r = f.id === 'supplier' ? await call(`/proveedor${to}`, id ? 'PUT' : 'POST', { ...d, active: f.elements.active.checked })
    : f.id === 'item' ? await call(f.dataset.club ? `/compra/${cur.buy.id}/asociacion` : `/pedido${to}`, id ? 'PUT' : 'POST', { ...d, qty: Number(d.qty), member: Number(d.member) })
      : await call(`/compra${to}`, id ? 'PUT' : 'POST', d);
  b.disabled = false;
  if (!r) { dirty = true; return; }
  say(d.resend || (f.id === 'buy' && !id && !all) ? 'Propuesta enviada. Te avisaremos cuando la revisemos.' : 'Guardado.');
  if (f.id === 'buy' && !id) { keep = true; location.hash = r.id; } else { await open(); $('#msg').scrollIntoView({ block: 'center' }); }
});
let keep = false;
addEventListener('hashchange', () => { if (!keep) say(''); keep = false; open(); scrollTo(0, 0); });
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
export function start(o) { ({ request, base, all = false } = o); return open(); }
