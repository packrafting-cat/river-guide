// Escribir y programar los mensajes destacados de la web.
import { api as request, can, gate } from '/admin/session.js?v=1';
import { KINDS, LANGS, quiet, safeUrl } from '/js/mensajes-modelo.js?v=1';
import { card } from '/js/mensajes.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const NAMES = { ca: 'Catalán', en: 'Inglés', fr: 'Francés', it: 'Italiano' };
const FIELDS = ['title', 'body', 'kind', 'mode', 'starts', 'ends', 'url', 'cta'];
const f = $('#form').elements;
let messages = [], today = '', editing = null, audience = {}, busy = false;

function say(text, err) { const m = $('#msg'); m.textContent = text || ''; m.className = `msg${err ? ' err' : ''}`; m.hidden = !text; }
async function api(path = '', method = 'GET', body) {
  let r;
  try { r = await request(`/api/mensajes${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) }); } catch { throw Error('Sin conexión. No se ha guardado nada: vuelve a intentarlo.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(r.status === 401 ? 'La sesión había terminado y no se ha guardado. Repite el cambio.' : j.error || `Error ${r.status}`);
  return j;
}
const day = (d) => d.split('-').reverse().join('/');
const plus = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
function state(m) {
  if (m.status === 'draft') return ['', 'Borrador: no se ve'];
  if (m.starts > today) return ['soon', `Programado para el ${day(m.starts)}`];
  if (m.ends < today) return ['', `Terminó el ${day(m.ends)}: solo en la campana`];
  return ['live', `${m.mode === 'flotante' ? 'Flotando' : 'Solo en la campana'} hasta el ${day(m.ends)}`];
}
const devices = (n) => (n === 1 ? '1 dispositivo' : `${n || 0} dispositivos`);
/** Se puede enviar por push lo que ya se ve en la web y no se ha enviado del todo. Solo el responsable. */
const pushable = (m) => can('push') && !quiet(m.kind) && !m.push?.done && state(m)[0] === 'live' && (m.push || audience[m.kind] > 0);
/** Va por lotes. Si se corta, el servidor recuerda por dónde iba y el botón pasa a «Seguir». */
async function sendPush(m) {
  if (busy) return;
  busy = true; render();
  try {
    let r;
    do { r = await api(`/${m.id}/push`, 'POST', {}); say(`Enviando «${m.title}»: ${r.sent} de ${devices(audience[m.kind])}. No cierres la página.`); } while (!r.done);
    await load(); say(`«${m.title}» enviado por push a ${devices(r.sent)}.`);
  } catch (e) { await load(); say(e.message, true); } finally { busy = false; render(); }
}
function render() {
  $('#list').innerHTML = messages.map((m) => {
    const [cls, text] = state(m), left = LANGS.filter((l) => !m.tr[l]?.title);
    return `<article class="item ${cls}"><h2>${KINDS[m.kind][0]} ${esc(m.title)}</h2><p>${text}</p>${m.push ? `<p>${m.push.done ? 'Enviado' : 'Envío a medias'} por push a ${devices(m.push.sent)}</p>` : ''}${left.length ? `<p class="hint">Sin traducir: ${left.map((l) => NAMES[l].toLowerCase()).join(', ')}</p>` : ''}
      <div class="acts"><button type="button" data-edit="${m.id}" aria-label="Editar ${esc(m.title)}">Editar</button>${pushable(m) ? `<button type="button" data-push="${m.id}"${busy ? ' disabled' : ''} aria-label="Enviar por push ${esc(m.title)}">${m.push ? 'Seguir el envío por push' : `Enviar por push a ${devices(audience[m.kind])}`}</button>` : ''}${m.status === 'published' ? `<button type="button" data-off="${m.id}" aria-label="Retirar ${esc(m.title)}">Retirar de la web</button>` : ''}</div></article>`;
  }).join('') || '<p class="hint">Todavía no hay mensajes.</p>';
}
function data(status) {
  const tr = {};
  for (const l of LANGS) tr[l] = Object.fromEntries(['title', 'body', 'cta'].map((k) => [k, f[`${l}-${k}`].value]));
  return { ...Object.fromEntries(FIELDS.map((k) => [k, f[k].value])), tr, status };
}
function preview() {
  // El push sale al momento: con fecha futura, para una corrección o si nadie lo ha pedido, no se puede marcar.
  const n = audience[f.kind.value] || 0, why = quiet(f.kind.value) ? 'Las correcciones no se envían por push.' : editing?.push ? 'Este mensaje ya se ha enviado.' : f.starts.value > today ? 'Empieza otro día: envíalo desde la lista cuando ya se vea.' : !n ? 'Nadie ha activado todavía este tipo de notificación.' : '';
  $('#pushbox').hidden = !can('push'); f.push.disabled = !!why; if (why) f.push.checked = false;
  $('#pushbox small').textContent = why || `Les llega ahora mismo a ${devices(n)}, y no se puede deshacer.`;
  f.mode.disabled = quiet(f.kind.value); if (f.mode.disabled) f.mode.value = 'lista';
  const m = data();
  $('#preview').replaceChildren(card({ ...m, title: m.title || 'Título del mensaje', url: safeUrl(m.url) }));
}
function open(m) {
  editing = m || null;
  const v = m || { kind: 'novedad', mode: 'flotante', starts: today, ends: plus(today, 14), tr: {} };
  for (const k of FIELDS) f[k].value = v[k] || '';
  for (const l of LANGS) for (const k of ['title', 'body', 'cta']) f[`${l}-${k}`].value = v.tr[l]?.[k] || '';
  f.push.checked = false;
  $('#ft').textContent = m ? 'Editar mensaje' : 'Mensaje nuevo';
  $('#del').hidden = !m; $('#err').hidden = true; $('#form').hidden = false; $('#new').hidden = true;
  preview(); f.title.focus();
}
function close() { $('#form').hidden = true; $('#new').hidden = false; editing = null; }
async function load() {
  try { ({ messages, today, audience = {} } = await api('/admin')); $('#panel').hidden = false; render(); } catch (e) { say(e.message, true); }
}
const fail = (e) => { $('#err').textContent = e.message; $('#err').hidden = false; $('#err').scrollIntoView({ block: 'nearest' }); };

f.kind.innerHTML = Object.entries(KINDS).map(([k, [i, n]]) => `<option value="${k}">${i} ${n}</option>`).join('');
$('#tr').innerHTML = LANGS.map((l) => `<fieldset lang="${l}"><legend lang="es">${NAMES[l]}</legend><label lang="es">Título<input lang="${l}" name="${l}-title" maxlength="80"></label><label lang="es">Texto<textarea lang="${l}" name="${l}-body" rows="3" maxlength="400"></textarea></label><label lang="es">Texto del botón<input lang="${l}" name="${l}-cta" maxlength="40"></label></fieldset>`).join('');
$('#form').addEventListener('input', preview);
$('#preview').addEventListener('click', (e) => e.preventDefault()); // la vista previa no lleva a ningún sitio
$('#form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const b = ev.submitter, status = b?.value || 'draft'; if (b) b.disabled = true;
  try {
    const push = status === 'published' && f.push.checked;
    const { message } = await api(editing ? `/${editing.id}` : '', editing ? 'PUT' : 'POST', data(status));
    close(); await load();
    if (push) { await sendPush(message); return; }
    say(status === 'published' ? 'Mensaje publicado. Puede tardar cinco minutos en verse.' : 'Borrador guardado.');
  } catch (e) { fail(e); } finally { if (b) b.disabled = false; }
});
$('#del').addEventListener('click', async () => {
  if (!confirm(`¿Borrar «${editing.title}»? No se puede deshacer.`)) return;
  try { await api(`/${editing.id}`, 'DELETE'); close(); await load(); say('Mensaje borrado.'); } catch (e) { fail(e); }
});
$('#list').addEventListener('click', async (ev) => {
  const e = ev.target.closest('[data-edit]'), o = ev.target.closest('[data-off]'), p = ev.target.closest('[data-push]');
  if (p) { const m = messages.find((x) => x.id === Number(p.dataset.push)); if (confirm(`¿Enviar «${m.title}» por push a ${devices(audience[m.kind])}? Sale al momento y no se puede deshacer.`)) sendPush(m); }
  if (e) open(messages.find((m) => m.id === Number(e.dataset.edit)));
  if (o) {
    const m = messages.find((x) => x.id === Number(o.dataset.off)); o.disabled = true;
    try { await api(`/${m.id}`, 'PUT', { ...m, status: 'draft' }); await load(); say('Mensaje retirado. Queda guardado como borrador.'); } catch (x) { say(x.message, true); o.disabled = false; }
  }
});
$('#new').addEventListener('click', () => open());
$('#cancel').addEventListener('click', close);
gate('mensajes', load);
