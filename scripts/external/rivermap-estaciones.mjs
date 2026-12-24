// Busca en la API de RiverMap las estaciones del SAIH Ebro que usa la guía y aún no están emparejadas (functions/_lib/flow-rivermap.js).
//   RIVERMAP_API_KEY=… node scripts/external/rivermap-estaciones.mjs
// Solo enseña el resultado: los UUID se añaden a mano en flow-rivermap.js y en scripts/rivermap-stations.json. La lista entera se puede
// pedir como mucho una vez por hora. La clave no se imprime.
import { readFile } from 'node:fs/promises';
import { hasEbro } from '../../functions/_lib/flow-rivermap.js';

const key = String(process.env.RIVERMAP_API_KEY || '').trim();
if (!key) { console.log('Falta RIVERMAP_API_KEY: no se busca nada.'); process.exit(0); }
const mine = JSON.parse(await readFile(new URL('../../public/data/flow-stations.json', import.meta.url), 'utf8')).filter((s) => s.src === 'saih-ebro' && !hasEbro(s.id));
const r = await fetch('https://api.rivermap.org/v2/stations?status=all', { headers: { accept: 'application/json', 'x-key': key }, redirect: 'manual', signal: AbortSignal.timeout(120000) }).catch(() => null);
if (!r?.ok) { console.error(`RiverMap: ${r ? `HTTP ${r.status}` : 'no se ha podido conectar'}`); process.exit(1); }
const all = (await r.json()).stations || [];
const ebro = all.filter((s) => /saihebro/i.test(JSON.stringify(s.sourceLinks || {})) || /saihebro/i.test(String(s.parserConfigs || '')));
console.log(`${all.length} estaciones en RiverMap, ${ebro.length} del SAIH Ebro.`);
for (const m of mine) {
  const hit = ebro.filter((s) => new RegExp(`\\b${m.id}(?!\\d)`).test(`${JSON.stringify(s.sourceLinks || {})} ${s.parserConfigs || ''}`));
  console.log(`${m.id} ${m.name}: ${hit.map((s) => `${s.id} · ${s.name} · ${s.isActive ? 'activa' : 'INACTIVA'} · ${(s.sensors || []).join('+')}`).join(' | ') || 'no está (se puede pedir a RiverMap)'}`);
}
