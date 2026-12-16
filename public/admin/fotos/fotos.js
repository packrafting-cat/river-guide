// Asistente de imágenes destacadas: un tramo cada vez, clic en una foto = elegida y siguiente.
// Los álbumes de los próximos tramos se cargan por adelantado para que nunca haya que esperar.
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'rg-fotos-v1';
const AHEAD = 4; // tramos que se preparan por adelantado
const THUMB = '=w400-h300-c'; // miniatura recortada
const FULL = '=w2048-h2048-no-gm'; // lo que se guarda: imagen directa, sin recorte

const store = (() => {
  try { return JSON.parse(localStorage.getItem(KEY)) || { picks: {}, skipped: {}, history: [] }; }
  catch { return { picks: {}, skipped: {}, history: [] }; }
})();
store.onlyPhotos = store.onlyPhotos ?? true;
store.onlyGood = store.onlyGood ?? true;
// Recomendada: foto (no vídeo) apaisada (≥ 4:3) y de al menos 1200 px de ancho. Queda bien en la
// ficha, en la página completa y en la tarjeta de redes (1200×630, recortada por el centro).
const good = (p) => !p.v && p.w >= 1200 && p.w / p.h >= 1.3;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* sin almacenamiento */ } };

let queue = [];
let pos = 0;
const albumCache = new Map(); // enlace → Promise<{title, photos}>

function loadAlbum(u) {
  if (!albumCache.has(u)) {
    albumCache.set(u, fetch(`/api/album?v=2&u=${encodeURIComponent(u)}`).then((r) => r.json()).catch(() => ({ error: 'sin conexión', photos: [] })));
  }
  return albumCache.get(u);
}
async function prepare(item) {
  if (!item) return;
  const albums = await Promise.all(item.albums.map(loadAlbum));
  // Precarga de las primeras miniaturas en el navegador.
  albums.flatMap((a) => a.photos || []).slice(0, 24).forEach((p) => { new Image().src = p.u + THUMB; });
}
const pending = () => queue.filter((x) => !store.picks[x.row] && !store.skipped[x.row]);

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, 1800);
}

function progress() {
  const done = Object.keys(store.picks).length;
  const left = pending().length;
  $('#count').textContent = done;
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
    $('#grid').innerHTML = '<p class="msg">No quedan tramos por elegir. Pulsa «Copiar elegidas» y pégalo en el chat.</p>';
    return;
  }
  const state = { 1: ['s1', 'Publicado en el blog'], 2: ['s2', 'Borrador en el blog'], 0: ['s0', 'Sin artículo'] }[item.b];
  $('#state').className = `tag ${state[0]}`;
  $('#state').textContent = state[1];
  $('#name').textContent = `${item.r}${item.s ? ` · ${item.s}` : ''}`;
  $('#meta').innerHTML = `Fila ${item.row}${item.page ? ` · <a href="${esc(item.page)}" target="_blank" rel="noopener">ficha</a>` : ''} · ${item.albums.map((a, i) => `<a href="${esc(a)}" target="_blank" rel="noopener">álbum${item.albums.length > 1 ? ` ${i + 1}` : ''}</a>`).join(' · ')}`;
  $('#grid').innerHTML = '<p class="msg">Cargando el álbum…</p>';
  const albums = await Promise.all(item.albums.map(loadAlbum));
  if (pending()[0] !== item) return; // el usuario ya ha pasado al siguiente
  let html = '';
  albums.forEach((a, i) => {
    const ps = a.photos || [];
    const nv = ps.filter((p) => p.v).length;
    if (albums.length > 1 || a.title) html += `<h2>${esc(a.title || `Álbum ${i + 1}`)} · ${ps.length - nv} fotos${nv ? ` y ${nv} vídeos` : ''}</h2>`;
    if (a.error) html += `<p class="msg">No se ha podido leer este álbum (${esc(a.error)}). Ábrelo con el enlace de arriba o pulsa «Saltar».</p>`;
    for (const p of a.photos || []) {
      html += `<button type="button" class="ph${p.v ? ' is-video' : ''}${good(p) ? ' good' : ''}" data-u="${esc(p.u)}" title="${p.v ? 'Vídeo · ' : ''}${p.w}×${p.h}">${p.v ? '<span class="video">▶ vídeo</span>' : good(p) ? '<span class="ok">✓</span>' : ''}<img loading="lazy" src="${esc(p.u + THUMB)}" alt="" referrerpolicy="no-referrer"><span class="dims">${p.w}×${p.h}</span>${p.h > p.w ? '<span class="portrait">vertical</span>' : ''}</button>`;
    }
  });
  if (!albums.some((a) => (a.photos || []).length) && !albums.some((a) => a.error)) html += '<p class="msg">El álbum está vacío. Pulsa «Saltar».</p>';
  $('#grid').innerHTML = html;
  applyFilter();
  window.scrollTo({ top: 0 });
}

