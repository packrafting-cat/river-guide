/**
 * «+ Fotos» en cada descenso de la ficha (descensos.js): ver las que ha subido la gente y añadir las de ese día.
 * Puede subir cualquiera y las revisa el equipo; las de quien iba y ha entrado con su cuenta salen al momento (functions/_lib/fotos-descenso.js).
 */
import { montarGaleria, montarSubida } from './fotos.js?v=11';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const conCuenta = () => { try { return localStorage.getItem('rg-con-cuenta') === '1'; } catch { return false; } };
const estilos = () => (document.querySelector('link[data-fotos-css]') ? null : new Promise((ok) => {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/fotos.css?v=7'; l.dataset.fotosCss = ''; l.onload = l.onerror = ok; document.head.append(l);
}));

/** x: { id: «2026-12-13-ter», title, day: fecha ya escrita, n: cuántas hay, alSubir() } */
export async function abrirFotos({ id, title, day, n = 0, alSubir = () => {} }) {
  await estilos();
  const ctx = `descenso:${id}`, d = document.createElement('dialog');
  d.className = 'cm-dialog ds-dialog'; d.setAttribute('aria-labelledby', 'df-t');
  d.innerHTML = `<form method="dialog" class="cm-close"><button aria-label="Cerrar">×</button></form><h2 id="df-t">Fotos del descenso</h2>
    <p class="cm-sub"><span translate="no">${esc(title)}</span> · ${esc(day)}</p>
    <div data-gal></div><div data-sub class="df-sub"></div>
    ${conCuenta() ? '' : '<p class="df-in">¿Ibas en este descenso? <a href="/mi/#cuenta">Entra con tu cuenta</a> y tus fotos saldrán al momento.</p>'}`;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  const g = n ? montarGaleria(d.querySelector('[data-gal]'), { ctx, max: 6 }) : null;
  montarSubida(d.querySelector('[data-sub]'), { ctx, alAcabar: (l) => { const ya = l.filter((x) => x.estado === 'ok').length; if (!ya) return; if (g) g.recargar(); else montarGaleria(d.querySelector('[data-gal]'), { ctx, max: 6 }); alSubir(ya); } });
  d.showModal();
}
