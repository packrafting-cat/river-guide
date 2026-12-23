/** Reto en marcha. Lo usan la página, «Mi guía» y el servidor (la insignia). El último día cuenta entero. */
export const CHALLENGE = { id: 'niveles', from: '2026-12-23', to: '2027-03-31' };
export const during = (iso, c = CHALLENGE) => iso.slice(0, 10) >= c.from && iso.slice(0, 10) <= c.to;
