// Estación oficial cercana para los tramos importados de RiverMap: baja los catálogos abiertos de las fuentes que la guía ya lee, los cruza por
// río y distancia, comprueba que la estación dé lecturas ahora mismo y guarda scripts/rivermap-gauges.json, que aplica la sincronización.
// No lee nada de la web de RiverMap. Se lanza en la Action «Auditorías externas» (only = medidores-rm).
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCES } from '../../functions/_lib/flow-sources.js';
import { ehyd } from '../../functions/_lib/flow-ehyd.js';
import { matchGauge, gaugeNote, riverFromLabel, isDirect, DIRECT_NOTE } from './rivermap-gauges-match.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'scripts/rivermap-gauges.json');
const UA = { 'user-agent': 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)' };
const FRESH = 48 * 36e5;
const readJson = async (f, d) => { try { return JSON.parse(await readFile(path.join(ROOT, f), 'utf8')); } catch { return d; } };
async function get(url, headers = {}) {
  const r = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(90000) });
  if (!r.ok && r.status !== 206) throw new Error(`HTTP ${r.status} en ${new URL(url).hostname}`);
  return r;
}
const pt = (la, lo) => (la != null && lo != null && Number.isFinite(Number(la)) && Number.isFinite(Number(lo)) ? [Number(la), Number(lo)] : null);
const decode = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));

/** País del tramo → catálogo de estaciones [{ src, id, name, river, p, url }]. */
const CATALOGS = {
  Francia: ['hubeau', async () => {
    const out = [];
    let url = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/referentiel/stations?en_service=true&format=json&size=5000&fields=code_station,libelle_station,libelle_cours_eau,latitude_station,longitude_station';
    for (let i = 0; url && i < 5; i++) {
      const j = await (await get(url)).json();
      for (const x of j.data || []) out.push({ id: x.code_station, name: x.libelle_station, river: x.libelle_cours_eau || riverFromLabel(x.libelle_station), p: pt(x.latitude_station, x.longitude_station) });
      url = j.next || null;
    }
    return out;
  }, (id) => `https://www.vigicrues.gouv.fr/station/${id}`],
  Austria: ['ehyd', async () => {
    const out = [];
    let url = 'https://gis.lfrz.gv.at/api/geodata/i000501/ogc/features/v1/collections/i000501:pegel_aktuell/items?f=application%2Fgeo%2Bjson&limit=1000';
    for (let i = 0; url && i < 10; i++) {
      const j = await (await get(url, { accept: 'application/geo+json' })).json();
      if (!i) console.log('ehyd, campos:', JSON.stringify(j.features?.[0]?.properties));
      for (const f of j.features || []) {
        const x = f.properties, c = f.geometry?.coordinates;
        if (x?.hzbnr) out.push({ id: String(x.hzbnr), name: x.messstelle || x.stationsname || x.name, river: x.gewaesser || x.gewaessername, p: c && pt(c[1], c[0]) });
      }
      url = (j.links || []).find((l) => l.rel === 'next')?.href || null;
    }
    return out;
  }, () => ehyd.page()],
  Eslovenia: ['arso', async () => {
    const xml = await (await get('https://www.arso.gov.si/xml/vode/hidro_podatki_zadnji.xml')).text();
    return [...xml.matchAll(/<postaja([^>]*)>([\s\S]*?)<\/postaja>/g)].map((m) => {
      const at = (n) => m[1].match(new RegExp(`${n}="([^"]*)"`))?.[1], tag = (n) => decode(m[2].match(new RegExp(`<${n}>([^<]*)</${n}>`))?.[1]?.trim() || '');
      return { id: `H${at('sifra')}`, name: tag('merilno_mesto'), river: tag('reka'), p: pt(at('wgs84_sirina'), at('wgs84_dolzina')) };
    });
  }, (id) => `https://www.arso.gov.si/vode/podatki/amp/${id}_g_1.html`],
  'Reino Unido': ['sepa', async () => {
    const rows = await (await get('https://timeseries.sepa.org.uk/KiWIS/KiWIS?service=kisters&type=queryServices&datasource=0&format=json&request=getStationList&returnfields=station_no,station_name,station_latitude,station_longitude,river_name')).json();
    return rows.slice(1).map(([id, name, la, lo, river]) => ({ id: String(id), name, river, p: pt(la, lo) }));
  }, (id) => `https://waterlevels.sepa.org.uk/Station/${id}`],
};
const ADAPTERS = { ...SOURCES, ehyd };

