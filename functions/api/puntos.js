/**
 * GET /api/puntos?rio=<nombre>
 * Embarques y desembarques de ese río en whitewater.guide, para sugerirlos en /proponer/:
 * { source, sections: [{ name, river, region, km, grade, start, end, url, license, licenseUrl }] }.
 *
 * Solo tramos con licencia Creative Commons que permite reutilizarlos citando la fuente (cada región, y a
 * veces cada tramo, tiene la suya; algunas regiones llevan copyright o no la indican: esas no se devuelven).
 * Se consulta solo el río pedido, no se copia el catálogo; la respuesta se guarda 7 días en la caché.
 */
const API = 'https://api.whitewater.guide/graphql';
const WEB = 'https://whitewater.guide';
const Q = `query($filter: SectionsFilter, $page: Page) { sections(filter: $filter, page: $page) { nodes {
  id name hidden distance difficulty river { name } region { id name license { name url } } license { name url }
  putIn { coordinates } takeOut { coordinates } } } }`;

const json = (data, status = 200, cache = 'public, max-age=86400') => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
});
export const riverKey = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').replace(/\b(rio|riu|river|riviere|fiume|reka|the)\b/g, ' ').replace(/\s+/g, ' ').trim();

/** Licencias abiertas que dejan adaptar (sin «ND»). */
export const openLicense = (l) => /^https?:\/\/creativecommons\.org\/(licenses\/(by|by-sa|by-nc|by-nc-sa)\/|publicdomain\/)/.test(l?.url || '');
const point = (p) => {
  const [lon, lat] = p?.coordinates || [];
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon) ? [+lat.toFixed(6), +lon.toFixed(6)] : null;
};

/** Su dificultad es un número (2 = II, 2,5 = II-III). */
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export const grade = (d) => { const n = Math.floor(d); return !(d >= 1 && d <= 5) ? '' : d === n ? ROMAN[n] : `${ROMAN[n]}-${ROMAN[n + 1]}`; };

/** Filtra y simplifica los tramos: mismo río, licencia abierta y los dos puntos. */
export function pick(nodes, rio) {
  const k = riverKey(rio);
  const out = [];
  for (const n of nodes || []) {
    const r = riverKey(n.river?.name);
    // «Noguera Pallaresa» = «Noguera Pallaresa»; «Ésera» no es «Eserano».
    if (n.hidden || !r || !(r === k || ` ${r} `.includes(` ${k} `) || ` ${k} `.includes(` ${r} `))) continue;
    const lic = n.license || n.region?.license;
    const start = point(n.putIn), end = point(n.takeOut);
    if (!openLicense(lic) || !start || !end) continue;
    out.push({ name: String(n.name || '').slice(0, 120), river: n.river.name, region: n.region?.name || '', km: n.distance || null, grade: grade(n.difficulty), start, end,
      url: `${WEB}/regions/${n.region.id}/sections/${n.id}`, license: lic.name, licenseUrl: lic.url, exact: r === k });
  }
  // Si hay ríos con el nombre exacto, sobran los parecidos («Dee» frente a «Dee Side»).
  return (out.some((x) => x.exact) ? out.filter((x) => x.exact) : out).slice(0, 40).map(({ exact, ...x }) => x);
}

export async function onRequestGet({ request, waitUntil }) {
  const rio = (new URL(request.url).searchParams.get('rio') || '').trim().slice(0, 60);
  if (riverKey(rio).length < 2) return json({ error: 'Falta el río' }, 400, 'no-store');
  const cache = caches.default;
  const key = new Request(`https://puntos-cache.local/v2/${encodeURIComponent(rio.toLowerCase())}`);
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const r = await fetch(API, { method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { 'content-type': 'application/json', 'user-agent': 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)' },
      body: JSON.stringify({ query: Q, variables: { filter: { search: rio.replace(/^(r[ií]o|riu)\s+/i, '') }, page: { limit: 100, offset: 0 } } }) });
    const d = await r.json();
    if (!r.ok || !d.data?.sections) throw new Error(d.errors?.[0]?.message || r.status);
    const res = json({ source: 'whitewater.guide', sections: pick(d.data.sections.nodes, rio) });
    const keep = new Response(res.clone().body, res);
    keep.headers.set('cache-control', 'public, max-age=604800');
    waitUntil(cache.put(key, keep));
    return res;
  } catch (e) {
    console.error('puntos', e?.message || e);
    return json({ source: 'whitewater.guide', sections: [], error: 'No responde ahora' }, 200, 'no-store');
  }
}
