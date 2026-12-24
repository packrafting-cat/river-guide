// Caudal en directo del SAIH Ebro, leído desde el navegador de quien abre la ficha.
// Su servidor no contesta a GitHub ni a Cloudflare, pero permite que otras webs lean sus datos desde el navegador
// (Access-Control-Allow-Origin: *). Una sola consulta por ficha y estación, guardada 5 minutos; nunca en bucle.
// Si falla o cambia el formato, devuelve null y la ficha se queda con el histórico y el enlace.
const URL_FICHA = 'https://www.saihebro.com/api/ficha/procesarTablaValoresActuales?estacion=';
const TTL = 5 * 60e3;
const seen = new Map(); // estación → { at, data }

/** «dd/mm/aaaa hh:mm» en hora de España → milisegundos UTC. */
export function madrid(s) {
  const m = String(s).match(/(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/);
  if (!m) return null;
  const guess = Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  return guess - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - guess);
}
/** «1.053,5» → 1053.5 (coma decimal, punto de miles). */
const num = (s) => (/^-?[\d.]+(,\d+)?$/.test(s) ? Number(s.replaceAll('.', '').replace(',', '.')) : null);
const DIR = { arriba: 'up', abajo: 'down', derecha: 'flat' };

/** Tabla de valores actuales (HTML) → { last, trend } con la forma de /api/flow, o null si no hay caudal ni nivel de río. */
export function parseNow(html, now = Date.now()) {
  const got = {};
  for (const row of String(html || '').split(/<tr[\s>]/i).slice(1)) {
    const tag = row.match(/grafica-senal-[A-Z]\d{3}[A-Z0-9]*?(QRIO|NRIO)(\d)/);
    if (!tag) continue;
    const on = tag[1] === 'QRIO' ? 'q' : 'h';
    const val = row.match(/aria-label=["']Valor (-?[\d.,]+) (m³\/s|m)["']/);
    const t = madrid(row.match(/aria-label=["']Fecha ([^"']+)["']/)?.[1]);
    const v = val && num(val[1]);
    // Unidad cambiada, valor raro u hora futura: no se enseña.
    if (v == null || t == null || t > now + 30 * 60e3 || val[2] !== (on === 'q' ? 'm³/s' : 'm') || (on === 'q' && v < 0)) continue;
    if (got[on] && got[on].n <= +tag[2]) continue; // la señal de número más bajo es la del río
    got[on] = { v, t, n: +tag[2], dir: DIR[row.match(/Tendencia (\w+)/)?.[1]] };
  }
  const { q, h } = got;
  if (!q && !h) return null;
  return {
    last: { t: Math.max(q?.t || 0, h?.t || 0), q: q?.v ?? null, tq: q?.t ?? null, h: h?.v ?? null, th: h?.t ?? null },
    trend: { q: q?.dir ? { dir: q.dir, on: 'q' } : null, h: h?.dir ? { dir: h.dir, on: 'h' } : null },
    source: { name: 'SAIH Ebro' },
  };
}

/** Lectura actual de una estación («A059»), o null. */
export function ebroNow(id) {
  if (!/^[A-Z]\d{3}$/.test(id)) return Promise.resolve(null);
  const hit = seen.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = fetch(URL_FICHA + id, { credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin', signal: AbortSignal.timeout(8000) })
    .then((r) => (r.ok ? r.json() : null)).then((j) => parseNow(j?.VALORES_ACTUALES)).catch(() => null);
  seen.set(id, { at: Date.now(), data });
  return data;
}
