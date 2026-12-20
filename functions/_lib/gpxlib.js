/** Lectura mínima de GPX en las Pages Functions: puntos [lat, lon, ele|null] y nombre del track. */
export function parseGpx(t) {
  const pts = [];
  const tag = /<trkpt[\s>]/.test(t) ? 'trkpt' : 'rtept';
  const re = new RegExp(`<${tag}\\s+([^>]*?)(\\/>|>([\\s\\S]*?)<\\/${tag}>)`, 'g');
  for (const m of t.matchAll(re)) {
    const lat = Number((m[1].match(/lat\s*=\s*["']([^"']+)/) || [])[1]);
    const lon = Number((m[1].match(/lon\s*=\s*["']([^"']+)/) || [])[1]);
    const ele = Number(((m[3] || '').match(/<ele>\s*([^<]+)<\/ele>/) || [])[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      pts.push([+lat.toFixed(6), +lon.toFixed(6), Number.isFinite(ele) ? Math.round(ele * 10) / 10 : null]);
    }
  }
  return pts;
}

export function simplifyPts(pts, max) {
  const step = pts.length / max;
  return Array.from({ length: max }, (_, i) => pts[Math.floor(i * step)]).concat([pts[pts.length - 1]]);
}

export function trackName(t) {
  return ((t.match(/<(?:trk|metadata)>[\s\S]*?<name>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/name>/) || [])[1] || '').trim().slice(0, 200);
}
