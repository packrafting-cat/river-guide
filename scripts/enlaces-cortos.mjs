/**
 * Enlaces cortos go.packrafting.cat → public/data/enlaces-cortos.json, la lista que lee workers/enlaces-cortos/worker.js.
 * Salen de la pestaña «Enlaces cortos» (Nombre · Destino) y de los ríos de la guía: uno por río, también los de RiverMap,
 * sin escribirlo en la pestaña. La clave se normaliza igual que en el Worker.
 */
export const shortKey = (v) => String(v || '').trim()
  .replace(/^https?:\/\//i, '').replace(/^go\.packrafting\.cat\//i, '')
  .replace(/^\/+|\/+$/g, '').normalize('NFC').toLowerCase();

const target = (v) => {
  try {
    const u = new URL(String(v || '').trim());
    // Un destino en el mismo dominio daría vueltas sin fin.
    return /^https?:$/.test(u.protocol) && u.hostname !== 'go.packrafting.cat' ? u.href : null;
  } catch { return null; }
};

/** Filas { Nombre, Destino } → { links, issues }. Si un nombre se repite, vale la primera fila. */
export function shortLinks(rows) {
  const links = new Map(), issues = [];
  rows.forEach((r, i) => {
    const key = shortKey(r.Nombre), to = target(r.Destino);
    if (!key && !r.Destino) return;
    const line = `fila ${i + 2} (${key || 'sin nombre'})`;
    if (!key || /[\s/?#]/.test(key)) issues.push(`${line}: nombre no válido`);
    else if (!to) issues.push(`${line}: destino no válido`);
    else if (links.has(key)) issues.push(`${line}: nombre repetido`);
    else links.set(key, to);
  });
  return { links: Object.fromEntries([...links].sort(([a], [b]) => (a < b ? -1 : 1))), issues };
}

/** Un enlace por río, con el nombre de su página (`soca` → /rios/soca/). Lo que ya está en la pestaña manda. */
export function withRivers(links, slugs, site) {
  const out = { ...links };
  for (const s of slugs) if (!Object.hasOwn(out, s)) out[s] = `${site}/rios/${s}/`;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}
