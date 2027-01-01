// Pinta una ficha sin publicar (una propuesta o una fila de la hoja) con la plantilla de las publicadas, dentro de la página de un tramo cualquiera.
// Usa archivos de scripts/: solo funciona compilada (node scripts/build.mjs), no con «npm run dev».
import { pagePath, previewMain } from '../../scripts/section-pages.mjs';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Los otros tramos publicados del mismo río. */
export const sameRiver = (s, index) => (index || []).filter((x) => x.ok && x.id !== s.id && plain(x.r) === plain(s.river)).map((x) => ({ id: x.id, river: x.r, section: x.s, km: x.k, grade: x.g, gmin: x.g0, gmax: x.g1, page: pagePath({ id: x.id, river: x.r }) }));

/** Cambia la página entera por la ficha. Devuelve false si no se ha podido leer la página que sirve de molde. */
export async function paint(s, track, { index, sources, same = [], days = [], note = '', back, backText }) {
  const model = (index || []).find((x) => x.ok), shell = model && await fetch(pagePath({ id: model.id, river: model.r })).then((x) => (x.ok ? x.text() : '')).catch(() => '');
  const a = shell?.indexOf('<main') ?? -1, z = shell?.indexOf('<footer') ?? -1;
  if (a < 0 || z < a) return false;
  const main = previewMain(s, same, { site: SITE, sources: sources?.sources || sources || [], days });
  const bar = `<style>
    .vista-bar { position: sticky; top: 0; z-index: 1200; display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: center; padding: 10px 16px; background: #ffd566; color: #2b2100; font-size: 14px; line-height: 1.4; }
    .vista-bar a { margin-left: auto; color: inherit; font-weight: 700; }
    [data-to-map], [data-add-descent], .tr-share-info, #compartir, [href="#compartir"], .tr-community, [href="#comunidad"], #cm-bar-slot { display: none !important; }
  </style><div class="vista-bar" role="note"><span><b>Vista previa</b> · ${esc(note)}</span><a href="${esc(back)}">${esc(backText)}</a></div>`;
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
  return true;
}
