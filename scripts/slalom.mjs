// Campos de slalom (tarea 85): se rema en circuito, así que embarque y desembarque están en el mismo sitio
// y no tienen un desembarque «real». Se detectan por el nombre (slalom, eslalom, eslálom, eslalon…) y,
// para no confundirlos con tramos que solo acaban en un campo de slalom («… a Sort», «Tronovo 1 - Tronovo 2»),
// además: sin desembarque, desembarque a menos de 600 m del embarque o GPX circular.
const NAME = /\b(?:e?sl[aá]l[oó][mn]s?|slalom)\b/i;

function km(a, b) {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export function isSlalom(s) {
  if (!NAME.test(`${s.river || ''} ${s.section || ''}`)) return false;
  if (!s.end || !s.start) return true;
  if (s.track?.loop) return true;
  return km(s.start, s.end) < 0.6;
}
