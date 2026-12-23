/**
 * Hilltop XML prototype. NOT registered in SOURCES or the collector.
 * Explicit station/measurement allowlist; never infer discharge from stage.
 * Horizons publishes hydrological records in NZST (UTC+12, including summer).
 * Other providers require their own verified timestamp convention.
 */
const NZST = 12 * 60 * 60 * 1000;
const DAY = 864e5;
const BASE = 'https://envirodata.horizons.govt.nz/api/hilltop/data';
const STATIONS = Object.freeze({ pipiriki: 'Whanganui at Pipiriki' });

const unescapeXml = (s) => s.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => ({
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'",
})[entity]);
const tag = (xml, name) => {
  const match = xml.match(new RegExp('<' + name + '>([^<]*)</' + name + '>'));
  return match ? unescapeXml(match[1].trim()) : null;
};
function timestamp(s, offset) {
  if (!s || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?$/.test(s)) return NaN;
  if (/(?:Z|[+-]\d{2}:\d{2})$/.test(s)) return Date.parse(s);
  if (!Number.isFinite(offset)) return NaN;
  return Date.parse(s + 'Z') - offset;
}
const UNIT = {
  Flow: { 'l/s': 0.001, 'm3/s': 1, 'm^3/s': 1, 'm³/s': 1 },
  Stage: { mm: 0.001, cm: 0.01, m: 1 },
};

/** Parse only a single verified SimpleTimeSeries with one item, calendar dates and known units.
 * Fail closed on unexpected schemas, wrong station, unknown metadata or XML error responses.
 * Returns [UTC milliseconds, normalized SI value]. No quality guarantee.
 */
export function parseHilltopSeries(xml, site, measurement, offset) {
  if (typeof xml !== 'string' || xml.length > 10_000_000 ||
      /<!DOCTYPE|<!ENTITY/i.test(xml) || !/<Hilltop(?:\s[^>]*)?>/.test(xml) ||
      /<(?:Error|Exception|ServiceException)(?:\s|>)/i.test(xml)) throw new Error('Invalid Hilltop response');
  const matches = [...xml.matchAll(/<Measurement\s+SiteName="([^"]*)"[^>]*>([\s\S]*?)<\/Measurement>/g)];
  if (matches.length !== 1 || unescapeXml(matches[0][1]) !== site) throw new Error('Unexpected Hilltop station');
  const m = matches[0][2];
  const info = m.match(/<ItemInfo\s+ItemNumber="1"[^>]*>([\s\S]*?)<\/ItemInfo>/);
  if (!info || tag(info[1], 'ItemName') !== measurement ||
      tag(m, 'DataType') !== 'SimpleTimeSeries' ||
      !/<DataSource\b[^>]*NumItems="1"[^>]*>/.test(m)) throw new Error('Unexpected Hilltop measurement');
  const unit = tag(info[1], 'Units');
  const factor = Object.hasOwn(UNIT[measurement] || {}, unit) ? UNIT[measurement][unit] : null;
  if (factor == null) throw new Error('Unsupported Hilltop units: ' + unit);
  const data = m.match(/<Data\b[^>]*DateFormat="Calendar"[^>]*NumItems="1"[^>]*>([\s\S]*?)<\/Data>/);
  if (!data) throw new Error('Unexpected Hilltop data format');
  const points = new Map();
  for (const [, event] of data[1].matchAll(/<E>([\s\S]*?)<\/E>/g)) {
    const t = timestamp(tag(event, 'T'), offset);
    const raw = tag(event, 'I1');
    // Reject blank values, flags/sentinels, infinities and missing timestamps.
    if (!Number.isFinite(t) || raw == null || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) continue;
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= -999 || (measurement === 'Flow' && value < 0)) continue;
    points.set(t, value * factor);
  }
  return [...points].sort((a, b) => a[0] - b[0]);
}

const localNZST = (t) => new Date(t + NZST).toISOString().slice(0, 19);

/** A bounded request for the one confirmed public site. No automatic network requests. */
export function horizonsRequest(id, measurement, fromMs, toMs) {
  if (!Object.hasOwn(STATIONS, id) || !Object.hasOwn(UNIT, measurement)) throw new Error('Unsupported Horizons site/measurement');
  if (![fromMs, toMs].every(Number.isFinite) || toMs <= fromMs || toMs - fromMs > 7 * DAY) throw new Error('Invalid Hilltop window (maximum 7 days)');
  const url = new URL(BASE);
  url.search = new URLSearchParams({
    Service: 'Hilltop', Request: 'GetData', Site: STATIONS[id], Measurement: measurement,
    From: localNZST(fromMs), To: localNZST(toMs),
  });
  return url;
}

/** Prototype for a future SOURCES adapter. Inputs already retrieved with authorization.
 * Do not enable a recurring collector until Horizons authorizes republication.
 */
export function normalizeHorizons(id, flowXml, stageXml, fromMs, toMs) {
  if (!Object.hasOwn(STATIONS, id)) throw new Error('Unsupported Horizons site');
  if (![fromMs, toMs].every(Number.isFinite) || toMs < fromMs) throw new Error('Invalid interval');
  const points = new Map();
  for (const [xml, measure, key] of [[flowXml, 'Flow', 'q'], [stageXml, 'Stage', 'h']]) {
    if (xml == null) continue;
    for (const [t, value] of parseHilltopSeries(xml, STATIONS[id], measure, NZST)) {
      if (t < fromMs || t > toMs) continue;
      const p = points.get(t) || { t, q: null, h: null };
      p[key] = value;
      points.set(t, p);
    }
  }
  return { points: [...points.values()].sort((a, b) => a.t - b.t) };
}
