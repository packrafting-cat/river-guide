// Invitar a los socios. Antes de enviar se ve en pantalla el email de cada uno: la vista previa no envía nada.
import { gate, sensitive } from '/admin/session.js?v=1';
import { call } from '/js/passkey.js?v=2';
import { readMembers } from './leer.js?v=2';
import { phone, showPhone, waLink } from '/js/telefono.js?v=1';
import { initials, photoOf } from '/js/cabecera-modelo.js';
import { groupOf, readAccounts, unlinked } from './cuentas.js?v=3';
import { nameWords } from '/js/nombres-ficha.js?v=2';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (t) => new Date(t * 1000).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const say = (t) => { $('#msg').textContent = t; };
const LANGS = { es: 'Castellano', ca: 'Catalán', en: 'Inglés', fr: 'Francés', it: 'Italiano', pl: 'Polaco' };
const STATE = { new: 'Sin invitar', sent: 'Invitados sin aceptar', expired: 'Caducadas', joined: 'Han aceptado', had: 'Ya tenían cuenta', link: 'Sin ficha enlazada', help: 'Piden ayuda', noacc: 'Sin cuenta @packrafting.cat', nowel: 'Sin bienvenida' };
const EXTRA = { link: unlinked, help: (p) => !!p.help, noacc: (p) => !p.google, nowel: (p) => !!p.google && !p.welcomed };
const inGroup = (p, k) => (EXTRA[k] ? EXTRA[k](p) : groupOf(p) === k);
const RESULT = { exists: 'ya estaba en la lista', repeated: 'email repetido', email: 'email mal escrito', name: 'nombre no válido' };
let people = [], show = '', picked = new Set(), read = { people: [], skipped: [] }, queue = [], at = 0, busy = false, roster = [], photos = {}, asked = false, fichas = [], others = [], plan = null;

async function load() {
  ({ people, fichas = [], others = [], plan = null } = await call('socios'));
  picked = new Set([...picked].filter((id) => people.some((p) => p.id === id && p.state !== 'accepted')));
  paint();
  if (!asked && people.some((p) => p.account)) { // fotos y fichas públicas: si fallan, quedan las iniciales
    asked = true;
    const get = (u, no) => fetch(u).then((r) => (r.ok ? r.json() : no)).catch(() => no);
    [roster, photos] = await Promise.all([get('/data/companeros.json', []), get('/api/companions/public-photos', {})]);
    paint();
  }
}
/** Cuenta de quien ya la tiene: foto o iniciales, enlaces y lo que se sabe de ella. */
function account(p) {
  const a = p.account;
  if (!a) return { face: '', html: '', link: '' };
  const c = p.ficha?.id ? p.ficha : null, url = c && photoOf(c.id, roster, photos);
  const facts = [a.name !== p.name && `En la guía: ${a.name}`, a.team && 'Equipo', a.n ? `${a.n} ${a.n === 1 ? 'aportación' : 'aportaciones'}` : 'Sin aportaciones', a.email ? 'Con email de recuperación' : 'Sin email de recuperación', p.paid && !a.member && 'Sin la marca de socio'].filter(Boolean);
  return {
    face: url ? `<img class="face" src="${esc(url)}" alt="" width="44" height="44" loading="lazy" referrerpolicy="no-referrer">` : `<span class="face" aria-hidden="true">${esc(initials(a.name))}</span>`,
    html: `<p class="meta">${esc(facts.join(' · '))}</p>${fichaLine(p, a.id, p.name)}`,
    link: `<a class="btn" href="/admin/accesos/#cuenta=${encodeURIComponent(a.id)}" aria-label="Ver la cuenta de ${esc(p.name)}">Cuenta</a>`,
  };
}
/** Con qué ficha está enlazada una cuenta, o las que pueden ser la suya. */
function fichaLine(p, uid, name) {
  const f = p.ficha, pick = (t) => `<button type="button" data-choose="${esc(uid)}" data-name="${esc(name)}">${t}</button>`;
  if (f?.off) return `<div class="ficha"><span>Sin ficha de compañero</span>${pick('Elegir ficha')}</div>`;
  if (f && !f.gone) return `<div class="ficha is-on"><span>✓ Ficha: ${f.public ? `<a href="/companeros/${encodeURIComponent(f.id)}/">${esc(f.name)}</a>` : `<b>${esc(f.name)}</b> <small>sin publicar</small>`}</span>${pick('Cambiar')}</div>`;
  return `<div class="ficha is-off"><span>${f ? 'Su ficha ya no existe' : 'Sin ficha enlazada'}${p.maybe.length ? '. ¿Es esta?' : ''}</span>${p.maybe.map((x) => `<button type="button" class="ok" data-link="${esc(uid)}" data-ficha="${esc(x.id)}">Es ${esc(x.name)}</button>`).join('')}${pick(p.maybe.length ? 'Otra' : 'Elegir ficha')}</div>`;
}
/** Su cuenta de Google de la asociación, si pide ayuda y si ya se le ha dado la bienvenida. */
function googleLine(p) {
  if (!p.google) return '<div class="ficha"><span>Sin cuenta @packrafting.cat</span><button type="button" data-goo>Apuntar cuenta</button></div>';
  return `${p.help ? `<div class="help"><span><b>No puede entrar en su cuenta.</b> Lo pidió el ${day(p.help)}</span><button type="button" data-solved>Resuelto</button></div>` : ''}<div class="ficha"><span><b>${esc(p.google)}</b> <small>${p.welcomed ? `Bienvenida enviada el ${day(p.welcomed)}` : 'Sin bienvenida'}</small></span><button type="button" data-welcome>${p.welcomed ? 'Reenviar' : 'Bienvenida'}</button><button type="button" data-goo>Cambiar</button></div>`;
}
const refresh = () => load().catch((e) => say(e.message));

