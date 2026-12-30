/**
 * Compilación para publicar: la lanza Cloudflare Pages en cada despliegue (`npm run build`), sobre su propia copia.
 *  - Une y minifica los módulos de /js/ y las hojas de /css/ en /b/, con la huella del contenido en el nombre.
 *    Como un nombre nunca cambia de contenido, el navegador los guarda un año (public/_headers).
 *  - Cambia las direcciones en todas las páginas.
 *  - Pone en cada página la pantalla de carga de la app instalada (scripts/pantalla-carga.mjs).
 *  - Escribe en /guia/, /estadisticas/ y /calendario/ las cifras (y las listas de /guia/), para que salgan sin esperar a los datos.
 * Los originales se quedan en su sitio: los usan /admin/, las páginas traducidas y las pestañas ya abiertas.
 * En local no hace falta: `npm run dev` sirve public/ tal cual. Para probarla: node scripts/build.mjs <copia de public>
 */
import { build, transform } from 'esbuild';
import { writeImportedDashboardQuality } from './dashboard-rivermap.mjs';
import { fillGuide } from '../public/js/guia-modelo.js';
import { fillStats, fillCalendar } from '../public/js/cifras.js';
import { withPlay } from './app-play.mjs';
import { loaderScript, withLoader } from './pantalla-carga.mjs';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const OUT = 'b'; // carpeta de lo compilado; lo que falta lo contesta su propio 404.html (antes era /a/, y hay navegadores con archivos malos guardados)
const TARGET = ['es2022', 'safari16'];
const SCRIPT = /(<script type="module" src=")(\/js\/[\w-]+\.js)(?:\?[^"]*)?(")/g;
const STYLE = /(<link rel="stylesheet" href=")(\/css\/[\w-]+\.css)(?:\?[^"]*)?(")/g;
const STYLE_IN_JS = /(['"`])(\/css\/[\w-]+\.css)(?:\?[^'"`]*)?\1/g; // hojas que un módulo carga cuando le hacen falta

export async function buildSite(dir) {
  const root = path.resolve(dir), abs = (url) => path.join(root, url);
  await writeImportedDashboardQuality(root);
  const pages = (await readdir(root, { recursive: true })).filter((f) => f.endsWith('.html')).map((f) => path.join(root, f));
  const html = new Map(await Promise.all(pages.map(async (f) => [f, await readFile(f, 'utf8')])));

  // Si algo falla, la página sale con la silueta y las cifras las pide el navegador: no vale la pena parar el despliegue.
  const read = async (f) => JSON.parse(await readFile(abs(`data/${f}.json`), 'utf8'));
  const figures = {
    guia: async (s) => { const [list, rm, ww, meta] = await Promise.all(['index', 'rivermap', 'wwguide', 'meta'].map(read)); return fillGuide(s, { list, rm: [...rm.sections, ...ww.sections], generatedAt: meta.generatedAt }); },
    estadisticas: async (s) => fillStats(s, (await Promise.all(['calendar', 'descensos-aprox'].map(read))).flat()),
    calendario: async (s) => fillCalendar(s, await read('calendar')),
  };
  for (const [name, fill] of Object.entries(figures)) {
    const page = abs(`${name}/index.html`);
    if (!html.has(page)) continue;
    try {
      const filled = await fill(html.get(page));
      if (!filled) throw new Error('falta algún hueco en la página');
      html.set(page, filled);
    } catch (e) { console.warn(`/${name}/ se publica sin las cifras escritas: ${e.message}`); }
  }

  await mkdir(abs(OUT), { recursive: true });
  // Un archivo que aún no ha llegado: Pages sirve el 404.html más cercano, con un 404 que no se guarda. Sin él contestaría la portada con un 200,
  // guardada un año. No pasarlo por functions/: cada archivo gastaría una petición del límite diario (55 en la primera visita al mapa).
  await writeFile(abs(`${OUT}/404.html`), '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>404</title>Todavía no está publicado.\n');
  const css = new Map();
  for (const f of (await readdir(abs('css'))).filter((x) => x.endsWith('.css'))) {
    const { code } = await transform(await readFile(abs(`css/${f}`), 'utf8'), { loader: 'css', minify: true, target: TARGET });
    const url = `/${OUT}/${f.slice(0, -4)}-${createHash('sha256').update(code).digest('hex').slice(0, 10)}.css`;
    await writeFile(abs(url), code);
    css.set(`/css/${f}`, url);
  }
  const need = (map, url, where) => { if (!map.has(url)) throw new Error(`${where}: no existe ${url}`); return map.get(url); };

  // Lo que se compila puede ser una copia de public/: scripts/ es siempre el de aquí, y desde scripts/ se vuelve a la copia.
  const HERE = import.meta.dirname, PUBLIC = path.join(HERE, '../public') + path.sep, NEXT = path.join(root, '../scripts') + path.sep;
  const place = (f) => (f.startsWith(NEXT) ? path.join(HERE, f.slice(NEXT.length)) : f.startsWith(PUBLIC) ? path.join(root, f.slice(PUBLIC.length)) : f);
  const entries = [...new Set([...html.values()].flatMap((s) => [...s.matchAll(SCRIPT)].map((m) => m[2])))];
  const { metafile } = await build({
    entryPoints: entries.map(abs), outdir: abs(OUT), entryNames: '[name]-[hash]', chunkNames: 'c-[hash]',
    bundle: true, splitting: true, format: 'esm', minify: true, target: TARGET, metafile: true, define: { 'process.env': '{}' }, absWorkingDir: root, logLevel: 'warning',
    plugins: [{
      name: 'guia',
      setup(b) {
        // «./x.js?v=3» y «/js/x.js» son el mismo archivo: así cada módulo entra una sola vez.
        b.onResolve({ filter: /^\.{0,2}\// }, (a) => (a.kind === 'entry-point' ? null : { path: place(a.path.startsWith('/') ? abs(a.path.split('?')[0]) : path.resolve(a.resolveDir, a.path.split('?')[0])) }));
        // La vista previa de una propuesta usa la plantilla de scripts/section-pages.mjs, que además lee archivos. En el navegador no se
        // llama a nada de eso: basta con que los módulos de Node existan. cronicas.mjs sí lee su configuración al cargarse.
        b.onResolve({ filter: /^node:/ }, (a) => ({ path: a.path, namespace: 'node-vacio' }));
        b.onLoad({ filter: /.*/, namespace: 'node-vacio' }, () => ({ loader: 'js', contents: "module.exports = { readFileSync: () => '{\"autores\":[],\"titulos\":{}}' };" }));
        b.onLoad({ filter: /\.js$/ }, async (a) => ({ loader: 'js', contents: (await readFile(a.path, 'utf8')).replace(STYLE_IN_JS, (_, q, url) => q + need(css, url, path.basename(a.path)) + q) }));
      },
    }],
  });
  const js = new Map(Object.entries(metafile.outputs).filter(([, o]) => o.entryPoint).map(([f, o]) => [`/${o.entryPoint}`, `/${f}`]));

  const loader = await loaderScript(async (code) => (await transform(code, { minify: true, target: 'es2019' })).code);
  let changed = 0;
  await Promise.all([...html].map(async ([file, s]) => {
    const where = path.relative(root, file);
    const next = withPlay(withLoader(s, loader)).replace(SCRIPT, (_, a, url, z) => a + need(js, url, where) + z).replace(STYLE, (_, a, url, z) => a + need(css, url, where) + z);
    if (next !== s) { changed++; await writeFile(file, next); }
  }));
  return { pages: changed, js: js.size, css: css.size, files: Object.keys(metafile.outputs).length };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const dir = process.argv[2] || (process.env.CF_PAGES && 'public');
  if (!dir) { console.error('Esto reescribe las páginas: en local, indica una copia (node scripts/build.mjs /tmp/copia).'); process.exit(1); }
  const t = Date.now(), r = await buildSite(dir);
  console.log(`Compilado en ${((Date.now() - t) / 1000).toFixed(1)} s: ${r.pages} páginas, ${r.files} archivos de JavaScript y ${r.css} hojas de estilo.`);
}
