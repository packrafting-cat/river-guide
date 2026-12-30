/* The River Guide by Packrafting.cat · service worker (avisos de rutas nuevas y «Sin conexión»). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(Promise.all([self.clients.claim(), self.registration.navigationPreload?.enable()])));

// Sin red (o si el servidor falla), una página propia en lugar del error del navegador. No guarda nada de la guía. En la app de
// Google Play hace falta: Chrome la cierra de golpe si la primera página no contesta (blog.chromium.org, «quality criteria for PWAs»).
const OFFLINE = {
  es: ['Sin conexión', 'La guía necesita internet para enseñar mapas y caudales. En cuanto tengas cobertura, vuelve a intentarlo.', 'Reintentar'],
  en: ['No connection', 'The guide needs the internet to show maps and flows. Try again as soon as you have coverage.', 'Try again'],
  ca: ['Sense connexió', 'La guia necessita internet per ensenyar mapes i cabals. Quan tinguis cobertura, torna-ho a provar.', 'Torna-ho a provar'],
  fr: ['Pas de connexion', 'Le guide a besoin d’internet pour afficher cartes et débits. Réessayez dès que vous avez du réseau.', 'Réessayer'],
  it: ['Nessuna connessione', 'La guida ha bisogno di internet per mostrare mappe e portate. Riprova appena hai campo.', 'Riprova'],
  pl: ['Brak połączenia', 'Przewodnik potrzebuje internetu, aby pokazać mapy i przepływy. Spróbuj ponownie, gdy wróci zasięg.', 'Spróbuj ponownie'],
};
function offline(url) {
  const inUrl = new URL(url).pathname.split('/')[1], lang = OFFLINE[inUrl] ? inUrl : 'es', [title, text, again] = OFFLINE[lang];
  return new Response(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0b2230"><title>${title} · The River Guide</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#0b2230;color:#fff;font:17px/1.5 system-ui,sans-serif;text-align:center}main{padding:24px;max-width:340px}b{color:#ff7a2f;font-size:20px}h1{margin:18px 0 8px;font-size:28px}p{color:#d5e3e9}button{margin-top:14px;min-height:50px;padding:0 28px;border:0;border-radius:12px;background:#ff7a2f;color:#1b1207;font:700 17px system-ui,sans-serif}</style>
<main><b>The River Guide</b><h1>${title}</h1><p>${text}</p><button onclick="location.reload()">${again}</button></main><script>addEventListener('online',()=>location.reload())</script></html>`, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate' || e.request.method !== 'GET') return;
  e.respondWith((async () => {
    try {
      const r = (await e.preloadResponse) || await fetch(e.request);
      return r.status >= 500 ? offline(e.request.url) : r;
    } catch { return offline(e.request.url); }
  })());
});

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
      data: { url: m.url || '/', ref: m.ref || '' },
      // Botón propio para que la acción principal vaya antes que las del navegador (p. ej. «Darse de baja»).
      actions: [{ action: 'abrir', title: 'Ver en la guía' }],
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const d = e.notification.data || {}, to = new URL(d.url || '/', self.location.origin);
  // La página que se abre lo da por leído en la campana (js/mensajes.js) y quita el parámetro.
  if (d.ref && to.origin === self.location.origin) to.searchParams.set('leido', d.ref);
  const url = to.href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) if (w.url === url && 'focus' in w) return w.focus();
    return self.clients.openWindow(url);
  })());
});