function paint() {
  const n = (s) => people.filter((p) => groupOf(p) === s).length;
  $('#sum').textContent = people.length ? `En la lista: ${people.length}. Con cuenta: ${n('joined') + n('had')}. Pendientes de aceptar: ${n('sent')}. Caducadas: ${n('expired')}. Sin invitar: ${n('new')}. Con ficha enlazada: ${people.filter((p) => p.ficha?.id && !p.ficha.gone).length}.` : 'Todavía no hay nadie en la lista. Añade a los socios desde la hoja de altas.';
  const size = (k) => people.filter((p) => inGroup(p, k)).length;
  if (show && !size(show)) show = '';
  $('#filters').innerHTML = people.length ? [['', 'Todos', people.length], ...Object.entries(STATE).map(([k, t]) => [k, t, size(k)])].filter((x) => x[2]).map(([k, t, c]) => `<button type="button" data-f="${k}" aria-pressed="${k === show}">${t} (${c})</button>`).join('') + (people.some((p) => p.state === 'new') ? '<button type="button" data-all="new">Marcar los que están sin invitar</button>' : '') + (show === 'sent' ? `<button type="button" data-all="sent">Marcar a los ${size('sent')}</button>` : '') : '';
  $('#list').innerHTML = people.filter((p) => !show || inGroup(p, show)).sort((a, b) => (show === 'joined' ? b.accepted - a.accepted : 0)).map((p) => {
    const acc = account(p);
    const text = { new: 'Sin invitar', sent: `Invitado el ${day(p.sent)}. Puede aceptar hasta el ${day(p.expires || 0)}`, expired: `La invitación caducó el ${day(p.expires || 0)}`, accepted: groupOf(p) === 'joined' ? `Aceptó la invitación el ${day(p.accepted || 0)}` : `Ya tenía cuenta${p.account ? ` desde el ${day(p.account.created)}` : ''}` }[p.state];
    return `<article class="item ${p.state === 'accepted' ? 'live' : p.state === 'sent' ? 'sent' : ''}" data-id="${esc(p.id)}">
      ${p.state === 'accepted' ? `<div class="who">${acc.face}<b>${esc(p.name)}</b></div>` : `<label class="tick"><input type="checkbox" data-pick${picked.has(p.id) ? ' checked' : ''}> <b>${esc(p.name)}</b></label>`}
      <p class="meta">${p.number ? `Socio ${p.number}` : 'Sin número de socio'}${p.email ? ` · ${esc(p.email)}` : ''}${p.phone ? ` · <a href="tel:+${esc(p.phone)}">${esc(showPhone(p.phone))}</a>` : ''}</p><p class="meta">${text}${p.state !== 'accepted' && p.maybe.length === 1 ? `. Tiene ficha: ${esc(p.maybe[0].name)}` : ''}</p>${acc.html}${googleLine(p)}
      <div class="acts">${p.state === 'accepted' ? '' : `<button type="button" data-see>Ver el email</button><button type="button" data-wa>Copiar para WhatsApp</button>`}<button type="button" data-paid aria-pressed="${p.paid}" class="${p.paid ? 'ok' : ''}">${p.paid ? '✓ Cuota pagada' : 'Cuota sin pagar'}</button>
      ${p.state === 'accepted' ? '' : `<select data-lang aria-label="Idioma del email de ${esc(p.name)}" style="width:auto">${Object.entries(LANGS).map(([k, t]) => `<option value="${k}"${k === p.lang ? ' selected' : ''}>${t}</option>`).join('')}</select><button type="button" data-mail>Cambiar email</button>`}
      <button type="button" data-tel>${p.phone ? 'Cambiar teléfono' : 'Añadir teléfono'}</button>${acc.link}<button type="button" data-del>Quitar</button></div></article>`;
  }).join('');
  paintPlan();
  $('#others').hidden = !others.length;
  $('#others summary').textContent = `Cuentas que no están en la lista (${others.length})`;
  $('#othersList').innerHTML = others.map((u) => `<div class="other"><b>${esc(u.name)}</b>${fichaLine(u, u.id, u.name)}</div>`).join('');
  bar();
}
const PLAN = { wait: 'En espera', going: 'Sin confirmar', sent: 'Enviado', had: 'Ya tenía cuenta', failed: 'Sin enviar', late: 'No se envió a tiempo' };
const clock = (t) => new Date(t * 1000).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const planned = () => !!plan?.people.some((x) => x.state === 'wait');
/** El envío programado: cuándo sale y a quién, o cómo ha ido. */
function paintPlan() {
  $('#plan').hidden = !plan;
  if (!plan) return;
  const n = (s) => plan.people.filter((x) => x.state === s).length, wait = n('wait'), all = plan.people.length, started = wait < all;
  $('#planT').textContent = !started ? `Envío programado: ${clock(plan.at)}` : planned() ? `Enviando invitaciones: ${all - wait} de ${all}` : `Envío del ${clock(plan.at)}, terminado`;
  $('#planN').textContent = !started ? `${all} ${all === 1 ? 'persona' : 'personas'}. Quien acepte antes no lo recibirá. Salen de dos en dos, cada 3 minutos.` : Object.entries(PLAN).filter(([k]) => n(k)).map(([k, t]) => `${t}: ${n(k)}`).join(' · ');
  $('#planL').innerHTML = plan.people.map((x) => `<li>${esc(people.find((p) => p.id === x.id)?.name || 'Ya no está en la lista')}: ${PLAN[x.state].toLowerCase()}${x.note ? `. ${esc(x.note)}` : ''}</li>`).join('');
  $('#planX').textContent = wait ? (started ? 'Parar los que faltan' : 'Cancelar el envío') : 'Quitar este aviso';
}
$('#planX').onclick = (e) => {
  const wait = plan.people.some((x) => x.state === 'wait');
  change(e.target, () => sensitive('socios/programado', wait ? 'DELETE' : 'PUT'), wait ? 'Envío cancelado.' : '');
};
/** Las próximas 12:00, en la hora de este dispositivo. */
function noon() {
  const d = new Date(); if (d.getHours() >= 12) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T12:00`;
}
$('#later').onsubmit = async (e) => {
  e.preventDefault();
  const at = Math.floor(new Date($('#when').value).getTime() / 1000), b = $('#laterGo');
  if (!at) { $('#mMsg').textContent = 'Elige el día y la hora.'; return; }
  b.disabled = true; $('#mMsg').textContent = '';
  try {
    const r = await sensitive('socios/programado', 'POST', { ids: queue.map((p) => p.id), at });
    picked.clear(); $('#mail').close(); await refresh(); say(`Programado para ${r.n} ${r.n === 1 ? 'persona' : 'personas'}: ${clock(r.at)}.`); $('#plan').scrollIntoView({ block: 'center' });
  } catch (x) { $('#mMsg').textContent = x.message; } finally { b.disabled = false; }
};
function bar() {
  $('#bar').hidden = !picked.size;
  $('#go').textContent = `Ver ${picked.size === 1 ? 'el email' : `los ${picked.size} emails`} antes de enviar`;
}
const change = async (b, fn, ok) => {
  b.disabled = true; say('');
  try { await fn(); await load(); say(ok); } catch (e) { say(e.message); await refresh(); } finally { b.disabled = false; }
};

$('#filters').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('all' in b.dataset) people.forEach((p) => { if (p.state === b.dataset.all) picked.add(p.id); }); else show = b.dataset.f;
  paint();
};
$('#list').onchange = (e) => {
  const id = e.target.closest('[data-id]').dataset.id;
  if ('pick' in e.target.dataset) { if (e.target.checked) picked.add(id); else picked.delete(id); bar(); }
  if ('lang' in e.target.dataset) change(e.target, () => sensitive(`socios/${id}`, 'PUT', { lang: e.target.value }), 'Idioma guardado.');
};
$('#list').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const p = people.find((x) => x.id === b.closest('[data-id]').dataset.id);
  if ('see' in b.dataset) open([p]);
  if ('wa' in b.dataset) whatsapp(b, p);
  if ('welcome' in b.dataset) welcome(b, p);
  if ('solved' in b.dataset) change(b, () => sensitive(`socios/${p.id}/help`, 'DELETE'), 'Resuelto.');
  if ('goo' in b.dataset) {
    const v = prompt(`Cuenta de ${p.name} en @packrafting.cat. Tiene que existir ya en Google.${p.google ? ' Déjala vacía para quitarla de aquí.' : ''}`, p.google);
    if (v !== null && v.trim() !== p.google) change(b, () => sensitive('socios/google', 'PUT', { accounts: [{ id: p.id, google: v.trim() }] }), v.trim() ? 'Cuenta apuntada.' : 'Cuenta quitada.');
  }
  if ('paid' in b.dataset) change(b, () => sensitive(`socios/${p.id}`, 'PUT', { paid: !p.paid }), 'Guardado.');
  if ('mail' in b.dataset) {
    const email = prompt(`Email de ${p.name}${p.state === 'sent' ? '. La invitación que ya se le envió dejará de valer' : ''}`);
    if (email) change(b, () => sensitive(`socios/${p.id}`, 'PUT', { email }), 'Email cambiado.');
  }
  if ('tel' in b.dataset) {
    const v = prompt(`Teléfono de ${p.name}, para escribirle por WhatsApp. Déjalo vacío para borrarlo.`, showPhone(p.phone));
    if (v !== null) change(b, () => sensitive(`socios/${p.id}`, 'PUT', { phone: v.trim() }), v.trim() ? 'Teléfono guardado.' : 'Teléfono borrado.');
  }
  if ('del' in b.dataset && confirm(p.state === 'accepted' ? `¿Quitar a ${p.name} de esta lista? Su cuenta sigue funcionando.` : `¿Quitar a ${p.name} de la lista? Si tiene una invitación, dejará de valer.`)) change(b, () => sensitive(`socios/${p.id}`, 'DELETE'), `${p.name} ya no está en la lista.`);
};

// ---------------------------------------------------------------- cuentas de @packrafting.cat
let greet = null;
/** Pide la passkey al abrir, para que después WhatsApp o el correo se abran sin esperas. */
async function welcome(b, p) {
  b.disabled = true; say('');
  try {
    const x = await sensitive(`socios/${p.id}/welcome`, 'POST', {});
    greet = p; $('#gT').textContent = `Bienvenida a ${p.name}`; $('#gText').value = x.text; $('#gMsg').textContent = '';
    $('#gWa').href = waLink(p.phone, x.text); $('#gWaTo').textContent = p.phone ? `Se abre su chat: ${showPhone(p.phone)}.` : 'No tenemos su teléfono: elige su chat en WhatsApp.';
    $('#gMail').hidden = !x.mail; $('#gMail').textContent = `Enviar a ${p.email}`; $('#gMail').disabled = false;
    $('#gOwn').hidden = x.mail; $('#gOwn').href = `mailto:?subject=${encodeURIComponent(x.subject)}&body=${encodeURIComponent(x.text)}`;
    $('#goo').showModal();
  } catch (e) { say(e.message); } finally { b.disabled = false; }
}
const sent = (via) => sensitive(`socios/${greet.id}/welcome`, 'POST', { via });
const noted = (text) => { $('#gMsg').textContent = `${text} Queda apuntada como enviada.`; };
for (const [s, text] of [['#gWa', 'WhatsApp abierto.'], ['#gOwn', 'Correo abierto: pon su dirección.']]) $(s).onclick = () => { sent('wa').then(() => noted(text)).catch((e) => { $('#gMsg').textContent = e.message; }); };
$('#gCopy').onclick = async () => {
  try { await navigator.clipboard.writeText($('#gText').value); } catch { $('#gText').select(); $('#gMsg').textContent = 'No se ha podido copiar solo. El texto está seleccionado: cópialo a mano.'; return; }
  sent('copy').then(() => noted('Copiado.')).catch((e) => { $('#gMsg').textContent = e.message; });
};
$('#gMail').onclick = async (e) => {
  e.target.disabled = true;
  try { await sent('mail'); noted('Email enviado.'); } catch (x) { $('#gMsg').textContent = x.message; e.target.disabled = false; }
};
$('#gClose').onclick = () => $('#goo').close();
$('#goo').onclose = refresh;
let bulk = { list: [] };
$('#accs').oninput = () => {
  bulk = readAccounts($('#accs').value, people);
  const { list, same, bad } = bulk;
  $('#accRead').innerHTML = `${list.length ? `<p><b>${list.length} para guardar${same ? `, ${same} ya ${same === 1 ? 'estaba' : 'estaban'}` : ''}.</b></p><ul>${list.map((x) => `<li>${esc(x.name)}: ${esc(x.google)}${x.was ? ` (antes, ${esc(x.was)})` : ''}</li>`).join('')}</ul>` : same ? `<p>${same === 1 ? 'Ya estaba guardada' : `Las ${same} ya estaban guardadas`}.</p>` : ''}${bad.length ? `<p>No se guardan:</p><ul>${bad.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${list.length ? '<button type="button" class="ok" data-save>Guardar cuentas</button>' : ''}`;
};
$('#accRead').onclick = (e) => {
  const b = e.target.closest('[data-save]'), n = bulk.list.length;
  if (b) change(b, async () => { await sensitive('socios/google', 'PUT', { accounts: bulk.list.map(({ id, google }) => ({ id, google })) }); $('#accs').value = ''; $('#accRead').innerHTML = ''; $('#accBox').open = false; }, `${n} ${n === 1 ? 'cuenta guardada' : 'cuentas guardadas'}.`);
};

// ---------------------------------------------------------------- ficha de compañero de cada cuenta
let forUid = '';
const link = (b, uid, companion) => change(b, () => sensitive(`socios/enlace/${uid}`, 'PUT', { companion }), companion ? 'Ficha enlazada.' : 'Queda sin ficha.');
document.querySelector('main').addEventListener('click', (e) => {
  const b = e.target.closest('[data-link], [data-choose]');
  if (!b) return;
  if (b.dataset.link) { link(b, b.dataset.link, b.dataset.ficha); return; }
  forUid = b.dataset.choose; $('#fT').textContent = `Ficha de ${b.dataset.name}`; $('#fQ').value = ''; paintFichas();
  $('#fichas').showModal();
});
function paintFichas() {
  const w = nameWords($('#fQ').value), list = fichas.filter((c) => w.every((x) => nameWords(c.name).join(' ').includes(x)));
  $('#fList').innerHTML = list.map((c) => `<button type="button" data-pickf="${esc(c.id)}"${'of' in c ? ' disabled' : ''}><b>${esc(c.name)}</b><small>${'of' in c ? `De la cuenta ${esc(c.of)}` : c.public ? '' : 'Sin publicar'}</small></button>`).join('') || '<p class="empty">No hay ninguna ficha con ese nombre.</p>';
}
$('#fQ').oninput = paintFichas;
$('#fList').onclick = (e) => { const b = e.target.closest('[data-pickf]'); if (b) { $('#fichas').close(); link(b, forUid, b.dataset.pickf); } };
$('#fNone').onclick = (e) => { $('#fichas').close(); link(e.target, forUid, null); };
$('#fClose').onclick = () => $('#fichas').close();

// ---------------------------------------------------------------- añadir
let sheetPeople = [];
async function loadSheetReview() {
  const b = $('#sheetLoad'), target = $('#sheetPending');
  b.disabled = true; target.textContent = 'Consultando…'; sheetPeople = [];
  try {
    const r = await call('socios/hoja');
    sheetPeople = r.people || [];
    const updated = r.updated ? new Date(r.updated).toLocaleString('es-ES') : null;
    if (!updated) { target.textContent = 'Todavía no hay una sincronización de altas configurada.'; return; }
    if (r.stale) { target.textContent = 'La sincronización de altas está desactualizada. Última: ' + updated; return; }
    target.innerHTML = '<p class="meta">Última sincronización: ' + esc(updated) + '</p>' +
      (sheetPeople.length ? sheetPeople.map((p, i) => '<label class="tick"><input type="checkbox" data-sheet-row="' + i + '"><span>' + esc(p.name) + '<br><small>' + esc(p.email) + ' · ' + (p.number ? 'socio ' + esc(p.number) : 'sin número') + ' · ' + (p.paid ? 'cuota marcada como pagada en la hoja' : 'cuota pendiente de comprobar') + '</small></span></label>').join('') + '<div class="acts"><button type="button" class="ok" id="sheetAdd">Añadir seleccionados</button></div>' : '<p>No hay altas nuevas pendientes.</p>');
  } catch { target.textContent = 'No se han podido consultar las altas.'; }
  finally { b.disabled = false; }
}
$('#sheetLoad').onclick = loadSheetReview;
$('#sheetPending').onclick = (e) => {
  const b = e.target.closest('#sheetAdd');
  if (!b) return;
  const list = [...$('#sheetPending').querySelectorAll('[data-sheet-row]:checked')].map(x => sheetPeople[Number(x.dataset.sheetRow)]).filter(Boolean);
  if (!list.length) { say('Marca al menos a una persona.'); return; }
  let text = '';
  change(b, async () => { text = await add(list); await loadSheetReview(); }, '').then(() => { if (text) say(text); });
};
async function add(list) {
  const res = [];
  for (let i = 0; i < list.length; i += 20) res.push(...(await sensitive('socios', 'POST', { people: list.slice(i, i + 20) })).results);
  const n = (k) => res.filter((x) => x.result === k).length, bad = res.filter((x) => RESULT[x.result]);
  return `${n('added') + n('account')} añadidos.${n('phone') ? ` Teléfono guardado a ${n('phone')} que ya ${n('phone') === 1 ? 'estaba' : 'estaban'} en la lista.` : ''}${n('account') ? ` ${n('account')} ya tenían cuenta y no hace falta invitarlos.` : ''}${bad.length ? ` Sin añadir: ${bad.map((x) => `${x.name} (${RESULT[x.result]})`).join(', ')}.` : ''}`;
}
$('#rows').oninput = () => {
  read = readMembers($('#rows').value);
  const skip = read.skipped.length ? `<p>Se quedan fuera ${read.skipped.length}:</p><ul>${read.skipped.map((x) => `<li>${esc(x.name)}: ${esc(x.why)}</li>`).join('')}</ul>` : '';
  $('#read').innerHTML = read.people.length ? `<p><b>${read.people.length} para añadir.</b> Desmarca a quien no quieras.</p>${read.people.map((p, i) => `<label class="tick"><input type="checkbox" checked data-r="${i}"> <span>${esc(p.name)}<br><small>${esc(p.email)} · ${p.number ? `socio ${p.number}` : 'sin número'} · ${p.paid ? 'pagado' : 'sin pagar'} · ${phone(p.phone) ? esc(showPhone(phone(p.phone))) : 'sin teléfono'}</small></span></label>`).join('')}${skip}<div class="acts"><button type="button" class="ok" data-add>Añadir a la lista</button></div><p class="meta">Añadir no envía ningún email.</p>` : $('#rows').value.trim() ? `<p>No hay nadie que se pueda añadir. Copia las filas enteras de la hoja.</p>${skip}` : '';
};
$('#read').onclick = (e) => {
  const b = e.target.closest('[data-add]');
  if (!b) return;
  const list = [...document.querySelectorAll('[data-r]')].filter((x) => x.checked).map((x) => read.people[Number(x.dataset.r)]);
  if (!list.length) { say('Marca al menos a una persona.'); return; }
  let text = '';
  change(b, async () => { text = await add(list); $('#rows').value = ''; $('#read').innerHTML = ''; $('#paste').open = false; }, '').then(() => { if (text) say(text); });
};
$('#one form').onsubmit = (e) => {
  e.preventDefault();
  const f = e.target, x = f.elements; let text = '';
  change(f.querySelector('button'), async () => { text = await add([{ name: x.name.value, email: x.email.value, number: Number(x.number.value) || null, paid: x.paid.checked }]); if (text.startsWith('1')) f.reset(); }, '').then(() => { if (text) say(text); });
};

// ---------------------------------------------------------------- vista previa y envío
async function open(list) {
  if (!list.length) return;
  queue = list; at = 0; $('#mMsg').textContent = ''; $('#send').hidden = false;
  $('#mNav').hidden = list.length < 2;
  $('#send').textContent = list.length === 1 ? `Enviar a ${list[0].name}` : `Enviar a los ${list.length}`;
  $('#later').hidden = false; $('#when').value = noon();
  $('#mail').showModal();
  await preview();
}
async function preview() {
  const p = queue[at];
  $('#mailT').textContent = queue.length > 1 ? `${p.name} (${at + 1} de ${queue.length})` : p.name;
  $('#prev').disabled = busy || !at; $('#next').disabled = busy || at === queue.length - 1;
  for (const s of ['#mTo', '#mSub']) $(s).textContent = '…';
  $('#mBody').srcdoc = '';
  try {
    const x = await call(`socios/${p.id}/preview`);
    if (queue[at] !== p) return;
    $('#mTo').textContent = x.to; $('#mSub').textContent = x.subject; $('#mBody').srcdoc = x.html;
  } catch (e) { $('#mMsg').textContent = e.message; }
}
$('#prev').onclick = () => { at--; preview(); };
$('#next').onclick = () => { at++; preview(); };
$('#go').onclick = () => open(people.filter((p) => picked.has(p.id)));
$('#close').onclick = () => $('#mail').close();
$('#mail').oncancel = (e) => { if (busy) e.preventDefault(); };
$('#mail').onclose = refresh;
// ---------------------------------------------------------------- mensaje para WhatsApp
/** Prepara su enlace y enseña el mensaje. Se copia con otro botón: tras pedir la passkey, el navegador ya no deja copiar solo. */
async function whatsapp(b, p) {
  if (p.shared && !confirm(`Ya hay un mensaje de WhatsApp para ${p.name}. Si preparas otro, el enlace del anterior dejará de valer. ¿Seguir?`)) return;
  b.disabled = true; say('');
  try {
    const r = await sensitive(`socios/${p.id}/link`, 'POST');
    if (r.account) { await load(); say(`${p.name} ya tenía cuenta: no hace falta invitarle.`); return; }
    $('#waT').textContent = `WhatsApp para ${p.name}`; $('#waText').value = r.text; $('#waMsg').textContent = '';
    $('#wa').showModal();
  } catch (e) { say(e.message); } finally { b.disabled = false; }
}
$('#waCopy').onclick = async () => {
  try { await navigator.clipboard.writeText($('#waText').value); $('#waMsg').textContent = 'Copiado. Pégalo en su chat de WhatsApp.'; } catch { $('#waText').select(); $('#waMsg').textContent = 'No se ha podido copiar solo. El texto está seleccionado: cópialo a mano.'; }
};
$('#waClose').onclick = () => $('#wa').close();
$('#wa').onclose = () => { $('#waText').value = ''; refresh(); };
$('#send').onclick = async () => {
  const again = queue.filter((p) => p.state === 'sent').length;
  if (!confirm(`Se ${queue.length === 1 ? 'enviará 1 email' : `enviarán ${queue.length} emails`}.${again ? ` ${again === 1 ? 'Uno ya tenía' : `${again} ya tenían`} una invitación. Si fue por email, ese enlace dejará de valer; el de WhatsApp sigue sirviendo.` : ''} ¿Enviar?`)) return;
  $('#later').hidden = true;
  busy = true; for (const s of ['#send', '#close', '#prev', '#next']) $(s).disabled = true;
  let ok = 0, had = 0, stop = ''; const bad = [];
  for (const p of queue) {
    $('#mMsg').textContent = `Enviando ${ok + had + bad.length + 1} de ${queue.length}…`;
    try { const r = await sensitive(`socios/${p.id}/send`, 'POST'); if (r.account) had++; else ok++; picked.delete(p.id); } catch (e) {
      bad.push(`${p.name}: ${e.message}`);
      if (e.code === 'full' || [0, 401, 403].includes(e.status) || e.name === 'NotAllowedError') { stop = ' Se ha parado aquí: los demás siguen marcados.'; break; }
    }
  }
  busy = false; for (const s of ['#send', '#close']) $(s).disabled = false;
  $('#send').hidden = true; $('#mNav').hidden = true;
  $('#mMsg').textContent = `${ok} ${ok === 1 ? 'enviado' : 'enviados'}.${had ? ` ${had} ya ${had === 1 ? 'tenía' : 'tenían'} cuenta: no hacía falta el email.` : ''}${bad.length ? ` No se ha podido con ${bad.join(' ')}` : ''}${stop}`;
};
gate('accesos', load);
