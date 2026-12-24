// /compras/: los socios proponen compras conjuntas y cada organizador gestiona las suyas. Se entra con la cuenta de la guía.
import { call, login, supported } from '/js/passkey.js?v=1';
import { start } from '/js/compras-gestion.js?v=12';
import { openPush } from '/js/push.js?v=3';

const $ = (s) => document.querySelector(s);
function door(text = '') {
  $('#view').innerHTML = `<section class="item"><h2>Entra en tu cuenta</h2><p>Para organizar una compra necesitas una cuenta de la guía y ser socio de Packrafting.cat.</p>
    <p class="bad" role="alert"${text ? '' : ' hidden'}></p>
    <div class="acts">${supported() ? '<button type="button" class="ok" id="in">Entrar</button>' : ''}<a class="btn" href="/mi/#cuenta">Crear una cuenta</a></div>
    <p class="meta">Si te han enviado el enlace de una compra para pedir algo, no te hace falta cuenta: abre ese enlace.</p></section>`;
  $('#view .bad').textContent = text;
  const b = $('#in');
  if (b) b.onclick = async () => { b.disabled = true; try { await login(); await enter(); } catch (e) { door(e.message); } };
}
async function enter() {
  const { account } = await call('me');
  if (!account) return door();
  document.dispatchEvent(new CustomEvent('rg:cuenta', { detail: account })); // la cabecera enseña la cuenta y la campana
  await start({ request: async (u, o) => { const r = await fetch(u, { cache: 'no-store', ...o }); if (r.status === 401) alert('Tu sesión ha terminado. Copia lo que tengas a medias, recarga la página y vuelve a entrar.'); return r; }, base: '/api/compras/mias' });
  const n = $('#notices');
  if (n.hidden) { n.hidden = false; n.innerHTML = '<h2>🔔 Avisos</h2><p class="meta">En la campana te avisaremos cuando revisemos tu propuesta, cuando alguien pida acceso, cuando cambien los pedidos, cuando se acabe el plazo y si quedan pagos o entregas pendientes. Para que te lleguen también a este dispositivo, marca «Compras conjuntas».</p><p><button type="button" class="btn">Elegir avisos en este dispositivo</button></p>'; $('#notices button').onclick = openPush; }
  return undefined;
}
enter().catch((e) => door(e.message));
