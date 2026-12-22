// Explicit GPX-first choice. Reuse the existing correction + alts payload.
const valid = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
const near = (a, b, dist, tol = 0.15) => valid(a) && valid(b) && dist(a, b) <= tol;

export function gpxWithAlternatives(x, normal, dist) {
  // A shared track or circular route may contain legs that aren't the river section.
  if (!normal || !x.row || x.shared > 1 || x.loop || normal.loop || x.kind === 'invertido' ||
      x.fixes?.some(f => f.k === 'swapStart') ||
      (x.split && x.split.src !== 'hoja' && (x.split.before > 0.3 || x.split.after > 0.3))) return null;

  // Also allow the smaller discrepancies already detected by the existing altGpx audit.
  const detected = x.fixes?.find(f => f.k === 'altGpx');
  const start = normal.start || detected?.start || null;
  const end = normal.end || detected?.end || null;
  const primary = [start || x.start, end || x.end];
  const alts = [];
  for (const [key, type, place] of [['start', 'putin', x.places?.in], ['end', 'takeout', x.places?.same ? null : x.places?.out]]) {
    const p = x[key];
    if (!valid(p) || !valid(key === 'start' ? start : end) || primary.some(q => near(p, q, dist))) continue;
    // Keep the exact original coordinate. Copy PK/offset only for a matching audited point.
    const known = detected?.alts?.find(a => a.type === type && a.from === 'hoja' && near(a.p, p, dist, 0.001));
    const name = known?.name || (near(place?.p, p, dist) ? place.name : null) || null;
    alts.push({ type, name, p, from: 'hoja', ...(known?.pk != null ? { pk: known.pk } : {}), ...(known?.off != null ? { off: known.off } : {}) });
  }
  if (!alts.length) return null;
  return { ...normal, start, end, action: start && end ? 'both' : start ? 'start' : 'end',
    fixKey: 'gpx-alts', alts, note: 'GPX manda; conservar los accesos anteriores seleccionados como alternativos' };
}
