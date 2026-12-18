// Asistente de fotos: para cada tramo, un clic elige la imagen destacada y guarda como galería
// todas las fotos visibles (por defecto: fotos recomendadas, sin vídeos). Ctrl+clic quita o
// vuelve a poner una foto en la galería. Se guarda al instante en el servidor (D1) y se pasa al
// siguiente tramo, que ya está precargado.
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'rg-fotos-v2';
const AHEAD = 4;
const THUMB = '=w400-h300-c';

const store = (() => {
  let s;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch { /* nada */ }
  return { picks: {}, skipped: {}, history: [], outbox: {}, onlyPhotos: true, onlyGood: true, token: '', ...(s || {}) };
})();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* sin almacenamiento */ } };
const good = (p) => !p.v && p.w >= 1200 && p.w / p.h >= 1.3;
const keyOf = (item) => item.id || `fila-${item.row}`;

let queue = [];
let serverDone = new Set();
const albumCache = new Map();

function loadAlbum(u) {
  if (!albumCache.has(u)) {
    albumCache.set(u, fetch(`/api/album?v=2&u=${encodeURIComponent(u)}`).then((r) => r.json()).catch(() => ({ error: 'sin conexión', photos: [] })));
  }
  return albumCache.get(u);
}
async function prepare(item) {
  if (!item) return;
  const albums = await Promise.all(item.albums.map(loadAlbum));
  albums.flatMap((a) => a.photos || []).filter((p) => !p.v).slice(0, 24).forEach((p) => { new Image().src = p.u + THUMB; });
}
const pending = () => queue.filter((x) => !store.picks[keyOf(x)] && !store.skipped[keyOf(x)] && !serverDone.has(keyOf(x)));

function toast(text, ms = 1800) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, ms);
}

// --------------------------------------------------------------- servidor
const api = (path, opts = {}) => fetch(`/api/picks${path}`, {
  ...opts, headers: { 'content-type': 'application/json', authorization: `Bearer ${store.token}`, ...(opts.headers || {}) },
});
async function flush() {
  if (!store.token) { setConn(false); return; }
  for (const [k, job] of Object.entries(store.outbox)) {
    try {
      const r = job.del ? await api(`/${k}`, { method: 'DELETE' }) : await api(`/${k}`, { method: 'PUT', body: JSON.stringify(job) });
      if (r.ok) { delete store.outbox[k]; save(); }
      else if (r.status === 401 || r.status === 503) { setConn(false, (await r.json().catch(() => ({}))).error); return; }
    } catch { setConn(false, 'Sin conexión: se reintentará'); return; }
  }
  setConn(true);
}
function setConn(ok, why) {
  const n = Object.keys(store.outbox).length;
  const el = $('#conn');
  el.className = `conn ${ok ? 'ok' : 'off'}`;
  el.textContent = ok ? (n ? `Guardando… (${n})` : '● Guardado en el servidor') : `○ Sin conectar${n ? ` · ${n} por guardar` : ''}`;
  el.title = why || (ok ? 'Las elecciones se guardan al momento' : 'Pulsa para introducir la clave de administración');
}
async function connect() {
  const t = prompt('Clave de administración (la variable ADMIN_TOKEN de Cloudflare):', store.token || '');
  if (t == null) return;
  store.token = t.trim();
  save();
  const r = await api('/auth').catch(() => null);
  if (r?.ok) { toast('Conectado: las elecciones se guardan en el servidor.'); flush(); }
  else { setConn(false, (await r?.json().catch(() => ({})))?.error || 'Clave incorrecta'); toast('Clave incorrecta o falta ADMIN_TOKEN en Cloudflare', 3000); }
}

// --------------------------------------------------------------- pantalla
function progress() {
  const left = pending().length;
  $('#count').textContent = queue.length - left;
  $('#left').textContent = left;
  $('#bar').style.width = `${(100 * (queue.length - left)) / (queue.length || 1)}%`;
}

