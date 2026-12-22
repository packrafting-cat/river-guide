// The Trail Code (tareas 4 y 32): guía en castellano de tramos para kayak y packraft (2000+ tramos, 38 países).
// Empareja sus tramos con los nuestros por el río y los nombres del tramo (sacados de la dirección,
// /rios/<río>/<tramo>). Contenido con todos los derechos reservados: solo enlazamos, no copiamos datos.
import path from 'node:path';
import { get, text, tokens, riverKey, km, readJson, writeJson, CACHE } from './common.mjs';

const BASE = 'https://thetrailcode.com';
const RE = /https?:\/\/(?:www\.)?thetrailcode\.com\/rios\/([a-z0-9-]+)\/([a-z0-9-]+)\/?/gi;

export async function allSections(log) {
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

const TTL = 60 * 864e5;
/** Embarque y desembarque de una página de tramo (enlaces de Google Maps con ?q=lat,lng: Inicio y Fin). */
function coordsOf(html) {
  const pts = [];
  for (const m of html.matchAll(/[?&]q=(-?\d{1,2}\.\d+)(?:%2C|,)(?:%20|\+|\s)*(-?\d{1,3}\.\d+)/gi)) {
    const p = [Number(m[1]), Number(m[2])];
    if (!pts.some((q) => q[0] === p[0] && q[1] === p[1])) pts.push(p);
    if (pts.length === 2) break;
  }
  return pts;
}

export async function auditTrailCode(sections, log = console.log) {
  const all = await allSections(log);
  if (all.length > 100) await writeJson(path.join(CACHE, 'trailcode-all.json'), all.map((t) => `${t.river}/${t.slug}`).sort()); // para el índice por río
  const rk = (t) => riverKey(t.river.replace(/-/g, ' '));
  const byRiver = new Map();
  for (const t of all) (byRiver.get(rk(t)) || byRiver.set(rk(t), []).get(rk(t))).push(t);
  const cacheFile = path.join(CACHE, 'trailcode-pages.json');
  const cache = await readJson(cacheFile, {});
  const coords = async (t) => {
    const k = `${t.river}/${t.slug}`;
    const c = cache[k];
    if (c && Date.now() - c.t < TTL) return c.p;
    try { const p = coordsOf(await get(`${BASE}/rios/${k}`, { gap: 1300 })); cache[k] = { t: Date.now(), p }; return p; } catch (e) { log(`  ${k}: ${e.message}`); return c?.p || []; }
  };
  const proposals = [];
  let n = 0;
  for (const s of sections) {
    if (s.kind !== 'river' || !s.start) continue;
    const cands = byRiver.get(riverKey(s.river)) || [];
    if (!cands.length) continue;
    // Coordenadas de todos los tramos de Trail Code del mismo río (con caché): el emparejado va por distancia.
    const scored = [];
    for (const t of cands) {
      const p = await coords(t);
      if (++n % 50 === 0) { await writeJson(cacheFile, cache); log(`  páginas leídas: ${n}`); }
      const da = p[0] ? km(s.start, p[0]) : null;
      const db = p[1] && s.end ? km(s.end, p[1]) : null;
      scored.push({ t, da, db });
    }
    scored.sort((x, y) => (x.da ?? 99) + (x.db ?? 1) - ((y.da ?? 99) + (y.db ?? 1)));
    const b = scored[0];
    if (!b || b.da == null || b.da > 5) continue;
    const conf = b.da < 1.5 && (b.db == null ? !s.end : b.db < 1.5) ? 'alta' : b.da < 2.5 && (b.db == null || b.db < 3) ? 'media' : 'baja';
    const u = (t) => `${BASE}/rios/${t.river}/${t.slug}`;
    proposals.push({
      id: s.id, r: s.river, s: s.section, row: s.source?.row || null, conf, url: u(b.t), name: b.t.slug.replace(/-/g, ' '),
      da: Math.round(b.da * 10) / 10, db: b.db == null ? null : Math.round(b.db * 10) / 10,
      alt: scored.slice(1, 3).filter((x) => x.da != null && x.da < 10).map((x) => ({ url: u(x.t), name: x.t.slug.replace(/-/g, ' '), da: Math.round(x.da * 10) / 10 })),
    });
  }
  await writeJson(cacheFile, cache);
  proposals.sort((a, b) => ({ alta: 0, media: 1, baja: 2 }[a.conf] - { alta: 0, media: 1, baja: 2 }[b.conf]) || a.r.localeCompare(b.r, 'es'));
  log(`Trail Code: ${proposals.length} tramos nuestros con uno suyo cerca (${proposals.filter((p) => p.conf === 'alta').length} con confianza alta)`);
  return { v: 3, at: new Date().toISOString(), total: all.length, rivers: byRiver.size, proposals };
}
export const _t = { text, coordsOf };
