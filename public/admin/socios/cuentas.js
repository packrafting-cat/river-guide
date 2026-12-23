// Reglas de /admin/socios/ para quien ya tiene cuenta, sin DOM (pruebas: scripts/auth.test.mjs).
const plain = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Grupo del filtro: quien tiene cuenta y recibió la invitación la ha aceptado; si no se le envió, ya tenía cuenta. */
export const groupOf = (p) => (p.state !== 'accepted' ? p.state : p.sent ? 'joined' : 'had');

/**
 * Ficha pública de compañero de una persona. La cuenta no guarda cuál es, así que se busca por el nombre completo, sin tildes:
 * primero el de la hoja y después el de la cuenta. Un nombre suelto («Eva») o repetido no basta. → ficha o null
 */
export function companionOf(sheet, account, roster) {
  for (const name of [sheet, account].map(plain)) {
    if (!name.includes(' ')) continue;
    const hits = roster.filter((c) => plain(c.name) === name);
    if (hits.length === 1) return hits[0];
  }
  return null;
}
