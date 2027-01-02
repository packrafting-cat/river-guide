// La próxima quedada, destacada en el mapa, y las de cada tramo en su ficha. Sin cuenta: solo río, día y tramo.
import { daysTo, leadOf, todayIn, whenOf } from './quedadas-modelo.js?v=3';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let list = null;
const next = () => (list ||= (async () => {
  if (/^(localhost|127\.0\.0\.1)$|\.pages\.dev$/.test(location.hostname)) { const d = await import('./quedadas-demo.js?v=4'); if (d.demoOn()) return d.demoNext(); }
  const r = await fetch('/api/quedadas/proximas');
  return r.ok ? (await r.json()).list || [] : [];
})().catch(() => []));

/** Mapa: una línea bajo el buscador con la quedada de los próximos siete días. Se puede quitar, y no vuelve a salir esa. */
export async function mapMeet(after) {
  const today = todayIn(), KEY = 'rg-quedada-vista';
  let seen = ''; try { seen = localStorage.getItem(KEY); } catch { /* sin almacenamiento */ }
  const m = (await next()).find((x) => daysTo(x.day, today) >= 0 && daysTo(x.day, today) <= 7);
  if (!m || seen === String(m.id)) return;
  const box = document.createElement('div');
  box.className = 'qd-pill';
  box.innerHTML = `<a href="/quedadas/?q=${Number(m.id)}">🛶 <span><span>${leadOf(m, today)}</span> <b translate="no">${esc(m.river)}</b></span></a><button type="button" aria-label="Quitar">×</button>`;
  box.querySelector('button').onclick = () => { try { localStorage.setItem(KEY, String(m.id)); } catch { /* sin almacenamiento */ } box.remove(); };
  after.after(box);
}
/** Ficha: las quedadas de este tramo o, si no hay, el enlace para convocar una. */
export async function sectionMeet(root, d) {
  const bar = root.querySelector(`.cm-bar[data-cm="${CSS.escape(d.id)}"]`);
  if (!bar) return;
  const today = todayIn(), mine = (await next()).filter((m) => m.sid === d.id && m.day >= today);
  if (!bar.isConnected || bar.nextElementSibling?.classList.contains('qd-here')) return;
  const p = document.createElement('p');
  p.className = `qd-here${mine.length ? ' is-on' : ''}`;
  p.innerHTML = mine.length ? mine.slice(0, 3).map((m) => `<a href="/quedadas/?q=${Number(m.id)}">🛶 <b><span>${whenOf(m.day, today)}</span> <span>vamos a remar este río</span></b> <span>Ver la quedada →</span></a>`).join('')
    : `<a href="/quedadas/?nueva=${encodeURIComponent(d.id)}">🛶 <span>Convocar una quedada en este tramo</span></a>`;
  bar.after(p);
}
