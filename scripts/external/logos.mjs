// Logos de las fuentes (tarea 24): favicon de cada web, guardado en public/img/fuentes/<id>.png para no
// depender de terceros al mostrar la guía. Se usan en /fuentes/ y en los botones de enlace de las fichas.
import { writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, readJson, sleep } from './common.mjs';

// Fuentes sin web en la pestaña «Fuentes» o enlaces de la ficha que no son una fuente de la pestaña.
const EXTRA = { 'kayaking-spain': 'kayakingspain.com', 'topos-dirk': null, youtube: 'youtube.com',
  'whitewater-guidebook': 'whitewaterguidebook.com', 'bh-white-water': 'white-water.ba' };
// Logo propio (artículos del blog): el mismo de las fotos de relleno, en pequeño.
const DIRECT = { 'packrafting-cat': 'https://lh3.googleusercontent.com/pw/AP1GczMbyVIaEg66EuyBcaIvfmK1DaDV_a0zKVnZNWZWVtnQ2V6OBhNVhBTzUtIFigpEf0QMAyd3rey52GXdgfukbllnYhdEiRv1J7rxD2DgmMBJsDO2ll-a6w1zeUEsGhp4dDyLjxvE8F2d-9LEuFh4-Ag85g=s128' };

const isImage = (b) => b.length >= 100 && !/^\s*</.test(b.subarray(0, 60).toString('latin1'));
async function image(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (!isImage(buf)) throw new Error('no es una imagen');
  return buf;
}
/** Icono que declara la propia web (el favicon de Google no conoce todas, p. ej. rivermap.org). */
async function ownIcon(web) {
  const page = await fetch(web, { signal: AbortSignal.timeout(20000) });
  const html = await page.text(), base = page.url || web; // la portada puede redirigir (rivermap.org → /map/)
  const urls = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0])
    .filter((l) => /rel=["']?[^"'>]*icon/i.test(l) && !/mask-icon/i.test(l))
    .sort((a, b) => /apple-touch/i.test(b) - /apple-touch/i.test(a))
    .map((l) => l.match(/href=["']?([^"'\s>]+)/i)?.[1])
    .filter((h) => h && !/\.svg(\?|$)/i.test(h));
  // Icono de la aplicación en el manifiesto: el más pequeño a partir de 64 px.
  const mf = html.match(/<link\b[^>]*rel=["']manifest["'][^>]*>/i)?.[0].match(/href=["']([^"']+)/i)?.[1];
  if (mf) {
    try {
      const mu = new URL(mf, base).href;
      const px = (i) => parseInt(i.sizes, 10) || 0;
      const icons = ((await (await fetch(mu, { signal: AbortSignal.timeout(20000) })).json()).icons || [])
        .filter((i) => i.src && !/svg/i.test(`${i.type} ${i.src}`) && !/^(maskable|monochrome)$/.test(i.purpose || ''))
        .sort((a, b) => (px(a) < 64) - (px(b) < 64) || px(a) - px(b));
      urls.push(...icons.map((i) => new URL(i.src, mu).href));
    } catch { /* sin manifiesto legible */ }
  }
  for (const h of [...urls, '/favicon.ico']) { try { return await image(new URL(h, base).href); } catch { /* siguiente */ } }
  throw new Error('sin icono propio');
}

export async function fetchLogos(_sections, log = console.log) {
  const list = await readJson(path.join(ROOT, 'public', 'data', 'fuentes.json'), []);
  const dir = path.join(ROOT, 'public', 'img', 'fuentes');
  await mkdir(dir, { recursive: true });
  const hosts = {};
  const webs = Object.fromEntries(list.map((x) => [x.id, x.web]));
  for (const x of list) { try { hosts[x.id] = new URL(x.web).hostname.replace(/^www\./, ''); } catch { /* sin web */ } }
  for (const [id, h] of Object.entries(EXTRA)) if (h && !hosts[id]) hosts[id] = h;
  const done = [];
  for (const [id, host] of Object.entries(hosts)) {
    try {
      let buf;
      try { buf = await image(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`); }
      catch (e) {
        // Si ya hay uno guardado, se conserva.
        if (await access(path.join(dir, `${id}.png`)).then(() => true, () => false)) continue;
        log(`  logo ${id} (${host}): ${e.message}; se busca en su web`);
        buf = await ownIcon(webs[id] || `https://${host}/`);
      }
      await writeFile(path.join(dir, `${id}.png`), buf);
      done.push(id);
    } catch (e) { log(`  logo ${id} (${host}): ${e.message}`); }
    await sleep(300);
  }
  for (const [id, url] of Object.entries(DIRECT)) {
    try { await writeFile(path.join(dir, `${id}.png`), await image(url)); done.push(id); } catch (e) { log(`  logo ${id}: ${e.message}`); }
  }
  log(`Logos: ${done.length} guardados en public/img/fuentes/`);
  return { at: new Date().toISOString(), logos: done };
}
