// Dispositivos del equipo: sus visitas se cuentan aparte (interruptor en /admin/estadisticas/).
// La marca se pone al entrar en /admin/ o con ?interno=1 (con ?interno=0 se quita). No dice de quién es el dispositivo.
const KEY = 'rg-equipo';
export function markTeam(on = true) {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); return true; } catch { return false; }
}
export const isTeam = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

/** ?interno=1 o ?interno=0. El parámetro se quita de la dirección para no marcar a otra persona al compartirla. → true, false o null */
export function readMark(url) {
  const v = new URL(url).searchParams.get('interno');
  return v === '1' ? true : v === '0' ? false : null;
}
export const withoutMark = (url) => { const u = new URL(url); u.searchParams.delete('interno'); return u.pathname + u.search + u.hash; };

/** Es un envío del medidor de Cloudflare Web Analytics. */
export const isRum = (url) => /\/cdn-cgi\/rum(?:[?#]|$)/.test(String(url?.url ?? url ?? ''));
/** Cloudflare no sabe quién es del equipo: en estos dispositivos no se le mandan datos. Tiene que ir antes de que mida (al cargar la página). */
export function muteRum(w = window) {
  const { navigator: nav, fetch: get, XMLHttpRequest: X } = w;
  const beacon = nav.sendBeacon?.bind(nav);
  if (beacon) nav.sendBeacon = (url, data) => (isRum(url) ? true : beacon(url, data));
  if (get) w.fetch = function (url, ...rest) { return isRum(url) ? Promise.resolve(new w.Response(null, { status: 204 })) : get.call(this ?? w, url, ...rest); };
  if (X) {
    const { open, send } = X.prototype, muted = new WeakSet();
    X.prototype.open = function (method, url, ...rest) { if (isRum(url)) muted.add(this); else muted.delete(this); return open.call(this, method, url, ...rest); };
    X.prototype.send = function (...a) { return muted.has(this) ? undefined : send.apply(this, a); };
  }
}

export function notice(on, saved) {
  const el = document.createElement('p');
  el.setAttribute('role', 'status');
  el.style.cssText = 'position:fixed;z-index:9999;left:16px;right:16px;bottom:24px;max-width:420px;margin:0 auto;padding:12px 16px;border-radius:8px;background:#0b2230;color:#fff;font:16px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px #0006';
  el.textContent = !saved ? 'Este navegador no deja guardar la marca del equipo.' : on ? 'Navegador marcado: tus visitas se cuentan como del equipo.' : 'Marca del equipo quitada de este navegador.';
  document.body.append(el);
  setTimeout(() => el.remove(), 6000);
}
