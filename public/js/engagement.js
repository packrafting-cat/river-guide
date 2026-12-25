// Compromiso (engagement) de Eaux-Vives, E1–E4, junto a la clase en la casilla «Dificultad».
// Lo usan la ficha del mapa (map.js) y la página del tramo (scripts/section-pages.mjs).
// Semáforo: E1 verde, E2 naranja, E3 rojo, E4 rojo oscuro. Al pasar el ratón (o al tocarlo en el móvil)
// se abre una caja con la explicación de Eaux-Vives, el enlace al recorrido y a su página de cotación.
// Textos en castellano: los traducen el diccionario (i18n/ui2.mjs) y i18n-runtime.js.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Definiciones de Eaux-Vives (escala de Pierre Peschier, CKM n.º 132), en nuestras palabras.
export const ENGAGEMENT_LEVELS = {
  E1: 'Poco comprometido: sin riesgo especial salvo circunstancias excepcionales.',
  E2: 'Comprometido: riesgo de lesión o de un mal baño.',
  E3: 'Muy comprometido: un error puede tener consecuencias graves, incluso mortales.',
  E4: 'Compromiso máximo: como E2 y E3, pero en algunos pasos no se puede portear y hay que pasarlos.',
};

/**
 * eng = { v: 'E1', src: 'Eaux-Vives' }; links = links del tramo (eauxVivesSection / eauxVives).
 * lang: 'en' y 'pl' para enlazar la explicación en inglés; si no, la francesa (Eaux-Vives no la tiene en castellano).
 */
export function engagementHtml(eng, links = {}, lang = '') {
  const v = String(eng?.v || '').toUpperCase().match(/E[1-4]/)?.[0];
  if (!v) return '';
  const run = links?.eauxVivesSection || links?.eauxVives || '';
  const scale = `https://www.eauxvives.org/${lang === 'en' || lang === 'pl' ? 'en' : 'fr'}/rivieres/cotation`;
  return ` <span class="eng eng-${v[1]}" tabindex="0">(<b>${v}</b>)<span class="eng-pop" role="tooltip">`
    + `<strong>Compromiso ${v}</strong>`
    + `<span>${esc(ENGAGEMENT_LEVELS[v])}</span>`
    + `<span class="eng-note">El compromiso (engagement) mide la exposición al riesgo, aparte de la dificultad técnica: lo fácil que es salir del río, pedir ayuda o ser rescatado. Escala de Eaux-Vives, de E1 a E4.</span>`
    + `<span class="eng-scale">${Object.keys(ENGAGEMENT_LEVELS).map((k) => `<i class="eng-${k[1]}${k === v ? ' on' : ''}">${k}</i>`).join('')}</span>`
    + `<span class="eng-links">${run ? `<a href="${esc(run)}" target="_blank" rel="noopener">Ver el recorrido en Eaux-Vives ↗</a>` : ''}`
    + `<a href="${scale}" target="_blank" rel="noopener">Qué es el compromiso (Eaux-Vives) ↗</a></span>`
    + `</span></span>`;
}
