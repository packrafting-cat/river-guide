/**
 * Medidores de las Cuencas Internas de Cataluña (backlog 109, iteración 3): propone, para cada tramo de la
 * demarcación, el sensor de caudal de la ACA más probable. Usa el catálogo abierto de su API REST (plataforma
 * Sentilo): https://aplicacions.aca.gencat.cat/sdim2/apirest/catalog. Solo propone (sale en /admin/medidores/);
 * para aceptarlo se copia el enlace de la API del sensor en medidorUrl, que la sincronización reconoce
 * (fuente «aca», con API). Caché del catálogo en data-cache/aca-catalog.json (7 días).
 */
import { readFile, writeFile } from 'node:fs/promises';
import { hasApiGauge } from './gauges.mjs';
import { spanishBasin } from '../public/js/basins.js';

const API = 'https://aplicacions.aca.gencat.cat/sdim2/apirest';
const TTL = 7 * 864e5;
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\b(el|la|els|les|l|del|de|dels|riu|rio|riera|torrent)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
function km(a, b) {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
/** «41.95 2.37», «41.95,2.37» o «2.37 41.95» → [lat, lon] (en Cataluña la latitud es ~40–43). */
function loc(v) {
  const n = String(v || '').match(/-?\d+(?:\.\d+)?/g)?.map(Number) || [];
  if (n.length < 2) return null;
  const [a, b] = n;
  return a > 38 && a < 44 ? [a, b] : b > 38 && b < 44 ? [b, a] : null;
}
const isFlow = (x) => /m3|m³|l\/s/i.test(`${x.unit || ''}`) || /cabal|caudal/i.test(`${x.type || ''} ${x.description || ''}`);

async function catalog(cacheFile) {
  let c = null;
  try { c = JSON.parse(await readFile(cacheFile, 'utf8')); } catch { /* sin caché */ }
  if (c && Date.now() - c.t < TTL) return c.sensors;
  const r = await fetch(`${API}/catalog`, { headers: { accept: 'application/json', 'user-agent': 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const sensors = [];
  const types = new Map();
  for (const p of j.providers || []) {
    for (const s of p.sensors || []) {
      const key = `${s.componentType || '?'} · ${s.type || '?'} · ${s.unit || '?'}`;
      types.set(key, (types.get(key) || 0) + 1);
      const ll = loc(s.location);
      // Solo caudal del río (no de canales ni conducciones).
      if (!ll || !isFlow(s) || /canal|conducci|derivaci/i.test(`${s.description || ''} ${s.componentDesc || ''}`)) continue;
      sensors.push([p.provider, s.sensor, s.componentDesc || s.component || s.description || '', s.unit || '', ll[0], ll[1], s.description || '']);
    }
  }
  // En el registro de la Action, para revisar qué hay en el catálogo.
  console.log(`ACA: catálogo con ${(j.providers || []).length} proveedores; ${sensors.length} sensores de caudal con ubicación.`);
  console.log(`ACA: tipos más frecuentes: ${[...types].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${k} (${n})`).join(' | ')}`);
  console.log(`ACA: ejemplos: ${sensors.slice(0, 6).map((x) => JSON.stringify(x)).join(' ')}`);
  await writeFile(cacheFile, `${JSON.stringify({ t: Date.now(), sensors })}\n`);
  return sensors;
}

export async function suggestAcaGauges(sections, cacheFile) {
  const mine = sections.filter((s) => s.verified && s.kind === 'river' && s.start && spanishBasin(s.basin)?.code === 'ES100' && !hasApiGauge(s.flow));
  if (!mine.length) return [];
  const sensors = await catalog(cacheFile);
  const out = [];
  for (const s of mine) {
    const st = s.flow?.station;
    const river = norm(s.river);
    const mid = s.end ? [(s.start[0] + s.end[0]) / 2, (s.start[1] + s.end[1]) / 2] : s.start;
    const cands = sensors
      .map(([provider, sensor, desc, unit, lat, lon]) => {
        const nd = norm(desc);
        const same = !!river && river.split(' ').some((w) => w.length > 2 && nd.split(' ').includes(w));
        return { provider, sensor, desc, unit, same, km: Math.round(km(mid, [lat, lon]) * 10) / 10 };
      })
      .filter((c) => c.km <= 25)
      .sort((a, b) => (b.same - a.same) || a.km - b.km);
    const best = cands[0];
    if (!best) continue;
    out.push({
      id: s.id, r: s.river, s: s.section, row: s.source?.row || null, now: s.flow?.gaugeUrl || null, nowSrc: st?.src || null,
      code: `${best.provider}/${best.sensor}`, name: best.desc, river: best.desc, km: best.km,
      conf: best.same && best.km <= 10 ? 'alta' : best.same || best.km <= 3 ? 'media' : 'baja',
      url: `${API}/data/${best.provider}/${best.sensor}`,
      alt: cands.slice(1, 3).map((x) => ({ code: `${x.provider}/${x.sensor}`, name: x.desc, km: x.km })),
    });
  }
  console.log(`ACA: ${out.length} tramos de las Cuencas Internas con sensor propuesto (${out.filter((x) => x.conf === 'alta').length} de confianza alta).`);
  return out;
}
