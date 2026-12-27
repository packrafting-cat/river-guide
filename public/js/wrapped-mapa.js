// Mapa del Wrapped: dónde están los tramos del año y qué forma tienen. Solo cuentas, sin DOM.
// Fondo: Natural Earth 1:50M (dominio público, en world-atlas). Se dibuja aquí: ni teselas ni mapas de terceros.
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** TopoJSON → polígonos [{ rings, box: [lon0, lat0, lon1, lat1] }]. */
export function polygons(topo) {
  const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
  const arcs = topo.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]); });
  const ring = (ids) => ids.flatMap((i, n) => { const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i]; return n ? a.slice(1) : a; });
  return topo.objects.countries.geometries.flatMap((g) => (g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [])).map((p) => {
    const rings = p.map(ring), xs = rings[0].map((q) => q[0]), ys = rings[0].map((q) => q[1]);
    return { rings, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
}

/** Un punto por tramo, en el orden en que se bajó por primera vez. Si la fila no lleva tramo, vale el centro de ese río en la guía. */
export function spots(rows, index, tracks) {
  const byId = new Map(index.map((s) => [s.id, s])), byRiver = new Map();
  for (const s of index) if (s.p) { const k = plain(s.r); if (!byRiver.has(k)) byRiver.set(k, []); byRiver.get(k).push(s); }
  const out = new Map(); let lost = 0;
  for (const e of rows) {
    const s = byId.get(e.id), near = s?.p ? [s] : (byRiver.get(plain(e.r)) || []).filter((x) => x.c === e.c || (x.cs || []).includes(e.c));
    if (!near.length) { lost++; continue; }
    const key = s?.p ? s.id : `rio:${plain(e.r)}`, km = e.kp ?? e.k ?? 0;
    if (out.has(key)) { const o = out.get(key); o.n++; o.km += km; continue; }
    const line = s?.p ? tracks[s.id]?.c || [] : [], mid = (i) => near.reduce((a, x) => a + (x.e ? (x.p[i] + x.e[i]) / 2 : x.p[i]), 0) / near.length;
    out.set(key, { key, r: e.r, s: e.s || '', d: e.d, km, n: 1, lat: mid(0), lon: mid(1), line });
  }
  return { list: [...out.values()], lost };
}
export function kmBetween(a, b) {
  const q = Math.PI / 180, h = Math.sin((b.lat - a.lat) * q / 2) ** 2 + Math.cos(a.lat * q) * Math.cos(b.lat * q) * Math.sin((b.lon - a.lon) * q / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
/** Zonas: puntos a menos de `reach` km unos de otros. La de más tramos, primero. */
export function zones(list, reach = 1300) {
  const left = new Set(list), out = [];
  while (left.size) {
    const first = left.values().next().value, group = [first]; left.delete(first);
    for (let i = 0; i < group.length; i++) for (const p of [...left]) if (kmBetween(group[i], p) < reach) { group.push(p); left.delete(p); }
    // Una cadena de puntos cercanos puede cruzar medio mundo: si la zona sale demasiado grande, se parte.
    const span = (k) => Math.max(...group.map((p) => p[k])) - Math.min(...group.map((p) => p[k]));
    if (reach > 350 && (span('lon') > 34 || span('lat') > 20)) out.push(...zones(group, reach * 0.7)); else out.push(group);
  }
  return out.sort((a, b) => b.length - a.length);
}
/** Encuadre de una zona en una caja de w × h: función [lat, lon] → [x, y] y los límites que se ven. */
export function fit(group, w, h, pad = 0.14, minSpan = 2.6) {
  const la = group.map((p) => p.lat), lo = group.map((p) => p.lon), lat = (Math.min(...la) + Math.max(...la)) / 2, lon = (Math.min(...lo) + Math.max(...lo)) / 2, c = Math.max(0.2, Math.cos(lat * Math.PI / 180));
  const dy = Math.max(minSpan, Math.max(...la) - Math.min(...la)), dx = Math.max(minSpan, (Math.max(...lo) - Math.min(...lo)) * c), k = Math.min(w * (1 - 2 * pad) / dx, h * (1 - 2 * pad) / dy);
  return { to: (y, x) => [w / 2 + (x - lon) * c * k, h / 2 - (y - lat) * k], box: [lon - w / 2 / k / c, lat - h / 2 / k, lon + w / 2 / k / c, lat + h / 2 / k] };
}
/** La forma de los ríos: el trazado más largo de cada uno, llevado a una caja de 1 × 1 sin deformarlo. */
export function shapes(list, max = 12) {
  const best = new Map();
  for (const p of list) if (p.line.length >= 8) { const k = plain(p.r), o = best.get(k); if (!o || p.km > o.km) best.set(k, p); }
  return [...best.values()].sort((a, b) => b.km - a.km).slice(0, max).map((p) => {
    const c = Math.cos(p.lat * Math.PI / 180), q = p.line.map(([y, x]) => [x * c, -y]), xs = q.map((v) => v[0]), ys = q.map((v) => v[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    return { r: p.r, km: p.km, w, h, pts: q.map(([x, y]) => [x - x0, y - y0]) };
  });
}
