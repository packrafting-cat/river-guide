// Portada de la guía. Publicada, la página ya trae las cifras y las listas escritas (scripts/build.mjs) y aquí no
// se pide nada. Sin compilar, enseña la silueta de las cifras (.sk) mientras llegan los datos.
import { loadIndex } from './data.js';
import { statsHtml, countriesHtml, topHtml, updatedText } from './guia-modelo.js';

const box = document.getElementById('stats');
const json = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);

async function load() {
  box.setAttribute('aria-busy', 'true');
  document.getElementById('stats-error')?.remove();
  try {
    // Los importados llegan aparte: si fallan, la página sale igual con lo nuestro.
    const [list, meta, rm] = await Promise.all([loadIndex(), json('/data/meta.json'), json('/data/rivermap.json').then((d) => d?.sections || [])]);
    const stats = statsHtml(list, rm);
    box.querySelectorAll('[data-k]').forEach((el) => { el.innerHTML = stats[el.dataset.k]; });
    document.getElementById('countries').innerHTML = countriesHtml(list, rm);
    document.getElementById('top').innerHTML = topHtml(list);
    if (meta?.generatedAt) document.getElementById('updated').textContent = updatedText(meta.generatedAt);
  } catch {
    const p = Object.assign(document.createElement('p'), { id: 'stats-error', className: 'stats-error' });
    p.setAttribute('role', 'alert');
    const again = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Reintentar' });
    again.addEventListener('click', load);
    p.append(Object.assign(document.createElement('span'), { textContent: 'No se han podido cargar las cifras.' }), ' ', again);
    box.after(p);
  }
  box.removeAttribute('aria-busy');
}

if (box?.hasAttribute('aria-busy')) load();