const cands = (await readJson('public/data/rivermap-candidatos.json', {})).sections || [];
const live = new Map(((await readJson('public/data/rivermap.json', {})).sections || []).map((x) => [x.uuid, x]));
const paths = (await readJson('public/data/rivermap-trazados.json', {})).paths || {};
const prev = await readJson('scripts/rivermap-gauges.json', { sections: {} });
const sections = cands.filter((x) => live.has(x.uuid));
const stats = {}, result = {}, failed = [];
for (const [country, [src, load, page]] of Object.entries(CATALOGS)) {
  const S = (stats[country] = { tramos: 0, conMedidorRiverMap: 0, estaciones: 0, mismoRio: 0, conLectura: 0, enElTramo: 0, medidoEnElTramo: 0 });
  const mine = sections.filter((x) => x.c === country);
  S.tramos = mine.length; S.conMedidorRiverMap = mine.filter((x) => x.station).length;
  let list;
  try { list = (await load()).filter((x) => x.id && x.p && x.river).map((x) => ({ ...x, src, url: page(x.id) })); if (!list.length) throw new Error('catálogo vacío'); } catch (e) {
    console.log(`${country}: ${e.message}; se conserva lo anterior.`); failed.push(country);
    for (const x of mine) { const k = `rm-${x.id}`; if (prev.sections[k]) result[k] = prev.sections[k]; }
    continue;
  }
  S.estaciones = list.length;
  const alive = new Map(); // estación → ¿da lecturas recientes?
  const check = (id) => {
    if (!alive.has(id)) alive.set(id, (async () => {
      for (let i = 0; i < 2; i++) {
        try { const r = await ADAPTERS[src].fetch(id, Date.now() - FRESH, {}, null); return r.points.some((p) => Date.now() - p.t < FRESH && (p.q != null || p.h != null)); } catch (e) { if (i) return false; await new Promise((ok) => setTimeout(ok, 1500)); }
      }
      return false;
    })());
    return alive.get(id);
  };
  const queue = mine.map((x) => ({ x, m: matchGauge({ river: x.r, start: x.p, end: x.e, line: paths[x.uuid] }, list) || [] })).filter((q) => q.m.length);
  S.mismoRio = queue.length;
  await Promise.all(Array.from({ length: src === 'sepa' ? 1 : 4 }, async () => {
    for (let q; (q = queue.shift());) {
      for (const m of q.m.slice(0, 3)) {
        if (!await check(m.id)) continue;
        S.conLectura++; if (m.where === 'on') S.enElTramo++;
        const direct = isDirect({ line: paths[q.x.uuid], km: q.x.km, indirect: q.x.station && q.x.indirect }, m);
        if (direct) S.medidoEnElTramo++;
        result[`rm-${q.x.id}`] = { src, id: m.id, url: m.url, label: m.name, km: m.km, where: m.where, ...(direct ? { direct } : {}), note: direct ? DIRECT_NOTE : gaugeNote(m) };
        break;
      }
    }
  }));
  console.log(`${country}: ${JSON.stringify(S)} · ${alive.size} estaciones comprobadas`);
}
const sorted = Object.fromEntries(Object.entries(result).sort(([a], [b]) => Number(a.slice(3)) - Number(b.slice(3))));
await writeFile(OUT, `{"at":${JSON.stringify(new Date().toISOString().slice(0, 10))},"stats":${JSON.stringify(stats)},\n"sections":{\n${Object.entries(sorted).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}}\n`);
console.log(`${Object.keys(sorted).length} tramos de RiverMap con estación oficial cercana.${failed.length ? ` Sin catálogo: ${failed.join(', ')}.` : ''}`);