async function show() {
  const list = pending();
  progress();
  const item = list[0];
  for (let i = 1; i <= AHEAD; i++) prepare(list[i]);
  if (!item) {
    $('#name').textContent = '¡Terminado!';
    $('#meta').textContent = '';
    $('#state').textContent = '✓';
    // Los «saltados» solo se guardan en este navegador: si los hay, se pueden volver a ver.
    const skipped = queue.filter((x) => store.skipped[keyOf(x)] && !store.picks[keyOf(x)] && !serverDone.has(keyOf(x)));
    $('#grid').innerHTML = skipped.length
      ? `<p class="msg">No quedan tramos por elegir. Has saltado ${skipped.length} (${skipped.map((x) => `${x.r}${x.s ? ` · ${x.s}` : ''}`).join('; ')}). <button type="button" id="unskip" class="btn">Volver a verlos</button></p>`
      : '<p class="msg">No quedan tramos por elegir.</p>';
    $('#unskip')?.addEventListener('click', () => { for (const x of skipped) delete store.skipped[keyOf(x)]; save(); show(); });
    return;
  }
  const state = { 1: ['s1', 'Publicado en el blog'], 2: ['s2', 'Borrador en el blog'], 0: ['s0', 'Sin artículo'] }[item.b];
  $('#state').className = `tag ${state[0]}`;
  $('#state').textContent = state[1];
  $('#name').textContent = `${item.r}${item.s ? ` · ${item.s}` : ''}`;
  $('#meta').innerHTML = `Fila ${item.row}${item.page ? ` · <a href="${esc(item.page)}" target="_blank" rel="noopener">ficha</a>` : ''} · ${item.albums.map((a, i) => `<a href="${esc(a)}" target="_blank" rel="noopener">álbum${item.albums.length > 1 ? ` ${i + 1}` : ''}</a>`).join(' · ')}`;
  const nf = list.filter((x) => x.mode === 'feature').length;
  $('#mtag').textContent = item.mode === 'gallery'
    ? `Paso 2 · solo galería (${list.length} por hacer)`
    : `Paso 1 · elegir destacada (${nf} por hacer; luego vienen ${list.length - nf} de solo galería)`;
  $('#mtag').className = `tag mtag ${item.mode === 'gallery' ? 'm2' : 'm1'}`;
  $('#mode').hidden = item.mode !== 'gallery';
  $('#keep').hidden = item.mode !== 'gallery';
  $('#grid').innerHTML = '<p class="msg">Cargando el álbum…</p>';
  const albums = await Promise.all(item.albums.map(loadAlbum));
  if (pending()[0] !== item) return;
  let html = '';
  albums.forEach((a, i) => {
    const ps = a.photos || [];
    const nv = ps.filter((p) => p.v).length;
    if (albums.length > 1 || a.title) html += `<h2>${esc(a.title || `Álbum ${i + 1}`)} · ${ps.length - nv} fotos${nv ? ` y ${nv} vídeos` : ''}</h2>`;
    if (a.error) html += `<p class="msg">No se ha podido leer este álbum (${esc(a.error)}). Ábrelo con el enlace de arriba o pulsa «Saltar».</p>`;
    for (const p of ps) {
      html += `<button type="button" class="ph${p.v ? ' is-video' : ''}${good(p) ? ' good' : ''}${item.now && p.u === item.now ? ' current' : ''}" data-u="${esc(p.u)}" title="${p.v ? 'Vídeo · ' : ''}${p.w}×${p.h}">${p.v ? '<span class="video">▶ vídeo</span>' : good(p) ? '<span class="ok">✓</span>' : ''}<img loading="lazy" src="${esc(p.u + THUMB)}" alt="" referrerpolicy="no-referrer"><span class="dims">${p.w}×${p.h}</span>${p.h > p.w ? '<span class="portrait">vertical</span>' : ''}<span class="out">fuera de la galería</span></button>`;
    }
  });
  if (!albums.some((a) => (a.photos || []).length) && !albums.some((a) => a.error)) html += '<p class="msg">El álbum está vacío. Pulsa «Saltar».</p>';
  $('#grid').innerHTML = html;
  applyFilter();
  window.scrollTo({ top: 0 });
}

const visible = (el) => getComputedStyle(el).display !== 'none';
function galleryCount() {
  const n = [...document.querySelectorAll('.ph')].filter((b) => visible(b) && !b.classList.contains('excluded')).length;
  $('#gcount').textContent = n;
}

