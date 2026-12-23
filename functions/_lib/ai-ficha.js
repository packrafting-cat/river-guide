/** Lectura de la respuesta de la IA que rellena la ficha (/api/propuestas/ai). Funciones puras: pruebas en scripts/ai-ficha.test.mjs. */
export const AI_KEYS = ['river', 'section', 'putIn', 'takeOut', 'country', 'region', 'area', 'difficulty', 'transport', 'duration', 'km', 'date',
  'flowMin', 'flowGoodMin', 'flowGoodMax', 'flowMax', 'description', 'highlights', 'logistics', 'lodging', 'food', 'activities', 'privateNotes'];

const str = { type: 'string' };
export const AI_SCHEMA = { type: 'json_schema', json_schema: { type: 'object', properties: Object.fromEntries(AI_KEYS.map((k) => [k, str])), required: AI_KEYS } };

export function parseAiJson(t) {
  if (!t) return null;
  if (typeof t === 'object') return t;
  const m = String(t).match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
}

/** La ficha, aunque venga dentro de otra clave o de una lista ({ ficha: {…} }, [{…}]). null si no hay nada rellenado. */
export function findFields(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 2) return null;
  if (!Array.isArray(o)) {
    const one = (v) => (Array.isArray(v) ? v.filter((x) => typeof x !== 'object').join('; ') : v);
    const f = Object.fromEntries(AI_KEYS.map((k) => [k, one(o[k])]).filter(([, v]) => ['string', 'number'].includes(typeof v)));
    if (Object.values(f).some((v) => String(v).trim())) return f;
  }
  for (const v of Object.values(o)) { const x = findFields(v, depth + 1); if (x) return x; }
  return null;
}

/**
 * Pide la ficha con un esquema fijo y, si falla o viene vacía, otra vez en modo JSON libre. run(response_format) → respuesta del modelo.
 * Devuelve los campos, o null si no ha rellenado nada; lanza el error si las dos fallan.
 */
export async function askFicha(run, log = () => {}) {
  let error = null, answered = false;
  for (const format of [AI_SCHEMA, { type: 'json_object' }]) {
    try {
      const o = parseAiJson((await run(format))?.response), f = findFields(o);
      if (f) return f;
      answered = true;
      log(`ia-ficha vacía (${format.type}): ${o ? Object.keys(o).slice(0, 8).join(',') : 'sin JSON'}`); // solo las claves, nunca el texto
    } catch (e) { error = e; log(`ia-ficha (${format.type}): ${String(e?.message || e).slice(0, 120)}`); }
  }
  if (!answered && error) throw error;
  return null;
}
