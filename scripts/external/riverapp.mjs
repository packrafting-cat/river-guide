// RiverApp (tarea 90). Su web pública lista los ríos y las estaciones de cada país, pero no los tramos de aguas
// bravas (esos solo están en la app). Aquí: (1) emparejar nuestros ríos con su página de río, para enlazarla en
// la ficha, y (2) listar sus ríos con estación que no tenemos, como ideas de tramos pendientes.
// Solo se leen las páginas públicas de lista (una por país), sin datos premium. Para publicar o automatizar
// más, pedirles permiso.
import { get, text, riverKey, similar } from './common.mjs';

const BASE = 'https://www.riverapp.net';
// País de la hoja → código de RiverApp (ISO 3166-1 alfa-2 en minúsculas).
const CC = {
  'España': 'es', 'Catalunya': 'es', 'Francia': 'fr', 'Italia': 'it', 'Portugal': 'pt', 'Andorra': 'ad', 'Suiza': 'ch', 'Austria': 'at',
  'Alemania': 'de', 'Eslovenia': 'si', 'Croacia': 'hr', 'Bosnia y Herzegovina': 'ba', 'Montenegro': 'me', 'Albania': 'al',
  'Grecia': 'gr', 'Macedonia del Norte': 'mk', 'Georgia': 'ge', 'Noruega': 'no', 'Suecia': 'se', 'Finlandia': 'fi',
  'Reino Unido': 'gb', 'Escocia': 'gb', 'Irlanda': 'ie', 'Marruecos': 'ma', 'Estados Unidos': 'us', 'México': 'mx',
  'India': 'in', 'Nepal': 'np', 'Turquía': 'tr', 'Egipto': 'eg', 'Polonia': 'pl', 'Chequia': 'cz', 'Eslovaquia': 'sk',
};

function parseList(html) {
  const out = [];
  const seen = new Set();
  for (const m of html.matchAll(/href="(?:https?:\/\/(?:www\.)?riverapp\.net)?\/en\/river\/([0-9a-f]{24})"[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    const t = text(m[2]).replace(/\s*Flag of [a-z]{2}\s*/ig, ' ').replace(/\s+/g, ' ').trim();
    const g = t.match(/(\d+)\s+Gauges?/i);
    out.push({ id: m[1], name: t.replace(/\s*\d+\s+Gauges?.*$/i, '').trim(), gauges: g ? Number(g[1]) : null });
  }
  return out;
}

export async function auditRiverApp(sections, log = console.log) {
  const byCountry = new Map();
  for (const s of sections) {
    if (s.kind !== 'river') continue;
    for (const c of [s.country, ...(s.countries || [])].filter(Boolean)) {
      const cc = CC[c];
      if (!cc) continue;
      (byCountry.get(cc) || byCountry.set(cc, []).get(cc)).push(s);
    }
  }
  const matches = [];
  const ideas = [];
  const skipped = [];
  for (const [cc, ss] of byCountry) {
    let list;
    try { list = parseList(await get(`${BASE}/en/country/${cc}/riverlist`, { gap: 2000 })); } catch (e) { skipped.push(`${cc}: ${e.message}`); continue; }
    log(`RiverApp ${cc}: ${list.length} ríos`);
    const byKey = new Map(list.map((r) => [riverKey(r.name), r]));
    const ours = new Map();
    for (const s of ss) {
      const k = riverKey(s.river);
      if (!k) continue;
      const o = ours.get(k) || ours.set(k, { river: s.river, ids: [], rows: [] }).get(k);
      o.ids.push(s.id);
      if (s.source?.row) o.rows.push(s.source.row);
    }
    for (const [k, o] of ours) {
      let r = byKey.get(k);
      let conf = 'alta';
      if (!r) {
        const near = list.map((x) => ({ x, sc: similar(o.river, x.name) })).filter((y) => y.sc >= 0.85).sort((a, b) => b.sc - a.sc)[0];
        if (near) { r = near.x; conf = 'media'; }
      }
      if (r) matches.push({ cc, river: o.river, ids: o.ids, rows: o.rows, name: r.name, url: `${BASE}/en/river/${r.id}`, gauges: r.gauges, conf });
    }
    // Ideas: los «ríos destacados» de la página del país (con número de estaciones) que no tenemos.
    const have = new Set(ours.keys());
    let top = [];
    try { top = parseList(await get(`${BASE}/en/country/${cc}`, { gap: 2000 })); } catch { /* sin destacados */ }
    for (const r of top) if ((r.gauges || 0) > 0 && !have.has(riverKey(r.name))) ideas.push({ cc, name: r.name, url: `${BASE}/en/river/${r.id}`, gauges: r.gauges });
  }
  log(`RiverApp: ${matches.length} ríos nuestros con página en RiverApp; ${ideas.length} ríos suyos con estación que no tenemos`);
  return { at: new Date().toISOString(), matches, ideas: ideas.sort((a, b) => a.cc.localeCompare(b.cc) || (b.gauges || 0) - (a.gauges || 0)), skipped };
}