function pick(featureU) {
  const item = pending()[0];
  if (!item) return;
  const k = keyOf(item);
  // Modo galería sin clic en foto: se mantiene la destacada actual de la hoja.
  const first = featureU || (item.mode === 'gallery' ? item.now : null);
  // Galería: fotos visibles y no excluidas, en el orden del álbum, con la destacada primero.
  const rest = [...document.querySelectorAll('.ph')]
    .filter((b) => visible(b) && !b.classList.contains('excluded') && b.dataset.u !== first)
    .map((b) => b.dataset.u);
  const gallery = first && (featureU || document.querySelector(`.ph[data-u="${CSS.escape(first)}"]`)) ? [first, ...rest] : rest;
  if (!gallery.length) { toast('No hay ninguna foto en la galería'); return; }
  const job = { row: item.row, feature: featureU || null, gallery, ...(featureU && item.mode === 'gallery' ? { force: 1 } : {}) };
  store.picks[k] = job;
  store.outbox[k] = job;
  store.history.push(k);
  save();
  toast(`✓ ${item.r}${item.s ? ` · ${item.s}` : ''} · galería de ${gallery.length}`);
  show();
  flush();
}
function skip() {
  const item = pending()[0];
  if (!item) return;
  store.skipped[keyOf(item)] = 1;
  store.history.push(keyOf(item));
  save();
  show();
}
function undo() {
  const k = store.history.pop();
  if (k == null) return;
  if (store.picks[k]) store.outbox[k] = { del: 1 };
  delete store.picks[k];
  delete store.skipped[k];
  serverDone.delete(k);
  queue = [queue.find((x) => keyOf(x) === k), ...queue.filter((x) => keyOf(x) !== k)].filter(Boolean);
  save();
  show();
  flush();
}

function applyFilter() {
  const g = $('#grid');
  const anyGood = !!g.querySelector('.ph.good');
  g.classList.toggle('only-photos', store.onlyPhotos);
  g.classList.toggle('only-good', store.onlyGood && anyGood);
  $('#onlyPhotos').checked = store.onlyPhotos;
  $('#onlyGood').checked = store.onlyGood;
  g.querySelector('.no-good')?.remove();
  if (store.onlyGood && !anyGood && g.querySelector('.ph')) {
    g.insertAdjacentHTML('afterbegin', '<p class="msg no-good">Este álbum no tiene fotos apaisadas de 1200 px o más: se muestran todas.</p>');
  }
  galleryCount();
}

$('#grid').addEventListener('click', (e) => {
  const b = e.target.closest('.ph');
  if (!b) return;
  if (e.ctrlKey || e.metaKey) { b.classList.toggle('excluded'); galleryCount(); return; }
  if (e.shiftKey) { zoom(b.dataset.u); return; }
  b.classList.remove('excluded');
  pick(b.dataset.u);
});
$('#grid').addEventListener('contextmenu', (e) => {
  const b = e.target.closest('.ph');
  if (!b) return;
  e.preventDefault();
  zoom(b.dataset.u);
});
function zoom(u) {
  const z = $('#zoom');
  z.querySelector('img').src = `${u}=w1600-h1200-no-gm`;
  z.hidden = false;
}
$('#zoom').addEventListener('click', () => { $('#zoom').hidden = true; });
$('#onlyPhotos').addEventListener('change', (e) => { store.onlyPhotos = e.target.checked; save(); applyFilter(); });
$('#onlyGood').addEventListener('change', (e) => { store.onlyGood = e.target.checked; save(); applyFilter(); });
$('#keep').addEventListener('click', () => pick(null));
$('#skip').addEventListener('click', skip);
$('#undo').addEventListener('click', undo);
$('#conn').addEventListener('click', connect);
document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea')) return;
  if (e.key === 'Escape') $('#zoom').hidden = true;
  else if (e.key === 's' || e.key === 'S') skip();
  else if (e.key === 'Enter') {
    if (pending()[0]?.mode === 'gallery') pick(null);
    else toast('Este tramo aún no tiene imagen destacada: haz clic en la foto que quieras', 2600);
  }
  else if (e.key === 'z' || e.key === 'Z') undo();
  else if (e.key === 'v' || e.key === 'V') { store.onlyPhotos = !store.onlyPhotos; save(); applyFilter(); }
  else if (e.key === 'r' || e.key === 'R') { store.onlyGood = !store.onlyGood; save(); applyFilter(); }
});
setInterval(() => { if (Object.keys(store.outbox).length) flush(); }, 15000);

(async () => {
  try {
    const [list, srv] = await Promise.all([
      fetch('/data/fotos.json', { cache: 'no-cache' }).then((r) => r.json()),
      fetch('/api/picks', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({ picks: {} })),
    ]);
    queue = list;
    serverDone = new Set(Object.keys(srv.picks || {}));
  } catch {
    $('#grid').innerHTML = '<p class="msg">No se ha podido cargar la lista de tramos.</p>';
    return;
  }
  flush();
  show();
})();
