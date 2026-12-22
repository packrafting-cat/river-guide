/**
 * Medidores de Eslovenia: propone, para cada tramo esloveno sin estación con API, la estación de ARSO más
 * probable (mismo río y la más cercana al centro del tramo, a menos de 25 km). Usa el XML abierto con el
 * último dato de todas las estaciones, que trae río y coordenadas: https://www.arso.gov.si/xml/vode/hidro_podatki_zadnji.xml
 * Solo propone (sale en /admin/medidores/): para aceptarla se copia su enlace (…/amp/H<código>_g_1.html) en
 * medidorUrl, que la sincronización ya reconoce (fuente «arso», con API). Caché en data-cache/arso-stations.json (7 días).
 */
import { readFile, writeFile } from 'node:fs/promises';
import { hasApiGauge } from './gauges.mjs';

const XML = 'https://www.arso.gov.si/xml/vode/hidro_podatki_zadnji.xml';
const TTL = 7 * 864e5;
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\b(reka|potok|rio|river)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
function km(a, b) {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const isSlovenia = (s) => [s.country, ...(s.countries || [])].some((c) => /eslovenia|slovenia/i.test(c || ''));

async function stations(cacheFile) {
  try {
    const c = JSON.parse(await readFile(cacheFile, 'utf8'));
    if (Date.now() - c.t < TTL && c.st?.length) return c.st;
  } catch { /* sin caché */ }
  const r = await fetch(XML, { headers: { 'user-agent': 'river-guide (packrafting.cat)' } });
  if (!r.ok) throw new Error(`ARSO HTTP ${r.status}`);
  const xml = await r.text();
  const st = [];
  for (const m of xml.matchAll(/<postaja([^>]*)>([\s\S]*?)<\/postaja>/g)) {
    const at = (n) => m[1].match(new RegExp(`${n}="([^"]*)"`))?.[1];
    const tag = (n) => m[2].match(new RegExp(`<${n}>([^<]*)</${n}>`))?.[1]?.trim();
    const lat = Number(at('wgs84_sirina')), lon = Number(at('wgs84_dolzina'));
    if (!at('sifra') || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    st.push([at('sifra'), tag('merilno_mesto') || '', tag('reka') || '', lat, lon, tag('pretok') ? 1 : 0]);
  }
  if (!st.length) throw new Error('ARSO: el XML no trae estaciones');
  await writeFile(cacheFile, `${JSON.stringify({ t: Date.now(), st })}\n`);
  return st;
}

export async function suggestArsoGauges(sections, cacheFile) {
  const todo = sections.filter((s) => s.verified && s.kind === 'river' && s.start && isSlovenia(s) && !hasApiGauge(s.flow));
  if (!todo.length) return [];
  const st = await stations(cacheFile);
  const out = [];
  for (const s of todo) {
    const river = norm(s.river);
    const mid = s.end ? [(s.start[0] + s.end[0]) / 2, (s.start[1] + s.end[1]) / 2] : s.start;
    const cands = st
      .map(([code, name, reka, lat, lon, q]) => {
        const nr = norm(reka);
        const same = !!river && !!nr && (nr === river || river.split(' ').every((w) => nr.split(' ').includes(w)));
        return { code, name, river: reka, same, q, km: Math.round(km(mid, [lat, lon]) * 10) / 10 };
      })
      .filter((x) => x.km <= 25)
      .sort((a, b) => (b.same - a.same) || (b.q - a.q) || a.km - b.km);
    const best = cands[0];
    if (!best) continue;
    out.push({
      id: s.id, r: s.river, s: s.section, row: s.source?.row || null, now: s.flow?.gaugeUrl || s.links?.rivermap || null, nowSrc: s.flow?.station?.src || (s.links?.rivermap ? 'rivermap' : null),
      code: `H${best.code}`, name: `${best.river} · ${best.name}${best.q ? '' : ' (solo nivel)'}`, river: best.river, km: best.km,
      conf: best.same && best.km <= 10 ? 'alta' : best.same ? 'media' : 'baja', src: 'ARSO',
      url: `https://www.arso.gov.si/vode/podatki/amp/H${best.code}_g_1.html`,
      alt: cands.slice(1, 3).map((x) => ({ code: `H${x.code}`, name: `${x.river} · ${x.name}`, km: x.km })),
    });
  }
  console.log(`ARSO: ${out.length} tramos de Eslovenia con estación propuesta.`);
  return out;
}
