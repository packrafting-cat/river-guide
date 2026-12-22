// Auditorías externas (iteración 4): node scripts/external/run.mjs [--only=eauxvives,wwguide]
// Guarda public/data/externos.json (lo lee /admin/fuentes/) y data-cache/external/*.json.
// Cada auditoría es independiente: si una falla, las demás siguen y su resultado anterior se conserva.
import path from 'node:path';
import { ROOT, CACHE, readJson, writeJson, ourSections } from './common.mjs';
import { auditEauxVives } from './eauxvives.mjs';
import { auditWwGuide } from './wwguide.mjs';
import { auditRiverApp } from './riverapp.mjs';
import { fetchLogos } from './logos.mjs';
import { auditTrailCode } from './trailcode.mjs';
import { auditTcSources } from './tcsources.mjs';
import { buildRiversIndex } from './rivers-index.mjs';

const AUDITS = { eauxvives: auditEauxVives, wwguide: auditWwGuide, riverapp: auditRiverApp, logos: fetchLogos, trailcode: auditTrailCode, tcsources: auditTcSources };
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const OUT = path.join(ROOT, 'public', 'data', 'externos.json');

const sections = await ourSections();
console.log(`Tramos nuestros: ${sections.length}`);
const out = await readJson(OUT, {});
out.errors = {};
for (const [k, fn] of Object.entries(AUDITS)) {
  if (only.length && !only.includes(k)) continue;
  console.log(`\n== ${k}`);
  try {
    out[k] = await fn(sections, console.log);
    await writeJson(path.join(CACHE, `${k}.json`), out[k]);
  } catch (e) {
    console.log(`ERROR ${k}: ${e.stack || e.message}`);
    out.errors[k] = `${new Date().toISOString().slice(0, 16)} · ${e.message}`;
  }
}
out.at = new Date().toISOString();
await writeJson(OUT, out);
console.log('\nGuardado public/data/externos.json');
await buildRiversIndex().catch((e) => console.log(`ERROR índice por río: ${e.message}`));
