// /admin/propuestas/vista/?id=11: cómo quedaría la ficha de una propuesta, antes de aprobarla.
// Se pinta con la plantilla de las fichas publicadas (scripts/section-pages.mjs) dentro de la página de un tramo cualquiera, y la anima el mismo
// tramo.js. Usa archivos de scripts/: solo funciona compilada (node scripts/build.mjs), no con «npm run dev».
import { paint, sameRiver } from './vista-ficha.js?v=1';
import { sectionOf } from './propuesta-seccion.js?v=1';
import { sectionToFields } from './ficha-editable.js?v=16';
import { thin } from './gpx-stats.js?v=2';

const id = Number(new URLSearchParams(location.search).get('id')), back = `/admin/propuestas/#${id}`;
const get = (u) => fetch(u, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const ST = { pending: 'pendiente de revisar', approved: 'aprobada, falta pasarla a la hoja', rejected: 'descartada', imported: 'ya en la hoja' };

/** Lo que se estaba editando en la otra pestaña, si es posterior a lo guardado. */
function unsaved(p) {
  try { const d = JSON.parse(localStorage.getItem(`rg-vista-${p.id}`)); return d && d.at > Date.parse(p.updated) && Date.now() - d.at < 36e5 ? d : null; } catch { return null; }
}
const clean = (f) => JSON.stringify(Object.entries(f).filter(([k, v]) => v && !k.startsWith('_') && k !== 'water').sort());

async function show() {
  const fail = (t) => { document.querySelector('#vista').innerHTML = `<p>${t}</p><p><a href="${back}">Volver a la propuesta</a></p>`; };
  const r = await fetch(`/api/propuestas/${id}`, { cache: 'no-store' }).catch(() => null);
  if (r?.status === 401) return fail('Entra primero en administración: esta vista es solo para el equipo.');
  if (!r?.ok) return fail('No se ha podido leer la propuesta.');
  const p = await r.json(), open = unsaved(p), draft = open?.fields, ours = !!open?.ours && p.kind !== 'edit';
  const [sec, gpx, index, sources, people] = await Promise.all([
    p.kind === 'edit' ? get(`/data/sections/${p.sid}.json`) : null, p.gpx ? get(`/api/gpx/${p.gpx}.json`) : null, get('/data/index.json'), get('/data/fuentes.json'), get('/data/companeros.json')]);
  if (p.kind === 'edit' && !sec) return fail('El tramo de esta mejora ya no está en la guía.');
  // En una mejora solo cuenta lo que cambia respecto a la ficha.
  const base = sec ? sectionToFields(sec) : {}, fields = draft && sec ? Object.fromEntries(Object.entries({ ...Object.fromEntries(Object.keys(base).map((k) => [k, ''])), ...draft }).filter(([k, v]) => String(v) !== String(base[k] ?? ''))) : draft || p.fields;
  const who = (people || []).find((c) => c.id === p.ficha);
  const { s, track } = sectionOf(p, { fields, sec, pts: gpx?.pts && thin(gpx.pts, 1500), author: who && { name: who.name, id: who.id } });
  if (ours) s.done = true; // «Cuenta como descenso nuestro»
  const extra = draft && clean(draft) !== clean(p.fields) && !sec;
  const ok = await paint(s, track, {
    index, sources, same: sameRiver(s, index), days: ours && /^\d{4}-\d{2}-\d{2}$/.test(fields.date || '') ? [fields.date] : [],
    note: `propuesta n.º ${p.id}, ${ST[p.status] || ''}. Solo la ve el equipo.${extra ? ' Incluye cambios sin guardar.' : ''}`, back, backText: '← Volver a la propuesta',
  });
  if (!ok) fail('No se ha podido cargar la página de la guía.');
}
show();
