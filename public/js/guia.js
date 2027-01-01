// Portada de la guía. Publicada, la página ya trae las cifras y las listas escritas (scripts/build.mjs) y aquí no
// se pide nada. Sin compilar, enseña la silueta de las cifras (.sk) mientras llegan los datos.
import { loadIndex } from './data.js';
import { figuresReady, figuresFailed } from './cifras.js';
import { statsHtml, countriesHtml, topHtml, topRiversHtml, updatedText } from './guia-modelo.js';

const box = document.getElementById('stats');
const json = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);

async function load() {
  try {
    // Los importados llegan aparte: si fallan, la página sale igual con lo nuestro.
    const [list, meta, ...imported] = await Promise.all([loadIndex(), json('/data/meta.json'), ...['rivermap', 'wwguide'].map((f) => json(`/data/${f}.json`).then((d) => d?.sections || []))]), rm = imported.flat();
    const stats = statsHtml(list, rm);
    box.querySelectorAll('[data-k]').forEach((el) => { el.innerHTML = stats[el.dataset.k]; });
    document.getElementById('countries').innerHTML = countriesHtml(list, rm);
    document.getElementById('rios-top').innerHTML = topRiversHtml(list);
    document.getElementById('top').innerHTML = topHtml(list);
    if (meta?.generatedAt) document.getElementById('updated').textContent = updatedText(meta.generatedAt);
    figuresReady(box);
  } catch { figuresFailed(box, load); }
}

if (box?.hasAttribute('aria-busy')) load();
