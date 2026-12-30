/**
 * Peticiones de los procesos de GitHub a la API de la guía, con la causa clara cuando no responde.
 * Con el cupo diario de Cloudflare agotado, la API no da un error propio: un GET contesta 200 con la portada, un POST 405, y
 * si lo agotado es la base de datos, 500 (29 y 30/12/2026).
 */
const pausa = (ms) => new Promise((f) => setTimeout(f, ms));

/** Por qué no vale una respuesta, o '' si vale (JSON y 2xx). */
export function causa(status, tipo = '', cuerpo = '') {
  if (/exceeded D1|daily row (read|write) limit/i.test(cuerpo)) return `límite diario de la base de datos de Cloudflare agotado (HTTP ${status})`;
  const json = /json/.test(tipo);
  if (!json && (status === 405 || (status >= 200 && status < 300))) return `la API no está en marcha: contesta la web en su lugar, como cuando se agota el límite diario de peticiones de Cloudflare (HTTP ${status})`;
  if (status < 200 || status > 299) return `HTTP ${status}`;
  return '';
}

/** Pide y devuelve el JSON. Reintenta lo que puede ser pasajero (red, 429 y 5xx) y, si no, da error con la causa. */
export async function pedir(url, { intentos = 3, espera = 5000, ms = 60000, fetch: f = fetch, ...opts } = {}) {
  for (let n = 1; ; n++) {
    let error, pasajero = true;
    try {
      const r = await f(url, { headers: { 'user-agent': 'river-guide-actions' }, ...opts, signal: AbortSignal.timeout(ms) });
      const cuerpo = await r.text();
      error = causa(r.status, r.headers.get('content-type') || '', cuerpo);
      if (!error) return JSON.parse(cuerpo);
      pasajero = (r.status === 429 || r.status >= 500) && !/límite diario/.test(error);
    } catch (e) { error = e.name === 'TimeoutError' ? `sin respuesta en ${ms / 1000} s` : e.message; }
    if (!pasajero || n >= intentos) throw new Error(error);
    await pausa(espera * n);
  }
}

/** El error, también en el resumen de la ejecución (y así se lee sin abrir el registro). */
export const avisar = (titulo, texto) => console.log(process.env.GITHUB_ACTIONS ? `::error title=${titulo}::${texto}` : `${titulo}: ${texto}`);
