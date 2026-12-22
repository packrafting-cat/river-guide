/**
 * Suecia (SMHI), Finlandia (SYKE) y Noruega (NVE). Misma forma que los demás adaptadores de flow-sources.js.
 */
const DAY = 864e5;

async function getJson(url, headers = {}) {
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'TheRiverGuide/1.0', ...headers }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} en ${new URL(url).hostname}`);
  return r.json();
}
// Los huecos (null o vacío) no pueden pasar por Number(), que los convertiría en 0.
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const byTime = (m) => [...m.values()].sort((a, b) => a.t - b.t);

// ------------------------------------------------------------------ Suecia
export const smhi = {
  name: 'SMHI', country: 'Suecia',
  license: 'Creative Commons Attribution 4.0 (SMHI)', credit: 'SMHI (Sveriges meteorologiska och hydrologiska institut)', home: 'https://www.smhi.se/data/hydrologi',
  page: (id) => `https://www.smhi.se/en/weather/observations/observations#tab=vatten,param=waterflow,stationid=${id},type=water`,
  async fetch(id, since) {
    // Parámetro 2 = caudal cada 15 min; parámetro 1 = media diaria. Primero el de 15 min, y la media solo si
    // aquel no da nada de las últimas 24 h. No todas las estaciones tienen todos los periodos: se juntan
    // los que respondan.
    const base = 'https://opendata-download-hydroobs.smhi.se/api/version/1.0/parameter';
    const pts = new Map();
    let last = null;
    for (const p of [2, 1]) {
      for (const period of ['latest-months', 'latest-day', 'latest-hour']) {
        try {
          const j = await getJson(`${base}/${p}/station/${encodeURIComponent(id)}/period/${period}/data.json`);
          for (const x of j.value || []) {
            const t = Number(x.date), q = num(x.value);
            if (t >= since - DAY && q != null && !pts.has(t)) pts.set(t, { t, q, h: null });
          }
        } catch (e) { last = e; }
      }
      if (pts.size && Math.max(...pts.keys()) > Date.now() - DAY) break;
    }
    if (!pts.size && last) throw new Error(`SMHI: sin datos de caudal para la estación ${id} (${last.message})`);
    return { points: byTime(pts) };
  },
};

// ------------------------------------------------------------------ Finlandia
export const syke = {
  name: 'SYKE', country: 'Finlandia',
  license: 'Creative Commons Attribution 4.0 (SYKE)', credit: 'Suomen ympäristökeskus (SYKE), Hydrologiarajapinta', home: 'https://www.syke.fi/en-US/Open_information/Open_web_services/Environmental_data_API',
  // Su API abierta solo da la media diaria (los datos de 5 min a 1 h son de pago): el valor es «actual»
  // durante más horas que en las demás fuentes.
  step: 'day', staleHours: 60,
  page: (id) => `https://rajapinnat.ymparisto.fi/api/Hydrologiarajapinta/1.1/odata/Virtaama?$filter=Paikka_Id%20eq%20${id}&$orderby=Aika%20desc&$top=30`,
  async fetch(id, since) {
    if (!/^\d+$/.test(id)) throw new Error(`SYKE: código de estación no válido (${id})`);
    // La media del último día es provisional: se vuelven a pedir los 3 días anteriores para corregirla.
    const from = new Date(since - 3 * DAY).toISOString().slice(0, 10);
    const filter = encodeURIComponent(`Paikka_Id eq ${id} and Aika ge datetime'${from}T00:00:00'`);
    const j = await getJson(`https://rajapinnat.ymparisto.fi/api/Hydrologiarajapinta/1.1/odata/Virtaama?$filter=${filter}&$orderby=Aika`);
    return { points: parseSyke(j) };
  },
};
/** «Aika» es el día sin zona horaria: se guarda a las 00:00 UTC para que el resumen diario caiga en su día. */
export function parseSyke(j) {
  const pts = new Map();
  for (const x of j?.value || []) {
    const d = String(x.Aika || '').match(/^\d{4}-\d{2}-\d{2}/)?.[0], q = num(x.Arvo);
    if (d && q != null) pts.set(d, { t: Date.parse(`${d}T00:00:00Z`), q, h: null });
  }
  return byTime(pts);
}

// ------------------------------------------------------------------ Noruega
export const nve = {
  name: 'NVE', country: 'Noruega',
  license: 'Norsk lisens for offentlige data (NLOD)', credit: 'Norges vassdrags- og energidirektorat (NVE), HydAPI', home: 'https://hydapi.nve.no/',
  page: (id) => `https://sildre.nve.no/station/${id}`,
  // Clave personal (https://hydapi.nve.no/Users) en la variable secreta NVE_API_KEY de Cloudflare Pages.
  async fetch(id, since, env) {
    if (!env?.NVE_API_KEY) throw new Error('Falta la clave de NVE (NVE_API_KEY)');
    const from = new Date(since).toISOString().slice(0, 16);
    // 1001 = caudal (m³/s), 1000 = nivel (m); valores horarios.
    const j = await getJson(`https://hydapi.nve.no/api/v1/Observations?StationId=${encodeURIComponent(id)}&Parameter=1001,1000&ResolutionTime=60&ReferenceTime=${encodeURIComponent(`${from}/`)}`, { 'X-API-Key': env.NVE_API_KEY });
    const points = parseNve(j);
    if (!points.length) throw new Error(`NVE: sin lecturas recientes de la estación ${id}`);
    return { points };
  },
};
export function parseNve(j) {
  const pts = new Map();
  for (const s of j?.data || []) {
    const k = Number(s.parameter) === 1001 ? 'q' : Number(s.parameter) === 1000 ? 'h' : null;
    if (!k) continue;
    for (const o of s.observations || []) {
      const t = Date.parse(o.time), v = num(o.value);
      if (!Number.isFinite(t) || v == null || v <= -999) continue;
      if (!pts.has(t)) pts.set(t, { t, q: null, h: null });
      pts.get(t)[k] = v;
    }
  }
  return byTime(pts);
}
