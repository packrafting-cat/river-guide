// The Trail Code · fuentes (tarea 32): qué webs externas citan sus fichas de tramo.
// Recorre una muestra de sus páginas (hasta 3 por río) y cuenta los dominios enlazados, con ejemplos.
// Solo lee enlaces; no copia contenido.
import { get } from './common.mjs';
import { allSections } from './trailcode.mjs';

const BASE = 'https://thetrailcode.com';
const SKIP = /(^|\.)thetrailcode\.com$|blob\.core\.windows\.net$|(^|\.)packrafting\.cat$|^fonts\.|^cdn|jsdelivr|cloudflare|googleapis\.com$|gstatic\.com$|schema\.org$|w3\.org$/;
const PER_RIVER = 1, MAX = 320;

export async function auditTcSources(_sections, log = console.log) {
  const all = await allSections(log);
  const byRiver = new Map();
  for (const t of all) (byRiver.get(t.river) || byRiver.set(t.river, []).get(t.river)).push(t);
  const sample = [];
  const rivers = [...byRiver.values()];
  const step = Math.max(1, rivers.length / MAX);
  for (let i = 0; i < rivers.length && sample.length < MAX; i += step) sample.push(...rivers[Math.floor(i)].slice(0, PER_RIVER));
  log(`Trail Code · fuentes: ${sample.length} páginas de ${byRiver.size} ríos`);
  const domains = new Map();
  let ok = 0;
  for (const t of sample) {
    let html;
    try { html = await get(`${BASE}/rios/${t.river}/${t.slug}`, { gap: 500 }); ok++; } catch (e) { log(`  ${t.river}/${t.slug}: ${e.message}`); continue; }
    const seen = new Set();
    for (const m of html.matchAll(/href="(https?:\/\/[^"#]+)"/gi)) {
      let u; try { u = new URL(m[1].replace(/&amp;/g, '&')); } catch { continue; }
      const host = u.hostname.replace(/^www\./, '');
      if (SKIP.test(host)) continue;
      const d = domains.get(host) || domains.set(host, { host, pages: 0, rivers: new Set(), examples: [] }).get(host);
      if (!seen.has(host)) { d.pages++; seen.add(host); }
      d.rivers.add(t.river);
      if (d.examples.length < 4 && !d.examples.includes(u.href)) d.examples.push(u.href);
    }
  }
  const list = [...domains.values()].map((d) => ({ ...d, rivers: [...d.rivers].slice(0, 12), nRivers: d.rivers.size })).sort((a, b) => b.pages - a.pages);
  log(`Trail Code · fuentes: ${ok} páginas leídas, ${list.length} dominios externos`);
  for (const d of list.slice(0, 60)) log(`  ${d.pages}\t${d.host}`);
  return { at: new Date().toISOString(), pages: ok, totalSections: all.length, domains: list };
}
