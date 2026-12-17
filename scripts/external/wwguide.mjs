// whitewater.guide: empareja sus tramos con los nuestros por coordenadas (embarque/desembarque) y nombre del río.
// API GraphQL pública (esquema en github.com/whitewater-guide/whitewater-guide, packages/schema).
// Su contenido de usuarios va con licencia Creative Commons; el resto, según la región (lo dicen en su web).
import { get, km, similar } from './common.mjs';

const APIS = ['https://api.whitewater.guide/graphql', 'https://whitewater.guide/graphql'];
const WEB = ['https://whitewater.guide', 'https://web.whitewater.guide'];

async function gql(api, query, variables) {
  const j = await get(api, { method: 'POST', json: true, gap: 800, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  if (j.errors?.length) throw new Error(j.errors.map((e) => e.message).join('; '));
  return j.data;
}

const Q = `query($page: Page) { sections(page: $page) { count nodes {
  id name hidden difficulty distance river { name } region { id name }
  putIn { coordinates } takeOut { coordinates } } } }`;

/** Prueba qué dirección web abre las fichas de tramo (para los enlaces). */
async function webBase(rid, sid, log) {
  for (const b of WEB) {
    try { await get(`${b}/regions/${rid}/sections/${sid}`, { gap: 500 }); return b; } catch (e) { log(`  web ${b}: ${e.message}`); }
  }
  return WEB[0];
}

export async function auditWwGuide(sections, log = console.log) {
  let api = null, all = [];
  for (const a of APIS) {
    try {
      const first = await gql(a, Q, { page: { limit: 200, offset: 0 } });
      api = a; all = first.sections.nodes;
      const total = first.sections.count;
      log(`whitewater.guide: API ${a}, ${total} tramos`);
      for (let off = all.length; off < total; off += 200) all.push(...(await gql(a, Q, { page: { limit: 200, offset: off } })).sections.nodes);
      break;
    } catch (e) { log(`  API ${a}: ${e.message}`); }
  }
  if (!api) throw new Error('no responde ninguna dirección de la API');
  const ww = all.filter((x) => !x.hidden && x.putIn?.coordinates).map((x) => ({
    id: x.id, name: x.name, river: x.river?.name || '', region: x.region?.name || '', rid: x.region?.id,
    a: [x.putIn.coordinates[1], x.putIn.coordinates[0]], b: x.takeOut?.coordinates ? [x.takeOut.coordinates[1], x.takeOut.coordinates[0]] : null,
    diff: x.difficulty, km: x.distance,
  }));
  const base = ww.length ? await webBase(ww[0].rid, ww[0].id, log) : WEB[0];

  const proposals = [];
  for (const s of sections) {
    if (s.kind !== 'river' || !s.start) continue;
    const cand = [];
    for (const w of ww) {
      const da = km(s.start, w.a);
      if (da == null || da > 4) continue;
      const db = s.end && w.b ? km(s.end, w.b) : null;
      const sim = similar(s.river, w.river);
      const sc = (da < 1 ? 0.4 : da < 2.5 ? 0.25 : 0.1) + (db == null ? 0.1 : db < 1 ? 0.35 : db < 2.5 ? 0.2 : 0) + sim * 0.25;
      cand.push({ w, da, db, sim, sc });
    }
    if (!cand.length) continue;
    cand.sort((x, y) => y.sc - x.sc);
    const b = cand[0];
    const conf = b.da < 1.5 && b.db != null && b.db < 1.5 && b.sim >= 0.6 ? 'alta' : b.da < 2.5 && b.sim >= 0.6 ? 'media' : 'baja';
    const url = (w) => `${base}/regions/${w.rid}/sections/${w.id}`;
    proposals.push({
      id: s.id, r: s.river, s: s.section, row: s.source?.row || null, conf, url: url(b.w),
      w: { name: `${b.w.river} · ${b.w.name}`, region: b.w.region, km: b.w.km, diff: b.w.diff },
      da: Math.round(b.da * 10) / 10, db: b.db == null ? null : Math.round(b.db * 10) / 10,
      alt: cand.slice(1, 3).map((x) => ({ url: url(x.w), name: `${x.w.river} · ${x.w.name}`, da: Math.round(x.da * 10) / 10 })),
    });
  }
  proposals.sort((a, b) => ({ alta: 0, media: 1, baja: 2 }[a.conf] - { alta: 0, media: 1, baja: 2 }[b.conf]) || a.r.localeCompare(b.r, 'es'));
  log(`whitewater.guide: ${proposals.length} tramos nuestros con un tramo suyo cerca (${proposals.filter((p) => p.conf === 'alta').length} con confianza alta)`);
  return { at: new Date().toISOString(), api, web: base, total: ww.length, proposals };
}
