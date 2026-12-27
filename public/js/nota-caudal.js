/**
 * Asterisco del caudal: una línea de letra pequeña que lleva a /caudales/, donde está la explicación completa (scripts/caudales-page.mjs).
 * En las fichas y en la página de un río está al final; en el mapa se abre dentro de la leyenda.
 */
export const noteText = '<span>* Orientativo: compara el medidor con un solo rango.</span> <a href="/caudales/">Más información</a>';
const LABEL = 'Cómo mostramos el caudal';
export const starHtml = `<a class="fn-star" href="/caudales/" aria-label="${LABEL}" title="${LABEL}">*</a>`;
export const starButton = `<button type="button" class="fn-star" aria-expanded="false" aria-controls="nota-caudal-mapa" aria-label="${LABEL}" title="${LABEL}">*</button>`;

/** Qué significa el trazo discontinuo del mapa, según las capas que se ven (leyenda; Sergi, 27/12). Cambia de una capa a otra. */
export const DASH_LABEL = 'Qué significa la línea discontinua';
export const dashText = ({ flow, tracks }) => [
  flow && '<span>* Línea discontinua: no podemos decir si ese tramo va bajo, ideal o alto, porque no hay una lectura reciente de un medidor que mida ese mismo tramo.</span> <span>Gris azulado: el medidor más útil está en otro punto del río, donde puede pasar más o menos agua; sirve de orientación.</span> <span>Negra: no hay medidor con datos, o su última lectura tiene más de 6 horas.</span>',
  tracks && `<span>${flow ? 'En los trazados, sigue el cauce del mapa: aún no tenemos el track GPS.' : '* Línea discontinua: sigue el cauce del mapa, aún no tenemos el track GPS.'}</span>`,
].filter(Boolean).join(' ');
export const dashItem = `<button type="button" class="legend-dash" aria-expanded="false" aria-controls="nota-discontinua" aria-label="${DASH_LABEL}" title="${DASH_LABEL}"><i></i><span>Línea discontinua</span><b aria-hidden="true">*</b></button>`;

/** Pone la nota al final de la ficha (o de la página) donde está `el` y conecta sus asteriscos. Una sola nota aunque haya varios bloques. */
export function linkNote(el) {
  const host = el.closest?.('.detail-pad, main');
  if (!host) return;
  let note = host.querySelector('#nota-caudal');
  if (!note) {
    note = Object.assign(document.createElement('p'), { id: 'nota-caudal', className: 'fn-note', tabIndex: -1, innerHTML: noteText });
    const last = [...host.querySelectorAll('.disclaimer')].at(-1);
    if (last) last.after(note); else (host.querySelector(':scope > .page, :scope > .wrap') || host).append(note);
  }
  el.querySelectorAll('a.fn-star').forEach((a) => a.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    note.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    note.focus({ preventScroll: true });
  }));
}
