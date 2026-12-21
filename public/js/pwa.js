// Uso sin conexión (PWA). Se carga en todas las páginas públicas desde push.js.
//  - Registra el service worker (/sw.js), que guarda la web, los datos y los mosaicos de mapa ya vistos.
//  - Avisa cuando no hay conexión.
//  - En la ficha completa de un tramo añade «Guardar sin conexión»: copia la página, sus datos, el GPX y
//    la foto principal en la caché «rg-saved», que el service worker no recorta nunca.
//  - La lista de tramos guardados está en /sin-conexion/ (ver renderSavedList).
const KEY = 'rg-offline';
export const SAVED_CACHE = 'rg-saved';
const ok = 'serviceWorker' in navigator && 'caches' in window;

export function savedList() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function setSaved(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }

/** Guarda también lo que esta página cargó antes de que el service worker la controlara (primera visita). */
function warm() {
  if (navigator.serviceWorker.controller) return;
  navigator.serviceWorker.ready.then((r) => {
    const urls = [location.pathname, ...performance.getEntriesByType('resource').map((x) => x.name)]
      .filter((u) => { try { return new URL(u, location.href).origin === location.origin; } catch { return false; } });
    r.active?.postMessage({ type: 'warm', urls });
  }).catch(() => {});
}
if (ok) {
  const reg = () => navigator.serviceWorker.register('/sw.js').then(warm).catch(() => {});
  if (document.readyState === 'complete') reg(); else addEventListener('load', reg, { once: true });
}

/* ---------- Aviso de «sin conexión» ---------- */
function banner() {
  let b = document.getElementById('rg-offline-bar');
  if (navigator.onLine || /\/sin-conexion\/$/.test(location.pathname)) { b?.remove(); return; }
  if (b) return;
  b = document.createElement('div');
  b.id = 'rg-offline-bar';
  b.setAttribute('role', 'status');
  b.style.cssText = 'position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:3000;'
    + 'background:#0b2230;color:#fff;padding:9px 14px;border-radius:10px;font:600 14px/1.3 system-ui,sans-serif;'
    + 'box-shadow:0 4px 18px rgba(0,0,0,.3);max-width:calc(100vw - 28px);text-align:center';
  const a = document.createElement('a');
  a.href = (window.rgPath || ((p) => p))('/sin-conexion/');
  a.style.color = '#7fe0d9';
  a.textContent = 'Tramos guardados';
  b.append('Sin conexión: ves lo que ya estaba guardado. ', a);
  document.body.append(b);
}
addEventListener('online', banner);
addEventListener('offline', banner);
if (document.body) banner(); else addEventListener('DOMContentLoaded', banner, { once: true });

