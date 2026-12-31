// Temporal, no publicar: distancia de cada punto a la carretera y al sendero más cercanos.
import { readFile, readdir } from 'node:fs/promises';
import { shuttleModes } from '../public/js/lanzadera.js';
import { routeKey } from './lanzadera.mjs';
const c = JSON.parse(await readFile('data-cache/lanzadera.json', 'utf8')), d = 'public/data/sections/', memo = {};
const near = async (m, p) => {
  const k = `${m}${p}`; if (k in memo) return memo[k];
  await new Promise((r) => setTimeout(r, 1500));
  try {
    const r = await fetch(`https://routing.openstreetmap.de/routed-${m}/nearest/v1/${m}/${p[1]},${p[0]}?number=1`, { headers: { 'user-agent': 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)' }, signal: AbortSignal.timeout(20000) });
    const w = (await r.json()).waypoints?.[0]; return memo[k] = w ? [Math.round(w.distance), w.location[1], w.location[0]] : null;
  } catch { return null; }
};
for (const f of (await readdir(d)).sort()) {
  const s = JSON.parse(await readFile(d + f, 'utf8'));
  for (const m of s.verified ? shuttleModes(s) : []) {
    const x = c[routeKey(s, m)]; if (!x?.no) continue;
    console.log(`DIAG ${JSON.stringify({ id: s.id, m, no: x.no, sc: await near('car', s.start), sf: await near('foot', s.start), ec: await near('car', s.end), ef: await near('foot', s.end) })}`);
  }
}
