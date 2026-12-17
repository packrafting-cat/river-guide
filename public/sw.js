/* The River Guide by Packrafting.cat · service worker (avisos de rutas nuevas). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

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
      badge: '/img/favicon-32.png',
      tag: 'river-guide-' + (m.id || 'aviso'),
      data: { url: m.url || '/' },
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
