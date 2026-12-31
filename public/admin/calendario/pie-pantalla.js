// La propuesta de pie, debajo del campo: se ve cómo quedaría, se tocan las piezas y se pone. No escribe nada sola.
import { visibles } from './paginas.js';
import { juntar, piezas, pistas, redactar } from './pie-propuesto.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cache = new Map();
const album = (u) => { if (!cache.has(u)) cache.set(u, fetch(`/api/album?todas=1&v=3&u=${encodeURIComponent(u)}`).then((r) => r.json()).then((j) => { if (j.error) throw new Error(j.error); return j; }).catch(() => { cache.delete(u); return null; })); return cache.get(u); };

/** rows: descensos · nombres: Map id → nombre · sabidas(): fotos de las que ya se sabe algo ({ src, t, album, autor, vista, donde }) · poner(texto) */
export function montarPie(el, { rows, nombres, sabidas, poner }) {
  let clave = '', fotos = [], conocidas = null;
  const texto = () => juntar(fotos.map((f) => redactar(f.piezas, f.puestas)));
  function pintar(pie) {
    const t = texto(), varias = fotos.length > 1;
    el.hidden = !fotos.some((f) => f.piezas.length); if (el.hidden) { el.innerHTML = ''; return; }
    el.innerHTML = `<p class="pp-t"><b>Propuesta</b> ${t ? esc(t) : 'Toca lo que quieras poner.'}</p>
      ${fotos.map((f, i) => (f.piezas.length ? `<div class="pp-l" role="group" aria-label="Qué poner${varias ? ` de la foto ${i + 1}` : ''}">${varias ? `<b>Foto ${i + 1}</b>` : ''}${f.piezas.map((x) => `<button type="button" data-i="${i}" data-k="${x.k}" aria-pressed="${f.puestas.has(x.k)}">${esc(x.t)}${x.x ? ` <small>${x.x}</small>` : ''}</button>`).join('')}</div>` : '')).join('')}
      ${fotos.some((f) => f.personas.length || f.mas) ? `<p class="nota">Los nombres son de quien iba en el descenso${fotos.some((f) => f.mas) ? ', y faltan los que no tienen ficha pública' : ''}: marca solo a quien sale.</p>` : ''}${fotos.some((f) => f.de === 'album') ? '<p class="nota">El río sale de su álbum: ese día no hay ningún descenso apuntado.</p>' : ''}
      <button type="button" data-poner${!t || t === pie ? ' disabled' : ''}>${t && t === pie ? '✓ Es el pie que hay' : pie ? 'Cambiar el pie por este' : 'Poner este pie'}</button>`;
  }
  let actual = '';
  el.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-poner')) { actual = texto(); poner(actual); pintar(actual); return; }
    const s = fotos[b.dataset.i].puestas, { i, k } = b.dataset; if (!s.delete(k)) s.add(k);
    pintar(actual); el.querySelector(`[data-i="${i}"][data-k="${k}"]`)?.focus();
  };
  return {
    /** Al pintar el panel. Mientras sean las mismas fotos, se conserva lo que se haya tocado. */
    async mirar(p) {
      const l = visibles(p).filter(Boolean), k = l.map((f) => f.src).join('|'); actual = p.pie;
      if (k === clave) { pintar(actual); return; }
      clave = k; fotos = []; pintar(actual); if (!l.length) return;
      conocidas ||= sabidas().catch(() => { conocidas = null; return []; });
      const s = await conocidas, nuevas = await Promise.all(l.map(async (f) => {
        const c = Object.assign({}, ...s.filter((x) => x.src === f.src).map((x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v != null && v !== '')))), u = f.album || c.album || '', a = u ? await album(u) : null;
        const x = pistas({ t: a?.photos?.find((y) => y.u === f.src)?.t ?? c.t, album: u, titulo: a?.title, autor: c.autor, vista: c.vista, donde: c.donde }, rows, nombres), z = piezas(x);
        return { ...x, piezas: z, puestas: new Set(z.filter((y) => y.si).map((y) => y.k)) };
      }));
      if (k !== clave) return;
      fotos = nuevas; pintar(actual);
    },
    /** Las candidatas pueden haber cambiado. */
    olvidar() { conocidas = null; },
  };
}
