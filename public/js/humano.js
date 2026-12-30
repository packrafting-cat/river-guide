// Envíos sin cuenta: como fetch(), pero si el servidor pide comprobar que hay una persona (functions/_lib/escudo.js), abre la comprobación de
// Cloudflare (Turnstile), que casi siempre se resuelve sola, y repite el envío. Con cuenta, o sin las claves puestas en Cloudflare, no se carga nada.
// Los fallos llevan el código de Cloudflare: https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes/
const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let script = null, current = null;
const load = () => (script ||= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = SRC; s.async = true;
  s.onload = () => (window.turnstile ? ok(window.turnstile) : no(new Error('turnstile'))); s.onerror = () => no(new Error('turnstile'));
  document.head.append(s);
}).catch((e) => { script = null; throw e; }));
let styled = false;
function style() {
  if (styled) return; styled = true;
  const s = document.createElement('style');
  s.textContent = `.hm{box-sizing:border-box;width:min(360px,calc(100vw - 32px));border:0;border-radius:14px;padding:20px;background:#fff;color:#1d2b33;font:16px/1.5 system-ui,sans-serif;text-align:center}
.hm::backdrop{background:#0b2230aa}.hm h2{font-size:18px;line-height:1.3;margin:0 0 6px;color:inherit}.hm p{margin:0 0 12px;color:#52626c}.hm div{min-height:66px;display:grid;place-items:center}
.hm button{font:inherit;min-height:44px;padding:8px 16px;border:0;border-radius:8px;background:#e3ebef;color:#1d2b33;cursor:pointer}.hm .hm-ya{background:#0b4f6c;color:#fff}`;
  document.head.append(s);
}
/** → true si ya hay pase para enviar; 'apartar' si no se pudo comprobar y quien envía elige mandarlo igualmente (solo textos: conApartar). */
export function check(sitekey, conApartar = false) {
  return new Promise((done) => {
    style();
    const d = document.createElement('dialog'), from = document.activeElement; let id = null, over = false;
    d.className = 'hm'; d.setAttribute('aria-labelledby', 'hm-t');
    d.innerHTML = '<h2 id="hm-t">Comprobando que eres una persona</h2><p role="status">Tarda un momento. Es para frenar a los robots.</p><div></div><button type="button">Cancelar</button>';
    const say = (t) => { d.querySelector('p').textContent = t; };
    const fallo = (code) => {
      // 110200: el dominio no está autorizado en el widget; las demás, clave que no vale. No depende de quien envía.
      const nuestro = /^(1101|1102|4000)/.test(code), causa = nuestro ? 'es un fallo de configuración de la guía, no tuyo' : 'suele ser un bloqueador de anuncios';
      say(`No se ha podido comprobar: ${causa}. ${conApartar ? 'Puedes enviarlo igualmente, aunque tardaremos más en revisarlo.' : nuestro ? 'Entra con tu cuenta para enviarlo.' : 'Quítalo para esta página o entra con tu cuenta.'} (Código: ${code})`);
      if (!conApartar || d.querySelector('.hm-ya')) return;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'hm-ya'; b.textContent = 'Enviar igualmente'; b.onclick = () => end('apartar'); d.querySelector('button').before(b, ' ');
    };
    const end = (v) => { if (over) return; over = true; try { if (id !== null) window.turnstile.remove(id); } catch { /* ya no está */ } if (d.open) d.close(); d.remove(); from?.focus?.({ preventScroll: true }); done(v); };
    d.addEventListener('close', () => end(false)); d.querySelector('button').onclick = () => end(false);
    document.body.append(d); d.showModal();
    load().then((t) => {
      if (over) return;
      id = t.render(d.querySelector('div'), {
        sitekey, action: 'envio', theme: 'light', language: document.documentElement.lang || 'auto',
        callback: async (token) => {
          const r = await fetch('/api/humano', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) }).catch(() => null);
          if (r?.ok) { end(true); return; }
          say((await r?.json().catch(() => null))?.error || 'Sin conexión. Vuelve a intentarlo.'); if (!over) t.reset(id);
        },
        'error-callback': (code) => { fallo(code || 'sin código'); return true; },
      });
    }).catch((e) => fallo(e?.message === 'turnstile' ? 'no carga' : String(e?.message || e).slice(0, 120)));
  });
}
export async function enviar(url, opts) {
  const r = await fetch(url, opts);
  if (r.status !== 403) return r;
  const j = await r.clone().json().catch(() => null);
  if (j?.code !== 'humano' || !j.sitekey) return r;
  const ok = await (current ||= check(j.sitekey, !!j.apartar).finally(() => { current = null; }));
  return ok ? fetch(url, ok === 'apartar' ? { ...opts, headers: { ...opts?.headers, 'x-sin-comprobar': '1' } } : opts) : r;
}
