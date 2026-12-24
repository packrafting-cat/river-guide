// Reglas de /admin/socios/ para quien ya tiene cuenta, sin DOM (pruebas: scripts/auth.test.mjs).

/** Grupo del filtro: quien tiene cuenta y recibió la invitación la ha aceptado; si no se le envió, ya tenía cuenta. */
export const groupOf = (p) => (p.state !== 'accepted' ? p.state : p.sent ? 'joined' : 'had');

/** Con cuenta y sin ficha enlazada. No cuenta si el equipo ya ha dicho que no tiene. */
export const unlinked = (p) => !!p.account && (!p.ficha || !!p.ficha.gone);

const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/**
 * Cuentas de @packrafting.cat pegadas, una por línea: «Nombre y apellidos, cuenta». El nombre, como sale en la lista (sin contar tildes ni mayúsculas).
 * → { list: [{ id, name, google, was }], same, bad: ['línea: motivo'] }. same: las que ya estaban igual.
 */
export function readAccounts(text, people) {
  const list = [], bad = []; let same = 0;
  for (const line of String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const m = line.match(/^(.+?)\s*[\t,;]\s*([a-z0-9._-]+)(?:@packrafting\.cat)?$/i);
    if (!m) { bad.push(`${line}: falta la coma o la cuenta no es de @packrafting.cat`); continue; }
    const hits = people.filter((p) => plain(p.name) === plain(m[1])), google = `${m[2].toLowerCase()}@packrafting.cat`;
    if (hits.length !== 1) { bad.push(`${m[1]}: ${hits.length ? 'hay más de una persona con ese nombre' : 'no está en la lista'}`); continue; }
    if (list.some((x) => x.id === hits[0].id || x.google === google)) { bad.push(`${line}: repetida`); continue; }
    if (hits[0].google === google) { same++; continue; }
    list.push({ id: hits[0].id, name: hits[0].name, google, was: hits[0].google || '' });
  }
  return { list, same, bad };
}
