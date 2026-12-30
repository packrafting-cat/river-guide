// Mis dispositivos y, para la persona responsable, quién entra en /admin/ y con qué papel.
import { can, forgetOldKey, gate, me, oldKey, ROLE, sensitive } from '/admin/session.js?v=1';
import { call } from '/js/passkey.js?v=2';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (t) => new Date(t * 1000).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const when = (t) => new Date(t * 1000).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
let people = [], accounts = [], max = 2;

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
  const [mine, team, pub, claude] = await Promise.all([me.user.id ? call('devices') : null, can('accesos') ? call('users') : null, can('accesos') ? call('cuentas') : null, can('accesos') ? call('../conector') : null]);
  people = team?.users || [];
  $('#old').hidden = !(me.user.id && oldKey());
  $('#first').hidden = !!me.user.id || people.some((u) => u.role === 'owner' && u.devices.length);
  $('#mine').hidden = !mine; $('#team').hidden = !team || !$('#first').hidden;
  accounts = pub?.accounts || []; $('#public').hidden = !pub; paintAccounts();
  $('#claude').hidden = !claude; if (claude) paintClaude(claude);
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
  focusAccount();
}
/** Desde /admin/socios/ se llega con #cuenta=<id>: se busca su cuenta y se lleva la vista hasta ella, una vez. */
function focusAccount() {
  const id = new URLSearchParams(location.hash.slice(1)).get('cuenta');
  if (!id) return;
  history.replaceState(null, '', location.pathname);
  const a = accounts.find((x) => x.id === id), u = people.find((x) => x.id === id);
  if (a) { $('#pubQ').value = a.name; paintAccounts(); }
  const box = a ? $('#public') : u ? document.querySelector(`[data-u="${CSS.escape(id)}"]`) : null;
  if (box) box.scrollIntoView({ block: 'start' }); else say('Esa cuenta ya no está.', true);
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

// ---------- Conector de Claude ----------
const DID = { POST: 'Enviar', PUT: 'Cambiar', PATCH: 'Cambiar', DELETE: 'Borrar' };
function paintClaude({ connections, log }) {
  $('#links').innerHTML = connections.map((c) => `<div class="dev"><span>Conectado por ${esc(c.name)}<small>Desde el ${day(c.created)}${c.used ? ` · usado el ${day(c.used)}` : ''}</small></span><button type="button" class="no" data-cut="${esc(c.id)}">Desconectar</button></div>`).join('') || '<p class="muted">Claude no está conectado.</p>';
  $('#log').innerHTML = log.map((x) => `<div class="dev"><span>${DID[x.method] || esc(x.method)} ${esc(x.path.replace(/^\/api\//, ''))}${x.status >= 400 ? ' <b>(no se hizo)</b>' : ''}<small>${when(x.at)}</small></span></div>`).join('');
  $('#did').hidden = !log.length; $('#how').open = !connections.length;
  $('#mcp').value = `${location.origin}/mcp`;
}
$('#mcpCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#mcp').value); $('#mcpCopy').textContent = 'Copiada'; } catch { $('#mcp').select(); } };
$('#links').onclick = (ev) => {
  const b = ev.target.closest('[data-cut]');
  if (b && confirm('¿Desconectar Claude de la guía? Deja de poder entrar ahora mismo.')) act(b, () => sensitive(`../conector/${b.dataset.cut}`, 'DELETE'), 'Claude ya no puede entrar.');
};

// ---------- Cuentas públicas ----------
const plain = (v) => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const many = (n) => (n ? `${n} ${n === 1 ? 'aportación' : 'aportaciones'}` : 'sin aportaciones');
function paintAccounts() {
  const q = plain($('#pubQ').value), list = accounts.filter((a) => plain(a.name).includes(q));
  $('#pubList').innerHTML = list.map((a) => `<div class="dev"><span>${esc(a.name)}<small>Alta el ${day(a.created)} · ${many(a.n)}</small></span><button type="button" class="no" data-wipe="${esc(a.id)}" aria-label="Borrar la cuenta de ${esc(a.name)}">Borrar…</button></div>`).join('')
    || `<p class="muted">${accounts.length ? 'Ninguna cuenta con ese nombre.' : 'Todavía no hay cuentas.'}</p>`;
}
$('#pubQ').oninput = paintAccounts;
const STATE = { open: 'pendiente', pending: 'pendiente', ok: 'publicada', done: 'aplicada', rejected: 'descartada', gone: 'ya no está', superseded: 'sustituida', approved: 'aprobada', imported: 'en la hoja' };
const group = (g) => (g.items.length ? `<li><details><summary>${esc(g.label)}: <b>${g.n}</b></summary><ul>${g.items.map((x) => `<li>${esc(x.title)}${x.text ? ` · ${esc(x.text)}` : ''} <small>${esc([STATE[x.status] || '', String(x.created || '').slice(0, 10).split('-').reverse().join('/')].filter(Boolean).join(' · '))}</small></li>`).join('')}${g.n > g.items.length ? `<li>y ${g.n - g.items.length} más</li>` : ''}</ul></details></li>` : `<li>${esc(g.label)}: <b>${g.n}</b></li>`);
let wiping = null;
$('#pubList').onclick = async (ev) => {
  const b = ev.target.closest('[data-wipe]');
  if (!b) return;
  b.disabled = true; say('');
  try {
    const { user, groups, kept } = await call(`cuentas/${b.dataset.wipe}`);
    wiping = user;
    $('#wipeT').textContent = `Borrar la cuenta de ${user.name}`;
    $('#wipeB').innerHTML = `<p>Se borran su nombre, su email, sus dispositivos, sus gotas y ${groups.length ? 'esto:' : 'su actividad. No tiene aportaciones.'}</p>${groups.length ? `<ul>${groups.map(group).join('')}</ul>` : ''}
      ${kept.length ? `<p><b>Se queda en la guía, sin unir a su cuenta:</b></p><ul>${kept.map(group).join('')}</ul>` : ''}
      <p class="muted">No incluye lo que enviara sin haber entrado en su cuenta, ni los cambios ya aplicados en fichas de compañeros.</p><p><b>No se puede deshacer.</b></p>`;
    $('#wipeL').textContent = `Escribe «${user.name}» para confirmar`;
    $('#wipeF').reset(); $('#wipeF .msg').hidden = true; $('#wipeF .off').disabled = true;
    $('#wipe').showModal();
  } catch (e) { say(e.message, true); } finally { b.disabled = false; }
};
$('#wipeF').oninput = (ev) => { $('#wipeF .off').disabled = ev.target.value.trim() !== wiping?.name; };
$('#wipeF [data-x]').onclick = () => $('#wipe').close();
$('#wipeF').onsubmit = async (ev) => {
  ev.preventDefault();
  const b = $('#wipeF .off'), m = $('#wipeF .msg'), u = wiping;
  if (b.disabled || $('#wipeF').elements.name.value.trim() !== u.name) return;
  b.disabled = true; m.hidden = true;
  try {
    await sensitive(`cuentas/${u.id}/borrar`, 'POST', { name: u.name });
    $('#wipe').close(); await load(); say(`La cuenta de ${u.name} se ha borrado.`);
  } catch (e) { m.textContent = e.message; m.hidden = false; b.disabled = false; }
};

gate(null, load);
