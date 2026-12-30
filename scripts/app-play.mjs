/**
 * La guía dentro de la app de Google Play (android/): la compilación mete `PLAY_HEAD` al principio de todas las páginas.
 *
 * La app abre la guía con ?app=play y, si entra por un enlace, Android dice quién la abre en document.referrer. Se guarda en
 * sessionStorage, que es de cada ventana: el Chrome normal del mismo móvil no se entera.
 *  - No salen el café, «Hazte socio» ni el pedido de Topos Dirk: Google Play no deja enlazar pagos de fuera por contenido digital.
 *  - Se registra /sw.js, que enseña «Sin conexión»: sin él, Chrome cierra la app de golpe al abrirla sin cobertura.
 */
export const PACKAGE = 'cat.packrafting.riverguide';
export const HIDDEN = ['buymeacoffee.com', '/hazte-socio', '/topos-dirk-mapas'];
const css = `${HIDDEN.map((x) => `html.en-play a[href*="${x}"]`).join()},html.en-play .cp-cta>div:has(a[href*="/hazte-socio"]){display:none!important}`;
export const PLAY_HEAD = `<style>${css}</style><script>try{(function(d,l,s){if(/[?&]app=play(&|$)/.test(l.search)){s.setItem("rg-play",1);var u=new URL(l.href);u.searchParams.delete("app");history.replaceState(history.state,"",u)}else if(d.referrer.indexOf("android-app://${PACKAGE}")===0)s.setItem("rg-play",1);if(s.getItem("rg-play")){d.documentElement.classList.add("en-play");navigator.serviceWorker&&navigator.serviceWorker.register("/sw.js")}})(document,location,sessionStorage)}catch(e){}</script>`;

/** Detrás de <meta charset>, antes de cualquier otro script: en /t/<id>/ la página salta enseguida a la ficha. */
export function withPlay(html) {
  if (html.includes('"rg-play"')) return html;
  const m = /<meta charset="?[\w-]+"?\s*\/?>/i.exec(html);
  return m ? html.slice(0, m.index + m[0].length) + PLAY_HEAD + html.slice(m.index + m[0].length) : html;
}
