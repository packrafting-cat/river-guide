/**
 * Letra pequeña del caudal: qué medidor se lee y qué rango da el color. Un asterisco lleva hasta ella: en las fichas y en la página de un
 * río está al final; en el mapa se abre dentro de la leyenda. Si cambia el orden de los rangos (scripts/flow-ranges.mjs) o el medidor que
 * manda (functions/api/flow, levels), hay que cambiar este texto y sus traducciones (i18n/ui3.mjs).
 */
const TEXT = [
  'Leemos el medidor del tramo. Si no da un dato reciente y el tramo está en RiverMap, usamos el medidor de RiverMap.',
  'El color sale de comparar esa lectura con un solo rango. Si hay varios, manda el primero de esta lista que sirva para esa lectura: el de Packrafting.cat o el de un libro, si tiene mínimo, ideal y máximo; RiverMap; whitewater.guide; RiverApp; y, al final, el de Packrafting.cat o el libro, si está incompleto.',
  '«Rango según», en la ficha, deja ver los demás. Solo cambia la ficha: el mapa y los avisos siguen usando el primero.',
  'whitewater.guide y RiverApp dan un valor óptimo, no una zona ideal: la calculamos a medio camino entre ese valor y su mínimo y su máximo.',
  'Es orientativo: comprueba el río antes de entrar.',
];
export const noteText = `<b>* Cómo mostramos el caudal</b>${TEXT.map((t) => `<span>${t}</span>`).join(' ')}`;
const LABEL = 'Cómo mostramos el caudal';
export const starHtml = `<a class="fn-star" href="#nota-caudal" aria-label="${LABEL}" title="${LABEL}">*</a>`;
export const starButton = `<button type="button" class="fn-star" aria-expanded="false" aria-controls="nota-caudal-mapa" aria-label="${LABEL}" title="${LABEL}">*</button>`;

const go = (to) => { to.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); to.focus({ preventScroll: true }); };
/** Pone la nota al final de la ficha (o de la página) donde está `el` y conecta sus asteriscos. Una sola nota aunque haya varios bloques. */
export function linkNote(el) {
  const host = el.closest?.('.detail-pad, main');
  if (!host) return;
  let note = host.querySelector('#nota-caudal');
  if (!note) {
    note = Object.assign(document.createElement('p'), { id: 'nota-caudal', className: 'fn-note', tabIndex: -1, innerHTML: `${noteText} <a href="#" class="fn-back">Volver al caudal ↑</a>` });
    const last = [...host.querySelectorAll('.disclaimer')].at(-1);
    if (last) last.after(note); else (host.querySelector(':scope > .page, :scope > .wrap') || host).append(note);
    note.querySelector('.fn-back').addEventListener('click', (e) => { e.preventDefault(); go(note.from?.isConnected ? note.from : host.querySelector('.fn-star') || host); });
  }
  el.querySelectorAll('a.fn-star').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); note.from = a; go(note); }));
}
