// Agradecimientos: quien aporta algo elige si sale en la ficha con su nombre o alias (por defecto, no), y la ficha los enseña.
import { getSettings } from './settings.js?v=3';
import { chip } from './insignias.js?v=1';

const KEY = 'rg-credit';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

/** Casilla y nombre. Se recuerda en este navegador lo último que se eligió. */
export function creditHtml() {
  const s = saved();
  return `<div class="cr-field" data-credit>
    <label class="cr-check"><input type="checkbox" data-credit-on${s.on ? ' checked' : ''}> <span>Quiero salir en los agradecimientos de la ficha</span></label>
    <label class="cr-name"${s.on ? '' : ' hidden'}><span>Nombre o alias que se publicará</span><input type="text" data-credit-name maxlength="40" autocomplete="nickname" value="${esc(s.name || getSettings().alias || '')}"></label>
    <small>Si no la marcas, tu aportación será anónima. Puedes pedirnos que quitemos tu nombre cuando quieras: info@packrafting.cat</small>
  </div>`;
}
export function mountCredit(root) {
  const on = root.querySelector('[data-credit-on]');
  on?.addEventListener('change', () => { const l = root.querySelector('.cr-name'); l.hidden = !on.checked; if (on.checked) l.querySelector('input').focus(); });
}
/** Lo elegido ('' = anónimo). Se lee al enviar y se recuerda para la próxima vez. */
export function readCredit(root) {
  const on = !!root.querySelector('[data-credit-on]')?.checked, name = root.querySelector('[data-credit-name]')?.value.trim() || '';
  try { if (on && name) localStorage.setItem(KEY, JSON.stringify({ on, name })); else localStorage.removeItem(KEY); } catch { /* nada */ }
  return on ? name : '';
}

const KIND = { correction: 'corrigió datos', descent: 'aportó un descenso', proposal: 'mejoró la ficha', hazard: 'avisó de un peligro' };
/** Añade «Gracias a…» al final del bloque de la comunidad, si hay a quién. */
export async function mountCredits(block, sid) {
  const r = await fetch(`/api/community/credits/${encodeURIComponent(sid)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (!r?.credits?.length || !block.isConnected || block.querySelector('.cr-thanks')) return;
  const authors = r.credits.filter((c) => c.kinds.includes('route')), others = r.credits.map((c) => ({ ...c, kinds: c.kinds.filter((k) => k !== 'route') })).filter((c) => c.kinds.length);
  block.insertAdjacentHTML('beforeend', `<div class="cr-thanks">${authors.length ? `<p class="cr-route"><span>🛶 Ruta aportada por</span> ${authors.map((c) => `<b>${esc(c.name)}</b>`).join(', ')}</p>` : ''}${others.length ? `<h3>Gracias por mejorar esta ficha</h3><ul>${others.map((c) => `<li><b>${esc(c.name)}</b> <small>${c.kinds.map((k) => `<span>${KIND[k] || ''}</span>`).join(' · ')}</small>${c.badges ? ` ${c.badges.map(chip).join(' ')}` : ''}</li>`).join('')}</ul>` : ''}</div>`);
}