/* ---------- Guardar un tramo ---------- */
/** Direcciones que necesita la ficha completa de un tramo para verse sin conexión. */
function tramoUrls(id) {
  const urls = new Set([
    location.pathname,
    `/data/sections/${encodeURIComponent(id)}.json`,
    `/data/tracks/${encodeURIComponent(id)}.json`,
    '/data/index.json', '/data/tracks-all.json', '/data/pendientes.json',
  ]);
  for (const a of document.querySelectorAll('a[href*="/api/gpx/"]')) {
    try { const u = new URL(a.href, location.href); if (u.origin === location.origin) urls.add(u.pathname); } catch { /* nada */ }
  }
  return [...urls];
}
function tramoImages() {
  const out = new Set();
  const og = document.querySelector('meta[property="og:image"]')?.content;
  if (og) out.add(og);
  const hero = document.querySelector('.tr-hero')?.getAttribute('style') || '';
  const m = hero.match(/url\(['"]?([^'")]+)/);
  if (m) out.add(m[1]);
  return [...out].filter((u) => /^https:\/\/lh\d\.googleusercontent\.com\//.test(u));
}

async function saveTramo(id, title) {
  const cache = await caches.open(SAVED_CACHE);
  let n = 0;
  for (const u of tramoUrls(id)) {
    try { const r = await fetch(u, { cache: 'no-cache' }); if (r.ok) { await cache.put(u, r); n++; } } catch { /* sin conexión */ }
  }
  for (const u of tramoImages()) {
    try { const r = await fetch(u, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' }); if (r.ok) await cache.put(u, r); } catch { /* sin CORS: se omite */ }
  }
  if (!n) throw new Error('No se pudo guardar');
  try { await navigator.storage?.persist?.(); } catch { /* el navegador decide */ }
  const list = savedList();
  list[id] = { t: title, u: location.pathname, at: new Date().toISOString() };
  setSaved(list);
}

export async function removeTramo(id) {
  const list = savedList();
  const it = list[id];
  delete list[id];
  setSaved(list);
  if (!('caches' in window)) return;
  const cache = await caches.open(SAVED_CACHE);
  const keep = new Set(Object.keys(list).length ? ['/data/index.json', '/data/tracks-all.json', '/data/pendientes.json'] : []);
  for (const req of await cache.keys()) {
    const p = new URL(req.url).pathname;
    if (keep.has(p)) continue;
    if (p === it?.u || p.includes(`/${encodeURIComponent(id)}.json`) || (!Object.keys(list).length)) await cache.delete(req);
  }
}

function addSaveButton() {
  const data = (() => { try { return JSON.parse(document.getElementById('tramo-data')?.textContent || 'null'); } catch { return null; } })();
  const bar = document.querySelector('.tr-actions');
  if (!data?.id || !bar || bar.querySelector('[data-offline-save]')) return;
  const title = (document.querySelector('.tr-head h1')?.textContent || data.id).replace(/\s+/g, ' ').trim();
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn';
  btn.dataset.offlineSave = '';
  const paint = () => {
    const saved = !!savedList()[data.id];
    btn.textContent = saved ? '✓ Guardado sin conexión' : '⬇ Guardar sin conexión';
    btn.title = saved
      ? 'Este tramo se puede abrir sin conexión. Pulsa para quitarlo.'
      : 'Guarda la ficha, el GPX y la foto para verlos sin cobertura. El mapa se ve en las zonas y zooms que ya hayas mirado.';
    btn.setAttribute('aria-pressed', String(saved));
  };
  paint();
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const was = !!savedList()[data.id];
    btn.textContent = was ? 'Quitando…' : 'Guardando…';
    try {
      if (was) await removeTramo(data.id); else await saveTramo(data.id, title);
    } catch {
      btn.textContent = 'No se pudo guardar';
      setTimeout(paint, 2500);
      btn.disabled = false;
      return;
    }
    btn.disabled = false;
    paint();
  });
  bar.append(btn);
}
if (ok) {
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', addSaveButton, { once: true });
  else addSaveButton();
}

/* ---------- Lista de tramos guardados (/sin-conexion/) ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtMB = (b) => `${(b / 1048576).toLocaleString(document.documentElement.lang || 'es', { maximumFractionDigits: 1 })} MB`;

export async function renderSavedList(root) {
  if (!ok) { root.innerHTML = '<p class="muted">Este navegador no permite guardar la guía para usarla sin conexión.</p>'; return; }
  const list = Object.entries(savedList()).sort((a, b) => a[1].t.localeCompare(b[1].t, 'es'));
  const cache = await caches.open(SAVED_CACHE);
  const rows = await Promise.all(list.map(async ([id, it]) => ({ id, ...it, ready: !!(await cache.match(it.u)) })));
  const p = window.rgPath || ((x) => x);
  root.innerHTML = rows.length
    ? `<ul class="off-list">${rows.map((r) => `<li><a href="${esc(p(r.u))}">${esc(r.t)}</a>${r.ready ? '' : ' <span class="muted">(incompleto: vuelve a guardarlo con conexión)</span>'}
        <button type="button" class="btn-link" data-off-rm="${esc(r.id)}">Quitar</button></li>`).join('')}</ul>`
    : '<p class="muted">Aún no has guardado ningún tramo. Abre la ficha completa de un tramo y pulsa «⬇ Guardar sin conexión».</p>';
  root.onclick = async (e) => {
    const b = e.target.closest('[data-off-rm]');
    if (!b) return;
    b.disabled = true;
    await removeTramo(b.dataset.offRm);
    renderSavedList(root);
  };
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const use = document.getElementById('off-usage');
  if (use && est?.usage != null) use.textContent = `Espacio usado por la guía en este dispositivo: ${fmtMB(est.usage)}.`;
}
