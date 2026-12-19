// Enlaces que abren la app si está instalada (móvil).
// RiverApp: su web (www.riverapp.net) está asociada a la app Android «de.android.riverapp» (assetlinks.json con
// handle_all_urls), así que en Android abrimos el mismo enlace como intent dirigido a la app; si no está instalada
// o no reconoce la página, Chrome/Firefox/Samsung Internet abren la web (browser_fallback_url). En iOS el enlace
// normal ya sirve: si la app tiene el dominio asociado, el sistema la abre solo.
// whitewater.guide: su app solo atiende enlaces de cuenta (código abierto, useLinking.ts), no de tramos → se deja la web.
const APPS = [
  { re: /^https?:\/\/(www\.)?riverapp\.net\//i, pkg: 'de.android.riverapp', host: 'www.riverapp.net' },
];
const android = /Android/i.test(navigator.userAgent);

function intentUrl(href, app) {
  const u = new URL(href);
  return `intent://${app.host}${u.pathname}${u.search}#Intent;scheme=https;package=${app.pkg};S.browser_fallback_url=${encodeURIComponent(u.href)};end`;
}

if (android) {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]');
    if (!a) return;
    const app = APPS.find((x) => x.re.test(a.href));
    if (!app) return;
    e.preventDefault();
    location.href = intentUrl(a.href, app);
  }, true);
}
