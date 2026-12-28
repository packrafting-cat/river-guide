// Insignias: nombre, dibujo y qué hay que hacer para ganarlas. Los niveles son palas (1 a 3).
export const BADGE = {
  vigia: ['👁️', 'Vigía', 'Avisos de peligro confirmados'],
  aforador: ['💧', 'Aforador', 'Rangos de caudal con su fuente'],
  cartografo: ['🗺️', 'Cartógrafo', 'GPX, accesos y tramos nuevos'],
  editor: ['✏️', 'Editor', 'Correcciones de fichas'],
  cronista: ['📓', 'Cronista', 'Descensos con casi todos sus datos'],
  fotografo: ['📷', 'Fotógrafo', 'Fotos elegidas'],
  explorador: ['🧭', 'Explorador', 'Ríos distintos'],
  mamapato: ['🦆', 'Mamá Pato', 'Personas distintas a las que has acompañado'],
  patito: ['🐥', 'Patito', 'Tu primera salida acompañado'],
  niveles: ['🌊', 'Pon nivel a tu río', 'Un rango de caudal durante el reto'],
  jurado: ['⚖️', 'Jurado', 'Elegir algo en todas las categorías de «Elige tus ríos»'],
  rastreador: ['🔎', 'Rastreador', 'Ríos distintos que has consultado'],
  lector: ['📖', 'Lector', 'Tramos distintos que has consultado'],
  habitual: ['📅', 'Habitual', 'Días distintos que has entrado en la guía'],
  pionero: ['🚩', 'Pionero', 'De las primeras personas en mejorar la guía'],
  honor: ['🎖️', 'Socio de honor', 'Lo concede la asociación'],
  confianza: ['🛡️', 'De confianza', 'Lo que aporta se publica sin esperar revisión. La concede la asociación'],
};
const PALA = '<svg viewBox="0 0 8 24" width="7" height="20" aria-hidden="true"><path d="M1 1.5 7 .5v8L5 11.5V23H3V11.5L1 9z" fill="currentColor"/></svg>';
/** Insignias sin niveles. */
export const SINGLE = new Set(['patito', 'niveles', 'jurado', 'pionero', 'honor', 'confianza']);
/** Palas ganadas, llenas; las que faltan, apagadas (solo con all). */
export const palas = (level, all = false) => `<span class="bd-palas">${PALA.repeat(level)}${all && level < 3 ? `<span class="is-off">${PALA.repeat(3 - level)}</span>` : ''}<span class="sr-only">${level === 1 ? '1 pala' : `${level} palas`}</span></span>`;
/** Insignia pequeña, para junto a un nombre. */
export const chip = ({ id, level }) => (BADGE[id] ? `<span class="bd-chip"><span aria-hidden="true">${BADGE[id][0]}</span> <span>${BADGE[id][1]}</span>${SINGLE.has(id) ? '' : ` ${palas(level)}`}</span>` : '');
