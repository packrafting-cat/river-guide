// Pure model for the "Where can I paddle today?" assistant.
// Distances are straight-line distances to the put-in; range values are not safety guarantees.
export function validPoint(p) {
  return Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
    && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
}
export function distanceKm(a, b) {
  if (!validPoint(a) || !validPoint(b)) return Infinity;
  const rad = Math.PI / 180, dLat = (b[0]-a[0])*rad, dLon = (b[1]-a[1])*rad;
  const h = Math.sin(dLat/2)**2 + Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin(dLon/2)**2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0,h))));
}
export function recommend(sections, flow, opts) {
  const { origin, radius, grade, mode = 'discover', known = null, wishes = new Set(), now = Date.now(), allowUnreviewed = false } = opts;
  if (!validPoint(origin) || !Number.isFinite(radius) || radius <= 0 || !Number.isInteger(grade) || grade < 1 || grade > 5) return [];
  const seen = new Set(), results = [];
  for (const s of sections) {
    if (!s?.id || seen.has(s.id) || s.t !== 'river' || s.at || !validPoint(s.p)
        || !Number.isInteger(s.g1) || s.g1 < 1 || s.g1 > grade) continue;
    // Include all catalogues; only filter unreviewed domestic records unless requested.
    if (!s.ok && !s.rm && !allowUnreviewed) continue;
    const d = distanceKm(origin, s.p);
    if (d > radius) continue;
    const x = flow?.[s.id];
    // Fail closed on missing, stale, reference-only or disagreement; only "ideal" gets ranked.
    if (!x || x.l !== 'good' || x.stale || x.reference || x.d || !Number.isFinite(x.v)
        || !['q','h'].includes(x.on) || !Number.isFinite(x.t) || x.t > now + 300000
        || now-x.t > 6*3600000) continue;
    seen.add(s.id);
    const visited = known instanceof Set ? known.has(s.id) : null, wished = wishes.has(s.id);
    const score = 100*(1-d/radius) + (wished ? 20 : 0)
      + (visited === null ? 0 : mode === 'discover' ? (visited ? 0 : 25) : mode === 'repeat' ? (visited ? 25 : 0) : 0);
    results.push({ s, x, d, visited, wished, score });
  }
  return results.sort((a,b) => b.score-a.score || a.d-b.d || a.s.id.localeCompare(b.s.id));
}
