// Backlog compartido del equipo. Los datos solo llegan con la clave de administración (la misma de todo /admin/).
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'rg-fotos-v2', ME = 'rg-admin-nombre';
const ls = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
const store = () => { try { return JSON.parse(ls(KEY)) || {}; } catch { return {}; } };
let token = store().token || '', tasks = [], tab = 'open', editing = null;
const ST = { blocked: 'Bloqueada', todo: 'Pendiente', doing: 'En curso', done: 'Hecha' };
const TABS = { open: 'Abiertas', doing: 'En curso', todo: 'Pendientes', blocked: 'Bloqueadas', done: 'Hechas' };
const ORDER = ['doing', 'blocked', 'todo', 'done'];

function say(text, err) { const m = $('#msg'); m.textContent = text || ''; m.className = `msg${err ? ' err' : ''}`; m.hidden = !text; }
async function api(path = '', method = 'GET', body) {
  let r;
  try {
    r = await fetch(`/api/backlog${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify({ ...body, by: ls(ME) }) });
  } catch { throw Object.assign(new Error('Sin conexión. No se ha guardado nada: vuelve a intentarlo.'), { status: 0 }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { status: r.status, task: j.task });
  return j;
}

// Texto seguro con enlaces: [texto](https://…), direcciones sueltas, **negrita** y `código`.
function rich(s) {
  const a = (u, t) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
  return esc(s).split(/(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<]+|`[^`\n]+`)/).map((p) => {
    const l = p.match(/^\[([^\]]+)\]\((.+)\)$/);
    if (l) return a(l[2], l[1]);
    if (/^https?:/.test(p)) { const end = p.match(/[.,;:)]*$/)[0], u = p.slice(0, p.length - end.length); return a(u, u) + end; }
    if (/^`.+`$/.test(p)) return `<code>${p.slice(1, -1)}</code>`;
    return p.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  }).join('');
}
const inTab = (t, k) => (k === 'open' ? t.status !== 'done' : t.status === k);
const options = (sel) => Object.entries(ST).map(([k, l]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${l}</option>`).join('');
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function render() {
  $('#tabs').innerHTML = Object.entries(TABS).map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${k === tab}">${l} ${tasks.filter((t) => inTab(t, k)).length}</button>`).join('');
  const q = norm($('#q').value);
  const list = tasks.filter((t) => inTab(t, tab) && (!q || norm(`${t.title} ${t.body} ${t.owner}`).includes(q)))
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (a.status === 'done' ? b.updated.localeCompare(a.updated) : a.id - b.id));
  $('#list').innerHTML = list.map((t) => `<article class="task ${t.status}"><h2>${esc(t.title)}</h2>${t.body ? `<p>${rich(t.body)}</p>` : ''}
    <div class="foot"><select data-st="${t.id}" aria-label="Estado de ${esc(t.title)}">${options(t.status)}</select><button type="button" data-edit="${t.id}" aria-label="Editar ${esc(t.title)}">Editar</button>
    <small>${t.owner ? `Responsable: <b>${esc(t.owner)}</b><br>` : ''}Cambiada el ${new Date(t.updated).toLocaleDateString('es-ES')}${t.by ? ` por ${esc(t.by)}` : ''}</small></div></article>`).join('')
    || `<p class="empty">${!tasks.length ? 'El backlog está vacío. Añade una tarea o importa un archivo Markdown.' : q ? 'Ninguna tarea coincide con la búsqueda.' : 'No hay tareas en este estado.'}</p>`;
  $('#owners').innerHTML = [...new Set(tasks.map((t) => t.owner).filter(Boolean))].map((o) => `<option value="${esc(o)}">`).join('');
}
function connected(ok) {
  $('#conn').className = ok ? 'on' : 'off'; $('#conn').textContent = ok ? '● Conectado' : '○ Sin conectar';
  $('#lock').hidden = ok; $('#panel').hidden = !ok;
  if (!ok) { tasks = []; $('#list').innerHTML = ''; }
}
async function load() {
  if (!token) return connected(false);
  try { tasks = (await api()).tasks; connected(true); render(); } catch (e) {
    if (e.status === 401) { connected(false); say('La clave no es correcta.', true); } else say(e.message, true);
  }
}
const swap = (t) => { tasks = tasks.map((x) => (x.id === t.id ? t : x)); };
function askKey() {
  const t = prompt('Clave de administración (la variable ADMIN_TOKEN de Cloudflare):', '');
  if (t == null || !t.trim()) return;
  token = t.trim(); put(KEY, JSON.stringify({ ...store(), token })); say(''); load();
}
function askName() {
  const n = prompt('Tu nombre, para que el equipo sepa quién cambia cada tarea:', ls(ME));
  if (n != null) { put(ME, n.trim().slice(0, 60)); if (n.trim()) say(`Tus cambios saldrán como «${n.trim().slice(0, 60)}».`); }
}
function fail(el, text) { el.textContent = text; el.hidden = false; el.scrollIntoView({ block: 'nearest' }); }

