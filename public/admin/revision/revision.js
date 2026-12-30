// Bandeja de revisión: todo lo pendiente en una lista, por importancia. Usa las mismas API que /admin/comunidad/ y /admin/propuestas/.
import { reviewQueue, pendingSplit, LEVELS, REASONS, TARGET_DAYS } from '/js/review-checks.js?v=5';
import { shown } from '/js/origen-campos.js?v=2';
import { HAZARD } from '/js/hazards.js?v=1';
import { LABELS } from '/js/ficha-editable.js?v=16';
import { STATE, bindCorrections, correctionActs } from '/admin/correccion.js?v=1';
import { check } from '/js/humano.js?v=1';
import { api as request, gate } from '/admin/session.js?v=1';
import { mountTeamPush } from '/admin/avisos-equipo.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const api = (path, body) => request(`/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
const https = (v) => { try { const u = new URL(v); return u.protocol === 'https:' && !u.username ? u.href : ''; } catch { return ''; } };
const day = (d) => (d || '').slice(0, 10).split('-').reverse().join('/');

const TYPE = { descent: 'Descenso', correction: 'Corrección', comment: 'Comentario', note: 'Comentario sin estrellas', proposal: 'Propuesta', outing: 'Salida acompañada', hazard: 'Aviso de peligro, ya visible como «sin confirmar»' };
const typeOf = (it) => (it.type === 'proposal' ? (it.x.kind === 'edit' ? 'Mejora de la ficha' : 'Ruta nueva') : hidden(it) ? 'Aviso de peligro, sin publicar todavía' : TYPE[it.type]);
/** Un peligro enviado sin cuenta no se ve en la ficha hasta que se publica desde aquí. */
const hidden = (it) => it.type === 'hazard' && it.x.status === 'rev';
const BULK = ['hazard', 'descent', 'correction', 'comment', 'note', 'proposal'];
const LIGHT = { stars: 'Valoraciones', vote: 'Votos para el artículo', paddle: 'Paladas en el Remanso' };
/** Lo que habla de un peligro no se marca de golpe: se mira uno a uno. */
const quick = (it) => it.x.anon && it.level > 0 && BULK.includes(it.type);
const marked = new Set(), keyOf = (it) => `${it.type}:${it.id}`;
const AUTO = { hazard: 'Aviso de peligro', descent: 'Descenso', correction: 'Corrección aceptada, falta aplicarla en la hoja', comment: 'Comentario', note: 'Comentario sin estrellas', cover: 'Foto de portada', companion: 'Ficha de compañero' };
const DONE = { descent: 'ok', comment: 'ok', note: 'ok', outing: 'ok', hazard: 'ok' };
let names = new Map(), items = [], accepted = [], fixed = null;

