// Guardar en la River Guide los GPX de Wikiloc descargados a mano (Wikiloc pide una verificación
// antibots en cada descarga, así que el clic en «Descarga» lo hace la persona). Aquí se arrastran
// todos los archivos de golpe; cada uno se identifica por el id de Wikiloc que lleva dentro.
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'rg-fotos-v2';

const store = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const saveToken = (t) => { try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); s.token = t; localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* nada */ } };
let token = store.token || '';
let connected = false;
let list = [];
let saved = {};
const opened = new Set();
const names = new Map();

const setConn = (ok) => { connected = ok; const b = $('#conn'); b.className = `conn ${ok ? 'on' : 'off'}`; b.textContent = ok ? '● Conectado' : '○ Sin conectar'; };
async function check() {
  if (!token) return setConn(false);
  const r = await fetch('/api/picks/auth', { headers: { authorization: `Bearer ${token}` } }).catch(() => null);
  setConn(!!(r && r.ok));
}
async function connect() {
  const t = prompt('Clave de administración (la variable ADMIN_TOKEN de Cloudflare):', token || '');
  if (t == null) return;
  token = t.trim(); saveToken(token); await check();
}
$('#conn').addEventListener('click', connect);

const pending = () => list.filter((x) => !saved[x.w]);
function render() {
  $('#nTotal').textContent = list.length;
  $('#nSaved').textContent = list.filter((x) => saved[x.w]).length;
  $('#nLeft').textContent = pending().length;
  $('#todo').innerHTML = pending().map((x) => `<li${opened.has(x.w) ? ' style="opacity:.55"' : ''}><a href="https://es.wikiloc.com/wikiloc/download.do?id=${esc(x.w)}#download-file" target="_blank" rel="noopener" data-w="${esc(x.w)}">${esc(x.n)}</a>${x.ids.length > 1 ? ` <small>(${x.ids.length} tramos)</small>` : ''}</li>`).join('');
}
function row(wid, label, cls, msg) {
  const tr = document.createElement('tr');
  tr.className = cls;
  tr.innerHTML = `<td>${esc(label)}</td><td>${wid ? `<a href="https://www.wikiloc.com/wikiloc/view.do?id=${esc(wid)}" target="_blank" rel="noopener">${esc(wid)}</a>` : '–'}</td><td>${esc(msg)}</td>`;
  $('#log').prepend(tr);
}

$('#todo').addEventListener('click', (e) => { const a = e.target.closest('a[data-w]'); if (a) { opened.add(a.dataset.w); setTimeout(render, 0); } });
$('#next').addEventListener('click', () => {
  const x = pending().find((p) => !opened.has(p.w));
  if (!x) { $('#nextInfo').textContent = 'No quedan rutas sin abrir.'; return; }
  opened.add(x.w);
  window.open(`https://es.wikiloc.com/wikiloc/download.do?id=${x.w}#download-file`, '_blank', 'noopener');
  $('#nextInfo').textContent = `Abierta: ${x.n}`;
  render();
});
// Atajo: la barra espaciadora equivale a «Abrir siguiente en Wikiloc» (salvo escribiendo en un campo).
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && e.key !== ' ') return;
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  $('#next').click();
});

/** Id de Wikiloc dentro del GPX (enlaces de la ruta) o en el nombre del archivo. */
function wikilocIdOf(text, filename) {
  const known = new Set(list.map((x) => x.w));
  const cands = [];
  for (const m of text.matchAll(/https?:\/\/[^"'<\s]*wikiloc\.com[^"'<\s]*/g)) {
    const u = m[0].replace(/&amp;/g, '&');
    const id = (u.match(/[?&]id=(\d{4,})/) || u.match(/-(\d{4,})(?:[/?#]|$)/) || [])[1];
    if (id) cands.push(id);
  }
  const f = (filename.match(/(\d{5,})/) || [])[1];
  if (f) cands.push(f);
  return cands.find((id) => known.has(id)) || cands[0] || null;
}

async function upload(file) {
  const text = await file.text();
  if (!/<gpx[\s>]/.test(text)) return row(null, file.name, 'err', 'no es un GPX');
  const wid = wikilocIdOf(text, file.name);
  if (!wid) return row(null, file.name, 'err', 'no lleva el id de Wikiloc dentro');
  const label = names.get(wid) || `${file.name} (no está en la lista de pendientes)`;
  try {
    const r = await fetch(`/api/gpx/${wid}`, { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/gpx+xml' }, body: text });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `error ${r.status}`);
    saved[wid] = { n: j.n, km: j.km };
    row(wid, label, 'ok', `${j.km} km · ${j.n} puntos`);
  } catch (e) { row(wid, label, 'err', e.message); }
}
async function handle(files) {
  if (!connected) { await connect(); if (!connected) return; }
  const gpx = [...files].filter((f) => /\.gpx$/i.test(f.name) || /gpx/.test(f.type));
  $('#status').textContent = `Guardando ${gpx.length} GPX…`;
  for (const f of gpx) await upload(f);
  render();
  $('#status').textContent = `Listo: quedan ${pending().length} pendientes`;
}
const drop = $('#drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files); });
$('#files').addEventListener('change', (e) => { handle(e.target.files); e.target.value = ''; });

async function load() {
  const [l, g] = await Promise.all([
    fetch('/data/wikiloc.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => []),
    fetch('/api/gpx', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({ gpx: {} })),
  ]);
  list = l; saved = g.gpx || {};
  for (const x of list) names.set(x.w, x.n);
  render();
}
await Promise.all([check(), load()]);
