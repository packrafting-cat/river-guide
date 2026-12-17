// Panel de moderación: comentarios pendientes y correcciones propuestas.
import { pushState, enable } from '/js/push.js?v=3';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'rg-fotos-v2';
let token = (() => { try { return JSON.parse(localStorage.getItem(KEY))?.token || ''; } catch { return ''; } })();
const saveToken = (t) => { try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); s.token = t; localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* nada */ } };
const api = (path, opts = {}) => fetch(`/api/community/${path}`, { ...opts, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(opts.headers || {}) } });
let names = new Map();
const date = (s) => (s || '').slice(0, 16).replace('T', ' ');
const tramo = (sid) => { const s = names.get(sid); return `<b>${esc(s ? `${s.r} · ${s.s}` : sid)}</b>`; };
const goto = (sid) => `<a class="goto" href="/?t=${encodeURIComponent(sid)}" target="_blank" rel="noopener">Abrir el tramo ↗</a>`;

function setConn(ok) { const b = $('#conn'); b.className = ok ? 'on' : 'off'; b.textContent = ok ? '● Conectado' : '○ Sin conectar'; }
$('#conn').addEventListener('click', async () => {
  const t = prompt('Clave de administración (la variable ADMIN_TOKEN de Cloudflare):', token || '');
  if (t == null) return;
  token = t.trim(); saveToken(token); load();
});

async function setStatus(kind, id, status) {
  const r = await api(`admin/${kind}/${id}`, { method: 'POST', body: JSON.stringify({ status }) });
  if (!r.ok) alert('No se ha podido guardar.');
  load();
}
window.rgSet = setStatus;

async function load() {
  const all = $('#showAll').checked;
  const r = await api(all ? 'admin?all=1' : 'admin').catch(() => null);
  if (!r || !r.ok) { setConn(false); return; }
  setConn(true);
  const d = await r.json();
  $('#tR').textContent = d.totals.ratings; $('#tC').textContent = d.totals.comments; $('#tV').textContent = d.totals.votes;
  $('#comments').innerHTML = d.comments.length ? d.comments.map((c) => `<div class="item"><div class="meta">${tramo(c.sid)} · ${date(c.date)} · <span class="stars">${'★'.repeat(c.stars)}${'☆'.repeat(5 - c.stars)}</span> · ${esc(c.name || 'Anónimo')}${goto(c.sid)}</div><p>${esc(c.text)}</p>
    <div class="acts"><button class="ok" onclick="rgSet('comment', ${c.id}, 'ok')">Publicar</button><button class="no" onclick="rgSet('comment', ${c.id}, 'rejected')">Descartar</button></div></div>`).join('') : '<p class="empty">No hay comentarios pendientes.</p>';
  $('#reviewed').hidden = !all;
  $('#reviewed').innerHTML = !all ? '' : d.reviewed.length ? d.reviewed.map((c) => `<div class="item"><div class="meta">${tramo(c.sid)} · ${date(c.date)} · <span class="stars">${'★'.repeat(c.stars)}${'☆'.repeat(5 - c.stars)}</span> · ${esc(c.name || 'Anónimo')} <span class="tag ${c.status === 'ok' ? 'okk' : 'rej'}">${c.status === 'ok' ? 'publicado' : 'descartado'}</span>${goto(c.sid)}</div><p>${esc(c.text)}</p>
    <div class="acts">${c.status === 'ok' ? `<button class="no" onclick="rgSet('comment', ${c.id}, 'rejected')">Retirar</button>` : `<button class="ok" onclick="rgSet('comment', ${c.id}, 'ok')">Publicar</button>`}</div></div>`).join('') : '<p class="empty">Todavía no hay comentarios revisados.</p>';
  $('#corrections').innerHTML = d.corrections.length ? d.corrections.map((c) => `<div class="item"><div class="meta">${tramo(c.sid)} · ${date(c.date)}${c.email ? ` · <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}${goto(c.sid)}</div><p>${esc(c.text)}</p>
    <div class="acts"><button class="ok" onclick="rgSet('correction', ${c.id}, 'done')">Hecha</button><button class="no" onclick="rgSet('correction', ${c.id}, 'rejected')">Descartar</button></div></div>`).join('') : '<p class="empty">No hay correcciones abiertas.</p>';
  $('#closed').innerHTML = d.closed.length ? d.closed.map((c) => `<div class="item"><div class="meta">${tramo(c.sid)} · ${date(c.date)} · ${c.status === 'done' ? '✓ hecha' : '✗ descartada'}${goto(c.sid)}</div><p>${esc(c.text)}</p><div class="acts"><button onclick="rgSet('correction', ${c.id}, 'open')">Reabrir</button></div></div>`).join('') : '<p class="empty">Ninguna todavía.</p>';
}

$('#showAll').addEventListener('change', load);
$('#dev').addEventListener('click', async () => {
  try {
    let st = await pushState();
    if (!st.subscribed) { await enable(false); st = await pushState(); }
    const on = !st.admin;
    const r = await fetch('/api/push/admin', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: st.endpoint, on }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'error');
    paintDev(on);
  } catch (e) { alert(`No se ha podido activar: ${e.message}`); }
});
function paintDev(on) { const b = $('#dev'); b.className = on ? 'on' : ''; b.textContent = on ? '🔔 Avisos activados aquí' : '🔔 Avisos en este dispositivo'; }

fetch('/data/index.json').then((r) => r.json()).then((list) => { names = new Map(list.map((s) => [s.id, { r: s.r, s: s.s }])); load(); }).catch(load);
pushState().then((st) => paintDev(!!st.admin)).catch(() => {});