function open(t) {
  editing = t || null;
  const f = $('#ef').elements;
  $('#et').textContent = t ? 'Editar tarea' : 'Añadir tarea';
  f.title.value = t?.title || ''; f.body.value = t?.body || ''; f.owner.value = t?.owner || '';
  f.status.innerHTML = options(t?.status || (ST[tab] ? tab : 'todo'));
  $('#del').hidden = !t; $('#ee').hidden = true;
  $('#edit').showModal();
}
// Si otra persona la cambió mientras se editaba: se avisa, sin perder lo escrito, y el siguiente «Guardar» ya es consciente.
function conflict(e, el) {
  if (e.status === 409 && e.task) {
    swap(e.task); editing = e.task; render();
    fail(el, `${e.task.by || 'Otra persona'} ha cambiado esta tarea mientras la editabas. Ahora está así: «${e.task.title}» (${ST[e.task.status]}${e.task.owner ? `, ${e.task.owner}` : ''}). ${e.task.body || 'Sin detalles.'} — Si guardas otra vez, se queda tu versión.`);
  } else fail(el, e.message);
}
$('#ef').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target.elements, b = ev.submitter; if (b) b.disabled = true;
  const data = { title: f.title.value, body: f.body.value, status: f.status.value, owner: f.owner.value };
  try {
    if (editing) swap((await api(`/${editing.id}`, 'PUT', { ...data, rev: editing.rev })).task);
    else tasks.push((await api('', 'POST', data)).task);
    $('#edit').close(); say('Tarea guardada.'); render();
  } catch (e) { conflict(e, $('#ee')); } finally { if (b) b.disabled = false; }
});
$('#del').addEventListener('click', async () => {
  if (!confirm(`¿Borrar «${editing.title}» para todo el equipo? No se puede deshacer.`)) return;
  try { await api(`/${editing.id}?rev=${editing.rev}`, 'DELETE'); tasks = tasks.filter((t) => t.id !== editing.id); $('#edit').close(); say('Tarea borrada.'); render(); } catch (e) { conflict(e, $('#ee')); }
});
$('#list').addEventListener('change', async (ev) => {
  const t = tasks.find((x) => x.id === Number(ev.target.dataset.st)); if (!t) return;
  ev.target.disabled = true;
  try { const r = await api(`/${t.id}`, 'PUT', { status: ev.target.value, rev: t.rev }); swap(r.task); say(`«${t.title}»: ${ST[r.task.status].toLowerCase()}.`); } catch (e) {
    if (e.task) swap(e.task);
    say(e.status === 409 ? `${e.task.by || 'Otra persona'} ha cambiado «${t.title}» hace poco. Ya ves la versión actual: repite el cambio si hace falta.` : e.message, true);
  }
  render();
});
$('#list').addEventListener('click', (ev) => { const b = ev.target.closest('[data-edit]'); if (b) open(tasks.find((t) => t.id === Number(b.dataset.edit))); });
$('#tabs').addEventListener('click', (ev) => { const b = ev.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; render(); $(`[data-tab="${tab}"]`).focus(); } });
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
$('#q').addEventListener('input', render);
$('#new').addEventListener('click', () => open());
$('#reload').addEventListener('click', () => { say(''); load(); });
$('#me').addEventListener('click', askName);
$('#conn').addEventListener('click', askKey); $('#unlock').addEventListener('click', askKey);
$('#copy').addEventListener('click', async () => {
  const H = { doing: 'En curso', blocked: 'Bloqueado', todo: 'Pendiente', done: 'Hecho' };
  const md = `# Backlog River Guide\n\n${ORDER.map((s) => { const l = tasks.filter((t) => t.status === s); return l.length ? `## ${H[s]}\n\n${l.map((t) => `- [${s === 'done' ? 'x' : ' '}] **${t.title}**${t.body ? `: ${t.body.replace(/\n+/g, '\n  ')}` : ''}${t.owner ? `\n  Responsable: ${t.owner}` : ''}`).join('\n')}\n` : ''; }).filter(Boolean).join('\n')}`;
  try { await navigator.clipboard.writeText(md); say('Backlog copiado en Markdown.'); } catch { say('El navegador no ha dejado copiar.', true); }
});
$('#imp').addEventListener('click', () => { $('#if').reset(); $('#ie').hidden = true; $('#import').showModal(); });
$('#file').addEventListener('change', async (ev) => { const f = ev.target.files[0]; if (f) $('#text').value = await f.text(); });
$('#if').addEventListener('submit', async (ev) => {
  ev.preventDefault(); const b = ev.submitter; if (b) b.disabled = true;
  try {
    const r = await api('/import', 'POST', { text: $('#text').value });
    $('#import').close(); await load(); say(`${r.added} tareas importadas${r.skipped ? ` · ${r.skipped} ya estaban` : ''}.`);
  } catch (e) { fail($('#ie'), e.message); } finally { if (b) b.disabled = false; }
});
load();
