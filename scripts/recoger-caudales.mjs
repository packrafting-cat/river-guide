#!/usr/bin/env node
/**
 * Pide a la guía que ponga al día las estaciones, en tandas de 8 (flow-collect.yml). Primero las de la hoja; con «importados»,
 * también las de los tramos de RiverMap, cada unas 3 h. Tope de 60 tandas y 8 minutos.
 * Si la guía no responde 3 veces seguidas, se deja: seguir gastaba más cupo de Cloudflare sin recoger nada (30/12/2026).
 */
import { fileURLToPath } from 'node:url';
import { avisar, pedir } from './guia-api.mjs';

export async function recoger(site, { tandas = 60, tope = 480e3, pausa = 4000, ...opts } = {}) {
  // Medidores de los tramos de RiverMap: una consulta para todos (la primera, si toca, renueva la lista de estaciones).
  for (let i = 0; i < 2; i++) await pedir(`${site}/api/flow/rivermap`, { ...opts, intentos: 1 }).then((r) => console.log(JSON.stringify(r)), (e) => console.log(`RiverMap: ${e.message}`));
  const fin = Date.now() + tope;
  let seguidas = 0;
  for (let i = 1; i <= tandas; i++) {
    if (Date.now() >= fin) { console.log('Tope de tiempo'); break; }
    try {
      const r = await pedir(`${site}/api/flow/refresh?max=8&importados=1`, { ms: 90000, ...opts, intentos: 1 });
      console.log(JSON.stringify(r)); seguidas = 0;
      if (r.pending === 0) break;
    } catch (e) {
      console.log(`Tanda ${i}: ${e.message}`);
      if (++seguidas >= 3) throw e;
    }
    await new Promise((f) => setTimeout(f, pausa));
  }
  const { stations } = await pedir(`${site}/api/flow/status`, { ms: 30000, ...opts });
  const mal = stations.filter((s) => s.adapter && (s.error || !s.last));
  console.log(`${stations.length} estaciones, ${mal.length} sin datos`);
  for (const s of mal) console.log(` - ${s.key} ${s.name} → ${s.error || 'sin lecturas'}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await recoger(process.env.SITE).catch((e) => { avisar('Caudales sin recoger', e.message); process.exit(1); });
}
