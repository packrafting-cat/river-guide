/** RiverMap: de la decisión del panel a la fila de la pestaña «RiverMap» de la hoja. Funciones puras. */
export const ACTIONS = ['add', 'variant', 'same', 'later', 'discard', 'none'];
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const LICENSE = 'ODbL 1.0 — RiverMap / Riverzone / Jonathan Riddell';
const str = (v, n = 200) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? '' : Number(v));
const pt = (p) => (Array.isArray(p) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 && p.slice(0, 2).every((x) => Number.isFinite(x)) ? [p[0], p[1]] : ['', '']);

/** Limpia lo que manda el navegador; null si falta algo imprescindible. */
export function cleanItem(b) {
  const uuid = str(b?.uuid, 40).toLowerCase();
  if (!UUID.test(uuid) || !ACTIONS.includes(b.action)) return null;
  const target = str(b.target, 140);
  if (target && !/^[a-z0-9-]+$/.test(target)) return null;
  if (b.action === 'same' && !target) return null;
  let data = null;
  if (['add', 'variant', 'same'].includes(b.action)) {
    const c = b.data || {};
    if (!Number.isInteger(c.id) || !str(c.r)) return null;
    if (b.action !== 'same' && pt(c.p)[0] === '') return null;
    const f = c.flow || {};
    data = { id: c.id, r: str(c.r), s: str(c.s, 300), c: str(c.c, 60), type: str(c.type, 20), g: str(c.g, 20), spots: str(c.spots, 100), p: pt(c.p), e: pt(c.e), km: num(c.km),
      flow: { units: str(f.units, 12), lw: num(f.lw), mwMin: num(f.mwMin), mw: num(f.mw), mwMax: num(f.mwMax), hw: num(f.hw) },
      station: UUID.test(str(c.station, 40).toLowerCase()) ? str(c.station, 40).toLowerCase() : '', indirect: !!c.indirect, prohibited: !!c.prohibited, date: /^\d{4}-\d\d-\d\d$/.test(c.date || '') ? c.date : '' };
  }
  return { uuid, action: b.action, target, hash: str(b.hash, 20), light: str(b.light, 10), data };
}

export function describe(d) {
  const out = [];
  if (d.prohibited) out.push(`⚠️ Posible prohibición: RiverMap señala este tramo como prohibido o ilegal («${d.s}»). Comprueba la normativa vigente antes de ir: puede no estar permitido navegarlo.`);
  out.push('Tramo importado de RiverMap: Packrafting.cat aún no lo ha bajado ni comprobado.');
  if (d.indirect) out.push('El medidor de referencia es indirecto: está lejos del tramo o en otro río.');
  return out.join(' ');
}

/** Orden para la hoja: { op, uuid, updated, target, row }. op: guardar | quitar | enlazar. */
export function order(x) {
  const d = x.data ? JSON.parse(x.data) : null;
  const base = { uuid: x.uuid, updated: x.updated };
  if (['add', 'variant'].includes(x.action) && d) {
    return { ...base, op: 'guardar', row: {
      UUID: x.uuid, ID: d.id, 'Río': d.r, Tramo: d.s, 'País': d.c, Tipo: d.type, Dificultad: d.g, 'Grados puntuales': d.spots,
      Latitud: d.p[0], Longitud: d.p[1], LatitudFin: d.e[0], LongitudFin: d.e[1], Km: d.km,
      Unidades: d.flow.units, 'Mín': d.flow.lw, 'Bueno mín': d.flow.mwMin, Medio: d.flow.mw, 'Bueno máx': d.flow.mwMax, 'Máx': d.flow.hw,
      'Estación UUID': d.station, 'Medidor indirecto': d.indirect ? 's' : 'n', Prohibido: d.prohibited ? 's' : 'n', 'Variante de': x.action === 'variant' ? x.target : '',
      'Descripción': describe(d), Enlace: `https://rivermap.org/map/?inf=${d.id}`, 'Fecha del extracto': d.date, Licencia: LICENSE, 'Semáforo': x.light, Publicar: 's' } };
  }
  if (x.in_sheet) return { ...base, op: 'quitar' };
  if (x.action === 'same' && d) {
    return { ...base, op: 'enlazar', target: x.target, row: {
      'Rivermap ID': d.id, 'Rivermap UUID': x.uuid, riverMapUrl: `https://rivermap.org/map/?inf=${d.id}`, 'Rivermap Level': d.g, 'Rivermap Spot Grades': d.spots,
      'Rivermap Type': d.type, 'Rivermap Section': d.s, 'Rivermap Source Date': d.date, 'Rivermap Match': 'Validado en /admin/rivermap/', 'Rivermap License': LICENSE },
    range: { units: d.flow.units, min: d.flow.lw, good: d.flow.mw, gmin: d.flow.mwMin, gmax: d.flow.mwMax, max: d.flow.hw, station: d.station, indirect: d.indirect } };
  }
  return null;
}
