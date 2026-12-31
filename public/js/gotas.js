// «Tus gotas» y «Tus insignias» en /mi/. Solo las ve cada persona; las insignias también salen junto a su nombre en las fichas.
import { BADGE, SINGLE, palas } from './insignias.js?v=3';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (s) => s.slice(0, 10).split('-').reverse().join('/');
/** Se avisa cuando faltan dos meses para que caduquen. */
export const expiresSoon = (iso, now = Date.now()) => { if (!iso) return false; const d = new Date(iso); d.setUTCMonth(d.getUTCMonth() - 2); return d.getTime() <= now; };
const nf = (n) => n.toLocaleString('es-ES');
const CAT = { hazard: 'Aviso de peligro', range: 'Rango de caudal', section: 'Tramo nuevo', correction: 'Corrección', gpx: 'GPX o acceso', photo: 'Foto', descent: 'Descenso', gift: 'Canje', push: 'Notificaciones push activadas', meetlead: 'Quedada convocada', meet: 'Quedada' };
const WHY = { cap: 'Llegaste al máximo del mes en descensos, fotos y quedadas', repeated: 'Ya contaba otro descenso ese día en este tramo' };
const VALUES = [['Aviso de peligro confirmado', '50'], ['Rango de caudal con su fuente', '40'], ['Tramo nuevo completo', '40'], ['Corrección de una ficha', '20'], ['GPX o puntos de acceso', '20'], ['Descenso, según los datos que lleve', 'hasta 25'], ['Foto elegida', '5'], ['Activar las notificaciones push, una sola vez', '20']];

/** g: { total, expires, month, history } · badges: [{ id, level, n, next }] · name(sid): nombre del tramo. */
export function gotasHtml(g, badges, name) {
  if (!g || !badges) return '';
  const badge = (b) => { const [icon, title, how] = BADGE[b.id] || ['', '', '']; return `<li class="${b.level ? '' : 'is-off'}"><span class="bd-icon" aria-hidden="true">${icon}</span><div><b>${title}</b> ${SINGLE.has(b.id) ? (b.level ? '<span class="mi-tag ok">Conseguida</span>' : '') : palas(b.level, true)}<br><small>${how}</small>${SINGLE.has(b.id) ? '' : b.next ? `<span class="bd-go"><progress max="${b.next}" value="${b.n}" aria-hidden="true"></progress><small>${b.n} de ${b.next}</small></span>` : `<br><small>${b.n}</small>`}</div></li>`; };
  // Primero las conseguidas y después las que tienen algo avanzado; las que están a cero, plegadas.
  const done = (b) => (b.next ? b.n / b.next : 0), all = badges.filter((b) => b.level || !['pionero', 'honor', 'confianza'].includes(b.id)).sort((x, y) => (y.level || 0) - (x.level || 0) || done(y) - done(x));
  const n = Math.max(4, all.filter((b) => b.level || b.n > 0).length), near = all.slice(0, n), rest = all.slice(n);
  return `<section class="mi-me" id="gotas"><div class="gt-top"><h2>💧 Tus gotas</h2>
    <p class="gt-total"><b>${nf(g.total)}</b> <span>${g.total === 1 ? 'gota' : 'gotas'}</span></p></div>
    ${expiresSoon(g.expires) ? `<p class="ac-link gt-soon"><b>⏳ Tus gotas caducan el ${day(g.expires)}</b> <span>Aporta algo a la guía antes de ese día y se renovarán todas.</span></p>` : ''}
    <h2 class="gt-h" id="insignias">🏅 Tus insignias</h2>
    <ul class="bd-list">${near.map(badge).join('')}</ul>
    ${rest.length ? `<details class="bd-rest"><summary>Las demás insignias <small>${rest.length}</small></summary><ul class="bd-list">${rest.map(badge).join('')}</ul></details>` : ''}
    <div class="gt-foot"><p><span>Solo lo ves tú.</span> ${g.expires ? `<span>Caducan el ${day(g.expires)} si no aportas nada más; con una sola aportación se renuevan todas.</span>` : '<span>Ganas gotas cuando aprobamos lo que envías.</span>'} <span>Tus insignias salen junto a tu nombre en las fichas donde elegiste aparecer en los agradecimientos.</span></p>
    ${g.history.length ? `<details><summary>Historial</summary><ul class="gt-list">${g.history.map((x) => `<li><span><b>${CAT[x.cat] || ''}</b>${x.sid ? ` · <a href="/?t=${encodeURIComponent(x.sid)}">${esc(name(x.sid))}</a>` : x.name ? ` · <span>${esc(x.name)}</span>` : ''}<br><small>${day(x.at)}</small>${x.why ? `<br><small>${WHY[x.why]}</small>` : ''}</span><b>${x.points < 0 ? `−${-x.points}` : `+${x.points}`}</b></li>`).join('')}</ul><p class="muted">Lo que aportaste antes de que hubiera gotas aparece con 0, pero cuenta para las insignias.</p></details>` : ''}
    <details><summary>Cuánto vale cada aportación</summary><ul class="gt-list">${VALUES.map(([t, v]) => `<li><span>${t}</span><b>${v}</b></li>`).join('')}</ul>
      <p class="muted">Las aportaciones cuentan cuando las aprobamos. Entre descensos, fotos y quedadas, como mucho 100 gotas al mes. Un descenso de hace más de un año vale la mitad. No se premia bajar ríos más difíciles, con más agua ni más rápido.</p></details>
    <a href="/gotas/">Cómo funcionan las gotas y las insignias →</a></div></section>`;
}
