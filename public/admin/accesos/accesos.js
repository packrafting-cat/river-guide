// Mis dispositivos y, para la persona responsable, quién entra en /admin/ y con qué papel.
import { can, forgetOldKey, gate, me, oldKey, ROLE, sensitive } from '/admin/session.js?v=1';
import { call } from '/js/passkey.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (t) => new Date(t * 1000).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const when = (t) => new Date(t * 1000).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
let people = [], max = 2;

function say(text, err) { const m = $('#msg'); m.textContent = text; m.className = `msg${err ? ' err' : ''}`; m.hidden = !text; }
/** Hace un cambio con el botón bloqueado, avisa del resultado y vuelve a leer la página. */
async function act(btn, fn, done) {
  if (btn) btn.disabled = true;
  say('');
  try { const r = await fn(); if (done) say(done); await load(); return r; } catch (e) { say(e.message, true); return null; } finally { if (btn) btn.disabled = false; }
}

const devRow = (d, extra, actions) => `<div class="dev"><span>${esc(d.label)}${extra}<small>Alta el ${day(d.created)}${d.used ? ` · usado el ${day(d.used)}` : ''}${d.synced ? ' · sincronizada con tu cuenta' : ''}</small></span>${actions}</div>`;

function showLink({ url, expires }, name) {
  $('#linkT').textContent = name ? `Enlace para ${name}` : 'Enlace para tu otro dispositivo';
  $('#linkP').textContent = `${name ? 'Envíaselo solo a esa persona: quien lo abra primero se queda con el acceso.' : 'Ábrelo en tu otro dispositivo.'} Vale una sola vez, hasta el ${when(expires)}.`;
  $('#linkU').value = url;
  $('#share').hidden = !navigator.share;
  $('#copy').textContent = 'Copiar enlace';
  $('#link').showModal();
}
$('#share').onclick = () => navigator.share({ title: 'Acceso a The River Guide', text: 'Tu enlace para entrar en la administración de The River Guide. Vale una sola vez:', url: $('#linkU').value }).catch(() => {});
$('#copy').onclick = async () => { try { await navigator.clipboard.writeText($('#linkU').value); $('#copy').textContent = 'Copiado'; } catch { $('#linkU').select(); } };
$('#close').onclick = () => $('#link').close();

