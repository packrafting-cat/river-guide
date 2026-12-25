// /admin/propuestas/vista/?id=11: cómo quedaría la ficha de una propuesta, antes de aprobarla.
// Se pinta con la plantilla de las fichas publicadas (scripts/section-pages.mjs) dentro de la página de un tramo cualquiera, y la anima el mismo
// tramo.js. Usa archivos de scripts/: solo funciona compilada (node scripts/build.mjs), no con «npm run dev».
import { pagePath, previewMain } from '../../scripts/section-pages.mjs';
import { sectionOf } from './propuesta-seccion.js?v=1';
import { sectionToFields } from './ficha-editable.js?v=15';
import { thin } from './gpx-stats.js?v=1';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const id = Number(new URLSearchParams(location.search).get('id')), back = `/admin/propuestas/#${id}`;
const plain = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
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
  const same = (index || []).filter((x) => x.ok && x.id !== s.id && plain(x.r) === plain(s.river)).map((x) => ({ id: x.id, river: x.r, section: x.s, km: x.k, grade: x.g, gmin: x.g0, gmax: x.g1, page: pagePath({ id: x.id, river: x.r }) }));
  const model = (index || []).find((x) => x.ok), shell = model && await fetch(pagePath({ id: model.id, river: model.r })).then((x) => (x.ok ? x.text() : '')).catch(() => '');
  const a = shell?.indexOf('<main') ?? -1, z = shell?.indexOf('<footer') ?? -1;
  if (a < 0 || z < a) return fail('No se ha podido cargar la página de la guía.');
  const main = previewMain(s, same, { site: SITE, sources: sources?.sources || sources || [], days: ours && /^\d{4}-\d{2}-\d{2}$/.test(fields.date || '') ? [fields.date] : [] });
  const extra = draft && clean(draft) !== clean(p.fields) && !sec;
  const bar = `<style>
    .vista-bar { position: sticky; top: 0; z-index: 1200; display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: center; padding: 10px 16px; background: #ffd566; color: #2b2100; font-size: 14px; line-height: 1.4; }
    .vista-bar a { margin-left: auto; color: inherit; font-weight: 700; }
    [data-to-map], [data-add-descent], .tr-share-info, #compartir, [href="#compartir"], .tr-community, [href="#comunidad"], #cm-bar-slot { display: none !important; }
  </style><div class="vista-bar" role="note"><span><b>Vista previa</b> · propuesta n.º ${p.id}, ${ST[p.status] || ''}. Solo la ve el equipo.${extra ? ' Incluye cambios sin guardar.' : ''}</span><a href="${back}">← Volver a la propuesta</a></div>`;
  const html = `${shell.slice(0, a)}${bar}${main.slice(main.indexOf('<main'))}${shell.slice(z)}`
    .replace(/<title>[^<]*<\/title>/, () => `<title>Vista previa: ${esc(s.river)} · ${esc(s.section)}</title>`)
    .replace(/<link rel="(canonical|alternate)"[^>]*>/g, '').replace('<head>', '<head><meta name="robots" content="noindex">');

  // tramo.js pide los datos por su id: aquí se los damos. Y nada de esta página se cuenta ni se envía a la guía.
  const real = window.fetch.bind(window), reply = (d, status = 200) => Promise.resolve(new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } }));
  const mine = { [`/data/sections/${s.id}.json`]: s, ...(track ? { [`/data/tracks/${s.id}.json`]: track } : {}) };
  window.fetch = (input, init = {}) => {
    const u = new URL(input?.url || input, location.href), method = (init.method || input?.method || 'GET').toUpperCase();
    if (u.origin === location.origin && mine[u.pathname]) return reply(mine[u.pathname]);
    if (u.origin === location.origin && method !== 'GET' && !u.pathname.startsWith('/api/push/')) return reply({ error: 'Es una vista previa.' }, 403);
    return real(input, init);
  };
  navigator.sendBeacon = () => true;
  document.open(); document.write(html); document.close();
}
show();
