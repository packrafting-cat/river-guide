// Lectura de un GPX en el navegador y todo lo que se puede calcular de él para una ficha nueva:
// distancia, embarque y desembarque, altitudes, pendiente, tiempos, días, puntos de interés y textos.
const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
export function distKm(a, b) {
  const dla = rad(b[0] - a[0]), dlo = rad(b[1] - a[1]);
  const h = Math.sin(dla / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dlo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const txt = (el) => (el ? el.textContent.trim() : '');

/** Lee un GPX (texto) → { name, desc, creator, link, wpts, pts: [[lat, lon, ele|null, t|null]] }. */
export function readGpx(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('El archivo no es un GPX válido.');
  const gpx = doc.documentElement;
  const pick = (sel) => [...doc.getElementsByTagName(sel)];
  let nodes = pick('trkpt');
  if (!nodes.length) nodes = pick('rtept');
  const pts = [];
  for (const n of nodes) {
    const lat = Number(n.getAttribute('lat')), lon = Number(n.getAttribute('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const e = Number(txt(n.getElementsByTagName('ele')[0]));
    const t = Date.parse(txt(n.getElementsByTagName('time')[0]));
    pts.push([lat, lon, Number.isFinite(e) && txt(n.getElementsByTagName('ele')[0]) !== '' ? e : null, Number.isFinite(t) ? t : null]);
  }
  if (pts.length < 2) throw new Error('El GPX no tiene puntos de track.');
  const trk = doc.getElementsByTagName('trk')[0] || doc.getElementsByTagName('rte')[0];
  const child = (el, tag) => el && [...el.children].find((c) => c.localName === tag);
  const meta = doc.getElementsByTagName('metadata')[0];
  const name = txt(child(trk, 'name')) || txt(child(meta, 'name'));
  const desc = [txt(child(trk, 'desc')), txt(child(trk, 'cmt'))].filter(Boolean).sort((a, b) => b.length - a.length)[0] || '';
  const links = [...doc.getElementsByTagName('link')].map((l) => l.getAttribute('href')).filter(Boolean);
  const wpts = pick('wpt').map((w) => ({ lat: +w.getAttribute('lat'), lon: +w.getAttribute('lon'), name: txt(child(w, 'name')) }))
    .filter((w) => w.name && Number.isFinite(w.lat));
  return { name, desc, creator: gpx.getAttribute('creator') || '', links, wpts, pts };
}

/** Mediana de las altitudes de los n primeros (o últimos) puntos con altitud. */
function eleAt(pts, fromEnd, n = 25) {
  const list = (fromEnd ? [...pts].reverse() : pts).filter((p) => p[2] != null).slice(0, n).map((p) => p[2]).sort((a, b) => a - b);
  return list.length ? list[Math.floor(list.length / 2)] : null;
}

/** Fecha local aproximada (la hora solar del meridiano) para agrupar por días sin conocer la zona horaria. */
const localDay = (t, lon) => new Date(t + (lon / 15) * 3600e3).toISOString().slice(0, 10);

/** Horas → «40 min», «2 h 15 min»: a los 5 minutos si es menos de una hora y, si no, al cuarto de hora. '' si no hay. */
export function durationText(h) {
  if (!(h > 0)) return '';
  const step = h < 57.5 / 60 ? 5 : 15, m = Math.max(5, Math.round((h * 60) / step) * step), r = m % 60;
  return [m >= 60 && `${Math.floor(m / 60)} h`, r && `${r} min`].filter(Boolean).join(' ');
}

export function computeStats(g) {
  const { pts } = g;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum[i] = cum[i - 1] + distKm(pts[i - 1], pts[i]);
  const km = cum[cum.length - 1];
  const start = pts[0], end = pts[pts.length - 1];
  const loop = distKm(start, end) < 0.3;
  const eles = pts.map((p) => p[2]).filter((e) => e != null);
  const eStart = eleAt(pts, false), eEnd = eleAt(pts, true);
  const drop = eStart != null && eEnd != null ? Math.round(eStart - eEnd) : null;
  const timed = pts.filter((p) => p[3] != null);
  let moving = 0, total = null;
  const days = [];
  if (timed.length > 1) {
    total = (timed[timed.length - 1][3] - timed[0][3]) / 3600e3;
    // Días: por fecha local; tramos en movimiento: velocidad > 1 km/h y huecos < 10 min.
    let cur = null;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p[3] == null) continue;
      const day = localDay(p[3], p[1]);
      if (!cur || cur.date !== day) {
        if (cur) days.push(cur);
        cur = { date: day, i0: i, i1: i, km: 0, moving: 0, t0: p[3], t1: p[3] };
      }
      if (i > cur.i0 && pts[i - 1][3] != null) {
        const dt = (p[3] - pts[i - 1][3]) / 3600e3, dk = cum[i] - cum[i - 1];
        cur.km += dk;
        if (dt > 0 && dt < 1 / 6 && dk / dt > 1 && dk / dt < 30) { cur.moving += dt; moving += dt; }
      }
      cur.i1 = i; cur.t1 = p[3];
    }
    if (cur) days.push(cur);
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    km: r1(km), points: pts.length,
    start: [+start[0].toFixed(6), +start[1].toFixed(6)], end: [+end[0].toFixed(6), +end[1].toFixed(6)],
    loop,
    ele: eles.length ? { min: Math.round(Math.min(...eles)), max: Math.round(Math.max(...eles)), start: eStart != null ? Math.round(eStart) : null, end: eEnd != null ? Math.round(eEnd) : null } : null,
    drop, gradient: drop != null && km > 0.5 && !loop ? r1(drop / km) : null,
    hours: total != null ? r1(total) : null, movingHours: moving ? Math.round(moving * 100) / 100 : null,
    speed: moving > 0.2 ? r1(km / moving) : null,
    dateStart: timed.length ? localDay(timed[0][3], timed[0][1]) : null,
    dateEnd: timed.length ? localDay(timed[timed.length - 1][3], timed[timed.length - 1][1]) : null,
    days: days.filter((d) => d.km > 0.3).map((d) => ({ date: d.date, km: r1(d.km), movingHours: r1(d.moving), hours: r1((d.t1 - d.t0) / 3600e3),
      start: [+pts[d.i0][0].toFixed(5), +pts[d.i0][1].toFixed(5)], end: [+pts[d.i1][0].toFixed(5), +pts[d.i1][1].toFixed(5)] })),
    wpts: g.wpts.slice(0, 40).map((w) => ({ name: w.name.slice(0, 80), lat: +w.lat.toFixed(5), lon: +w.lon.toFixed(5) })),
    creator: g.creator.slice(0, 80) || null,
    gpxName: g.name.slice(0, 200) || null,
  };
}

/** Track reducido para pintar (máximo n puntos, conservando el primero y el último). */
export function thin(pts, n = 1500) {
  if (pts.length <= n) return pts.map((p) => [p[0], p[1], p[2]]);
  const step = (pts.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => pts[Math.round(i * step)]).map((p) => [p[0], p[1], p[2]]);
}

/** Enlace de Wikiloc del GPX, si lo trae. */
export function wikilocLink(g) {
  return g.links.find((l) => /wikiloc\.com/.test(l)) || null;
}

/** Nombre del río a partir del nombre del track («Whanganui River…», «Río Cinca…», «Riu Ter…»). */
export function guessRiver(name) {
  if (!name) return '';
  const m = name.match(/\b(?:r[ií]o|riu|rivi[eè]re|fiume|river|rio)\s+([A-ZÀ-Ý][\wÀ-ÿ'’-]+(?:\s+[A-ZÀ-Ý][\wÀ-ÿ'’-]+)?)/i)
    || name.match(/\b([A-ZÀ-Ý][\wÀ-ÿ'’-]+)\s+(?:river|rivière)\b/i);
  return m ? m[1].replace(/\s+(River|Rivière)$/i, '') : '';
}

/** Nombres de lugar con Nominatim (OpenStreetMap). Muy pocas peticiones: embarque, desembarque y un punto medio. */
export async function placeNames(stats, track) {
  const q = async (lat, lon, extra = '') => {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=es${extra}`);
    return r.ok ? r.json() : null;
  };
  const pause = () => new Promise((res) => setTimeout(res, 1100));
  const out = {};
  try {
    const a = await q(stats.start[0], stats.start[1], '&zoom=14');
    const ad = a?.address || {};
    out.country = ad.country || '';
    out.region = ad.state || ad.region || ad.province || '';
    out.area = ad.county || ad.state_district || ad.municipality || '';
    out.putIn = ad.village || ad.hamlet || ad.town || ad.locality || ad.suburb || ad.city || '';
    await pause();
    const b = await q(stats.end[0], stats.end[1], '&zoom=14');
    const bd = b?.address || {};
    out.takeOut = bd.village || bd.hamlet || bd.town || bd.locality || bd.suburb || bd.city || '';
    await pause();
    // Río: el curso de agua que Nominatim encuentra cerca de un punto a un tercio del recorrido.
    const mid = track[Math.floor(track.length / 3)] || track[0];
    const w = await q(mid[0], mid[1], '&zoom=14&layer=natural');
    if (w && /river|stream|canal|waterway|water/.test(`${w.category} ${w.type}`) && w.name) out.river = w.name.replace(/^(r[ií]o|riu|river)\s+/i, '').replace(/\s+river$/i, '');
  } catch { /* sin conexión con Nominatim: se rellena a mano */ }
  return out;
}
