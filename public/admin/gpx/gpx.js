// Puente para guardar GPX de Wikiloc: la pestaña de Wikiloc (con sesión) abre esta página,
// le pide la lista de pendientes y le envía cada GPX por postMessage; aquí se guarda con la
// clave de administración (la misma del asistente de fotos), que nunca sale de esta página.
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'rg-fotos-v2';
const WIKILOC = /^https:\/\/([a-z]{2,3}\.)?wikiloc\.com$/;

const store = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const saveToken = (t) => { try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); s.token = t; localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* nada */ } };
let token = store.token || '';
let connected = false;
let list = [];
let saved = {};
const names = new Map();

const setConn = (ok) => { connected = ok; const b = $('#conn'); b.className = `conn ${ok ? 'on' : 'off'}`; b.textContent = ok ? '● Conectado' : '○ Sin conectar'; };
async function check() {
  if (!token) return setConn(false);
  const r = await fetch('/api/picks/auth', { headers: { authorization: `Bearer ${token}` } }).catch(() => null);
  setConn(!!(r && r.ok));
}
$('#conn').addEventListener('click', async () => {
  const t = prompt('Clave de administración (la variable ADMIN_TOKEN de Cloudflare):', token || '');
  if (t == null) return;
  token = t.trim(); saveToken(token); await check();
});

const pending = () => list.filter((x) => !saved[x.w]);
function stats() {
  $('#nTotal').textContent = list.length;
  $('#nSaved').textContent = list.filter((x) => saved[x.w]).length;
  $('#nLeft').textContent = pending().length;
}
function row(wid, cls, msg) {
  const tr = document.createElement('tr');
  tr.className = cls;
  tr.innerHTML = `<td>${esc(names.get(wid) || wid)}</td><td><a href="https://www.wikiloc.com/wikiloc/view.do?id=${esc(wid)}" target="_blank" rel="noopener">${esc(wid)}</a></td><td>${esc(msg)}</td>`;
  $('#log').prepend(tr);
}

async function load() {
  const [l, g] = await Promise.all([
    fetch('/data/wikiloc.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => []),
    fetch('/api/gpx', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({ gpx: {} })),
  ]);
  list = l; saved = g.gpx || {};
  for (const x of list) names.set(x.w, x.n);
  stats();
}

window.addEventListener('message', async (ev) => {
  if (!WIKILOC.test(ev.origin) || !ev.data || typeof ev.data !== 'object' || !ev.data.rg) return;
  const reply = (m) => ev.source.postMessage({ rg: 'river-guide', ...m }, ev.origin);
  const d = ev.data;
  if (d.rg === 'hello') {
    if (!connected) { $('#status').textContent = 'Pulsa «Sin conectar» y escribe la clave'; return reply({ type: 'error', error: 'La página de la River Guide no está conectada: escribe la clave de administración.' }); }
    $('#status').textContent = 'Conectado con Wikiloc';
    return reply({ type: 'list', ids: pending().map((x) => x.w) });
  }
  if (d.rg === 'gpx' && /^\d{3,12}$/.test(String(d.wid))) {
    const wid = String(d.wid);
    if (d.error) { row(wid, 'err', d.error); return reply({ type: 'ack', wid, ok: false, error: d.error }); }
    try {
      const r = await fetch(`/api/gpx/${wid}`, { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/gpx+xml' }, body: String(d.gpx || '') });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `error ${r.status}`);
      saved[wid] = { n: j.n, km: j.km };
      row(wid, 'ok', `${j.km} km · ${j.n} puntos`);
      stats();
      $('#status').textContent = `Guardando… quedan ${pending().length}`;
      reply({ type: 'ack', wid, ok: true, km: j.km });
    } catch (e) {
      row(wid, 'err', e.message);
      reply({ type: 'ack', wid, ok: false, error: e.message });
    }
  }
  if (d.rg === 'done') $('#status').textContent = `Terminado: ${d.ok || 0} guardadas, ${d.fail || 0} con error`;
});

await Promise.all([check(), load()]);
