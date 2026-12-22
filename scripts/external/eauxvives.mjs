// Eaux-Vives (eauxvives.org): tareas 86/89 (ríos que no están), 87 (recorridos que faltan) y 27 (engagement E1–E4).
import path from 'node:path';
import { CACHE, get, readJson, writeJson, text, norm, riverKey, similar, overlap } from './common.mjs';

const BASE = 'https://www.eauxvives.org';
const TTL = 30 * 864e5;

/** Lista completa de ríos: [{ slug, name, loc: ['France', 'Occitanie', 'Aude (11)'] }]. */
async function riverList(log) {
  const html = await get(`${BASE}/fr/rivieres/liste`);
  const rows = html.split(/<tr[\s>]/i).slice(1);
  const out = [];
  for (const row of rows) {
    const m = row.match(/href="(?:https?:\/\/(?:www\.)?eauxvives\.org)?\/fr\/rivieres\/voir\/([^"/?#]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!m) continue;
    const cells = row.split(/<td[\s>]/i).slice(1).map((c) => text(c.replace(/<\/td>[\s\S]*$/i, '')));
    const loc = (cells[1] || '').split(/\s*>\s*/).map((x) => x.trim()).filter(Boolean);
    out.push({ slug: decodeURIComponent(m[1]), name: text(m[2]), loc });
  }
  // Por si la lista no usa tablas: cualquier enlace a /voir/<slug> sin «parcours».
  if (out.length < 100) {
    const seen = new Set(out.map((x) => x.slug));
    for (const m of html.matchAll(/href="(?:https?:\/\/(?:www\.)?eauxvives\.org)?\/fr\/rivieres\/voir\/([^"/?#]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
      const slug = decodeURIComponent(m[1]);
      if (!seen.has(slug)) { seen.add(slug); out.push({ slug, name: text(m[2]), loc: [] }); }
    }
  }
  log(`Eaux-Vives: ${out.length} ríos en la lista`);
  if (out.length > 100) await writeJson(path.join(CACHE, 'eauxvives-rivers.json'), out); // para el índice por río
  return out;
}

/** Recorridos de la página de un río: [{ id, n, name, km, cl, e, status }]. */
export function parseParcours(html, slug) {
  const out = [];
  const re = /href="(?:https?:\/\/(?:www\.)?eauxvives\.org)?\/fr\/rivieres\/voir\/([^"/]+)\/parcours:(\d+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const seen = new Set();
  for (const m of html.matchAll(re)) {
    if (decodeURIComponent(m[1]).toLowerCase() !== String(slug).toLowerCase() || seen.has(m[2])) continue;
    const t = text(m[3]);
    if (!t || /carte|connect/i.test(t)) continue;
    seen.add(m[2]);
    const p = t.match(/^P?\s*(\d+)\s*[-–.]\s*/i);
    const kmM = t.match(/([\d]+(?:[.,]\d+)?)\s*km\b/i);
    const name = (kmM ? t.slice(0, kmM.index) : t).replace(/^P?\s*\d+\s*[-–.]\s*/i, '').trim();
    const cl = (t.match(/\bCl\.?\s+(?:Classe\s+)?([IVX1-6][^,]*?)(?=,|\s+E\d|\s+\(E\d|\s+ND\b|\s+Navigable|\s+Non\b|$)/i) || [])[1] || null;
    const e = (t.match(/\bE([1-4])\b/) || [])[1];
    const status = (t.match(/\b(Navigable|ND|Non navigable|Interdit[^,]*)\s*$/i) || [])[1] || null;
    out.push({ id: Number(m[2]), n: p ? Number(p[1]) : null, name, km: kmM ? Number(kmM[1].replace(',', '.')) : null, cl: cl && cl.trim(), e: e ? `E${e}` : null, status, raw: t });
  }
  return out;
}

async function riverPage(slug, cache, log) {
  const c = cache[slug];
  if (c && Date.now() - c.t < TTL) return c.p;
  try {
    const html = await get(`${BASE}/fr/rivieres/voir/${encodeURIComponent(slug)}`);
    const p = parseParcours(html, slug);
    cache[slug] = { t: Date.now(), p };
    return p;
  } catch (e) { log(`  ${slug}: ${e.message}`); return c?.p || null; }
}

async function linkOk(slug) {
  try {
    const r = await fetch(`${BASE}/fr/rivieres/voir/${encodeURIComponent(slug)}`, { headers: { 'user-agent': 'TheRiverGuide-audit/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)' }, redirect: 'follow' });
    if (r.status === 404 || r.status === 410) return false;
    if (!r.ok) return true; // error del servidor o límite: no se puede comprobar, no se marca como roto
    const html = await r.text();
    return parseParcours(html, slug).length > 0 || new RegExp(`/rivieres/voir/${slug}`, 'i').test(html);
  } catch { return true; }
}
const NOT_RIVER = /^(lago|lac|mar|piscina|embalse|pantano|canal)\b/i;
const evSlug = (u) => { const m = String(u || '').match(/\/rivieres\/voir\/([^/?#]+)/i); return m ? decodeURIComponent(m[1]) : null; };
const evParcours = (u) => { const m = String(u || '').match(/parcours:(\d+)/i); return m ? Number(m[1]) : null; };

export async function auditEauxVives(sections, log = console.log) {
  const cacheFile = path.join(CACHE, 'eauxvives-pages.json');
  const cache = await readJson(cacheFile, {});
  const list = await riverList(log);
  const bySlug = new Map(list.map((r) => [r.slug.toLowerCase(), r]));
  const byKey = new Map();
  for (const r of list) { const k = riverKey(r.name); if (k && !byKey.has(k)) byKey.set(k, r); }

  // 86/89 · Ríos nuestros que no están en Eaux-Vives (lista completa, nombre a nombre).
  const ours = new Map();
  for (const s of sections) {
    if (s.kind !== 'river' || NOT_RIVER.test(s.river || '')) continue;
    const k = riverKey(s.river);
    if (!k) continue;
    const o = ours.get(k) || { river: s.river, country: s.country, ids: [], rows: [], linked: null };
    o.ids.push(s.id);
    if (s.source?.row) o.rows.push(s.source.row);
    const sl = evSlug(s.links?.eauxVives || s.links?.eauxVivesSection);
    if (sl) o.linked = sl;
    ours.set(k, o);
  }
  const missing = [];
  let found = 0;
  const broken = [];
  for (const [k, o] of ours) {
    if (o.linked && bySlug.has(o.linked.toLowerCase())) { found++; continue; }
    // Enlace en la hoja a un río que no sale en la lista con esa dirección. Antes de darlo por roto:
    // (1) si el nombre del río sí está en la lista, el enlace es válido; (2) se abre la página: solo es
    // «roto» si Eaux-Vives responde que no existe (404/410) o la página no tiene recorridos de ese río.
    if (o.linked && byKey.has(k)) { found++; continue; }
    if (o.linked && !(await linkOk(o.linked))) broken.push({ river: o.river, country: o.country, ids: o.ids, url: `${BASE}/fr/rivieres/voir/${o.linked}`, near: list.map((r) => ({ r, sc: similar(o.river, r.name) })).filter((x) => x.sc >= 0.75).sort((a, b) => b.sc - a.sc).slice(0, 3).map((x) => ({ slug: x.r.slug, name: x.r.name, loc: x.r.loc.join(' > ') })) });
    const alt = String(o.river).split(/\s*[+/]\s*|\s+-\s+/).map(riverKey).filter(Boolean);
    const hit = [k, ...alt].find((x) => byKey.has(x));
    if (hit) { found++; o.candidate = byKey.get(hit); }
    if (o.candidate) continue;
    // Parecidos (acentos, «Rio», variantes): se proponen para revisar, no cuentan como encontrados.
    const near = list.map((r) => ({ r, sc: similar(o.river, r.name) })).filter((x) => x.sc >= 0.75).sort((a, b) => b.sc - a.sc).slice(0, 3)
      .map((x) => ({ slug: x.r.slug, name: x.r.name, loc: x.r.loc.join(' > '), sc: Math.round(x.sc * 100) / 100 }));
    if (o.linked) continue;
    missing.push({ river: o.river, country: o.country, n: o.ids.length, ids: o.ids.slice(0, 5), near });
  }
  const unlinked = [...ours.values()].filter((o) => o.candidate && !o.linked)
    .map((o) => ({ river: o.river, country: o.country, ids: o.ids, rows: o.rows, slug: o.candidate.slug, name: o.candidate.name, url: `${BASE}/fr/rivieres/voir/${o.candidate.slug}` }));
  log(`Eaux-Vives: ${found} de nuestros ${ours.size} ríos están; ${missing.length} no; ${unlinked.length} están pero sin enlace en la hoja; ${broken.length} enlaces que no están en la lista`);

  // 87 · Recorridos que faltan y 27 · engagement de los que ya tienen recorrido.
  const slugs = new Set();
  for (const s of sections) { const sl = evSlug(s.links?.eauxVives || s.links?.eauxVivesSection); if (sl) slugs.add(sl); }
  for (const u of unlinked) slugs.add(u.slug);
  const pages = {};
  let i = 0;
  for (const sl of slugs) {
    pages[sl.toLowerCase()] = await riverPage(sl, cache, log);
    if (++i % 25 === 0) { log(`  páginas de río: ${i}/${slugs.size}`); await writeJson(cacheFile, cache); }
  }
  await writeJson(cacheFile, cache);

  const exposure = {};
  const proposals = [];
  for (const s of sections) {
    const sl = (evSlug(s.links?.eauxVives || s.links?.eauxVivesSection) || unlinked.find((u) => u.ids.includes(s.id))?.slug || '').toLowerCase();
    const ps = sl && pages[sl];
    if (!ps?.length) continue;
    const pid = evParcours(s.links?.eauxVivesSection);
    if (pid) {
      const p = ps.find((x) => x.id === pid);
      if (p) exposure[s.id] = { e: p.e, cl: p.cl, status: p.status, km: p.km, name: p.name };
      continue;
    }
    // Emparejar por nombres (embarque, desembarque, tramo) y distancia.
    const ours2 = `${s.section} ${s.putIn || ''} ${s.takeOut || ''}`;
    const cand = ps.map((p) => {
      const nameSc = overlap(p.name, ours2);
      const kmSc = p.km && s.km ? 1 - Math.min(1, Math.abs(p.km - s.km) / Math.max(p.km, s.km)) : 0.3;
      return { p, sc: Math.round((nameSc * 0.75 + kmSc * 0.25) * 100) / 100, nameSc };
    }).sort((a, b) => b.sc - a.sc);
    const best = cand[0];
    if (!best) continue;
    const conf = best.nameSc >= 0.5 && best.sc >= 0.6 ? 'alta' : best.nameSc >= 0.3 ? 'media' : 'baja';
    proposals.push({
      id: s.id, r: s.river, s: s.section, row: s.source?.row || null, km: s.km || null, conf, sc: best.sc,
      url: `${BASE}/fr/rivieres/voir/${sl}/parcours:${best.p.id}`, p: { name: best.p.name, km: best.p.km, cl: best.p.cl, e: best.p.e },
      alt: cand.slice(1, 3).map((x) => ({ url: `${BASE}/fr/rivieres/voir/${sl}/parcours:${x.p.id}`, name: x.p.name, km: x.p.km, sc: x.sc })),
    });
  }
  proposals.sort((a, b) => ({ alta: 0, media: 1, baja: 2 }[a.conf] - { alta: 0, media: 1, baja: 2 }[b.conf]) || a.r.localeCompare(b.r, 'es'));
  log(`Eaux-Vives: ${Object.keys(exposure).length} tramos con engagement leído; ${proposals.length} recorridos propuestos`);
  return {
    at: new Date().toISOString(), total: list.length, ours: ours.size, found,
    missing: missing.sort((a, b) => (a.country || '').localeCompare(b.country || '', 'es') || a.river.localeCompare(b.river, 'es')),
    unlinked, broken, proposals, exposure,
  };
}

export const _test = { norm };
