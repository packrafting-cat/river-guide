// Escribir y programar los mensajes destacados de la web.
import { api as request, can, gate } from '/admin/session.js?v=1';
import { KINDS, LANGS, LIMITS, begun, bodyError, plain, quiet, safeUrl } from '/js/mensajes-modelo.js?v=4';
import { card, entry, strip } from '/js/mensajes.js?v=5';
import { cropper } from './recorte.js?v=2';
import { NETS } from './redes-modelo.js?v=1';
import { openNets } from './redes.js?v=3';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const NAMES = { ca: 'Catalán', en: 'Inglés', fr: 'Francés', it: 'Italiano', pl: 'Polaco' };
const FIELDS = ['title', 'body', 'kind', 'mode', 'starts', 'hour', 'ends', 'url', 'cta', 'alt'];
const f = $('#form').elements;
let messages = [], today = '', now = '', editing = null, audience = {}, busy = false;

function say(text, err) { const m = $('#msg'); m.textContent = text || ''; m.className = `msg${err ? ' err' : ''}`; m.hidden = !text; }
async function api(path = '', method = 'GET', body) {
  let r;
  try { r = await request(`/api/mensajes${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) }); } catch { throw Error('Sin conexión. No se ha guardado nada: vuelve a intentarlo.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(r.status === 401 ? 'La sesión había terminado y no se ha guardado. Repite el cambio.' : j.error || `Error ${r.status}`);
  return j;
}
async function upload(blob, original, net) {
  let r;
  try { r = await request(`/api/mensajes/imagen${original ? '?original=1' : net ? '?red=1' : ''}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob }); } catch { throw Error('Sin conexión. No se ha podido subir la imagen: vuelve a intentarlo.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(r.status === 401 ? 'La sesión había terminado y no se ha guardado. Repite el cambio.' : j.error || 'No se ha podido subir la imagen.');
  return j.id;
}
const day = (d) => d.split('-').reverse().join('/');
const plus = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const when = (m) => `${day(m.starts)}${m.hour ? ` a las ${m.hour}` : ''}`;
function state(m) {
  if (m.status === 'draft') return ['', 'Borrador: no se ve'];
  if (!begun(m, now)) return ['soon', `🕒 Programado para el ${when(m)}${m.autopush ? `, también por push (hoy lo recibirían ${devices(audience[m.kind])})` : ', sin push'}`];
  if (m.ends < today) return ['', `Terminó el ${day(m.ends)}: solo en la campana`];
  return ['live', `${m.mode === 'flotante' ? 'Flotando' : 'Solo en la campana'} hasta el ${day(m.ends)}`];
}
/** Se puede reactivar lo que está flotando. */
const floating = (m) => m.mode === 'flotante' && state(m)[0] === 'live';
const devices = (n) => (n === 1 ? '1 dispositivo' : `${n || 0} dispositivos`);
/** Se puede enviar por push lo que ya se ve en la web y no se ha enviado del todo. Solo el responsable. */
const pushable = (m) => can('push') && !quiet(m.kind) && !m.push?.done && state(m)[0] === 'live' && (m.push || audience[m.kind] > 0);
/** Va por lotes. Si se corta, el servidor recuerda por dónde iba y el botón pasa a «Seguir». */
async function sendPush(m) {
  if (busy) return;
  busy = true; render();
  try {
    let r;
    let last = -1;
    do {
      r = await api(`/${m.id}/push`, 'POST', {});
      if (r.sent === last && !r.done) await new Promise((ok) => setTimeout(ok, 700)); // otro lote saliendo a la vez
      last = r.sent;
      say(`Enviando «${m.title}»: ${r.sent} de ${devices(audience[m.kind])}. `);
    } while (!r.done);
    await load(); say(`«${m.title}» enviado por push a ${devices(r.sent)}.`);
  } catch (e) {
    await load();
    const p = messages.find((x) => x.id === m.id)?.push;
    if (p?.done) say(`«${m.title}» enviado por push a ${devices(p.sent)}.`); else say(e.message, true);
  } finally { busy = false; render(); }
}
function render() {
  $('#list').innerHTML = messages.map((m) => {
    const [cls, text] = state(m), left = LANGS.filter((l) => !m.tr[l]?.title);
    const nets = Object.keys(NETS).filter((k) => m.redes[k]).map((k) => `${NETS[k].name} (${day(m.redes[k])})`);
    const listas = Object.keys(NETS).filter((k) => m.listas[k] && !m.redes[k]).map((k) => NETS[k].name);
    const more = [m.rev && `Reactivado ${m.rev === 1 ? '1 vez' : `${m.rev} veces`}`, m.push && `${m.push.done ? 'Enviado' : 'Envío a medias'} por push a ${devices(m.push.sent)}`, listas.length && `Listo para: ${listas.join(', ')}`, nets.length && `En redes: ${nets.join(', ')}`, left.length && `Sin traducir: ${left.map((l) => NAMES[l].toLowerCase()).join(', ')}`].filter(Boolean);
    const b = (what, cls, label, text2) => `<button type="button" class="${cls}" data-${what}="${m.id}"${what === 'push' && busy ? ' disabled' : ''} aria-label="${label} ${esc(m.title)}">${text2}</button>`;
    return `<article class="item ${cls}"><h2>${KINDS[m.kind][0]} ${esc(m.title)}</h2><p class="meta"><b>${text}</b></p>${more.length ? `<p class="meta">${more.join(' · ')}</p>` : ''}
      <div class="acts">${b('edit', '', 'Editar', 'Editar')}${b('nets', '', 'Preparar para redes', 'Preparar para redes')}${pushable(m) ? b('push', 'soft', 'Enviar por push', m.push ? 'Seguir el envío por push' : `Enviar por push a ${devices(audience[m.kind])}`) : ''}${floating(m) ? b('again', 'soft', 'Volver a mostrar', 'Volver a mostrar a todos') : ''}${m.status === 'published' ? b('off', 'soft', cls === 'soon' ? 'Cancelar la programación de' : 'Retirar', cls === 'soon' ? 'Cancelar la programación' : 'Retirar de la web') : ''}</div></article>`;
  }).join('') || '<p class="hint">Todavía no hay mensajes.</p>';
}
function data(status) {
  const tr = {};
  for (const l of LANGS) tr[l] = Object.fromEntries(['title', 'body', 'cta'].map((k) => [k, f[`${l}-${k}`].value]));
  return { ...Object.fromEntries(FIELDS.map((k) => [k, f[k].value])), tr, status, push: can('push') && !f.push.disabled && f.push.checked };
}
function preview() {
  const m = data(), n = audience[m.kind] || 0, later = !begun(m, now), name = KINDS[m.kind][1];
  $('#go').textContent = later ? 'Programar' : 'Publicar';
  $('#when').textContent = `Hora de España. ${later ? `Saldrá el ${when(m)}${m.hour ? '' : ', a medianoche'}.` : 'Sin hora o con una ya pasada, sale al publicarlo.'}`;
  const why = !can('push') ? 'Solo lo puede enviar por push el responsable.' : quiet(m.kind) ? 'Las correcciones no se envían por push.' : editing?.push ? (editing.push.done ? 'Este mensaje ya se ha enviado por push.' : 'Este mensaje ya está saliendo por push.') : !n && !later ? `Nadie ha activado todavía las notificaciones de «${name}».` : '';
  f.push.disabled = !!why; if (why) f.push.checked = false;
  $('#pushbox small').textContent = why || `Llega solo a quien ha activado las notificaciones y ha marcado «${name}»: ahora, ${devices(n)}. ${later ? 'Sale a la hora programada, con unos minutos de margen, y puedes cancelarlo antes.' : 'Sale al publicarlo y no se puede deshacer.'} Sin marcar, el mensaje solo se ve en la web.`;
  const wrong = bodyError(m.body); $('#count').textContent = wrong || `${plain(m.body).length} de ${LIMITS.text} caracteres, sin contar las direcciones.`; $('#count').classList.toggle('bad', !!wrong);
  f.mode.disabled = quiet(f.kind.value); if (f.mode.disabled) f.mode.value = 'lista';
  const pic = crop.preview(), shown = { ...m, title: m.title || 'Título del mensaje', url: safeUrl(m.url), date: m.starts || today, img: pic && { ...pic, alt: m.alt } };
  const li = entry(shown, false); li.firstChild.open = true;
  $('#preview').replaceChildren(quiet(m.kind) || f.mode.value === 'lista' ? Object.assign(document.createElement('p'), { textContent: 'Este mensaje no flota: solo sale en la campana.' }) : '', ...(quiet(m.kind) || f.mode.value === 'lista' ? [] : [strip(shown), card(shown)].filter(Boolean)));
  $('#inbell').replaceChildren(li);
}
function open(m) {
  editing = m || null;
  const v = m || { kind: 'novedad', mode: 'flotante', starts: today, ends: plus(today, 14), tr: {} };
  for (const k of FIELDS) f[k].value = v[k] || '';
  for (const l of LANGS) for (const k of ['title', 'body', 'cta']) f[`${l}-${k}`].value = v.tr[l]?.[k] || '';
  f.push.checked = !!m?.autopush; f.file.value = '';
  $('#ft').textContent = m ? 'Editar mensaje' : 'Mensaje nuevo';
  $('#del').hidden = !m; $('#err').hidden = true; $('#form').hidden = false; $('#new').hidden = true;
  preview(); f.title.focus();
  $('#imgerr').hidden = true;
  crop.open(m).then(preview, () => imgError('No se ha podido cargar la imagen de este mensaje. Si no eliges otra, se queda como estaba.'));
}
function close() { $('#form').hidden = true; $('#new').hidden = false; editing = null; }
async function load() {
  try { ({ messages, today, now = today, audience = {} } = await api('/admin')); $('#panel').hidden = false; render(); } catch (e) { say(e.message, true); }
}
const fail = (e) => { $('#err').textContent = e.message; $('#err').hidden = false; $('#err').scrollIntoView({ block: 'nearest' }); };

f.kind.innerHTML = Object.entries(KINDS).map(([k, [i, n]]) => `<option value="${k}">${i} ${n}</option>`).join('');
$('#tr').innerHTML = LANGS.map((l) => `<fieldset lang="${l}"><legend lang="es">${NAMES[l]}</legend><label lang="es">Título<input lang="${l}" name="${l}-title" maxlength="80"></label><label lang="es">Texto<textarea lang="${l}" name="${l}-body" rows="3" maxlength="${LIMITS.body}"></textarea></label><label lang="es">Texto del botón<input lang="${l}" name="${l}-cta" maxlength="40"></label></fieldset>`).join('');
const imgError = (t) => { $('#imgerr').textContent = t || ''; $('#imgerr').hidden = !t; };
const crop = cropper($('#image'), () => preview());
f.file.addEventListener('change', async () => {
  const file = f.file.files[0]; f.file.value = '';
  if (!file) return;
  imgError(); try { await crop.pick(file); } catch (e) { imgError(e.message); }
});
$('#imgoff').addEventListener('click', () => { crop.clear(); imgError(); f.file.focus(); });
$('#form').addEventListener('input', (e) => { if (!/^crop|^file$/.test(e.target.name)) preview(); });
$('#preview').addEventListener('click', (e) => e.preventDefault()); $('#inbell').addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); }); // la vista previa no lleva a ningún sitio
$('#form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const b = ev.submitter, status = b?.value || 'draft'; if (b) b.disabled = true;
  try {
    const body = { ...data(status), ...await crop.save(upload) };
    const { message } = await api(editing ? `/${editing.id}` : '', editing ? 'PUT' : 'POST', body);
    close(); await load();
    const soon = !begun(message, now);
    if (status === 'published' && body.push && !soon) { await sendPush(message); return; }
    say(status === 'published' && soon ? `Mensaje programado para el ${when(message)}${message.autopush ? ', también por push' : ''}.` : status === 'published' ? 'Mensaje publicado. Puede tardar cinco minutos en verse.' : 'Borrador guardado.');
  } catch (e) { fail(e); } finally { if (b) b.disabled = false; }
});
$('#del').addEventListener('click', async () => {
  if (!confirm(`¿Borrar «${editing.title}»? No se puede deshacer.`)) return;
  try { await api(`/${editing.id}`, 'DELETE'); close(); await load(); say('Mensaje borrado.'); } catch (e) { fail(e); }
});
$('#list').addEventListener('click', async (ev) => {
  const e = ev.target.closest('[data-edit]'), o = ev.target.closest('[data-off]'), p = ev.target.closest('[data-push]'), g = ev.target.closest('[data-again]'), r = ev.target.closest('[data-nets]');
  if (r) {
    const m = messages.find((x) => x.id === Number(r.dataset.nets));
    const post = async (path, body) => { const { message } = await api(`/${m.id}/${path}`, 'POST', body); messages = messages.map((x) => (x.id === message.id ? message : x)); render(); return message; };
    openNets(m, { day, save: (net, done) => post('redes', { net, done }), keep: async (net, data, blob) => post('lista', { ...data, net, img: await upload(blob, false, true) }) });
  }
  if (p) { const m = messages.find((x) => x.id === Number(p.dataset.push)); if (confirm(`¿Enviar «${m.title}» por push a ${devices(audience[m.kind])}? Sale al momento y no se puede deshacer.`)) sendPush(m); }
  if (g) {
    const m = messages.find((x) => x.id === Number(g.dataset.again));
    if (!confirm(`¿Volver a mostrar «${m.title}» a todo el mundo, también a quien ya lo cerró? No se envía por push.`)) return;
    g.disabled = true;
    try { await api(`/${m.id}/reactivar`, 'POST', {}); await load(); say(`«${m.title}» volverá a flotar. Puede tardar cinco minutos en verse.`); } catch (x) { say(x.message, true); g.disabled = false; }
  }
  if (e) open(messages.find((m) => m.id === Number(e.dataset.edit)));
  if (o) {
    const m = messages.find((x) => x.id === Number(o.dataset.off)); o.disabled = true;
    try { await api(`/${m.id}`, 'PUT', { ...m, status: 'draft' }); await load(); say(begun(m, now) ? 'Mensaje retirado. Queda guardado como borrador.' : 'Programación cancelada: no saldrá ni se enviará. Queda guardado como borrador.'); } catch (x) { say(x.message, true); o.disabled = false; }
  }
});
$('#new').addEventListener('click', () => open());
$('#cancel').addEventListener('click', close);
gate('mensajes', load);