async function load() {
  $('#app').hidden = false;
  const [mine, team] = await Promise.all([me.user.id ? call('devices') : null, can('accesos') ? call('users') : null]);
  people = team?.users || [];
  $('#old').hidden = !(me.user.id && oldKey());
  $('#first').hidden = !!me.user.id || people.some((u) => u.role === 'owner' && u.devices.length);
  $('#mine').hidden = !mine; $('#team').hidden = !team || !$('#first').hidden;
  if (mine) {
    max = mine.max;
    const n = mine.devices.length;
    $('#mineInfo').textContent = n < max ? 'Añade un segundo dispositivo: si pierdes este, podrás seguir entrando.' : 'Tienes los dos dispositivos. Si pierdes uno, quítalo desde el otro.';
    $('#devs').innerHTML = mine.devices.map((d) => devRow(d, d.current ? ' <b>(este)</b>' : '', n > 1 ? `<button type="button" class="no" data-mydev="${esc(d.id)}">Quitar</button>` : '')).join('')
      + (n < max ? '<div class="acts"><button type="button" class="go" data-more>Añadir otro dispositivo</button></div>' : '');
  }
  $('#people').innerHTML = people.map((u) => {
    const out = u.status === 'revoked', n = u.devices.length;
    const state = out ? `Acceso retirado el ${day(u.revoked)}` : u.invite ? `Invitación pendiente hasta el ${when(u.invite)}` : !n ? 'Sin dispositivos: necesita un enlace nuevo' : n < max && !u.me ? 'Le falta el segundo dispositivo' : '';
    return `<article class="box${out ? ' out' : ''}" data-u="${esc(u.id)}"><h3>${esc(u.name)}${u.me ? ' (tú)' : ''}</h3>${state ? `<p class="muted">${state}</p>` : ''}
      ${out ? '' : `<label>Papel<select data-role>${Object.entries(ROLE).map(([k, l]) => `<option value="${k}"${k === u.role ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`}
      ${u.me ? '' : u.devices.map((d) => devRow(d, '', `<button type="button" class="no" data-dev="${esc(d.id)}">Quitar</button>`)).join('')}
      <div class="acts">${!u.me && n < max ? `<button type="button" data-inv>${out ? 'Volver a invitar' : 'Crear enlace nuevo'}</button>` : ''}${u.me ? '' : out || u.status === 'invited' ? '<button type="button" class="no" data-del>Borrar</button>' : '<button type="button" class="no" data-off>Retirar acceso</button>'}</div></article>`;
  }).join('');
}

$('#devs').onclick = async (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-more')) { const r = await act(b, () => sensitive('devices/invite', 'POST')); if (r) showLink(r); return; }
  if (!confirm('¿Quitar este dispositivo? Ya no podrá entrar. Borra también la passkey en los ajustes de ese dispositivo.')) return;
  const r = await act(null, async () => { const x = await sensitive(`devices/${b.dataset.mydev}`, 'DELETE'); if (x.out) location.href = '/admin/'; return x; }, 'Dispositivo quitado.');
  return r;
};
$('#people').onchange = (ev) => {
  const u = people.find((x) => x.id === ev.target.closest('[data-u]')?.dataset.u), role = ev.target.value;
  if (!u || !ev.target.matches('[data-role]')) return;
  act(ev.target, () => sensitive(`users/${u.id}`, 'PUT', { role }), `${u.name}: ${ROLE[role]}.`).then((r) => {
    if (!r) ev.target.value = u.role;
    else if (u.me) location.reload();
  });
};
$('#people').onclick = async (ev) => {
  const b = ev.target.closest('button'), u = people.find((x) => x.id === ev.target.closest('[data-u]')?.dataset.u);
  if (!b || !u) return;
  if (b.hasAttribute('data-inv')) { const r = await act(b, () => sensitive(`users/${u.id}/invite`, 'POST')); if (r) showLink(r, u.name); return; }
  if (b.hasAttribute('data-off')) { if (confirm(`¿Retirar el acceso a ${u.name}? Se cierra su sesión ahora mismo.`)) act(b, () => sensitive(`users/${u.id}/revoke`, 'POST'), `${u.name} ya no puede entrar.`); return; }
  if (b.hasAttribute('data-del')) { if (confirm(`¿Borrar a ${u.name} de la lista?`)) act(b, () => sensitive(`users/${u.id}`, 'DELETE'), `${u.name} ya no está en la lista.`); return; }
  if (confirm(`¿Quitar este dispositivo de ${u.name}?`)) act(b, () => sensitive(`users/${u.id}/devices/${b.dataset.dev}`, 'DELETE'), 'Dispositivo quitado.');
};
$('#add').onsubmit = async (ev) => {
  ev.preventDefault();
  const f = ev.target.elements;
  const r = await act(ev.submitter, () => sensitive('users', 'POST', { name: f.name.value, role: f.role.value }));
  if (r) { ev.target.reset(); showLink(r, r.name); }
};
$('#firstForm').onsubmit = async (ev) => {
  ev.preventDefault();
  try { location.href = (await sensitive('users', 'POST', { name: ev.target.elements.name.value, role: 'owner' })).url; } catch (e) { say(e.message, true); }
};
$('#oldCopy').onclick = async () => { try { await navigator.clipboard.writeText(oldKey()); say('Clave copiada. Pégala en tu gestor de contraseñas antes de borrarla.'); } catch { say('Este navegador no deja copiarla.', true); } };
$('#oldDel').onclick = () => { if (confirm('¿Ya tienes la clave en tu gestor de contraseñas? Si no, no la podrás recuperar de aquí.')) { forgetOldKey(); $('#old').hidden = true; say('Clave borrada de este navegador.'); } };

gate(null, load);
