// Botón o gesto «atrás»: cierra lo que esté abierto encima de la página (ficha del mapa, menú, fotos) en vez de salir de ella.
// Cada capa abierta añade una entrada al historial, con su altura en history.state.rgCapa. Sin DOM: también se carga en Node.
const capas = []; // [{ id, cerrar }], la última es la de encima
const alto = () => Number(history.state?.rgCapa) || 0;
let volviendo = false; // se ha pedido volver y aún no ha llegado popstate

const pon = (n, nueva) => history[nueva ? 'pushState' : 'replaceState']({ ...history.state, rgCapa: n }, '');
/** Iguala el historial a las capas abiertas. */
function ajusta() {
  if (volviendo) return;
  while (alto() < capas.length) pon(alto() + 1, true);
  if (alto() > capas.length) { volviendo = true; history.go(capas.length - alto()); }
}

/** Anota una capa que se acaba de abrir. «cerrar» la quita de la vista cuando se vuelve atrás. */
export function abreCapa(id, cerrar) {
  if (capas.some((c) => c.id === id)) return;
  capas.push({ id, cerrar });
  // Si otra capa se cierra a la vez (filtros por ficha), se aprovecha su entrada.
  if (!volviendo && alto() < capas.length) pon(capas.length, true);
}

/** La capa se ha cerrado con su botón. Devuelve true si se va a volver atrás en el historial (llegará «rg:atras»). */
export function cierraCapa(id) {
  const i = capas.findIndex((c) => c.id === id);
  if (i < 0) return false;
  capas.splice(i, 1);
  setTimeout(ajusta);
  return true;
}

/** Se cierra porque se va a otra página: devuelve true si esa página debe ocupar la entrada de la capa (location.replace). */
export function sueltaCapa(id) {
  const i = capas.findIndex((c) => c.id === id);
  if (i < 0) return false;
  capas.splice(i, 1);
  return !volviendo && alto() > capas.length;
}

if (typeof window !== 'undefined') {
  // Página recargada con una capa abierta: la entrada queda como una normal. En el mapa, ?t= vuelve a abrir la ficha.
  if (alto() && !new URLSearchParams(location.search).has('t')) pon(0, false);
  window.addEventListener('popstate', () => {
    volviendo = false;
    const n = alto();
    while (capas.length > n) capas.pop().cerrar();
    if (capas.length < n) document.dispatchEvent(new CustomEvent('rg:adelante'));
    else ajusta();
    document.dispatchEvent(new CustomEvent('rg:atras'));
  });
}
