/* The River Guide by Packrafting.cat · service worker
 * 1. Uso sin conexión (PWA): guarda la web, los datos y los mosaicos de mapa ya vistos.
 * 2. Avisos de rutas nuevas (Web Push).
 *
 * Cachés:
 *  - rg-shell-<v>  : la estructura de la web (HTML base, CSS, JS, Leaflet, iconos). Se renueva con cada versión.
 *  - rg-pages      : páginas visitadas (máx. PAGES_MAX).
 *  - rg-data       : JSON de /data/ y respuestas GET de /api/flow y /api/gpx (máx. DATA_MAX, salvo los básicos).
 *  - rg-img        : fotos de las fichas (máx. IMG_MAX).
 *  - rg-tiles      : mosaicos de mapa ya vistos (máx. TILES_MAX). No se descargan zonas por adelantado:
 *                    las políticas de OpenStreetMap y OpenTopoMap no lo permiten.
 *  - rg-saved      : tramos guardados a mano con «Guardar sin conexión» (public/js/pwa.js). Nunca se recorta.
 */
const VERSION = 'v2';
const SHELL = `rg-shell-${VERSION}`;
const KEEP = new Set([SHELL, 'rg-pages', 'rg-data', 'rg-img', 'rg-tiles', 'rg-saved']);
const PAGES_MAX = 80;
const DATA_MAX = 400;
const IMG_MAX = 250;
const TILES_MAX = 3000;
const NET_TIMEOUT = 4000; // ms: con mala cobertura, pasado este tiempo se usa lo guardado

const OFFLINE_PAGE = '/sin-conexion/';
const PRECACHE = [
  '/', '/guia/', OFFLINE_PAGE, '/manifest.webmanifest',
  '/data/index.json', '/data/meta.json', '/data/tracks-all.json',
  '/css/app.css', '/css/guia.css', '/css/tramo.css', '/css/rio.css', '/css/flow.css', '/css/engagement.css',
  '/js/map.js', '/js/guia.js', '/js/tramo.js', '/js/rio.js', '/js/push.js', '/js/pwa.js', '/js/lang.js',
  '/js/config.js', '/js/data.js', '/js/settings.js', '/js/i18n-core.js', '/js/i18n-runtime.js',
  '/vendor/leaflet/leaflet.js', '/vendor/leaflet/leaflet.css',
  '/vendor/markercluster/leaflet.markercluster.js', '/vendor/markercluster/MarkerCluster.css',
  '/img/icon-192.png', '/img/icon-512.png',
];
// Básicos que no se recortan de rg-data.
const DATA_CORE = new Set(['/data/index.json', '/data/meta.json', '/data/tracks-all.json']);
const TILE_HOSTS = /(^|\.)tile\.openstreetmap\.org$|(^|\.)tile\.opentopomap\.org$|^server\.arcgisonline\.com$/;
const IMG_HOSTS = /^lh\d\.googleusercontent\.com$/;
// Logo de la cabecera (Ghost): se guarda aunque el servidor no permita CORS (una sola respuesta opaca).
const LOGO_HOST = /^storage\.ghost\.io$/;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    // Uno a uno: si falta algún archivo la instalación no falla.
    await Promise.all(PRECACHE.map((u) => fetch(u, { cache: 'no-cache' }).then((r) => (r.ok ? c.put(u, r) : null)).catch(() => null)));
  })());
});

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('rg-') && !KEEP.has(k)) await caches.delete(k);
  await self.clients.claim();
})()));

/* La primera visita se carga antes de que el service worker controle la página: pwa.js envía aquí
 * la lista de archivos que la página ya usó (módulos JS, CSS, datos) para guardarlos también. */
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'warm' || !Array.isArray(e.data.urls)) return;
  e.waitUntil((async () => {
    for (const raw of e.data.urls.slice(0, 200)) {
      let u; try { u = new URL(raw, self.location.origin); } catch { continue; }
      if (u.origin !== self.location.origin) continue;
      const p = u.pathname;
      const name = p.startsWith('/data/') ? 'rg-data'
        : /^\/(js|css|i18n|vendor|img|fonts)\//.test(p) ? SHELL
        : (p.endsWith('/') && !p.startsWith('/admin/')) ? 'rg-pages' : null;
      if (!name || await caches.match(u.href)) continue;
      try { const r = await fetch(u.href, { cache: 'no-cache' }); if (r.ok) await (await caches.open(name)).put(u.href, r); } catch { /* sin red */ }
    }
  })());
});

/* ---------- Utilidades ---------- */
function withTimeout(p, ms) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout')), ms);
    p.then((v) => { clearTimeout(t); res(v); }, (err) => { clearTimeout(t); rej(err); });
  });
}
const trimming = new Set();
async function trim(name, max, keep) {
  if (trimming.has(name)) return;
  trimming.add(name);
  try {
    const c = await caches.open(name);
    const keys = await c.keys();
    let extra = keys.length - max;
    for (const k of keys) { // las más antiguas primero
      if (extra <= 0) break;
      if (keep && keep(new URL(k.url))) continue;
      await c.delete(k);
      extra--;
    }
  } finally { trimming.delete(name); }
}
async function put(name, req, res, max, keep) {
  try {
    const c = await caches.open(name);
    await c.put(req, res);
    if (max) trim(name, max, keep);
  } catch { /* cuota llena o respuesta no guardable */ }
}
/** Busca en todas las cachés; para JS/CSS y la portada, también sin la parte ?… de la dirección. */
async function fromCache(req, loose) {
  return (await caches.match(req)) || (loose ? await caches.match(req, { ignoreSearch: true }) : undefined);
}

