// /denunciar/: un solo formulario para denunciar cualquier contenido de la guía. La página se rellena sola con la que se estaba viendo.
import { post } from './denuncia.js?v=1';
const f = document.getElementById('denunciar'), e = f.elements, msg = f.querySelector('.dn-msg'), host = (u) => { try { return new URL(u); } catch { return null; } };
const from = host(document.referrer);
if (from?.origin === location.origin && from.pathname !== location.pathname) e.where.value = from.href;
f.addEventListener('input', () => { msg.textContent = ''; });
f.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const where = e.where.value.trim(), what = e.what.value.trim(), u = host(where);
  const bad = !e.why.value ? [e.why, 'Elige un motivo.'] : !what ? [e.what, 'Dinos qué quieres denunciar.'] : null;
  if (bad) { msg.textContent = bad[1]; bad[0].focus(); return; }
  const b = f.querySelector('[type=submit]'), own = u?.origin === location.origin;
  b.disabled = true; msg.textContent = 'Enviando…';
  try {
    await post({ why: e.why.value, what: 'Desde el formulario general', quote: own ? '' : where, url: own ? u.pathname + u.search + u.hash : '', text: what, web: e.web.value });
    f.innerHTML = '<p class="dn-ok" role="status" tabindex="-1">Gracias. Lo revisaremos lo antes posible.</p>'; f.firstChild.focus();
  } catch (x) { msg.textContent = x.message; b.disabled = false; }
});
