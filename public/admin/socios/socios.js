// Invitar a los socios. Antes de enviar se ve en pantalla el email de cada uno: la vista previa no envía nada.
import { gate, sensitive } from '/admin/session.js?v=1';
import { call } from '/js/passkey.js?v=1';
import { readMembers } from './leer.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (t) => new Date(t * 1000).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const say = (t) => { $('#msg').textContent = t; };
const LANGS = { es: 'Castellano', ca: 'Catalán', en: 'Inglés', fr: 'Francés', it: 'Italiano' };
const STATE = { new: 'Sin invitar', sent: 'Invitados', expired: 'Caducadas', accepted: 'Con cuenta' };
const RESULT = { exists: 'ya estaba en la lista', repeated: 'email repetido', email: 'email mal escrito', name: 'nombre no válido' };
let people = [], show = '', picked = new Set(), read = { people: [], skipped: [] }, queue = [], at = 0, busy = false;

async function load() {
  people = (await call('socios')).people;
  picked = new Set([...picked].filter((id) => people.some((p) => p.id === id && p.state !== 'accepted')));
  paint();
}
const refresh = () => load().catch((e) => say(e.message));

function paint() {
  const n = (s) => people.filter((p) => p.state === s).length;
  $('#sum').textContent = people.length ? `En la lista: ${people.length}. Con cuenta: ${n('accepted')}. Pendientes de aceptar: ${n('sent')}. Caducadas: ${n('expired')}. Sin invitar: ${n('new')}.` : 'Todavía no hay nadie en la lista. Añade a los socios desde la hoja de altas.';
  if (show && !n(show)) show = '';
  $('#filters').innerHTML = people.length ? [['', 'Todos', people.length], ...Object.entries(STATE).map(([k, t]) => [k, t, n(k)])].filter((x) => x[2]).map(([k, t, c]) => `<button type="button" data-f="${k}" aria-pressed="${k === show}">${t} (${c})</button>`).join('') + (people.some((p) => p.state === 'new') ? '<button type="button" data-all>Marcar los que están sin invitar</button>' : '') : '';
  $('#list').innerHTML = people.filter((p) => !show || p.state === show).map((p) => {
    const text = { new: 'Sin invitar', sent: `Invitado el ${day(p.sent)}. Puede aceptar hasta el ${day(p.expires || 0)}`, expired: `La invitación caducó el ${day(p.expires || 0)}`, accepted: `Con cuenta desde el ${day(p.accepted || 0)}` }[p.state];
    return `<article class="item ${p.state === 'accepted' ? 'live' : p.state === 'sent' ? 'sent' : ''}" data-id="${esc(p.id)}">
      ${p.state === 'accepted' ? `<b>${esc(p.name)}</b>` : `<label class="tick"><input type="checkbox" data-pick${picked.has(p.id) ? ' checked' : ''}> <b>${esc(p.name)}</b></label>`}
      <p class="meta">${p.number ? `Socio ${p.number}` : 'Sin número de socio'}${p.email ? ` · ${esc(p.email)}` : ''}</p><p class="meta">${text}</p>
      <div class="acts">${p.state === 'accepted' ? '' : `<button type="button" data-see>Ver el email</button>`}<button type="button" data-paid aria-pressed="${p.paid}" class="${p.paid ? 'ok' : ''}">${p.paid ? '✓ Cuota pagada' : 'Cuota sin pagar'}</button>
      ${p.state === 'accepted' ? '' : `<select data-lang aria-label="Idioma del email de ${esc(p.name)}" style="width:auto">${Object.entries(LANGS).map(([k, t]) => `<option value="${k}"${k === p.lang ? ' selected' : ''}>${t}</option>`).join('')}</select><button type="button" data-mail>Cambiar email</button>`}
      <button type="button" data-del>Quitar</button></div></article>`;
  }).join('');
  bar();
}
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
  if ('all' in b.dataset) people.forEach((p) => { if (p.state === 'new') picked.add(p.id); }); else show = b.dataset.f;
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
  if ('paid' in b.dataset) change(b, () => sensitive(`socios/${p.id}`, 'PUT', { paid: !p.paid }), 'Guardado.');
  if ('mail' in b.dataset) {
    const email = prompt(`Email de ${p.name}${p.state === 'sent' ? '. La invitación que ya se le envió dejará de valer' : ''}`);
    if (email) change(b, () => sensitive(`socios/${p.id}`, 'PUT', { email }), 'Email cambiado.');
  }
  if ('del' in b.dataset && confirm(p.state === 'accepted' ? `¿Quitar a ${p.name} de esta lista? Su cuenta sigue funcionando.` : `¿Quitar a ${p.name} de la lista? Si tiene una invitación, dejará de valer.`)) change(b, () => sensitive(`socios/${p.id}`, 'DELETE'), `${p.name} ya no está en la lista.`);
};

// ---------------------------------------------------------------- añadir
async function add(list) {
  const res = [];
  for (let i = 0; i < list.length; i += 20) res.push(...(await sensitive('socios', 'POST', { people: list.slice(i, i + 20) })).results);
  const n = (k) => res.filter((x) => x.result === k).length, bad = res.filter((x) => RESULT[x.result]);
  return `${n('added') + n('account')} añadidos.${n('account') ? ` ${n('account')} ya tenían cuenta y no hace falta invitarlos.` : ''}${bad.length ? ` Sin añadir: ${bad.map((x) => `${x.name} (${RESULT[x.result]})`).join(', ')}.` : ''}`;
}
$('#rows').oninput = () => {
  read = readMembers($('#rows').value);
  const skip = read.skipped.length ? `<p>Se quedan fuera ${read.skipped.length}:</p><ul>${read.skipped.map((x) => `<li>${esc(x.name)}: ${esc(x.why)}</li>`).join('')}</ul>` : '';
  $('#read').innerHTML = read.people.length ? `<p><b>${read.people.length} para añadir.</b> Desmarca a quien no quieras.</p>${read.people.map((p, i) => `<label class="tick"><input type="checkbox" checked data-r="${i}"> <span>${esc(p.name)}<br><small>${esc(p.email)} · ${p.number ? `socio ${p.number}` : 'sin número'} · ${p.paid ? 'pagado' : 'sin pagar'}</small></span></label>`).join('')}${skip}<div class="acts"><button type="button" class="ok" data-add>Añadir a la lista</button></div><p class="meta">Añadir no envía ningún email.</p>` : $('#rows').value.trim() ? `<p>No hay nadie que se pueda añadir. Copia las filas enteras de la hoja.</p>${skip}` : '';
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
$('#send').onclick = async () => {
  const again = queue.filter((p) => p.state === 'sent').length;
  if (!confirm(`Se ${queue.length === 1 ? 'enviará 1 email' : `enviarán ${queue.length} emails`}.${again ? ` ${again === 1 ? 'Uno ya tenía' : `${again} ya tenían`} una invitación, que dejará de valer.` : ''} ¿Enviar?`)) return;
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