function summary(it) {
  const { x } = it;
  if (it.type === 'comment') return `${'★'.repeat(x.stars)}${'☆'.repeat(5 - x.stars)} · ${esc(x.name || 'Anónimo')}\n${esc(x.text)}`;
  if (it.type === 'note') return `${esc(x.name || 'Anónimo')}\n${esc(x.text)}`;
  if (it.type === 'hazard') return `<b>${esc(HAZARD[x.kind] || HAZARD.other)}</b> · visto el ${esc(day(x.day))}\nDónde: ${esc(x.place)}${x.text ? `\n${esc(x.text)}` : ''}`;
  if (it.type === 'outing') return `<b>${esc(x.leader || 'Cuenta borrada')}</b> dice que acompañó a gente el ${esc(day(x.day))}.\nLo confirman (${x.people.length}): ${esc(x.people.join(', ') || 'nadie todavía')}`;
  if (it.type === 'correction') return esc(x.text);
  if (it.type === 'proposal') {
    const f = Object.entries(x.fields || {}).filter(([k, v]) => v && typeof v !== 'object' && k !== 'privateNotes');
    return x.kind === 'edit' ? f.map(([k, v]) => `<b>${esc(LABELS[k] || k)}:</b> ${x.orig?.[k] ? `<s>${esc(String(shown(k, x.orig[k])).slice(0, 200))}</s> → ` : ''}${esc(String(shown(k, v)).slice(0, 400))}`).join('\n') : esc(String(x.fields?.description || '').slice(0, 400));
  }
  const e = x.extra || {}, unit = (f) => (f.on === 'h' ? 'm' : 'm³/s');
  const feel = { low: 'poca agua', ok: 'en su punto', high: 'mucha agua' }[e.feel];
  return [
    `<b>${esc(day(x.day.length === 10 ? x.day : '') || x.day || 'Sin fecha')}</b>${e.time ? ` · ${esc(e.time)}` : ''}`,
    e.estuve ? `<b>Yo también estuve</b>, ${{ cuenta: 'con su cuenta', lista: 'elegido en la lista, sin cuenta', nombre: 'sin cuenta ni ficha' }[e.estuve.how] || ''}. <a href="/remanso/?salida=${encodeURIComponent(e.estuve.post)}" target="_blank" rel="noopener">Ver la salida ↗</a>` : '',
    x.companions?.length ? `${e.estuve ? 'Se suma' : 'Con'} ${esc(x.companions.join(', '))}` : '',
    e.flow ? `Caudal: ${esc(String(e.flow.v).replace('.', ','))} ${unit(e.flow)}${e.flow.check && !e.flow.check.ok ? ` (ese día el medidor marcó entre ${esc(e.flow.check.min)} y ${esc(e.flow.check.max)})` : ''}` : '',
    feel ? `Sensación: ${feel}` : '',
    e.portage ? `Porteos: ${e.portage === 'no' ? 'no hubo' : esc(e.portages || 'sí')}` : '',
    e.hazards ? `Obstáculos: ${esc(e.hazards)}` : '',
    e.minutes ? `Duración: ${Math.floor(e.minutes / 60)} h ${e.minutes % 60} min` : '',
    e.craft?.length ? `Embarcación: ${esc(e.craft.join(', '))}` : '',
    e.notes ? `Notas: ${esc(e.notes)}` : '',
    ...(x.albums || []).map((u) => https(u)).filter(Boolean).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u)}</a>`),
  ].filter(Boolean).join('\n');
}

function card(it, i) {
  const s = names.get(it.sid), { x } = it;
  const title = s ? `${s.r} · ${s.s}` : it.sid || [x.fields?.river, x.fields?.section].filter(Boolean).join(' · ') || 'Sin nombre';
  const when = it.days === 0 ? 'hoy' : it.days === 1 ? 'hace 1 día' : `hace ${it.days} días`;
  return `<article class="item l${it.level}${marked.has(keyOf(it)) ? ' sel' : ''}" data-i="${i}">
    ${BULK.includes(it.type) ? `<label class="pick"><input type="checkbox" data-pick${marked.has(keyOf(it)) ? ' checked' : ''}> Marcar${x.anon ? ' <span class="tag">Sin cuenta</span>' : ''}</label>` : ''}
    ${it.sid ? `<a class="where" href="/?t=${encodeURIComponent(it.sid)}" target="_blank" rel="noopener">${esc(title)}</a>` : `<span class="where">${esc(title)}</span>`}
    <p class="meta">${typeOf(it)} · <span${it.days > TARGET_DAYS ? ' class="late"' : ''}>${when}</span>${x.email ? ` · <a href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : ''}</p>
    <p class="text">${summary(it)}</p>
    ${it.checks.length ? `<ul class="checks">${it.checks.map((c) => `<li>${c.ok ? '✓' : '⚠️'} ${esc(c.text)}</li>`).join('')}</ul>` : ''}
    ${x.credit ? `<p class="meta">Quiere salir como <b>${esc(x.credit)}</b> en los agradecimientos.</p>` : ''}
    ${it.type === 'correction' ? `${correctionActs(x)}${x.credit ? '<div class="acts"><button type="button" data-anon>Quitar el nombre</button></div>' : ''}` : `<div class="acts">${it.type === 'proposal' ? `<a class="btn" href="/admin/propuestas/#${encodeURIComponent(it.id)}">Abrir en Rutas propuestas</a>`
      : `<button type="button" class="ok" data-ok>${hidden(it) ? 'Publicar confirmado' : it.type === 'hazard' ? 'Confirmar' : it.type === 'outing' ? 'Aprobar' : 'Publicar'}</button>${hidden(it) ? '<button type="button" data-open>Publicar sin confirmar</button>' : ''}<button type="button" class="no" data-no>${it.type === 'hazard' && !hidden(it) ? 'Retirar' : 'Descartar'}</button>${it.type === 'hazard' && !hidden(it) ? '<button type="button" data-gone>Ya no está</button>' : ''}${x.credit ? '<button type="button" data-anon>Quitar el nombre</button>' : ''}`}</div>`}
    <div class="reject" hidden></div>
  </article>`;
}

