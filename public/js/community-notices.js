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

/** ¿Este dispositivo ya recibe el aviso de lo que ha enviado? */
export async function told(cid) { const st = await pushState(); return !!(st.subscribed && st.endpoint && await preference(cid, st.endpoint)); }
/** Activa en este dispositivo el aviso de lo que se ha enviado. Lanza 'denied' o 'dismissed' si no se da permiso. */
export async function tellMe(cid) {
  const { endpoint } = await enable(false), ok = await preference(cid, endpoint, true);
  invalidatePushState();
  return ok;
}

/** Se presenta tras enviar una propuesta y en Mi guía; el permiso siempre lo concede el usuario. */
export function mountCommunityNotices(container, cid) {
  if (!container) return;
  const panel = document.createElement('div');
  panel.className = 'cm-notice-pref';
  panel.innerHTML = '<p class="muted"><small>Recibe un aviso privado aquí cuando aceptemos tus aportaciones. No activa los avisos generales de rutas nuevas.</small></p><button class="btn" type="button" disabled>🔔 Comprobando avisos…</button><p class="muted" role="status"></p>';
  container.insertBefore(panel, container.querySelector(':scope > [data-close], :scope > button[type="button"]'));
  const btn = panel.querySelector('button'), msg = panel.querySelector('[role=status]');
  let on = false;
  const paint = () => { btn.textContent = on ? '🔕 Desactivar avisos de mis propuestas' : '🔔 Avisarme cuando acepten mis propuestas'; btn.disabled = false; };
  const support = pushSupport();
  if (support !== 'ok') {
    btn.hidden = true;
    msg.textContent = support === 'ios' ? 'En iPhone o iPad, añade la guía a la pantalla de inicio y abre desde allí para recibir avisos.' : 'Este navegador no admite avisos. Puedes consultar el estado en Mi guía.';
    return;
  }
  Promise.race([pushState().catch(() => ({})), new Promise(resolve => setTimeout(() => resolve({}), 3000))])
    .then(async st => { if (st.subscribed && st.endpoint) on = await preference(cid, st.endpoint); })
    .catch(() => { msg.textContent = 'No se pudo consultar el estado de los avisos.'; })
    .finally(paint);
  btn.onclick = async () => {
    btn.disabled = true; msg.textContent = '';
    try {
      // enable(false) respeta los avisos generales que ya tuvieras configurados.
      const endpoint = on ? (await pushState()).endpoint : (await enable(false)).endpoint;
      if (!endpoint) throw Error('No se pudo obtener la suscripción.');
      on = await preference(cid, endpoint, !on);
      invalidatePushState();
      msg.textContent = on ? 'Avisos de tus propuestas activados en este dispositivo.' : 'Avisos de tus propuestas desactivados.';
    } catch (e) {
      msg.textContent = e.message === 'denied' ? 'El navegador ha bloqueado los avisos. Puedes permitirlos en sus ajustes.' :
        e.message === 'dismissed' ? 'No has concedido permiso para los avisos.' : 'No se pudo cambiar el aviso. Inténtalo otra vez.';
    } finally { paint(); }
  };
}
