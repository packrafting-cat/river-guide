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
  // Sin esperar a que el service worker esté listo: en incógnito puede no estarlo nunca, y de esto dependen la campana y los
  // mensajes. Quien aún no lo tiene registrado tampoco tiene avisos.
  registration().catch(() => { regPromise = null; });
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

const post = (route, data) => fetch(`${API}/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

/** Gotas ganadas al activar los push por última vez. */
let won = 0;
/** Activa los avisos en este dispositivo. general = false: solo para seguir tramos concretos. */
export async function enable(general = true) {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'denied' : 'dismissed');
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = await (await fetch(`${API}/key`)).json();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(publicKey) });
  }
  const r = await post('subscribe', { subscription: sub.toJSON(), general });
  if (!r.ok) throw new Error('server');
  won = (await r.json().catch(() => ({}))).gotas || 0;
  stateCache = null;
  return sub;
}

/** Quita este dispositivo del todo: también lo que sigue y su historial. */
async function disable() {
  const sub = await currentSub();
  if (!sub) return;
  const r = await post('unsubscribe', { endpoint: sub.endpoint });
  if (!r.ok) throw new Error('server');
  await sub.unsubscribe();
  stateCache = null;
}

let stateCache = null;
/** Sin avisos en este dispositivo, los tramos que se siguen según la cuenta. */
let ofAcct = null;
async function ofAccount() {
  if (ofAcct) return ofAcct;
  try { if (!localStorage.getItem('rg-con-cuenta')) return {}; } catch { return {}; }
  const s = await post('state', {}).then((r) => r.json()).catch(() => ({}));
  return s.account ? (ofAcct = { follows: s.follows, flowFollows: s.flowFollows, account: true }) : {};
}
/** Estado de los avisos de este dispositivo: { subscribed, general, kinds[], admin, follows[], flowFollows[] }. */
export async function pushState() {
  if (stateCache) return stateCache;
  const sub = await currentSub().catch(() => null);
  if (!sub) return { subscribed: false, general: false, kinds: [], admin: false, follows: [], flowFollows: [], ...await ofAccount(), supported };
  stateCache = await post('state', { endpoint: sub.endpoint }).then((r) => r.json()).catch(() => ({ subscribed: true, general: true, follows: [], flowFollows: [] }));
  stateCache.endpoint = sub.endpoint;
  return stateCache;
}

/**
 * Seguir o dejar de seguir un tramo (activa los avisos del dispositivo si hace falta).
 * flow (opcional): true/false activa o quita el aviso por caudal «está en su punto» (54); activarlo sigue el tramo.
 */
export async function setFollow(sid, on, flow) {
  // Dejar de seguir con cuenta no necesita avisos en este dispositivo.
  if (!on && !await currentSub().catch(() => null) && (await pushState()).account) {
    const r = await post('follow', { sid, on: false }); if (!r.ok) throw new Error('server');
    ofAcct = null;
    return false;
  }
  if (!supported || (isIOS && !standalone)) throw new Error('unsupported');
  let sub = await currentSub().catch(() => null);
  if (!sub && on) sub = await enable(false);
  if (!sub) return false;
  const st = await pushState();
  if (!st.subscribed) await enable(false);
  const r = await post('follow', { endpoint: sub.endpoint, sid, on, ...(typeof flow === 'boolean' ? { flow } : {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'server');
  stateCache = null;
  // Con flow devuelve la respuesta (incluye «now»: cómo está el caudal ahora); sin flow, on como siempre.
  return typeof flow === 'boolean' ? j : on;
}

export function invalidatePushState() { stateCache = null; ofAcct = null; }

export const pushSupport = () => (isIOS && !standalone ? 'ios' : supported ? 'ok' : 'no');

/** Dirección de avisos de este dispositivo, o '' si no los tiene activados. */
export const deviceEndpoint = async () => (await currentSub().catch(() => null))?.endpoint || '';

/** Lo que se puede recibir. «general» es un tramo nuevo; el resto, los tipos de la campana. */
const TOPICS = [
  ['general', 'Tramos nuevos en la guía'], ['importante', 'Importante: peligros y avisos urgentes'], ['novedad', 'Novedades'], ['funcion', 'Funciones nuevas de la web'], ['evento', 'Eventos'],
  ['tramos', 'Tramos que sigo: cambios y caudal'], ['aportaciones', 'Mis aportaciones: cuando las revisemos'],
  ['compras', 'Compras conjuntas: las mías y las que organizo'],
  ['companeros', 'Mis descensos: cuando me apuntan, si faltan fotos y si hay fotos nuevas mías'],
  ['quedadas', 'Quedadas: las nuevas y las mías'],
];
const START = ['general', 'importante', 'tramos', 'aportaciones', 'compras', 'companeros', 'quedadas'];

async function savePrefs(on) {
  const sub = await currentSub();
  const r = await post('prefs', { endpoint: sub?.endpoint, general: on.includes('general'), kinds: on.filter((k) => k !== 'general') });
  if (!r.ok) throw new Error('server');
  // Los avisos de lo enviado van ligados a quien lo envió, no solo al dispositivo.
  if (on.includes('aportaciones')) {
    const { cid } = await import('./comunidad.js?v=7');
    await fetch('/api/community/notice-preference', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cid: cid(), endpoint: sub.endpoint, on: true }) }).catch(() => {});
  }
  stateCache = null;
}

/** Pinta en «box» qué notificaciones recibe este dispositivo. Lo usan la campana y Ajustes. */
export async function pushSettings(box) {
  const p = (text) => { const e = document.createElement('p'); e.className = 'pd-text'; e.textContent = text; box.replaceChildren(e); };
  if (isIOS && !standalone) {
    box.innerHTML = '<p class="pd-text">En iPhone y iPad los avisos solo funcionan si añades The River Guide a la pantalla de inicio: pulsa <b>Compartir</b> en Safari y luego <b>«Añadir a pantalla de inicio»</b>. Después abre la app desde el icono y activa los avisos aquí.</p>';
    return;
  }
  if (!supported) { p('Este navegador no permite avisos. Prueba con Chrome, Edge, Firefox o Safari actualizados.'); return; }
  if (Notification.permission === 'denied') { p('Has bloqueado las notificaciones para esta web. Puedes permitirlas en los ajustes del navegador (icono del candado junto a la dirección) y volver aquí.'); return; }
  const st = await pushState(), sent = st.communityNoticeCount || st.proposalCount;
  const on = !st.subscribed ? START : [...(st.general ? ['general'] : []), ...(st.kinds || []).filter((k) => k !== 'aportaciones' || sent)];
  box.innerHTML = `<p class="pd-text">Elige qué avisos te llegan a este móvil u ordenador aunque no tengas la web abierta. En la campana los verás siempre todos.</p>
    <div class="pd-topics">${TOPICS.map(([k, t]) => `<label><input type="checkbox" value="${k}"${on.includes(k) ? ' checked' : ''}> <span>${t}</span></label>`).join('')}</div>
    ${st.subscribed ? '' : '<p class="pd-text">💧 Con tu cuenta, ganas 20 gotas la primera vez que los actives.</p>'}
    <p class="pd-msg" role="status"></p><div class="pd-actions"><button type="button" class="btn${st.subscribed ? '' : ' primary'}">${st.subscribed ? 'Desactivar los push en este dispositivo' : 'Activar los push en este dispositivo'}</button></div>`;
  const btn = box.querySelector('.pd-actions button'), msg = box.querySelector('.pd-msg'), boxes = [...box.querySelectorAll('input')];
  const chosen = () => boxes.filter((x) => x.checked).map((x) => x.value);
  if (st.subscribed) {
    box.querySelector('.pd-topics').onchange = async (e) => {
      boxes.forEach((x) => { x.disabled = true; });
      try { await savePrefs(chosen()); msg.textContent = 'Guardado.'; } catch { e.target.checked = !e.target.checked; msg.textContent = 'No se ha podido cambiar ahora mismo.'; }
      boxes.forEach((x) => { x.disabled = false; }); e.target.focus(); updateButtons();
    };
    btn.onclick = async () => {
      if (st.follows?.length && !st.account && !confirm('También dejarás de seguir tus tramos en este dispositivo. ¿Continuar?')) return;
      btn.disabled = true;
      try { await disable(); await pushSettings(box); } catch { btn.disabled = false; msg.textContent = 'No se ha podido cambiar ahora mismo.'; }
      updateButtons();
    };
  } else {
    btn.onclick = async () => {
      const want = chosen();
      if (!want.length) { msg.textContent = 'Elige al menos una.'; return; }
      btn.disabled = true; btn.textContent = 'Activando…';
      let error = '';
      try { await enable(want.includes('general')); await savePrefs(want); } catch (e) {
        error = e.message === 'denied' ? 'No se han podido activar: el navegador ha bloqueado las notificaciones.'
          : e.message === 'dismissed' ? 'No has dado permiso para las notificaciones. Puedes intentarlo de nuevo.'
          : 'No se han podido activar los avisos ahora mismo. Inténtalo más tarde.';
      }
      await pushSettings(box); updateButtons();
      const m = box.querySelector('.pd-msg'); if (m) m.textContent = error || (won ? `Notificaciones push activadas. Has ganado ${won} gotas.` : 'Notificaciones push activadas.');
    };
  }
}

function dialog() {
  let d = document.getElementById('push-dialog');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'push-dialog';
  d.className = 'push-dialog';
  d.innerHTML = `<form method="dialog" class="pd-close"><button aria-label="Cerrar">×</button></form>
    <h2>Notificaciones push en este dispositivo</h2>
    <div class="pd-body"></div>
    <p class="pd-small">Guardamos la dirección técnica de avisos de tu navegador y lo que eliges, unidos a tu cuenta si has entrado con ella. Puedes desactivarlo cuando quieras.</p>`;
  document.body.appendChild(d);
  return d;
}

/** first: al abrir una página. Lo que se supo hace menos de diez minutos vale, sin volver a preguntar. */
async function updateButtons(first) {
  try {
    const on = !!localStorage.getItem('rg-push-on');
    if (first && Date.now() - Number(sessionStorage.getItem('rg-push-visto')) < 6e5 && (!on || Notification.permission === 'granted')) { document.querySelectorAll('[data-push]').forEach((b) => b.classList.toggle('is-on', on)); return; }
  } catch { /* sin almacenamiento */ }
  const st = await pushState().catch(() => ({})), on = !!(st.general || st.kinds?.length);
  try { if (on) localStorage.setItem('rg-push-on', '1'); else localStorage.removeItem('rg-push-on'); sessionStorage.setItem('rg-push-visto', Date.now()); } catch { /* sin almacenamiento */ }
  document.querySelectorAll('[data-push]').forEach((b) => b.classList.toggle('is-on', on));
}

export async function openPush() { const d = dialog(); await pushSettings(d.querySelector('.pd-body')); if (!d.open) d.showModal(); }

export function initPush() {
  // En window: si una página carga el módulo con dos ?v= distintos, los botones se conectan una sola vez.
  if (window.rgPushInit) return; window.rgPushInit = true;
  // La campana de la cabecera la lleva mensajes.js: abre las novedades y, desde ahí, estos avisos.
  document.querySelectorAll('[data-push]:not(.nav-bell)').forEach((b) => b.addEventListener('click', openPush));
  if (supported) updateButtons(true);
}

initPush();