const say = (t) => { $('#msg').textContent = t; };
let won = 0; // gotas de la última aprobación
const setStatus = async (it, status, note, cat) => {
  const r = await api(it.type === 'outing' ? `patos/admin/${it.id}` : `community/admin/${it.type}/${it.id}`, { status, note, cat }).catch(() => null);
  if (r?.ok) {
    const j = await r.json().catch(() => ({}));
    won = j.gotas || 0;
    if (j.awardError) alert('Se ha guardado, pero no se han podido apuntar sus gotas. Avisa a quien lleva la web.');
    return true;
  }
  say((await r?.json().catch(() => null))?.error || 'No se ha podido guardar.');
  return false;
};

/** Pregunta el motivo de un descarte. */
function askWhy(box) {
  box.hidden = !box.hidden;
  if (box.hidden) return;
  box.innerHTML = `<label>Motivo (lo verá en Mi guía)<select><option value="">Sin motivo</option>${REASONS.map((r) => `<option>${esc(r)}</option>`).join('')}<option value="*">Escribir otro…</option></select></label><textarea rows="2" maxlength="300" aria-label="Otro motivo" hidden></textarea><button type="button" class="no" data-reject>Descartar</button>`;
  const sel = box.querySelector('select'), ta = box.querySelector('textarea');
  sel.onchange = () => { ta.hidden = sel.value !== '*'; if (!ta.hidden) ta.focus(); };
  sel.focus();
}
$('#list').addEventListener('click', async (e) => {
  const b = e.target.closest('button'), el = e.target.closest('.item');
  if (!b || !el) return;
  const it = items[Number(el.dataset.i)], box = el.querySelector('.reject');
  if (b.dataset.fix) return; // los de una corrección, en /admin/correccion.js
  if (b.hasAttribute('data-no')) {
    if (it.type === 'comment') { if (confirm(it.x.vale ? '¿Descartar el comentario? Las estrellas siguen contando.' : '¿Descartar el comentario? Sus estrellas tampoco contarán.')) act(b, it, 'rejected'); return; }
    askWhy(box);
  } else if (b.hasAttribute('data-reject')) {
    const v = box.querySelector('select').value;
    act(b, it, 'rejected', v === '*' ? box.querySelector('textarea').value : v);
  } else if (b.hasAttribute('data-gone')) act(b, it, 'gone');
  else if (b.hasAttribute('data-open')) act(b, it, 'open');
  else if (b.hasAttribute('data-ok')) act(b, it, DONE[it.type]);
  else if (b.hasAttribute('data-anon')) { b.disabled = true; await uncredit(it.type, it.id); }
});
async function act(b, it, status, note = '') {
  b.disabled = true;
  const cat = b.closest('.item')?.querySelector('[data-cat]')?.value;
  if (await setStatus(it, status, note, cat)) { say(status === 'rejected' ? 'Descartado.' : won ? `Guardado: +${won} gotas para quien lo envió.` : 'Guardado.'); await load(); } else b.disabled = false;
}
bindCorrections($('main'), {
  find: (id) => accepted.find((c) => c.id === id) || items.find((x) => x.type === 'correction' && x.id === id)?.x,
  post: (path, data) => api(`community/${path}`, data),
  done: async (t) => { await load(); say(t); },
  reject: (c, more, b) => askWhy(b.closest('.item').querySelector('.reject')),
});
async function uncredit(kind, id) {
  const r = await api(`community/admin/credit/${kind}/${id}`, { credit: '' }).catch(() => null);
  say(r?.ok ? 'Nombre quitado: la aportación queda como anónima.' : 'No se ha podido guardar.');
  await load();
}
$('#credits').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { b.disabled = true; uncredit(b.dataset.kind, b.dataset.id); } });

