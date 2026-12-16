// Avisos de rutas nuevas (Web Push). Se usa en el mapa y en la guía.
const API = '/api/push';
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const b64uToBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

let regPromise = null;
function registration() {
  if (!regPromise) regPromise = navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready);
  return regPromise;
}

async function currentSub() {
  if (!supported) return null;
  const reg = await registration();
  return reg.pushManager.getSubscription();
}

async function enable() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'denied' : 'dismissed');
  const reg = await registration();
  const { publicKey } = await (await fetch(`${API}/key`)).json();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(publicKey) });
  const r = await fetch(`${API}/subscribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON() }) });
  if (!r.ok) throw new Error('server');
}

async function disable() {
  const sub = await currentSub();
  if (!sub) return;
  await fetch(`${API}/unsubscribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
  await sub.unsubscribe();
}

function dialog() {
  let d = document.getElementById('push-dialog');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'push-dialog';
  d.className = 'push-dialog';
  d.innerHTML = `<form method="dialog" class="pd-close"><button aria-label="Cerrar">×</button></form>
    <h2>Avisos de rutas nuevas</h2>
    <p class="pd-text"></p>
    <div class="pd-actions"></div>
    <p class="pd-small">Solo enviamos un aviso cuando se añade un tramo nuevo a la guía. Guardamos únicamente la dirección técnica de avisos de tu navegador, sin nombre, email ni otros datos personales, y puedes desactivarlo cuando quieras.</p>`;
  document.body.appendChild(d);
  return d;
}

async function render(d) {
  const text = d.querySelector('.pd-text');
  const actions = d.querySelector('.pd-actions');
  actions.innerHTML = '';
  if (isIOS && !standalone) {
    text.innerHTML = 'En iPhone y iPad los avisos solo funcionan si añades The River Guide a la pantalla de inicio: pulsa <b>Compartir</b> en Safari y luego <b>«Añadir a pantalla de inicio»</b>. Después abre la app desde el icono y activa los avisos aquí.';
    return;
  }
  if (!supported) { text.textContent = 'Este navegador no permite avisos. Prueba con Chrome, Edge, Firefox o Safari actualizados.'; return; }
  if (Notification.permission === 'denied') { text.textContent = 'Has bloqueado las notificaciones para esta web. Puedes permitirlas en los ajustes del navegador (icono del candado junto a la dirección) y volver aquí.'; return; }
  const sub = await currentSub().catch(() => null);
  const btn = document.createElement('button');
  btn.className = 'btn primary';
  if (sub) {
    text.textContent = 'Los avisos están activados en este dispositivo. Te avisaremos cuando añadamos un tramo nuevo.';
    btn.textContent = 'Desactivar avisos';
    btn.className = 'btn';
    btn.onclick = async () => { btn.disabled = true; await disable(); render(d); updateButtons(); };
  } else {
    text.textContent = 'Recibe una notificación en este dispositivo cada vez que añadamos un río o un tramo nuevo a The River Guide.';
    btn.textContent = 'Activar avisos';
    btn.onclick = async () => {
      btn.disabled = true; btn.textContent = 'Activando…';
      try { await enable(); } catch (e) {
        text.textContent = e.message === 'denied' ? 'No se han podido activar: el navegador ha bloqueado las notificaciones.'
          : e.message === 'dismissed' ? 'No has dado permiso para las notificaciones. Puedes intentarlo de nuevo.'
          : 'No se han podido activar los avisos ahora mismo. Inténtalo más tarde.';
      }
      render(d); updateButtons();
    };
  }
  actions.appendChild(btn);
}

async function updateButtons() {
  const on = !!(await currentSub().catch(() => null));
  document.querySelectorAll('[data-push]').forEach((b) => b.classList.toggle('is-on', on));
}

export function initPush() {
  const buttons = document.querySelectorAll('[data-push]');
  buttons.forEach((b) => b.addEventListener('click', async () => { const d = dialog(); await render(d); d.showModal(); }));
  if (supported) updateButtons();
}

initPush();
