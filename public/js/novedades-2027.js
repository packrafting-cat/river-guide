// Inocentada del 28/12/2026: /compostable/ y /tarifas-2027/. No pide ni guarda ningún dato. Se borra después.
// Nadie se va engañado: sale «¡Inocente!» al tocar el botón, al llegar al final de la página o al minuto y medio. Desde las 21:00 del 28, la página lo dice arriba.
import { getMe } from '/js/me.js?v=2';
import { rowsOf, wrapped } from '/js/wrapped-modelo.js';
import { loadFonts } from '/js/wrapped-lienzo.js';

const page = document.querySelector('[data-novedad]').dataset.novedad, OVER = Date.parse('2026-12-28T21:00:00+01:00'), $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const eur = (n) => `${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0€`, plain = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let bill = null, shown = false;
await loadFonts();
if (Date.now() >= OVER) $('.in').insertAdjacentHTML('afterbegin', '<p class="in-past">Esto fue nuestra inocentada del 28 de diciembre de 2026. Nada de lo que sigue es verdad.</p>');

function text(x, s, y, px, color, { f = '850', fam = 'RG Archivo', max = 912, lead = 1.08 } = {}) {
  let lines; do { x.font = `${f} ${px}px "${fam}", system-ui, sans-serif`; lines = []; let l = ''; for (const w of s.split(' ')) { const n = l ? `${l} ${w}` : w; if (l && x.measureText(n).width > max) { lines.push(l); l = w; } else l = n; } lines.push(l); px -= 2; } while (lines.some((q) => x.measureText(q).width > max) && px > 24);
  x.fillStyle = color; lines.forEach((q, i) => x.fillText(q, 84, y + i * px * lead)); return y + lines.length * px * lead;
}
/** Tarjeta para compartir: siempre lleva el sello, para que suelta tampoco engañe. */
async function card(cv) {
  cv.width = 1080; cv.height = 1920; const x = cv.getContext('2d'), green = page === 'compostable'; x.fillStyle = green ? '#12372a' : '#0b2230'; x.fillRect(0, 0, 1080, 1920);
  if (green) {
    x.fillStyle = '#dfeccf'; x.fillRect(0, 260, 1080, 696); const i = new Image(); await new Promise((ok) => { i.onload = i.onerror = ok; i.src = '/img/novedades-2027/kompost.png'; }); if (i.naturalWidth) x.drawImage(i, 0, 260, 1080, 696);
    const y = text(x, 'Casi compro un packraft que no se puede mojar', 1090, 84, '#f0cd62'); text(x, 'Kompost 1, de almidón de patata. Por Packrafting.cat', y + 14, 36, '#ffffff', { f: '600', fam: 'RG Archivo Text' });
  } else {
    let y = text(x, bill ? 'Me querían cobrar por remar' : 'Casi me cobran por kilómetro', 420, 92, '#ffffff'); y = text(x, bill ? eur(bill.total) : '0,02 €/km', y + 170, 220, '#ffc43d');
    text(x, bill ? `por mis ${Math.round(bill.km).toLocaleString('es-ES', { useGrouping: 'always' })} km de 2026. Los de nadar, aparte.` : 'Y los km nadando, aparte.', y - 70, 50, '#ffffff', { f: '600', fam: 'RG Archivo Text', lead: 1.3 });
  }
  x.save(); x.translate(540, 1640); x.rotate(-0.1); x.strokeStyle = x.fillStyle = '#d4ff3f'; x.lineWidth = 12; x.strokeRect(-410, -95, 820, 180); x.font = '850 116px "RG Archivo"'; x.textAlign = 'center'; x.fillText('¡INOCENTE!', 0, 38, 760); x.restore();
  x.textAlign = 'left'; text(x, 'app.packrafting.cat', 190, 44, '#ffffff', { f: '600', fam: 'RG Archivo Text' });
}
function reveal() {
  if (shown) return; shown = true; const d = document.createElement('dialog'); d.className = 'in-end', d.setAttribute('aria-label', '¡Inocente!');
  d.innerHTML = `<h2>¡Inocente!</h2><p>${page === 'compostable' ? 'No hay packraft compostable. Los de verdad se pueden mojar, menos mal.' : 'La guía es gratis y lo seguirá siendo. Rema todo lo que quieras.'}</p><canvas aria-hidden="true"></canvas>
    <button type="button" class="btn primary" data-next>Hacer picar a otro</button><button type="button" class="btn" data-share disabled>Compartir que he picado</button><a class="btn" href="/wrapped/">Esto sí es real: mira tu Wrapped 2026</a><button type="button" class="btn-link" data-close>Cerrar</button>`;
  document.body.append(d); d.showModal(); d.querySelector('[data-close]').onclick = () => d.close();
  // Se manda el enlace, sin la tarjeta: lleva el sello y destriparía la broma.
  const bait = page === 'compostable' ? 'Mira, un packraft compostable. Pesa 1,18 kg:' : '¿Has visto que la guía de ríos va a cobrar por kilómetro?', url = location.origin + location.pathname;
  d.querySelector('[data-next]').onclick = async (e) => { try { if (navigator.share) await navigator.share({ text: bait, url }); else { await navigator.clipboard.writeText(`${bait} ${url}`); e.target.textContent = 'Copiado: pégalo donde quieras'; } } catch { /* cancelado */ } };
  const cv = d.querySelector('canvas'), b = d.querySelector('[data-share]');
  card(cv).then(() => new Promise((ok) => { cv.toBlob(ok, 'image/jpeg', 0.92); })).then((blob) => {
    const file = new File([blob], `packrafting-${page}.jpg`, { type: 'image/jpeg' }), save = () => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name }); a.click(); };
    b.disabled = false; b.onclick = async () => { try { if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }); else save(); } catch (e) { if (e.name !== 'AbortError') save(); } };
  });
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-pica]')) { shown = false; reveal(); } });
new IntersectionObserver((l) => { if (l[0].isIntersecting) setTimeout(reveal, 1200); }).observe($('[data-final]')); setTimeout(reveal, 90000);

