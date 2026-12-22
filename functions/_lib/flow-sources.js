/**
 * Caudal en tiempo real (backlog 72): un adaptador por fuente de datos.
 *
 * Todos tienen la misma forma, así que añadir una fuente nueva es añadir una entrada aquí (y su patrón de
 * enlace en scripts/gauges.mjs):
 *
 *   SOURCES[src] = {
 *     name, country, license, credit, home,   → para el selector y los créditos de la ficha
 *     page(id)                                → página pública de la estación (si la hoja no trae enlace)
 *     async fetch(id, sinceMs, env, meta)     → { points: [{ t, q, h }], meta? }
 *   }
 *
 * Unidades normalizadas: t en milisegundos (UTC), q (caudal) en m³/s y h (nivel o altura) en metros.
 * Cualquiera de los dos puede faltar (hay estaciones que solo dan nivel). `meta` es lo que el adaptador
 * quiera recordar entre llamadas (p. ej. los ids de las series de SEPA); se guarda en D1 con la estación.
 */

const UA = { 'user-agent': 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat; info@packrafting.cat)' };
const DAY = 864e5;

async function getJson(url, init = {}) {
  const r = await fetch(url, { ...init, headers: { accept: 'application/json', ...UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(20000) });
  if (!r.ok && r.status !== 206) throw new Error(`HTTP ${r.status} en ${new URL(url).hostname}`);
  return r.json();
}
async function getText(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} en ${new URL(url).hostname}`);
  return r.text();
}
const num = (v) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** Junta dos series (caudal y nivel) por instante. */
function merge(q, h) {
  const m = new Map();
  for (const [t, v] of q) if (v != null) m.set(t, { t, q: v, h: null });
  for (const [t, v] of h) if (v != null) (m.get(t) || m.set(t, { t, q: null, h: null }).get(t)).h = v;
  return [...m.values()].sort((a, b) => a.t - b.t);
}

/** Hora local de un país (p. ej. «2026-12-17 18:00» en Europe/Ljubljana) → milisegundos UTC. */
function localToUtc(str, tz) {
  const m = String(str || '').match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const asLocal = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return guess - (asLocal - guess);
}

import { dhmz } from './flow-dhmz.js';

export const SOURCES = {
  // ------------------------------------------------------------------ Francia
  hubeau: {
    name: "Hub'Eau · Vigicrues", country: 'Francia',
    license: 'Licence Ouverte / Open Licence (Etalab)', credit: "Hub'Eau Hydrométrie (SCHAPI, Vigicrues)", home: 'https://hubeau.eaufrance.fr/page/api-hydrometrie',
    page: (id) => `https://www.vigicrues.gouv.fr/station/${id}`,
    async fetch(id, since) {
      // observations_tr guarda el último mes. Q en l/s y H en mm.
      const base = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/observations_tr';
      const q = (g) => `${base}?code_entite=${encodeURIComponent(id)}&grandeur_hydro=${g}&date_debut_obs=${iso(since)}&size=20000&sort=asc&fields=date_obs,resultat_obs`;
      const [rq, rh] = await Promise.allSettled([getJson(q('Q')), getJson(q('H'))]);
      if (rq.status === 'rejected' && rh.status === 'rejected') throw rq.reason;
      const rows = (r, k) => (r.status === 'fulfilled' ? r.value.data || [] : []).map((x) => [Date.parse(x.date_obs), num(x.resultat_obs) == null ? null : num(x.resultat_obs) / k]);
      return { points: merge(rows(rq, 1000), rows(rh, 1000)) };
    },
  },

  // ------------------------------------------------------------------ EE. UU.
  usgs: {
    name: 'USGS Water Data', country: 'EE. UU.',
    license: 'Dominio público (U.S. Geological Survey)', credit: 'U.S. Geological Survey, Water Data for the Nation', home: 'https://waterdata.usgs.gov/',
    page: (id) => `https://waterdata.usgs.gov/monitoring-location/USGS-${id}/`,
    async fetch(id, since, env) {
      // API nueva (la antigua waterservices.usgs.gov se apaga en febrero de 2027). 00060 = caudal (ft³/s), 00065 = altura (ft).
      const key = env.USGS_API_KEY ? `&api_key=${encodeURIComponent(env.USGS_API_KEY)}` : '';
      const url = (pc) => `https://api.waterdata.usgs.gov/ogcapi/v1/collections/continuous/items?f=json&monitoring_location_id=USGS-${encodeURIComponent(id)}&parameter_code=${pc}&datetime=${iso(since)}/..&limit=10000${key}`;
      const [rq, rh] = await Promise.allSettled([getJson(url('00060')), getJson(url('00065'))]);
      if (rq.status === 'rejected' && rh.status === 'rejected') throw rq.reason;
      const rows = (r, k) => (r.status === 'fulfilled' ? r.value.features || [] : []).map((f) => {
        const v = num(f.properties?.value);
        return [Date.parse(f.properties?.time), v == null || v < -999 ? null : v * k];
      });
      return { points: merge(rows(rq, 0.0283168), rows(rh, 0.3048)) };
    },
  },

  // ------------------------------------------------------------------ Escocia
  sepa: {
    name: 'SEPA', country: 'Escocia',
    license: 'Open Government Licence v3.0', credit: 'Scottish Environment Protection Agency (SEPA)', home: 'https://waterlevels.sepa.org.uk/',
    page: (id) => `https://waterlevels.sepa.org.uk/Station/${id}`,
    async fetch(id, since, env, meta) {
      const K = 'https://timeseries.sepa.org.uk/KiWIS/KiWIS?service=kisters&type=queryServices&datasource=0&format=json';
      // Sin registro SEPA limita mucho las consultas (HTTP 429). Con la clave de acceso (se pide a
      // hydrometry-requests@sepa.org.uk, asunto «API Key Request») guardada como SEPA_API_KEY en Cloudflare
      // Pages, se cambia por un token y se usa en cada consulta.
      let auth = {};
      if (env.SEPA_API_KEY) {
        const tr = await fetch('https://timeseries.sepa.org.uk/KiWebPortal/rest/auth/oidcServer/token', {
          method: 'POST', headers: { authorization: `Basic ${env.SEPA_API_KEY}`, 'content-type': 'application/x-www-form-urlencoded', ...UA },
          body: 'grant_type=client_credentials', signal: AbortSignal.timeout(15000),
        });
        if (!tr.ok) throw new Error(`SEPA: no se ha podido obtener el token (HTTP ${tr.status})`);
        auth = { headers: { authorization: `Bearer ${(await tr.json()).access_token}` } };
      }
      let ts = meta?.ts;
      if (!ts) {
        // Series de 15 minutos de la estación: S = nivel (m), Q = caudal (m³/s).
        const rows = await getJson(`${K}&request=getTimeseriesList&station_no=${encodeURIComponent(id)}&returnfields=ts_id,ts_name,parametertype_name`, auth);
        const list = Array.isArray(rows) ? rows.slice(1) : [];
        const pick = (types) => list.find((r) => types.includes(String(r[2]).toUpperCase()) && /^15\s*min/i.test(r[1]))?.[0]
          || list.find((r) => types.includes(String(r[2]).toUpperCase()))?.[0] || null;
        ts = { q: pick(['Q']), h: pick(['S', 'SG', 'H']) };
        if (!ts.q && !ts.h) throw new Error('SEPA: la estación no tiene series de nivel ni de caudal');
      }
      const ids = [ts.q, ts.h].filter(Boolean).join(',');
      const res = await getJson(`${K}&request=getTimeseriesValues&ts_id=${ids}&from=${iso(since)}&returnfields=Timestamp,Value`, auth);
      const by = Object.fromEntries((Array.isArray(res) ? res : []).map((s) => [String(s.ts_id), (s.data || []).map(([t, v]) => [Date.parse(t), num(v)])]));
      return { points: merge(by[ts.q] || [], by[ts.h] || []), meta: { ts } };
    },
  },

  // ------------------------------------------------------------------ Eslovenia
  arso: {
    name: 'ARSO', country: 'Eslovenia',
    license: 'Datos públicos de ARSO (citar la fuente)', credit: 'Agencija RS za okolje (ARSO)', home: 'https://www.arso.gov.si/vode/podatki/',
    page: (id) => `https://www.arso.gov.si/vode/podatki/amp/${id}_g_1.html`,
    async fetch(id) {
      // Solo da el último dato de cada estación: el histórico se va guardando en D1 con cada lectura.
      const xml = await getText('https://www.arso.gov.si/xml/vode/hidro_podatki_zadnji.xml');
      const code = String(id).replace(/^H/i, '');
      const block = xml.match(new RegExp(`<postaja[^>]*sifra="${code}"[^>]*>([\\s\\S]*?)</postaja>`))?.[1];
      if (!block) throw new Error(`ARSO: no aparece la estación ${id} en el XML`);
      const tag = (n) => block.match(new RegExp(`<${n}>([^<]*)</${n}>`))?.[1]?.trim();
      const t = localToUtc(tag('datum'), 'Europe/Ljubljana');
      const h = num(tag('vodostaj'));
      if (!t) throw new Error('ARSO: sin fecha');
      return { points: [{ t, q: num(tag('pretok')), h: h == null ? null : h / 100 }] };
    },
  },

  // ------------------------------------------------------------------ Croacia (flow-dhmz.js)
  dhmz,

  // ------------------------------------------------------------------ Suecia
  smhi: {
    name: 'SMHI', country: 'Suecia',
    license: 'Creative Commons Attribution 4.0 (SMHI)', credit: 'SMHI (Sveriges meteorologiska och hydrologiska institut)', home: 'https://www.smhi.se/data/hydrologi',
    page: (id) => `https://www.smhi.se/en/weather/observations/observations#tab=vatten,param=waterflow,stationid=${id},type=water`,
    async fetch(id, since) {
      // Caudal: parámetro 1 o 2 según la estación. No todas tienen todos los periodos (latest-hour,
      // latest-day, latest-months): se prueban todos y se juntan los que respondan.
      const base = 'https://opendata-download-hydroobs.smhi.se/api/version/1.0/parameter';
      const pts = new Map();
      let last = null;
      for (const p of [1, 2]) {
        for (const period of ['latest-months', 'latest-day', 'latest-hour']) {
          try {
            const j = await getJson(`${base}/${p}/station/${encodeURIComponent(id)}/period/${period}/data.json`);
            for (const x of j.value || []) {
              const t = Number(x.date), q = num(x.value);
              if (t >= since - DAY && q != null) pts.set(t, { t, q, h: null });
            }
          } catch (e) { last = e; }
        }
        if (pts.size) break;
      }
      if (!pts.size && last) throw new Error(`SMHI: sin datos de caudal para la estación ${id} (${last.message})`);
      return { points: [...pts.values()].sort((a, b) => a.t - b.t) };
    },
  },
  // ------------------------------------------------------------------ Bosnia y Herzegovina · cuenca del Sava
  'voda-ba': {
    name: 'AVP Sava', country: 'Bosnia y Herzegovina',
    license: 'Datos informativos, no oficiales, de la Agencija za vodno područje rijeke Save (su web no indica una licencia de reutilización)', credit: 'Agencija za vodno područje rijeke Save, Sarajevo (vodostaji.voda.ba)', home: 'https://vodostaji.voda.ba/',
    page: (id) => `https://vodostaji.voda.ba/#${id}`,
    // Su portal (KISTERS) publica ficheros JSON con los valores horarios de la última semana:
    //   /data/internet/stations/<cuenca>/<estación>/{Q|H}/week.json → [{ ts_unitsymbol, data: [[fecha ISO, valor]] }]
    // Q en m³/s y H en cm. La cuenca (site_no) sale del catálogo stations.json y se guarda en meta.
    async fetch(id, since, env, meta) {
      const B = 'https://vodostaji.voda.ba/data/internet/stations';
      const init = { headers: { 'user-agent': 'TheRiverGuide/1.0' } };
      let site = meta?.site;
      if (!site) {
        const cat = await getJson(`${B}/stations.json`, init);
        site = (Array.isArray(cat) ? cat : []).find((x) => String(x.station_no) === String(id))?.site_no;
        if (!site) throw new Error(`AVP Sava: la estación ${id} no sale en su catálogo`);
      }
      const get = (p) => getJson(`${B}/${encodeURIComponent(site)}/${encodeURIComponent(id)}/${p}/week.json`, init);
      const [rq, rh] = await Promise.allSettled([get('Q'), get('H')]);
      if (rq.status === 'rejected' && rh.status === 'rejected') throw rq.reason;
      const rows = (r, factor) => (r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : []).flatMap((x) => {
        const k = factor(String(x.ts_unitsymbol || '').toLowerCase());
        // Los huecos vienen como null: no pueden pasar por num(), que los convertiría en 0.
        return (x.data || []).map(([t, v]) => [Date.parse(t), v == null || v === '' || num(v) == null ? null : num(v) * k]);
      }).filter(([t]) => Number.isFinite(t) && t >= since);
      return {
        points: merge(rows(rq, (u) => (u === 'l/s' ? 0.001 : 1)), rows(rh, (u) => (u === 'm' ? 1 : u === 'mm' ? 0.001 : 0.01))),
        meta: { site: String(site) },
      };
    },
  },
  // ------------------------------------------------------------------ España · Cuencas Internas de Cataluña (ACA)
  aca: {
    name: 'ACA · Aigua en temps real', country: 'España',
    license: 'Dades obertes de l’Agència Catalana de l’Aigua (plataforma Sentilo; dades en temps real no validades)', credit: 'Agència Catalana de l’Aigua (ACA)', home: 'https://aca.gencat.cat/ca/laigua/consulta-de-dades/dades-obertes/dades-obertes-temps-real/',
    page: () => 'https://aplicacions.aca.gencat.cat/aetr/vishid/',
    // id = «<provider>/<sensor>» de Sentilo. La unidad (m³/s, m o cm) sale del catálogo y se guarda en meta.
    async fetch(id, since, env, meta) {
      const B = 'https://aplicacions.aca.gencat.cat/sdim2/apirest';
      const [provider, sensor] = String(id).split('/');
      let unit = meta?.unit;
      if (!unit) {
        const cat = await getJson(`${B}/catalog`);
        for (const p of cat.providers || []) {
          if (p.provider !== provider) continue;
          const s = (p.sensors || []).find((x) => x.sensor === sensor);
          if (s) unit = String(s.unit || s.type || '').trim() || 'm3/s';
        }
        unit = unit || 'm3/s';
      }
      // Sentilo: fechas «dd/MM/yyyyTHH:mm:ss» en UTC; como mucho 7 días por llamada.
      const p2 = (n) => String(n).padStart(2, '0');
      const d = new Date(Math.max(since, Date.now() - 7 * DAY));
      const from = `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:00`;
      const j = await getJson(`${B}/data/${encodeURIComponent(provider)}/${encodeURIComponent(sensor)}?limit=2000&from=${encodeURIComponent(from)}`);
      const t = (o) => {
        if (o.time) return Number(o.time);
        const m = String(o.timestamp || '').match(/(\d{2})\/(\d{2})\/(\d{4})T(\d{2}):(\d{2}):(\d{2})/);
        return m ? Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]) : Date.parse(o.timestamp);
      };
      const u = unit.toLowerCase();
      const isQ = /m3|m³|l\/s|cabal/.test(u);
      const k = /l\/s/.test(u) ? 1000 : /cm/.test(u) ? 100 : /mm/.test(u) ? 1000 : 1;
      const rows = (j.observations || []).map((o) => [t(o), num(o.value) == null ? null : num(o.value) / k]).filter(([x]) => Number.isFinite(x));
      if (!rows.length && !(j.observations || []).length) throw new Error(`ACA: sin lecturas recientes del sensor ${id}`);
      return { points: isQ ? merge(rows, []) : merge([], rows), meta: { unit } };
    },
  },
  // ------------------------------------------------------------------ España · Confederación Hidrográfica del Miño-Sil
  'saih-minosil': {
    name: 'SAIH Miño-Sil', country: 'España',
    license: 'Datos del SAIH de la Confederación Hidrográfica del Miño-Sil (en tiempo real, no validados)', credit: 'SAIH Miño-Sil · Confederación Hidrográfica del Miño-Sil', home: 'https://saih.chminosil.es/',
    page: (id) => `https://saih.chminosil.es/index.php?url=/datos/ficha/estacion:${id}/area:HID`,
    // Su web publica una tabla resumen con el último nivel (m) de todas las estaciones de aforo, cada hora
    // («resumen_excel»; la misma que lee el recolector abierto de whitewater.guide). No da caudal ni histórico:
    // la serie se va formando con las lecturas que guardamos.
    async fetch(id) {
      const root = 'https://saih.chminosil.es/';
      const first = await fetch(root, { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(20000) }).catch(() => null);
      const cookie = [first?.headers.get('set-cookie')?.split(';')[0], 'lang=es'].filter(Boolean).join('; ');
      const r = await fetch(`${root}index.php?url=/datos/resumen_excel`, { headers: { ...UA, cookie }, signal: AbortSignal.timeout(25000) });
      if (!r.ok) throw new Error(`HTTP ${r.status} en saih.chminosil.es`);
      const html = await r.text();
      const cells = [...html.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());
      const i = cells.findIndex((c) => c.startsWith(`${id} -`) || c.startsWith(`${id} –`));
      if (i < 0) throw new Error(`SAIH Miño-Sil: la estación ${id} no sale en la tabla resumen`);
      // Fila: provincia · «A033 - NOMBRE» · umbral alerta · prealerta · activación · valor actual (m) · fecha (hora de España)
      const h = num(cells[i + 4]);
      const m = String(cells[i + 5] || '').match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
      const t = m ? localToUtc(`${m[3]}-${m[2]}-${m[1]} ${m[4]}:${m[5]}`, 'Europe/Madrid') : null;
      if (h == null || !t) throw new Error(`SAIH Miño-Sil: sin lectura reciente en la estación ${id}`);
      return { points: [{ t, q: null, h }] };
    },
  },
  // ------------------------------------------------------------------ España · Confederación Hidrográfica del Duero
  'saih-duero': {
    name: 'SAIH Duero (SIRCA)', country: 'España',
    license: 'Conjunto «Estado aforos» del portal de datos abiertos de la CHD (datos.chduero.es; datos en tiempo real sujetos a revisión). Su aviso legal pide consentimiento escrito para reproducirlos', credit: 'SIRCA Duero · Confederación Hidrográfica del Duero', home: 'https://datos.gob.es/es/catalogo/ea0043420-estado-aforos',
    page: (id) => `https://www.saihduero.es/risr/${id}`,
    // JSON con el último nivel (m) y caudal (m³/s) de las 187 estaciones, cada 10 min, hora UTC. Sin histórico:
    // la serie se forma con nuestras lecturas. Código del enlace de la hoja «EA011» → «2011» (2000 + número).
    async fetch(id) {
      const n = String(id).match(/\d+/)?.[0];
      if (!n) throw new Error(`SAIH Duero: código de estación no válido (${id})`);
      const code = /^EA/i.test(id) ? String(2000 + Number(n)) : n;
      const list = await getJson('https://datos.chduero.es/dataset/3bc3143d-bd3a-4344-870a-2a9f0b3494db/resource/ae2e72f4-9bb7-4933-b10b-71fdd71ec4b4/download/estado_aforos.json');
      const e = (Array.isArray(list) ? list : []).find((x) => String(x.codigo) === code);
      if (!e) throw new Error(`SAIH Duero: la estación ${code} no sale en «Estado aforos»`);
      const t = Date.parse(`${String(e.actualizacion).replace(' ', 'T')}Z`);
      return { points: [{ t, q: num(e.q_m3s), h: num(e.h_m) }] };
    },
  },
  // ------------------------------------------------------------------ España · Confederación Hidrográfica del Guadalquivir
  'saih-guadalquivir': {
    name: 'SAIH Guadalquivir', country: 'España',
    license: 'Datos en tiempo real del SAIH de la Confederación Hidrográfica del Guadalquivir (no contrastados)', credit: 'SAIH Guadalquivir · Confederación Hidrográfica del Guadalquivir', home: 'https://www.chguadalquivir.es/saih/',
    // id «<página>.aspx#<punto>» (o «<página>:<punto>»), p. ej. «EmbalJA.aspx#E01»: Tranco de Beas en la página de embalses de Jaén.
    page: (id) => `https://www.chguadalquivir.es/saih/${String(id).split(/\.aspx#|:/)[0]}.aspx`,
    // Sus páginas de tiempo real son tablas HTML con el último valor (se actualizan cada minuto) y la hora
    // «Actualizados: dd/mm/aaaa h:mm:ss» (hora de España). Sin histórico: la serie se forma con nuestras lecturas.
    async fetch(id) {
      const [pg, code] = String(id).split(/\.aspx#|:/);
      if (!/^[A-Za-z]+$/.test(pg || '') || !code) throw new Error(`SAIH Guadalquivir: código no válido (${id})`);
      const html = await getText(`https://www.chguadalquivir.es/saih/${pg}.aspx`);
      const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
      const at = text.match(/Actualizados:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/);
      const t = at ? localToUtc(`${at[3]}-${at[2].padStart(2, '0')}-${at[1].padStart(2, '0')} ${at[4].padStart(2, '0')}:${at[5]}`, 'Europe/Madrid') : null;
      const i = text.search(new RegExp(`\\b${code}\\b`));
      if (i < 0) throw new Error(`SAIH Guadalquivir: el punto ${code} no sale en ${pg}`);
      const m = text.slice(i, i + 400).match(/Caudal\D{0,30}?(-?\d+(?:[.,]\d+)?)\s*m/);
      if (!m || !t) throw new Error(`SAIH Guadalquivir: sin caudal reciente en ${code}`);
      return { points: [{ t, q: num(m[1]), h: null }] };
    },
  },
  // ------------------------------------------------------------------ España · Galicia-Costa (Augas de Galicia / MeteoGalicia)
  'augas-galicia': {
    name: 'Augas de Galicia · MeteoGalicia', country: 'España',
    license: 'Servicio JSON público y gratuito de la red de aforos de MeteoGalicia y Augas de Galicia (con clave de usuario)', credit: 'MeteoGalicia · Augas de Galicia (Xunta de Galicia)', home: 'https://servizos.meteogalicia.gal/mgafos/estacions/estacions.action?request_locale=es',
    page: (id) => `https://servizos.meteogalicia.gal/mgafos/estacionshistorico/historico.action?idEst=${id}`,
    // Solo el estado actual (último caudal y nivel): la serie se forma con las lecturas que guardamos.
    // Clave personal en la variable secreta METEOGALICIA_KEY de Cloudflare Pages (no va nunca en el código).
    async fetch(id, since, env) {
      if (!env?.METEOGALICIA_KEY) throw new Error('Falta la clave de MeteoGalicia (METEOGALICIA_KEY)');
      const j = await getJson(`https://servizos.meteogalicia.gal/mgafos/json/estadoActual.action?cod=${encodeURIComponent(env.METEOGALICIA_KEY)}&idEst=${encodeURIComponent(id)}`);
      const e = (j.listEstadoActual || []).find((x) => String(x.idEstacion) === String(id)) || (j.listEstadoActual || [])[0];
      if (!e) throw new Error(`MeteoGalicia: sin datos de la estación ${id}`);
      const t = Date.parse(`${String(e.dataUTC).slice(0, 19)}Z`);
      const q = num(e.valorCaudal);
      const h = num(e.valorNivel);
      return { points: [{ t, q: q == null || q <= -9999 ? null : q, h: h == null || h <= -9999 ? null : h / 100 }] }; // nivel en cm
    },
  },
  // ------------------------------------------------------------------ España · Confederación Hidrográfica del Ebro
  'saih-ebro': {
    name: 'SAIH Ebro', country: 'España',
    license: 'Open Data SAIH Ebro (Ley 37/2007 de reutilización de la información del sector público; datos en tiempo real sin validar)', credit: 'SAIH Ebro · Confederación Hidrográfica del Ebro', home: 'https://www.saihebro.com/',
    // Su servidor no acepta peticiones desde Cloudflare: las lecturas las trae scripts/saih-ebro.mjs desde
    // GitHub Actions (API Open Data con clave) y las guarda con POST /api/flow/ingest. `fetch` queda de reserva.
    pushed: true,
    page: (id) => `https://www.saihebro.com/tiempo-real/estacion-aforos-${id}`,
    async fetch(id, since, env, meta) {
      // Las mismas llamadas que hace su web (saihebro.com): valores actuales → códigos de las señales de
      // caudal (QRIO) y nivel (NRIO); metadatos de la gráfica; serie cada 15 min (como mucho 7 días).
      const B = 'https://www.saihebro.com/api';
      const json = { 'content-type': 'application/json', referer: `https://www.saihebro.com/tiempo-real/estacion-aforos-${id}` };
      let tags = meta?.tags;
      if (!tags) {
        const cur = await getJson(`${B}/ficha/procesarTablaValoresActuales?estacion=${encodeURIComponent(id)}`, { headers: json });
        const html = String(cur.VALORES_ACTUALES || '');
        const found = [...new Set(html.match(/[A-Z]\d{3}[A-Z0-9]*?(?:QRIO|NRIO)\d?/g) || [])];
        tags = { q: found.find((t) => /QRIO/.test(t)) || null, h: found.find((t) => /NRIO/.test(t)) || null };
        if (!tags.q && !tags.h) throw new Error(`SAIH Ebro: la estación ${id} no tiene señales de caudal ni de nivel`);
      }
      const first = tags.q || tags.h;
      const m = await getJson(`${B}/grafica/getMetaDatosSenalesEstacion?tag=${encodeURIComponent(first)}&cambio_periodo=7`, { headers: json });
      const want = [tags.q, tags.h].filter(Boolean);
      // Desde la última lectura (hora local de España, «dd/mm/aaaa hh:mm»), sin pasar de los 7 días.
      const from = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .format(new Date(Math.max(since, Date.now() - 7 * DAY))).replace(',', '');
      const body = {
        ...m, fechaIni: from,
        metaData: Object.fromEntries(Object.entries(m.metaData || {}).filter(([, v]) => want.includes(v.TAG))),
        senalesSeleccionadas: want.join(','),
      };
      const g = await getJson(`${B}/datos-graficas/obtenerGraficaHistorica`, { method: 'POST', headers: json, body: JSON.stringify(body) });
      // Las fechas vienen como la hora local de España escrita en milisegundos «UTC» (lo que espera Highcharts).
      const rows = (tag) => (g[`${tag}|VALOR`]?.DATOS || []).map(([t, v]) => [localToUtc(new Date(t).toISOString().slice(0, 16), 'Europe/Madrid'), num(v)]);
      return { points: merge(tags.q ? rows(tags.q) : [], tags.h ? rows(tags.h) : []), meta: { tags } };
    },
  },
};
