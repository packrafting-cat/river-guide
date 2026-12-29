// Tramos de whitewater.guide elegidos en /admin/wwguide/ → /data/wwguide.json, que el mapa enseña junto a los de RiverMap.
// Va en su propio fichero porque cada tramo lleva su licencia (CC BY-NC…, o derechos reservados con permiso): no mezclar con el ODbL de RiverMap.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Candidato → tramo del mapa, con los nombres de campo de index.json. Sin los campos vacíos: son miles y el mapa los baja todos. */
export function wwSection(x) {
  if (!x?.uuid || !x.p || !x.r) return null;
  const [flow, level] = [x.flow, x.level].map((v) => (v?.u ? v : null)); // sin unidad no se enseñan, y el medidor solo sale con su rango
  const s = { id: `ww-${x.uuid}`, ww: x.uuid, r: x.r, s: x.s || '', c: x.c || '', t: 'river', g: x.g || '', g0: x.g0, g1: x.g1, p: x.p, e: x.e, k: x.km, flow, level,
    gauge: x.gauge && (flow || level) ? { n: x.gauge.n, url: x.gauge.url } : null, url: x.url, lic: x.lic, licUrl: x.licUrl, by: x.by };
  return Object.fromEntries(Object.entries(s).filter(([k, v]) => ['r', 's', 'c', 'g'].includes(k) || (v != null && v !== '')));
}
/**
 * Los elegidos, salvo los que ya salen en el mapa como tramo nuestro o de RiverMap (saldrían dos veces), los de coordenadas
 * erróneas y las pruebas de whitewater.guide: en el panel se pueden elegir todos de golpe.
 */
export function layer(sections, chosen) {
  const want = new Set(chosen);
  return sections.filter((x) => want.has(x.uuid) && x.light !== 'rojo' && x.rg !== 'Test region'
    && !(['enlazado', 'mismo'].includes(x.kind) && x.targets.some((t) => t.map))).map(wwSection).filter(Boolean)
    .sort((a, b) => (a.url < b.url ? -1 : 1)); // por región: comprimido ocupa menos
}

async function main() {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'public/data/wwguide.json');
  const base = process.env.PUSH_BASE || 'https://kayak-whitewater-river-guide.packrafting.cat';
  const r = await fetch(`${base}/api/wwguide/capa`, { headers: { 'user-agent': 'river-guide-sync' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`No se han podido leer los elegidos (HTTP ${r.status}): se queda lo que había.`);
  const { uuids } = await r.json();
  if (!Array.isArray(uuids)) throw new Error('Respuesta sin la lista de elegidos: se queda lo que había.');
  const data = JSON.parse(await readFile(path.join(ROOT, 'public/data/wwguide-candidatos.json'), 'utf8'));
  const l = layer(data.sections, uuids);
  const text = `{"source":${JSON.stringify(data.source)},\n"sections":[\n${l.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`;
  if (text !== await readFile(OUT, 'utf8').catch(() => '')) await writeFile(OUT, text);
  console.log(`whitewater.guide: ${l.length} tramos en el mapa (${uuids.length} elegidos).`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