$('#active').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) act(b, { type: 'hazard', id: b.dataset.id }, 'gone'); });

$('#auto').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && confirm('¿Retirarlo de la guía? También se quitan sus gotas.')) act(b, { type: b.dataset.type, id: b.dataset.id }, 'rejected'); });

$('#bulk button').addEventListener('click', async (e) => {
  const list = items.filter((x) => x.clean);
  if (!list.length || !confirm(`¿Publicar ${list.length} ${list.length === 1 ? 'aportación' : 'aportaciones'}? Han pasado todas las comprobaciones, pero nadie las ha leído todavía.`)) return;
  e.target.disabled = true;
  let n = 0;
  for (const it of list) { say(`Publicando ${n + 1} de ${list.length}…`); if (!await setStatus(it, DONE[it.type])) break; n++; }
  await load();
  if (n === list.length) say(n === 1 ? 'Publicada 1 aportación.' : `Publicadas ${n} aportaciones.`);
  else say(`Publicadas ${n} de ${list.length}. La siguiente ha fallado: vuelve a intentarlo.`);
  e.target.disabled = false;
});

// ------------------------------------------------------------- en bloque
function paintMarked() {
  for (const k of [...marked]) if (!items.some((it) => keyOf(it) === k)) marked.delete(k);
  $('#lote').hidden = !marked.size;
  $('#lote b').textContent = marked.size === 1 ? '1 marcado' : `${marked.size} marcados`;
  $('#list').querySelectorAll('.item').forEach((el) => { const on = marked.has(keyOf(items[Number(el.dataset.i)])), c = el.querySelector('[data-pick]'); el.classList.toggle('sel', on); if (c) c.checked = on; });
}
$('#list').addEventListener('change', (e) => { if (!e.target.matches('[data-pick]')) return; const k = keyOf(items[Number(e.target.closest('.item').dataset.i)]); if (e.target.checked) marked.add(k); else marked.delete(k); paintMarked(); });
$('#mark button').addEventListener('click', () => { items.filter(quick).forEach((it) => marked.add(keyOf(it))); paintMarked(); });
/** De cien en cien: lo que admite el servidor en una petición. */
async function inBatches(list, size, send) {
  let n = 0, error = '';
  for (let i = 0; i < list.length; i += size) {
    const r = await send(list.slice(i, i + size)).catch(() => null), j = await r?.json().catch(() => ({})) || {};
    if (!r?.ok) { error = j.error || 'No se ha podido guardar.'; break; }
    n += j.n; error ||= j.error || '';
  }
  return { n, error };
}
const times = (n, one, many) => `${n} ${n === 1 ? one : many}`;
$('#lote').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.lote === 'clear') { marked.clear(); paintMarked(); return; }
  const block = b.dataset.lote === 'block', list = items.filter((it) => marked.has(keyOf(it))).map(({ type, id }) => ({ type, id }));
  if (!confirm(`¿Descartar ${times(list.length, 'envío', 'envíos')}? No se avisa a quien lo envió.${block ? ' Además, quien lo envió sin cuenta no podrá enviar nada durante 7 días.' : ''}`)) return;
  b.disabled = true;
  const r = await inBatches(list, 100, (items) => api('community/admin/lote', { items, block }));
  b.disabled = false; marked.clear(); await load();
  say(r.error || `${times(r.n, 'envío descartado', 'envíos descartados')}.`);
});
$('#light').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const ok = b.dataset.light === 'ok', list = b.dataset.n === undefined ? light : [light[Number(b.dataset.n)]], total = list.reduce((n, x) => n + x.n, 0);
  if (list.length > 1 && !confirm(ok ? `¿Dar por ${total === 1 ? 'buena' : 'buenas'} ${total}? Contarán en las medias y en los totales.` : `¿Descartar ${total}? No contarán.`)) return;
  b.disabled = true;
  const r = await inBatches(list.map(({ type, ref, until }) => ({ type, ref, until })), 200, (items) => api('community/admin/ligero', { items, ok }));
  await load(); say(r.error || (ok ? 'Guardado: ya cuentan.' : 'Descartado.'));
});
$('#held').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const all = b.dataset.heldAll, what = all || b.dataset.held, ids = all ? held.map((x) => x.id) : [Number(b.dataset.id)];
  if (all && !confirm(what === 'borrar' ? `¿Borrar ${times(ids.length, 'envío apartado', 'envíos apartados')}? No se pueden recuperar.` : `¿Pasar ${times(ids.length, 'envío', 'envíos')} a la lista de revisión?`)) return;
  b.disabled = true;
  const r = await inBatches(ids, 25, (x) => api('community/admin/apartados', { ids: x, do: what }));
  await load(); say(r.error || (what === 'borrar' ? 'Borrado.' : 'Ya está en la lista.'));
});
$('main').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-pause]'); if (!b) return;
  const on = b.dataset.pause === '1';
  if (on && !confirm('¿Pausar los envíos sin cuenta? Nadie podrá enviar nada sin entrar en su cuenta hasta que los abras otra vez.')) return;
  b.disabled = true; const r = await api('community/admin/pausa', { on }).catch(() => null); b.disabled = false;
  await load(); say(r?.ok ? (on ? 'En pausa: solo se puede enviar con cuenta.' : 'Abierto: se puede enviar sin cuenta.') : 'No se ha podido guardar.');
});
const HELD = { rate: 'Valoración con comentario', comment: 'Comentario', correction: 'Corrección', report: '🚩 Denuncia', hazard: 'Aviso de peligro', descent: 'Descenso', 'companion-proposal': 'Ficha de compañero' };
let light = [], held = [];
function paintShield(c) {
  light = c.light || []; held = c.shield?.held || [];
  const total = light.reduce((n, x) => n + x.n, 0), title = (sid) => { const s = names.get(sid); return s ? `${s.r} · ${s.s}` : sid; };
  $('#light').hidden = !light.length;
  $('#light').innerHTML = light.length ? `<h2>Estrellas, votos y paladas sin cuenta (${total})</h2><p class="meta">No cuentan hasta que les das el visto bueno. Muchas desde una sola conexión, o de golpe, suelen ser de un robot.</p>
    <div class="acts"><button type="button" class="ok" data-light="ok">Dar por buenas todas</button><button type="button" class="no" data-light="no">Descartar todas</button></div>
    ${light.map((x, i) => `<div class="item"><a class="where" href="${x.type === 'paddle' ? `/remanso/?salida=${encodeURIComponent(x.ref)}` : `/?t=${encodeURIComponent(x.ref)}`}" target="_blank" rel="noopener">${esc(x.type === 'paddle' ? `Salida del ${day(x.ref)}` : title(x.ref))}</a><p class="meta">${LIGHT[x.type]}: <b>${x.n}</b>${x.avg ? `, media ${esc(String(x.avg).replace('.', ','))}` : ''} · ${x.ips === 1 ? 'desde 1 conexión' : `desde ${x.ips} conexiones`} · ${day(x.since) === day(x.until) ? day(x.since) : `del ${day(x.since)} al ${day(x.until)}`}</p><div class="acts"><button type="button" class="ok" data-light="ok" data-n="${i}">Dar por buenas</button><button type="button" class="no" data-light="no" data-n="${i}">Descartar</button></div></div>`).join('')}` : '';
  $('#held').hidden = !held.length;
  $('#held summary').textContent = `Apartados (${held.length})`;
  if (held.length && location.hash === '#held' && !$('#held').open) { $('#held').open = true; requestAnimationFrame(() => $('#held').scrollIntoView()); }
  $('#held > div:last-child').innerHTML = held.map((x) => `<div class="item"><span class="where">${esc(title(x.sid) || 'Sin tramo')}</span><p class="meta">${HELD[x.type] || ''} · ${esc(day(x.date))}</p><p class="text">${esc(x.text)}</p><div class="acts"><button type="button" data-held="pasar" data-id="${x.id}">Pasar a revisión</button><button type="button" class="no" data-held="borrar" data-id="${x.id}">Borrar</button></div></div>`).join('');
  const paused = !!c.shield?.paused;
  $('#paused').hidden = !paused; $('#shield').hidden = paused;
  $('#human').textContent = `Comprobación de que hay una persona (Turnstile): ${c.shield?.human ? 'activada.' : c.shield?.test ? 'sin probar.' : 'sin activar. Faltan sus dos claves en Cloudflare.'}`;
  $('#probar').hidden = !!c.shield?.human || !c.shield?.test;
  $('#probar button').onclick = async () => { 
    if (!await check(c.shield.test)) return;
    const ya = (await fetch('/api/humano').then((r) => r.json()).catch(() => null))?.activo;
    $('#probar p').innerHTML = ya ? '<b>Funciona.</b> Desde ahora se pide a quien envía sin cuenta.' : '<b>Cloudflare no ha confirmado la comprobación.</b> Revisa la clave secreta o vuelve a probar en un rato.';
    $('#probar button').hidden = !!ya;
  };
  $('#mark').hidden = items.filter(quick).length < 2;
  paintMarked();
}

