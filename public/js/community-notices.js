// Avisos privados de aceptación de aportaciones. No activa avisos generales.
import { enable, pushState, pushSupport, invalidatePushState } from './push.js?v=3';

async function preference(cid, endpoint, on) {
  const r = await fetch('/api/community/notice-preference', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cid, endpoint, ...(typeof on === 'boolean' ? { on } : {}) }),
    cache: 'no-store',
  });
  const j = await r.json();
  if (!r.ok) throw Error(j.limit ? 'Has alcanzado el límite de dispositivos.' : (j.error || 'No se pudo guardar el aviso.'));
  return j.subscribed;
}

/*
 * Encendido de serie (Sergi, 2/1/2027). Lo que no se puede saltar es el permiso del navegador: si ya lo tiene, se enciende solo; si no lo ha
 * dado nunca, se pide una vez, justo después de enviar algo. A quien lo apaga no se le vuelve a encender.
 */
const OFF = 'rg-avisos-aport-no', ASKED = 'rg-avisos-pedido';
const flag = (k) => { try { return localStorage.getItem(k) === '1'; } catch { return true; } };
const mark = (k, on) => { try { if (on) localStorage.setItem(k, '1'); else localStorage.removeItem(k); } catch { /* sin almacenamiento */ } };
/** Apunta si lo ha apagado él: entonces no se enciende solo nunca más en este dispositivo. */
export const keepOff = (off) => mark(OFF, off);
/** La dirección de avisos de este dispositivo si se puede encender sin que toque nada más, o ''. ask: acaba de enviar algo, se le puede pedir permiso. */
export async function autoEndpoint(ask = false) {
  if (pushSupport() !== 'ok' || flag(OFF)) return '';
  if (Notification.permission === 'default') {
    // Sin una pulsación reciente el navegador lo rechaza o lo esconde, y a quien ya dijo que ahora no, no se le insiste.
    if (!ask || flag(ASKED) || !navigator.userActivation?.isActive) return '';
    mark(ASKED, true);
    return enable(false).then((s) => s.endpoint, () => '');
  }
  // Con permiso pero sin suscripción, es que quitó todos los avisos; sin «aportaciones», que apagó estos en la campana.
  const st = await pushState();
  return st.subscribed && st.endpoint && st.kinds?.includes('aportaciones') ? st.endpoint : '';
}
/** Lo enciende si se puede. → ¿queda encendido en este dispositivo? */
export async function autoTell(cid, ask = false) {
  const ep = await autoEndpoint(ask);
  if (!ep) return told(cid);
  const ok = await preference(cid, ep) || await preference(cid, ep, true);
  invalidatePushState();
  return ok;
}

/** ¿Este dispositivo ya recibe el aviso de lo que ha enviado? */
export async function told(cid) { const st = await pushState(); return !!(st.subscribed && st.endpoint && await preference(cid, st.endpoint)); }
/** Activa en este dispositivo el aviso de lo que se ha enviado. Lanza 'denied' o 'dismissed' si no se da permiso. */
export async function tellMe(cid) {
  const { endpoint } = await enable(false), ok = await preference(cid, endpoint, true);
  keepOff(false);
  invalidatePushState();
  return ok;
}

/** Se presenta tras enviar una propuesta y en Mi guía. ask: pedir el permiso ya, si nunca se ha pedido (tras enviar; en «Mi guía», no). */
export function mountCommunityNotices(container, cid, { ask = true } = {}) {
  if (!container) return;
  const panel = document.createElement('div');
  panel.className = 'cm-notice-pref';
  panel.innerHTML = '<p class="muted"><small>Recibe un aviso privado aquí cuando aceptemos tus aportaciones. No activa los avisos generales de rutas nuevas.</small></p><button class="btn" type="button" disabled>🔔 Comprobando avisos…</button><p class="muted" role="status"></p>';
  container.insertBefore(panel, container.querySelector(':scope > [data-close], :scope > button[type="button"]'));
  const btn = panel.querySelector('button'), msg = panel.querySelector('[role=status]');
  let on = false;
  const paint = () => { btn.classList.toggle('primary', !on); btn.textContent = on ? '🔕 Desactivar avisos de mis propuestas' : '🔔 Avisarme cuando acepten mis propuestas'; btn.disabled = false; };
  const support = pushSupport();
  if (support !== 'ok') {
    btn.hidden = true;
    msg.textContent = support === 'ios' ? 'En iPhone o iPad, añade la guía a la pantalla de inicio y abre desde allí para recibir avisos.' : 'Este navegador no admite avisos. Puedes consultar el estado en Mi guía.';
    return;
  }
  // Mientras el navegador pregunta se espera lo que haga falta; si no, tres segundos como mucho.
  const asking = ask && Notification.permission === 'default';
  Promise.race([autoTell(cid, ask), ...(asking ? [] : [new Promise((resolve) => { setTimeout(() => resolve(false), 3000); })])])
    .then((ok) => { on = !!ok; msg.textContent = on ? 'Avisos de tus propuestas activados en este dispositivo.' : Notification.permission === 'default' ? 'Falta tu permiso: el navegador lo pide una sola vez.' : ''; })
    .catch(() => { msg.textContent = 'No se pudo consultar el estado de los avisos.'; })
    .finally(paint);
  btn.onclick = async () => {
    btn.disabled = true; msg.textContent = '';
    try {
      // enable(false) respeta los avisos generales que ya tuvieras configurados.
      const endpoint = on ? (await pushState()).endpoint : (await enable(false)).endpoint;
      if (!endpoint) throw Error('No se pudo obtener la suscripción.');
      on = await preference(cid, endpoint, !on);
      keepOff(!on);
      invalidatePushState();
      msg.textContent = on ? 'Avisos de tus propuestas activados en este dispositivo.' : 'Avisos de tus propuestas desactivados.';
    } catch (e) {
      msg.textContent = e.message === 'denied' ? 'El navegador ha bloqueado los avisos. Puedes permitirlos en sus ajustes.' :
        e.message === 'dismissed' ? 'No has concedido permiso para los avisos.' : 'No se pudo cambiar el aviso. Inténtalo otra vez.';
    } finally { paint(); }
  };
}
