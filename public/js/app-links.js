// Enlaces que abren la app si está instalada (móvil).
// RiverApp: su web (www.riverapp.net) está asociada a la app Android «de.android.riverapp» (assetlinks.json con
// handle_all_urls), así que en Android abrimos el mismo enlace como intent dirigido a la app; si no está instalada
// o no reconoce la página, Chrome/Firefox/Samsung Internet abren la web (browser_fallback_url). En iOS el enlace
// normal ya sirve: si la app tiene el dominio asociado, el sistema la abre solo.
// whitewater.guide: su web no tiene página por tramo (cualquier dirección enseña la portada) y su app solo atiende enlaces de
// cuenta. Sus enlaces de tramo, que se guardan para saber cuál es, llevan a la app: la tienda del móvil o, en ordenador, las dos (Sergi, 29/12/2026).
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

const WW = /^https?:\/\/(www\.)?whitewater\.guide\/regions\//i;
export const STORES = { android: 'https://play.google.com/store/apps/details?id=guide.whitewater', ios: 'https://apps.apple.com/app/id1386125994' };
const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/** En ordenador: las dos tiendas, para elegir. */
function storesDialog() {
  const d = document.createElement('dialog');
  d.setAttribute('aria-labelledby', 'ww-app-t');
  d.style.cssText = 'border:0;border-radius:14px;padding:20px;max-width:min(400px,90vw);font:15px/1.5 system-ui,sans-serif;color:#1d2b33;background:#fff;box-shadow:0 10px 40px #0005';
  const btn = 'display:block;margin:8px 0;padding:11px 14px;border-radius:10px;background:#0d6e66;color:#fff;text-align:center;font-weight:600;text-decoration:none';
  d.innerHTML = `<h2 id="ww-app-t" style="margin:0 0 6px;font-size:19px">Ver en la app de whitewater.guide</h2>
    <p style="margin:0 0 12px">Su web no tiene página para cada tramo. Búscalo en la app por el nombre del río.</p>
    <a style="${btn}" href="${STORES.android}" target="_blank" rel="noopener">Google Play (Android)</a>
    <a style="${btn}" href="${STORES.ios}" target="_blank" rel="noopener">App Store (iPhone y iPad)</a>
    <form method="dialog" style="text-align:right;margin-top:10px"><button style="min-height:40px;padding:6px 14px;border:1px solid #b9c8d0;border-radius:9px;background:#fff;color:inherit;font:inherit;cursor:pointer">Cerrar</button></form>`;
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}
const toApp = (e) => {
  const a = e.target.closest?.('a[href]');
  if (!a || !WW.test(a.href)) return;
  if (android || ios) { a.href = STORES[android ? 'android' : 'ios']; return; } // sigue el toque normal, ya con la tienda
  e.preventDefault();
  storesDialog();
};
document.addEventListener('click', toApp, true);
document.addEventListener('auxclick', (e) => { if (e.button === 1) toApp(e); }, true);
