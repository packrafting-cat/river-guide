// The Trail Code (tareas 4 y 32): guía en castellano de tramos para kayak y packraft (2000+ tramos, 38 países).
// Empareja sus tramos con los nuestros por el río y los nombres del tramo (sacados de la dirección,
// /rios/<río>/<tramo>). Contenido con todos los derechos reservados: solo enlazamos, no copiamos datos.
import { get, text, tokens, riverKey } from './common.mjs';

const BASE = 'https://thetrailcode.com';
const RE = /https?:\/\/(?:www\.)?thetrailcode\.com\/rios\/([a-z0-9-]+)\/([a-z0-9-]+)\/?/gi;

async function allSections(log) {
  const urls = new Map();
  const add = (html) => { for (const m of html.matchAll(RE)) urls.set(`${m[1]}/${m[2]}`, { river: m[1], slug: m[2] }); };
  for (const sm of ['/sitemap.xml', '/sitemap_index.xml', '/sitemap-0.xml', '/sitemaps/sitemap.xml']) {
    try {
      const x = await get(BASE + sm, { gap: 1500 });
      add(x);
      for (const m of x.matchAll(/<loc>([^<]+\.xml)<\/loc>/g)) { try { add(await get(m[1], { gap: 1500 })); } catch { /* nada */ } }
      if (urls.size) { log(`Trail Code: ${urls.size} tramos en ${sm}`); return [...urls.values()]; }
    } catch (e) { log(`  ${sm}: ${e.message}`); }
  }
  // Sin sitemap: páginas de región → páginas de río → tramos.
  const home = await get(BASE, { gap: 1500 });
  add(home);
  const regions = [...new Set([...home.matchAll(/href="(?:https?:\/\/thetrailcode\.com)?(\/regiones\/[a-z0-9-]+)"/gi)].map((m) => m[1]))];
  for (const r of regions) {
    try {
      const h = await get(BASE + r, { gap: 1500 });
      add(h);
      const rivers = [...new Set([...h.matchAll(/href="(?:https?:\/\/thetrailcode\.com)?(\/rios\/[a-z0-9-]+)\/?"/gi)].map((m) => m[1]))];
      for (const rv of rivers) { try { add(await get(BASE + rv, { gap: 1500 })); } catch { /* nada */ } }
    } catch (e) { log(`  ${r}: ${e.message}`); }
  }
  log(`Trail Code: ${urls.size} tramos leyendo ${regions.length} regiones`);
  return [...urls.values()];
}

export async function auditTrailCode(sections, log = console.log) {
  const all = await allSections(log);
  const byRiver = new Map();
  for (const t of all) (byRiver.get(riverKey(t.river.replace(/-/g, ' '))) || byRiver.set(riverKey(t.river.replace(/-/g, ' ')), []).get(riverKey(t.river.replace(/-/g, ' ')))).push(t);
  const proposals = [];
  for (const s of sections) {
    if (s.kind !== 'river') continue;
    const cands = byRiver.get(riverKey(s.river)) || [];
    if (!cands.length) continue;
    const ours = `${s.section} ${s.putIn || ''} ${s.takeOut || ''}`;
    // Parecido estricto: palabras del tramo de Trail Code que están en el nuestro (embarque y desembarque
    // incluidos) y al revés, sobre el total de palabras de cada lado. «alta» solo si coinciden al menos dos
    // palabras y las dos direcciones pasan de la mitad.
    const ourT = new Set(tokens(ours));
    const sc = cands.map((t) => {
      const T = [...new Set(tokens(t.slug.replace(/-/g, ' ')))];
      const shared = T.filter((w) => ourT.has(w) || [...ourT].some((v) => v.length > 4 && w.length > 4 && v.slice(0, 5) === w.slice(0, 5))).length;
      const a = T.length ? shared / T.length : 0;
      const bb = ourT.size ? shared / Math.min(ourT.size, Math.max(T.length, 2)) : 0;
      return { t, shared, sc: Math.round(Math.min(a, bb) * 100) / 100 };
    }).sort((x, y) => y.sc - x.sc || y.shared - x.shared);
    const b = sc[0];
    const conf = b.shared >= 2 && b.sc >= 0.6 ? 'alta' : b.shared >= 1 && b.sc >= 0.34 ? 'media' : 'baja';
    proposals.push({
      id: s.id, r: s.river, s: s.section, row: s.source?.row || null, conf, sc: b.sc,
      url: `${BASE}/rios/${b.t.river}/${b.t.slug}`, name: b.t.slug.replace(/-/g, ' '),
      alt: sc.slice(1, 3).map((x) => ({ url: `${BASE}/rios/${x.t.river}/${x.t.slug}`, name: x.t.slug.replace(/-/g, ' '), sc: x.sc })),
    });
  }
  proposals.sort((a, b) => ({ alta: 0, media: 1, baja: 2 }[a.conf] - { alta: 0, media: 1, baja: 2 }[b.conf]) || a.r.localeCompare(b.r, 'es'));
  log(`Trail Code: ${proposals.length} tramos nuestros en ríos que tiene (${proposals.filter((p) => p.conf === 'alta').length} con confianza alta)`);
  return { v: 2, at: new Date().toISOString(), total: all.length, rivers: byRiver.size, proposals };
}
export const _t = { text };