/** Red primero (con tiempo límite) y, si falla, lo guardado. */
async function networkFirst(e, name, { max, keep, loose, timeout = NET_TIMEOUT } = {}) {
  const net = fetch(e.request).then((r) => {
    if (r.ok) e.waitUntil(put(name, e.request, r.clone(), max, keep));
    return r;
  });
  try {
    return await withTimeout(net, timeout);
  } catch {
    const hit = await fromCache(e.request, loose);
    if (hit) return hit;
    return net; // sin copia: esperar a la red aunque tarde
  }
}

/** Caché primero; si no está, red y se guarda. */
async function cacheFirst(e, name, max, cors, opaqueOk) {
  const hit = await caches.match(e.request.url);
  if (hit) return hit;
  try {
    // Los mosaicos y fotos llegan como <img> sin CORS (respuesta «opaca», ocupa mucho en la cuota):
    // se piden con CORS para guardarlos con su tamaño real. Si el servidor no lo permite, se sirven sin guardar.
    const r = cors ? await fetch(e.request.url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' }) : await fetch(e.request);
    if (r.ok) e.waitUntil(put(name, e.request.url, r.clone(), max));
    return r;
  } catch {
    if (!cors) throw new Error('sin conexión');
    const r = await fetch(e.request);
    if (opaqueOk && (r.ok || r.type === 'opaque')) e.waitUntil(put(name, e.request.url, r.clone(), max));
    return r;
  }
}

async function navigate(e) {
  const url = new URL(e.request.url);
  try {
    return await networkFirst(e, 'rg-pages', { max: PAGES_MAX, timeout: NET_TIMEOUT });
  } catch {
    // Sin red: la página guardada (la del mapa sirve para cualquier /?t=…), si no, la página sin conexión.
    const hit = (await caches.match(e.request, { ignoreSearch: true }))
      || (url.pathname.endsWith('/') ? null : await caches.match(url.pathname + '/'))
      || (await caches.match(OFFLINE_PAGE));
    return hit || new Response('Sin conexión', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    const p = url.pathname;
    if (p.startsWith('/admin/') || p === '/sw.js') return; // siempre de la red
    if (p.startsWith('/api/')) {
      if (p.startsWith('/api/flow') || p.startsWith('/api/gpx/')) e.respondWith(networkFirst(e, 'rg-data', { max: DATA_MAX }));
      return; // el resto de la API, siempre de la red
    }
    if (req.mode === 'navigate') return e.respondWith(navigate(e));
    if (p.startsWith('/data/')) return e.respondWith(networkFirst(e, 'rg-data', { max: DATA_MAX, keep: (u) => DATA_CORE.has(u.pathname) }));
    if (p.startsWith('/js/') || p.startsWith('/css/') || p.startsWith('/i18n/')) return e.respondWith(networkFirst(e, SHELL, { loose: true }));
    if (p.startsWith('/vendor/') || p.startsWith('/img/') || p.startsWith('/fonts/')) return e.respondWith(cacheFirst(e, SHELL));
    return; // otras rutas: comportamiento normal del navegador
  }
  if (TILE_HOSTS.test(url.hostname)) return e.respondWith(cacheFirst(e, 'rg-tiles', TILES_MAX, true));
  if (IMG_HOSTS.test(url.hostname)) return e.respondWith(cacheFirst(e, 'rg-img', IMG_MAX, true));
  if (LOGO_HOST.test(url.hostname) && /Logo/i.test(url.pathname)) return e.respondWith(cacheFirst(e, 'rg-img', IMG_MAX, true, true));
});

/* ---------- Avisos de rutas nuevas (Web Push) ---------- */
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let m = null;
    try { if (e.data) m = e.data.json(); } catch { /* push sin contenido */ }
    if (!m) {
      try {
        const sub = await self.registration.pushManager.getSubscription();
        const q = sub ? `?endpoint=${encodeURIComponent(sub.endpoint)}` : '';
        m = await (await fetch('/api/push/latest' + q, { cache: 'no-store' })).json();
      } catch { /* sin conexión */ }
    }
    m = m || { title: 'The River Guide', body: 'Hay novedades en la guía de ríos de Packrafting.cat', url: '/' };
    await self.registration.showNotification(m.title, {
      body: m.body,
      icon: '/img/icon-192.png',
      // Icono pequeño de la barra de Android: silueta blanca sobre transparente (si es de color sale un cuadrado).
      badge: '/img/badge-96.png',
      tag: 'river-guide-' + (m.id || 'aviso'),
      data: { url: m.url || '/' },
      // Botón propio para que la acción principal vaya antes que las del navegador (p. ej. «Darse de baja»).
      actions: [{ action: 'abrir', title: 'Ver en la guía' }],
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) if (w.url === url && 'focus' in w) return w.focus();
    return self.clients.openWindow(url);
  })());
});
