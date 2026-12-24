// Reglas de /admin/socios/ para quien ya tiene cuenta, sin DOM (pruebas: scripts/auth.test.mjs).

/** Grupo del filtro: quien tiene cuenta y recibió la invitación la ha aceptado; si no se le envió, ya tenía cuenta. */
export const groupOf = (p) => (p.state !== 'accepted' ? p.state : p.sent ? 'joined' : 'had');

/** Con cuenta y sin ficha enlazada. No cuenta si el equipo ya ha dicho que no tiene. */
export const unlinked = (p) => !!p.account && (!p.ficha || !!p.ficha.gone);
