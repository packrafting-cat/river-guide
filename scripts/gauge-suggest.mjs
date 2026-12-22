/**
 * Medidores (tarea 34): propone la estación oficial más probable para los tramos de Francia que no tienen
 * una estación concreta (sin medidor, enlace genérico o fuente sin API). Usa el referencial abierto de
 * Hub'Eau Hydrométrie (estaciones en servicio a menos de 20 km del embarque) y elige la del mismo río más
 * cercana al tramo. Solo propone: la hoja no se toca. Para aceptarla, copiar su enlace (hydro.eaufrance.fr)
 * en la columna medidorUrl, que la sincronización ya reconoce (fuente «hubeau», con API).
 * Caché en data-cache/gauge-suggest.json (30 días por punto).
 */
import { readFile, writeFile } from 'node:fs/promises';
import { hasApiGauge } from './gauges.mjs';

const API = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/referentiel/stations';
const TTL = 30 * 864e5;
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\b(le|la|les|l|du|de|des|riviere|rio|river|torrent)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
function km(a, b) {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const isFrance = (s) => [s.country, ...(s.countries || [])].some((c) => /francia|france/i.test(c || ''));

export async function suggestGauges(sections, cacheFile, { max = 60 } = {}) {
  let cache = {};
  try { cache = JSON.parse(await readFile(cacheFile, 'utf8')); } catch { /* vacía */ }
  const out = [];
  let fetched = 0;
  for (const s of sections) {
    if (!s.verified || s.kind !== 'river' || !s.start || !isFrance(s)) continue;
    const st = s.flow?.station;
    if (hasApiGauge(s.flow)) continue; // ya tiene estación con API, incluso si es secundaria
    const key = `${s.start[0].toFixed(2)},${s.start[1].toFixed(2)}`;
    let c = cache[key];
    if (!c || Date.now() - c.t > TTL) {
      if (fetched >= max) continue; // el resto, en la próxima sincronización
      try {
        const u = `${API}?latitude=${s.start[0]}&longitude=${s.start[1]}&distance=20&en_service=true&format=json&size=50&fields=code_station,libelle_station,libelle_cours_eau,latitude_station,longitude_station`;
        const r = await fetch(u);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        c = { t: Date.now(), st: (j.data || []).map((x) => [x.code_station, x.libelle_station, x.libelle_cours_eau, +x.latitude_station.toFixed(5), +x.longitude_station.toFixed(5)]) };
        cache[key] = c; fetched++;
      } catch (e) { console.warn(`Hub'Eau ${s.id}: ${e.message}`); continue; }
    }
    const river = norm(s.river);
    const mid = s.end ? [(s.start[0] + s.end[0]) / 2, (s.start[1] + s.end[1]) / 2] : s.start;
    const cands = c.st
      .map(([code, name, cours, lat, lon]) => {
        const nc = norm(cours) || norm(name);
        const same = river && nc && river.split(' ').some((w) => w.length > 2 && nc.split(' ').includes(w));
        return { code, name, river: cours, same, km: Math.round(km(mid, [lat, lon]) * 10) / 10 };
      })
      .sort((a, b) => (b.same - a.same) || a.km - b.km);
    const best = cands[0];
    if (!best) continue;
    out.push({
      id: s.id, r: s.river, s: s.section, row: s.source?.row || null, now: s.flow?.gaugeUrl || null, nowSrc: st?.src || null,
      code: best.code, name: best.name, river: best.river, km: best.km, conf: best.same && best.km <= 10 ? 'alta' : best.same ? 'media' : 'baja',
      url: `https://www.hydro.eaufrance.fr/stationhydro/${best.code}/fiche`,
      alt: cands.slice(1, 3).map((x) => ({ code: x.code, name: x.name, km: x.km })),
    });
  }
  await writeFile(cacheFile, `${JSON.stringify(cache)}\n`);
  if (fetched) console.log(`Hub'Eau: ${fetched} consultas nuevas; ${out.length} tramos de Francia con estación propuesta.`);
  return out.sort((a, b) => ({ alta: 0, media: 1, baja: 2 }[a.conf] - { alta: 0, media: 1, baja: 2 }[b.conf]) || a.r.localeCompare(b.r, 'es'));
}
