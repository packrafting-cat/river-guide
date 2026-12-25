// «Avisos en este dispositivo» para el equipo: un push con cada cosa que llega y el resumen de la mañana (_lib/push.js y _lib/digest.js).
import { enable, invalidatePushState, pushState, pushSupport } from '/js/push.js?v=3';
import { api, can } from './session.js?v=1';

/** Lo pinta en box. Con los avisos ya activados aquí, queda en una línea. */
export async function mountTeamPush(box) {
  if (!box || !can('avisos')) return;
  const [st, all] = await Promise.all([pushState().catch(() => ({})), api('/api/push/admin').then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
  const paint = (on, n, note = '') => {
    const sup = pushSupport();
    box.hidden = false;
    box.innerHTML = `<p></p>${sup === 'ok' ? `<button type="button" class="${on ? '' : 'ok'}">${on ? 'Quitar los avisos de aquí' : '🔔 Activar avisos en este dispositivo'}</button>` : ''}<small role="status"></small>`;
    box.querySelector('p').textContent = on ? '🔔 Este dispositivo recibe un aviso con cada cosa que llega y el resumen de la mañana.'
      : sup === 'ios' ? 'Para recibir avisos en el iPhone, añade la guía a la pantalla de inicio y ábrela desde ahí.'
      : sup !== 'ok' ? 'Este navegador no admite avisos.'
      : n ? `Los avisos del equipo llegan a ${n} ${n === 1 ? 'dispositivo' : 'dispositivos'}, pero no a este.` : '⚠️ Ningún dispositivo del equipo recibe avisos: lo que llegue solo se ve entrando aquí.';
    box.querySelector('small').textContent = note;
    const b = box.querySelector('button');
    if (b) b.onclick = async () => {
      b.disabled = true;
      try {
        let s = await pushState();
        if (!s.subscribed) { await enable(false); s = await pushState(); }
        const r = await api('/api/push/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: s.endpoint, on: !on }) });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'error');
        invalidatePushState();
        paint(!on, (n || 0) + (on ? -1 : 1));
      } catch (e) { paint(on, n, e.message === 'denied' ? 'El navegador tiene bloqueados los avisos de la guía. Permítelos en sus ajustes.' : 'No se han podido cambiar los avisos. Prueba otra vez.'); }
    };
  };
  paint(!!st.admin, all?.devices || 0);
}
