// «Fotos en las que sales», en Mi guía: las que el equipo ha marcado con su nombre (functions/_lib/fotos-tuyas.js). Solo las ve esa persona.
import { openGallery } from './gallery.js?v=2';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), POCAS = 12;
export async function mountTuyas(el) {
  let fotos = [], todas = false; const pie = (f) => [f.donde, Number.isInteger(f.t) && new Date(f.t).toISOString().slice(0, 10).split('-').reverse().join('/')].filter(Boolean).join(', ');
  const pintar = (nota = '') => {
    el.hidden = !fotos.length && !nota;
    el.innerHTML = `<h2>📸 Fotos en las que sales${fotos.length ? ` <small>${fotos.length}</small>` : ''}</h2><p class="muted">Las ha marcado el equipo de la guía, a mano. Esta lista solo la ves tú.</p>
      <ul class="ft-l">${fotos.slice(0, todas ? undefined : POCAS).map((f, i) => `<li><button type="button" class="ft-v" data-i="${i}" aria-label="Ver la foto"><img src="${esc(f.src)}=w400-h300-c" alt="" width="200" height="150" loading="lazy" referrerpolicy="no-referrer"></button><small>${esc(pie(f))}</small><button type="button" class="btn-link" data-no="${i}">No soy yo</button></li>`).join('')}</ul>
      ${fotos.length > POCAS && !todas ? `<button type="button" class="btn" data-todas>Ver las ${fotos.length}</button>` : ''}<p role="status">${esc(nota)}</p>`;
  };
  try { const r = await fetch('/api/fotos/tuyas', { cache: 'no-store' }); if (r.ok) fotos = (await r.json()).fotos; } catch { /* sin conexión: no sale */ }
  pintar();
  el.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('todas' in b.dataset) { todas = true; pintar(); } else if (b.dataset.i) openGallery(fotos.map((f) => ({ src: `${f.src}=w1800`, thumb: `${f.src}=w400`, caption: pie(f) })), Number(b.dataset.i));
    else if (b.dataset.no) {
      const f = fotos[b.dataset.no]; b.disabled = true;
      try { const r = await fetch('/api/fotos/tuyas', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ src: f.src }) }); if (!r.ok) throw new Error(); fotos = fotos.filter((x) => x !== f); pintar('Hecho: hemos quitado tu nombre de esa foto.'); } catch { b.disabled = false; el.querySelector('[role=status]').textContent = 'No se ha podido guardar. Prueba otra vez.'; }
    }
  };
}