function pick(u) {
  const item = pending()[0];
  if (!item) return;
  store.picks[item.row] = { url: u + FULL, id: item.id, name: `${item.r}${item.s ? ` · ${item.s}` : ''}` };
  store.history.push(item.row);
  save();
  toast(`✓ ${item.r}${item.s ? ` · ${item.s}` : ''}`);
  show();
}
function skip() {
  const item = pending()[0];
  if (!item) return;
  store.skipped[item.row] = 1;
  store.history.push(item.row);
  save();
  show();
}
function undo() {
  const row = store.history.pop();
  if (row == null) return;
  delete store.picks[row];
  delete store.skipped[row];
  // El deshecho vuelve a ser el primero.
  queue = [queue.find((x) => x.row === row), ...queue.filter((x) => x.row !== row)].filter(Boolean);
  save();
  show();
}

async function copy() {
  const lines = Object.entries(store.picks).map(([row, p]) => `${row}\t${p.url}`);
  if (!lines.length) { toast('Todavía no has elegido ninguna'); return; }
  const text = `Imágenes destacadas elegidas (fila → URL), ${lines.length}:\n${lines.join('\n')}`;
  try { await navigator.clipboard.writeText(text); toast(`Copiadas ${lines.length}. Pégalas en el chat.`); }
  catch {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = 'imagenes-destacadas.txt';
    a.click();
    toast('Descargado imagenes-destacadas.txt');
  }
}

$('#grid').addEventListener('click', (e) => {
  const b = e.target.closest('.ph');
  if (!b) return;
  if (e.shiftKey) { zoom(b.dataset.u); return; }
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
function applyFilter() {
  const g = $('#grid');
  // Si en este tramo no hay ninguna recomendada, se muestran todas (avisando).
  const anyGood = !!g.querySelector('.ph.good');
  g.classList.toggle('only-photos', store.onlyPhotos);
  g.classList.toggle('only-good', store.onlyGood && anyGood);
  $('#onlyPhotos').checked = store.onlyPhotos;
  $('#onlyGood').checked = store.onlyGood;
  g.querySelector('.no-good')?.remove();
  if (store.onlyGood && !anyGood && g.querySelector('.ph')) {
    g.insertAdjacentHTML('afterbegin', '<p class="msg no-good">Este álbum no tiene fotos apaisadas de 1200 px o más: se muestran todas.</p>');
  }
}
$('#onlyGood').addEventListener('change', (e) => { store.onlyGood = e.target.checked; save(); applyFilter(); });
$('#onlyPhotos').addEventListener('change', (e) => { store.onlyPhotos = e.target.checked; save(); applyFilter(); });
$('#skip').addEventListener('click', skip);
$('#undo').addEventListener('click', undo);
$('#copy').addEventListener('click', copy);
document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea')) return;
  if (e.key === 'Escape') $('#zoom').hidden = true;
  else if (e.key === 's' || e.key === 'S') skip();
  else if (e.key === 'z' || e.key === 'Z') undo();
  else if (e.key === 'v' || e.key === 'V') { store.onlyPhotos = !store.onlyPhotos; save(); applyFilter(); }
  else if (e.key === 'r' || e.key === 'R') { store.onlyGood = !store.onlyGood; save(); applyFilter(); }
});

(async () => {
  try {
    queue = await (await fetch('/data/fotos.json', { cache: 'no-cache' })).json();
  } catch {
    $('#grid').innerHTML = '<p class="msg">No se ha podido cargar la lista de tramos.</p>';
    return;
  }
  show();
})();