async function load() {
  fixed ||= Promise.all(['index', 'calendar'].map((f) => fetch(`/data/${f}.json`).then((r) => r.json())));
  const [data, com, pro, pat, pen] = await Promise.all([fixed.catch(() => { fixed = null; return null; }), api('community/admin').catch(() => null), api('propuestas').catch(() => null), api('patos/admin').catch(() => null), api('pendiente').catch(() => null)]);
  if (!com?.ok) { $('#sum').textContent = 'No se han podido cargar las aportaciones. Inténtalo más tarde.'; return; }
  if (!data) { $('#sum').textContent = 'No se ha podido cargar la guía, y sin ella no se puede comprobar nada. Recarga la página.'; return; }
  const c = await com.json(), p = pro?.ok ? (await pro.json()).proposals || [] : [];
  const [index, calendar] = data;
  names = new Map(index.map((s) => [s.id, s]));
  items = reviewQueue({ community: c, proposals: p, outings: pat?.ok ? (await pat.json()).outings : [], index, calendar });
  accepted = c.correctionsAccepted || [];
  const late = items.filter((x) => x.days > TARGET_DAYS).length, clean = items.filter((x) => x.clean).length;
  const { here, waiting, elsewhere } = pendingSplit(items, pen?.ok ? (await pen.json()).items : []);
  $('#sum').innerHTML = [
    here ? `<b>${here}</b> por revisar aquí` : elsewhere.length || accepted.length || waiting ? 'Aquí no hay nada nuevo por revisar' : 'No hay nada por revisar.',
    late ? `<span class="late">${late} con más de ${TARGET_DAYS} días</span>` : '',
    waiting ? `${waiting} ${waiting === 1 ? 'salida' : 'salidas'} sin confirmar todavía` : '',
    c.light?.length ? `<a href="#light">${c.light.reduce((n, x) => n + x.n, 0)} estrellas, votos y paladas sin cuenta</a>` : '',
    c.shield?.held.length ? `<a href="#held">${c.shield.held.length} ${c.shield.held.length === 1 ? 'apartado' : 'apartados'}</a>` : '',
    accepted.length ? `<a href="#accepted">${accepted.length} ${accepted.length === 1 ? 'corrección aceptada' : 'correcciones aceptadas'} sin aplicar</a>` : '',
    ...elsewhere.map((w) => `<a href="${esc(w.url)}">${w.n} ${esc(w.text)} en ${esc(w.place)}</a>`),
    pro?.ok ? '' : 'no se han podido cargar las rutas propuestas',
    pen?.ok ? '' : 'no se ha podido comprobar si queda algo en otras páginas',
  ].filter(Boolean).join(' · ');
  $('#bulk').hidden = !clean;
  $('#bulk p').textContent = clean === 1 ? '1 aportación ha pasado todas las comprobaciones.' : `${clean} aportaciones han pasado todas las comprobaciones.`;
  $('#list').innerHTML = LEVELS.map((t, l) => {
    const g = items.map((x, i) => [x, i]).filter(([x]) => x.level === l);
    return g.length ? `<section><h2>${t} (${g.length})</h2>${g.map(([x, i]) => card(x, i)).join('')}</section>` : '';
  }).join('');
  paintShield(c);
  $('#accepted').hidden = !accepted.length;
  $('#accepted').innerHTML = accepted.length ? `<h2>Aceptadas, falta aplicar (${accepted.length})</h2>${accepted.map((x) => { const s = names.get(x.sid); return `<article class="item"><a class="where" href="/?t=${encodeURIComponent(x.sid)}" target="_blank" rel="noopener">${esc(s ? `${s.r} · ${s.s}` : x.sid)}</a><p class="meta">Corrección ${STATE[x.status]} · ${esc(day(x.date))}${x.email ? ` · <a href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : ''}</p><p class="text">${esc(x.text)}</p>${correctionActs(x)}</article>`; }).join('')}` : '';
  const auto = c.auto || [];
  $('#auto').hidden = !auto.length;
  $('#auto summary').textContent = `Publicado sin revisar (${auto.length})`;
  $('#auto div').innerHTML = auto.map((x) => { const s = names.get(x.sid), title = s ? `${s.r} · ${s.s}` : x.sid || ''; return `<div class="item">${title ? `<a class="where" href="/?t=${encodeURIComponent(x.sid)}" target="_blank" rel="noopener">${esc(title)}</a>` : ''}<p class="meta">${esc(AUTO[x.type])} · ${esc(x.by || 'Cuenta borrada')} · ${esc(day(x.at))}</p><p class="text">${esc(x.type === 'descent' ? (x.text.length === 10 ? day(x.text) : x.text || 'Sin fecha') : x.text)}</p>${x.type === 'companion' ? '<div class="acts"><a class="btn" href="/admin/companeros/">Abrir en Compañeros</a></div>' : `<div class="acts"><button type="button" class="no" data-type="${esc(x.type)}" data-id="${esc(x.id)}">Retirar</button></div>`}</div>`; }).join('');
  const active = c.hazardsActive || [];
  $('#active').hidden = !active.length;
  $('#active summary').textContent = `Peligros confirmados que siguen en la guía (${active.length})`;
  $('#active div').innerHTML = active.map((x) => { const s = names.get(x.sid); return `<div class="item"><a class="where" href="/?t=${encodeURIComponent(x.sid)}" target="_blank" rel="noopener">${esc(s ? `${s.r} · ${s.s}` : x.sid)}</a><p class="text"><b>${esc(HAZARD[x.kind] || HAZARD.other)}</b> · visto el ${esc(day(x.day))}\n${esc(x.place)}</p><div class="acts"><button type="button" data-id="${esc(x.id)}">Ya no está</button></div></div>`; }).join('');
  const pub = [...[...active, ...(c.hazardsClosed || []).filter((x) => x.status === 'gone')].map((x) => ['hazard', x]), ...(c.closed || []).filter((x) => x.status === 'done').map((x) => ['correction', x]), ...(c.descentsClosed || []).filter((x) => x.status === 'ok').map((x) => ['descent', x]), ...p.filter((x) => x.status === 'imported').map((x) => ['proposal', x])].filter(([, x]) => x.credit);
  $('#credits').hidden = !pub.length;
  $('#credits div').innerHTML = pub.map(([k, x]) => `<div class="item"><b>${esc(x.credit)}</b><p class="meta">${k === 'hazard' ? 'Aviso de peligro' : TYPE[k]} · ${esc(names.get(x.sid) ? `${names.get(x.sid).r} · ${names.get(x.sid).s}` : x.sid)}</p><div class="acts"><button type="button" data-kind="${k}" data-id="${esc(x.id)}">Quitar el nombre</button></div></div>`).join('');
}
gate('comunidad', () => { mountTeamPush($('#push')); return load(); });