// ------------------------------------------------------------- tarifas: los km son los de verdad; el precio, no
if (page === 'tarifas') {
  const get = (f) => fetch(`/data/${f}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null), [cal, people] = await Promise.all([get('calendar'), get('companeros')]), box = $('#in-bill');
  const show = (p) => {
    const w = wrapped(cal, p, people, [], '2026'); if (!w) { box.innerHTML = `<p>${esc(p.name)} no tiene descensos apuntados en 2026: cuota mínima de 0,00 €.</p>`; return; }
    const kmc = Math.round(w.km * 0.02 * 100) / 100, eddy = Math.round(w.n * 0.15 * 100) / 100, beer = -Math.min(eddy, w.crew.length * 0.1); bill = { km: w.km, total: Math.round((kmc + eddy + beer) * 100) / 100 };
    box.innerHTML = `<h3>${esc(p.name)}: estimación con tus datos de 2026</h3><table class="in-table"><tbody><tr><th>${w.km.toLocaleString('es-ES', { useGrouping: 'always' })} km flotando × 0,02 €</th><td class="num">${eur(kmc)}</td></tr><tr><th>Uso de contras, ${w.n} ${w.n === 1 ? 'descenso' : 'descensos'} × 0,15 €</th><td class="num">${eur(eddy)}</td></tr><tr><th>Bonificación por ir en grupo</th><td class="num">${eur(beer)}</td></tr><tr><th>Km nadando fuera del barco</th><td class="num">Por declarar</td></tr><tr class="tot"><th>Al año</th><td class="num">${eur(bill.total)}</td></tr></tbody></table>`;
  };
  const q = $('#in-q'), names = $('#in-names'), list = () => { const t = plain(q.value.trim()); names.innerHTML = (people || []).filter((p) => plain(p.name).includes(t) && rowsOf(cal, p).length).slice(0, t ? 12 : 6).map((p) => `<button type="button" class="btn" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('') || 'Nadie con ese nombre.'; };
  if (cal && people) { q.oninput = list; list(); names.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) show(people.find((p) => p.id === b.dataset.id)); }; const me = people.find((p) => p.id === getMe()); if (me) show(me); }
}
