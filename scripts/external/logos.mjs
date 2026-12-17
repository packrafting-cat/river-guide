// Logos de las fuentes (tarea 24): favicon de cada web, guardado en public/img/fuentes/<id>.png para no
// depender de terceros al mostrar la guía. Se usan en /fuentes/ y en los botones de enlace de las fichas.
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, readJson, sleep } from './common.mjs';

// Fuentes sin web en la pestaña «Fuentes» o enlaces de la ficha que no son una fuente de la pestaña.
const EXTRA = { 'kayaking-spain': 'kayakingspain.com', 'topos-dirk': null, youtube: 'youtube.com' };

export async function fetchLogos(_sections, log = console.log) {
  const list = await readJson(path.join(ROOT, 'public', 'data', 'fuentes.json'), []);
  const dir = path.join(ROOT, 'public', 'img', 'fuentes');
  await mkdir(dir, { recursive: true });
  const hosts = {};
  for (const x of list) { try { hosts[x.id] = new URL(x.web).hostname.replace(/^www\./, ''); } catch { /* sin web */ } }
  for (const [id, h] of Object.entries(EXTRA)) if (h && !hosts[id]) hosts[id] = h;
  const done = [];
  for (const [id, host] of Object.entries(hosts)) {
    try {
      const r = await fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 100) throw new Error('vacío');
      await writeFile(path.join(dir, `${id}.png`), buf);
      done.push(id);
    } catch (e) { log(`  logo ${id} (${host}): ${e.message}`); }
    await sleep(300);
  }
  log(`Logos: ${done.length} guardados en public/img/fuentes/`);
  return { at: new Date().toISOString(), logos: done };
}
