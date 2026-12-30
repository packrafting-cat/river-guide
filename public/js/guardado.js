// Favoritos, «Quiero ir» y ajustes en la cuenta. Todo sigue leyéndose del navegador, como sin cuenta: aquí solo se
// compara con lo último que se supo de ella («rg-guardado»), se envía lo que ha cambiado y se aplica lo que llega.
// Los tramos seguidos los lleva el servidor, porque dependen de los avisos de cada dispositivo (functions/_lib/guardado.js).
import { DEFAULTS, getSettings, setSettings } from './settings.js?v=3';
import { deviceEndpoint, invalidatePushState } from './push.js?v=3';
import { KEYS, MAP_KEYS, changes, empty, idsOf, isEmpty, merge } from './guardado-modelo.js';

const SNAP = 'rg-guardado', AT = 'rg-guardado-t', EVERY = 5 * 60e3;
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch { /* sin almacenamiento */ } };
const raw = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const hasAccount = () => !!raw('rg-con-cuenta');

/** Lo que hay en este navegador. De los ajustes, solo lo que no es lo de entrada: así un cambio futuro de lo de entrada llega. */
function here(snap) {
  const s = getSettings(), set = {};
  for (const k of KEYS) if (k !== 'capa' && (!same(s[k], DEFAULTS[k]) || snap?.set[k])) set[k] = s[k];
  const capa = raw('rg-capa');
  if (capa !== null) set.capa = capa;
  return { favs: get('rg-favs', []), go: get('rg-go', []), set };
}
let applying = false;
/** Pone en este navegador lo que dice la cuenta. → claves de ajustes que han cambiado */
function apply(doc) {
  const moved = [], now = getSettings(), patch = {};
  applying = true;
  try {
    for (const [k, key, event] of [['favs', 'rg-favs', 'rg:favs'], ['go', 'rg-go', 'rg:go']]) {
      const ids = idsOf(doc[k]);
      if (!same([...get(key, [])].sort(), [...ids].sort())) { put(key, ids); document.dispatchEvent(new CustomEvent(event)); }
    }
    for (const [k, [v]] of Object.entries(doc.set)) {
      if (k === 'capa') { if (raw('rg-capa') !== v) { put('rg-capa', v); moved.push(k); } } else if (v !== null && !same(now[k], v)) { patch[k] = v; moved.push(k); }
    }
    if (Object.keys(patch).length) setSettings(patch);
  } finally { applying = false; }
  return moved;
}

async function send(owner, doc, endpoint) {
  const r = await fetch('/api/guardado', { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ owner, doc, endpoint }) });
  if (!r.ok) throw Object.assign(new Error('guardado'), { status: r.status });
  return r.json();
}
async function run() {
  const snap = get(SNAP, null);
  const endpoint = await deviceEndpoint();
  const mine = changes(here(snap?.doc), snap?.doc, Date.now());
  const sent = merge(snap?.doc || empty(), mine); // cómo estaba este navegador al preguntar
  let r = await send(snap?.owner || '', mine, endpoint);
  if (r.other) {
    // Este navegador lo usaba otra cuenta: sus listas no pasan a la nueva. Solo cuenta lo añadido después.
    const added = empty();
    for (const k of ['favs', 'go']) for (const [id, t] of Object.entries(mine[k])) if (t > 0) added[k][id] = t;
    r = await send(r.owner, added, endpoint);
  }
  // Lo que se haya tocado mientras se esperaba la respuesta manda y sale en la siguiente vuelta.
  const late = changes(here(sent), sent, Date.now());
  const moved = apply(merge(r.doc, late));
  put(SNAP, { owner: r.owner, doc: r.doc }); put(AT, String(Date.now()));
  if (r.follows) invalidatePushState();
  if (!isEmpty(late)) soon();
  return { doc: r.doc, moved };
}
let running = null;
/** Guarda y recoge ahora. → { doc, moved } o null si no hay cuenta o no se ha podido; se volverá a intentar. */
export function sync() {
  if (!hasAccount()) return Promise.resolve(null);
  running ||= run().catch(() => null).finally(() => { running = null; });
  return running;
}
let timer;
/** Tras un cambio, espera un poco por si vienen más. */
export function soon() { if (applying || !hasAccount()) return; clearTimeout(timer); timer = setTimeout(() => { timer = null; (running || Promise.resolve()).then(sync); }, 1500); }

/** Tras entrar: el mapa abierto detrás enseña ya las capas y el fondo de la cuenta. */
export function showOnMap(moved) {
  if (!moved.some((k) => MAP_KEYS.includes(k))) return;
  const s = getSettings(), on = (raw('rg-capa') || s.layers.join(',')).split(',');
  document.dispatchEvent(new CustomEvent('rg:mapa', { detail: { base: s.base, cluster: !!s.cluster, slalom: !!s.slalom } }));
  if (moved.includes('rango')) document.dispatchEvent(new CustomEvent('rg:rango'));
  // Primero se ponen y luego se quitan, para no dejar el mapa vacío entre medias.
  for (const yes of [true, false]) for (const layer of ['puntos', 'trazados', 'caudales']) if (on.includes(layer) === yes) document.dispatchEvent(new CustomEvent('rg:mapa', { detail: { layer, on: yes } }));
}

let started = false;
/** La llama la cabecera cuando hay cuenta. */
export function start() {
  if (started) return; started = true;
  for (const e of ['rg:favs', 'rg:go', 'rg:settings', 'rg:capas']) document.addEventListener(e, soon);
  // Al irse con algo recién cambiado, no se espera. Lo que no llegue se detecta y se envía en la próxima visita.
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timer) { clearTimeout(timer); timer = null; sync(); } });
  const snap = get(SNAP, null);
  if (!snap || Date.now() - Number(raw(AT)) > EVERY || !isEmpty(changes(here(snap.doc), snap.doc, Date.now()))) sync();
}
