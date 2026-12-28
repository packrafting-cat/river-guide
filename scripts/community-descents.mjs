// Descensos aportados desde la web y ya aprobados (/admin/comunidad/) → calendario, estadísticas y compañeros.
// Cada descenso cuenta una sola vez: si ese tramo ya tiene un descenso ese día, solo se añaden los compañeros.
const uniq = (a) => [...new Set(a)];

/** Entrada del calendario a partir de la ficha del tramo. «cm» = comunidad: no es un descenso del titular de la hoja. */
function entryOf(s, x) {
  const km = Math.round((s.split?.river || s.km || 0) * 100) / 100;
  const image = s.image && /^https:\/\/lh3\.googleusercontent\.com\//.test(s.image) ? s.image.replace(/=[^/=]*$/, '') : s.image;
  const blog = /^https:\/\/blog\.packrafting\.cat\//.test(s.links?.blog || '') ? s.links.blog : null;
  return {
    d: x.d, r: s.river, s: s.section || null, c: s.country || null, rg: s.region || null, ...(s.countries?.length > 1 ? { cs: s.countries } : {}),
    k: s.km ?? null, n: 1, kp: km, g: s.grade ?? null, g1: s.gmax ?? null, ...(s.flatwater ? { at: 1 } : {}), ...(image ? { im: image } : {}),
    id: s.id, ok: s.verified ? 1 : 0, ...(blog ? { u: blog, b: s.blogState === 'published' ? 1 : 2 } : { b: 0 }),
    ...(x.p?.length ? { p: uniq(x.p) } : {}), ...(x.po ? { po: x.po } : {}), cm: 1, ...(x.f?.length ? { f: uniq(x.f) } : {}),
  };
}

/**
 * Añade los descensos de la comunidad a `entries` (se modifica en sitio).
 * fix(id): id de la ficha que queda si se ha unido a otra. owner: titular de la hoja, que va en todas sus filas.
 * → { approx: sin día exacto (no salen en el calendario), rows: lo que suma a cada compañero, added, joined, skipped }
 */
export function mergeCommunity(entries, list, { sections, fix = (id) => id, owner = null, albums = {}, people = {} }) {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const out = { approx: [], rows: [], added: 0, joined: 0, skipped: 0 };
  const crew = (e) => [...(e.p || []), ...(owner && !e.cm && !e.v ? [owner] : [])];
  const credit = (e, ids) => { if (ids.length) out.rows.push({ ids, id: e.id, d: e.d.length === 10 ? e.d : null, kp: e.kp }); };
  // Compañeros mal apuntados (scripts/companeros-comunidad.json): se corrigen antes de sumar, también en sus totales.
  const amend = new Map(Object.entries(people).filter(([k]) => k.includes('|')).map(([k, v]) => { const [d, id] = k.split('|'); return [`${d}|${fix(id)}`, v]; }));
  list = list.map((x) => { const c = amend.get(`${x.d}|${fix(x.sid)}`); return c ? { ...x, p: uniq([...(x.p || []).filter((id) => !(c.quita || []).includes(id)), ...(c.pon || [])]) } : x; });
  // Primero los que tienen día: los aproximados se comparan con todos.
  for (const x of [...list].sort((a, b) => b.d.length - a.d.length)) {
    const s = byId.get(fix(x.sid));
    if (!s) { out.skipped++; continue; }
    const p = uniq(x.p || []), same = entries.filter((e) => e.id === s.id && !e.v);
    if (x.d.length === 10) {
      const e = same.find((y) => y.d === x.d);
      if (!e) { const y = entryOf(s, x); entries.push(y); credit(y, p); out.added++; continue; }
      const fresh = p.filter((id) => !crew(e).includes(id));
      if (fresh.length) e.p = [...(e.p || []), ...fresh];
      if ((x.po || 0) > (e.po || 0)) e.po = x.po;
      if (x.f?.length) e.f = uniq([...(e.f || []), ...x.f]); // su álbum, además de los que ya tuviera ese día
      credit(e, fresh); out.joined++;
      continue;
    }
    // «En 2023» y ya consta un descenso de 2023 en ese tramo con alguno de ellos: es el mismo.
    if ([...same, ...out.approx.filter((e) => e.id === s.id)].some((e) => (e.d.startsWith(x.d) || (e.d && x.d.startsWith(e.d))) && crew(e).some((id) => p.includes(id)))) { out.joined++; continue; }
    const y = entryOf(s, x); out.approx.push(y); credit(y, p); out.added++;
  }
  // Álbumes de estos descensos (scripts/albumes-comunidad.json). Uno que ya trae la hoja no se cambia.
  for (const [k, f] of Object.entries(albums)) { const [d, id] = k.split('|'), e = Array.isArray(f) && entries.find((y) => !y.v && y.d === d && y.id === fix(id)); if (e && !e.f?.length) e.f = f; }
  out.approx.sort((a, b) => b.d.localeCompare(a.d) || a.id.localeCompare(b.id));
  return out;
}
