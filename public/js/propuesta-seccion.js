// Una propuesta, con la forma de una ficha publicada (/data/sections/<id>.json), para verla antes de aprobarla.
// Sigue lo que hacen rowValues (admin/propuestas) y buildSection (scripts/sync-sheet.mjs) al pasarla por la hoja. Sin DOM: scripts/vista-propuesta.test.mjs.
import { flowRanges } from '../../scripts/flow-ranges.mjs';
import { gpsSplit, sectionDuration, trackProfile } from '../../scripts/track-split.mjs';
import { distKm } from './gpx-stats.js?v=2';
import { isLoop } from './origen-campos.js?v=2';

const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return String(v ?? '').trim() && Number.isFinite(n) ? n : null; };
const point = (a, b) => { const p = [num(a), num(b)]; return p.includes(null) ? null : p; };
const url = (v) => (/^https?:\/\/\S+$/i.test(String(v || '').trim()) ? String(v).trim() : null);
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 };
function grade(v) {
  const found = [...String(v || '').toUpperCase().replace(/\(.*?\)/g, ' ').matchAll(/\b(VI|IV|V|I{1,3})\b/g)].map((m) => ROMAN[m[1]]);
  return found.length ? { grade: String(v), gmin: Math.min(...found), gmax: Math.max(...found) } : { grade: null, gmin: null, gmax: null };
}

/** pts: [[lat, lon, ele]] del GPX → el mismo formato que /data/tracks/<id>.json, o null. */
export function trackFile(id, pts) {
  if (!(pts?.length > 1)) return null;
  let km = 0;
  for (let i = 1; i < pts.length; i++) km += distKm(pts[i - 1], pts[i]);
  return { id, km: Math.round(km * 100) / 100, matched: true, source: 'GPX', coords: pts.map((p) => [p[0], p[1]]), ele: pts.map((p) => p[2] ?? null) };
}

/**
 * p: propuesta de la API · fields: los de la ficha que se está editando · pts: puntos de su GPX, ya reducidos ·
 * sec: en una mejora, la ficha publicada · author: { name, id } si su ficha de compañero es pública.
 * → { s, track }: track es null si hay que usar el publicado o no hay ninguno.
 */
export function sectionOf(p, { fields = p.fields, pts = null, sec = null, author = null } = {}) {
  const f = Object.fromEntries(Object.entries({ ...fields }).map(([k, v]) => [k, v === '(vacío)' ? '' : v]));
  const id = sec?.id || `propuesta-${p.id}`, track = trackFile(id, pts), has = (k) => k in f, take = (k, old, fn = (v) => v || null) => (sec && !has(k) ? old : fn(f[k]));
  const kind = take('water', sec?.kind, (v) => (['lake', 'sea'].includes(v) ? v : 'river')), flat = kind !== 'river';
  const start = has('startLat') || !sec ? point(f.startLat, f.startLon) : sec.start;
  let end = has('endLat') || !sec ? point(f.endLat, f.endLon) : sec.end;
  if (start && end && (distKm(start, end) > 80 || distKm(start, end) < 0.05)) end = null; // como en la hoja
  const s = {
    ...(sec || { source: null, links: {}, companions: [], packrafts: null, countries: null }), id,
    river: f.river || sec?.river || 'Río sin nombre', section: f.section || sec?.section || 'Tramo sin nombre',
    country: take('country', sec?.country), region: take('region', sec?.region), area: take('area', sec?.area), basin: take('basin', sec?.basin),
    putIn: take('putIn', sec?.putIn), takeOut: take('takeOut', sec?.takeOut), start, end,
    km: take('km', sec?.km, num), duration: take('duration', sec?.duration), kind, flatwater: flat,
    transport: take('transport', sec?.transport), riverType: take('riverType', sec?.riverType), boatType: take('boatType', sec?.boatType), supply: take('supply', sec?.supply),
    ...(flat ? { grade: 'AT', gmin: 1, gmax: 1 } : sec && !has('difficulty') ? {} : grade(f.difficulty)),
    ratingWW: take('ratingWW', sec?.ratingWW, num), ratingScenery: take('ratingScenery', sec?.ratingScenery, num),
    highlights: take('highlights', sec?.highlights),
    description: sec && !has('description') ? sec.description : [f.description, !sec && f.logistics ? `Logística: ${f.logistics}` : ''].filter(Boolean).join('\n\n') || null,
    verified: sec ? sec.verified : !!start, done: sec ? sec.done : false,
  };
  const old = sec?.extra || {}, contact = f.localContact ? { name: f.localContact, url: url(f.localContact) } : null;
  const extra = { ...old, ...Object.fromEntries([['lodging', 'stay'], ['food', 'eat'], ['activities', 'do'], ['park', 'park']].filter(([k]) => has(k)).map(([k, x]) => [x, f[k]])), ...(has('localContact') ? { contact } : {}) };
  s.extra = Object.values(extra).some(Boolean) ? extra : null;
  const FLOW = ['flowMin', 'flowGoodMin', 'flowGoodMax', 'flowMax'];
  if (has('gauge') || FLOW.some(has)) {
    const was = sec?.flow || {}, flow = { ...was, gauge: take('gauge', was.gauge) };
    if (FLOW.some(has)) {
      const { ranges } = flowRanges({ sheet: [f.flowMin, f.flowMax, f.flowGoodMin, f.flowGoodMax] });
      flow.ranges = [...(was.ranges || []).filter((r) => r.src !== 'Packrafting.cat'), ...ranges];
      if (!sec) Object.assign(flow, { min: f.flowMin || null, max: f.flowMax || null });
    }
    s.flow = flow;
  } else if (!sec) s.flow = null;
  s.links = { ...s.links, ...Object.fromEntries([['wikilocUrl', 'wikiloc'], ['videoUrl', 'video']].filter(([k]) => url(f[k])).map(([k, x]) => [x, url(f[k])])) };
  if (p.gpx) Object.assign(s.links, { gpx: `/api/gpx/${p.gpx}.gpx`, kml: `/api/gpx/${p.gpx}.kml` });
  s.wikilocId = s.links.wikiloc?.match(/-(\d{5,})(?:[/?#]|$)/)?.[1] || (sec ? sec.wikilocId : null);
  if (!sec) s.author = author || { name: null };
  if (track) {
    s.track = { km: track.km, matched: true, source: 'gpx', loop: isLoop(f, p.stats) };
    s.split = gpsSplit(s, track); s.profile = trackProfile(s, track); s.durationEst = sectionDuration(s, track);
    const cum = [0]; track.coords.forEach((c, i) => { if (i) cum[i] = cum[i - 1] + distKm(track.coords[i - 1], c); });
    if (!sec) s.points = (p.stats?.wpts || []).map((w) => {
      let k = 0, best = Infinity;
      track.coords.forEach((c, i) => { const d = distKm([w.lat, w.lon], c); if (d < best) { best = d; k = i; } });
      return { type: 'info', name: w.name, grade: null, lat: w.lat, lon: w.lon, pk: Math.round(cum[k] * 100) / 100, desc: null, src: 'gpx' };
    });
  } else if (!sec) Object.assign(s, { track: null, split: null, profile: null, points: [], durationEst: sectionDuration({ ...s, track: null }, null) });
  return { s, track };
}
