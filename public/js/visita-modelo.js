// Visita virtual: los pasos y las cuentas de dónde va cada cosa. Sin DOM, para poder probarlo.

/**
 * page: apartado al que se entra · show: lo que queda a la vista (varios selectores = lo que ocupan juntos) · open: lo que se
 * abre mientras dura el paso (filtros, capas, meteo, ficha, menu, web, cuenta) · top: hasta dónde se baja la página · name: su enlace en el menú
 * clear: oscurece menos el resto, porque lo que se explica se ve en todo el mapa
 * out: botón que abre otra web en otra pestaña · party: el final, con la escena animada y cómo apoyar la guía; no señala nada.
 */
export const STEPS = [
  { page: '/', show: ['#map'], title: 'El mapa', text: 'Cada línea o punto es un tramo de río. Acércate y toca uno para abrir su ficha.' },
  { page: '/', show: ['#legend'], title: 'La leyenda', text: 'Explica los colores. En la capa de caudal, cómo está el río ahora: verde es su nivel ideal y rojo, pasado. En las demás, la dificultad.' },
  { page: '/', show: ['.searchbox'], title: 'El buscador', text: 'Escribe un río, un tramo o una región y elige un resultado para ir directo.' },
  { page: '/', show: ['#filters'], open: 'filtros', title: 'Los filtros', text: 'Acota por país, región, cuenca, dificultad o tipo. Con «Caudal ahora» ves solo los ríos que están como los buscas.' },
  { page: '/', show: ['.leaflet-control-layers'], open: 'capas', title: 'Las capas', text: 'Cambia el mapa de fondo y elige qué se dibuja encima: el caudal actual, los trazados, los puntos de inicio…' },
  { page: '/', show: ['.rain-btn', '#rain-bar'], open: 'meteo', clear: 1, title: 'La meteo', text: 'Con el botón de la nube pintas en el mapa la lluvia y el viento. Lluvia: la que ya ha caído, medida por radar, y la prevista. Viento: medio o rachas, con flechas que dicen hacia dónde sopla. Mueve la barra para cambiar de día u hora.' },
  { page: '/', show: ['#detail'], open: 'ficha', title: 'La ficha de un tramo', text: 'Lo que necesitas antes de bajar: caudal, dificultad, peligros y cómo llegar. También puedes guardar el río, seguirlo o avisar de un peligro.' },
  { page: '/', show: ['#mainnav'], open: 'menu', title: 'El menú', text: 'Desde aquí llegas a los demás apartados. Vamos a entrar en cada uno.' },
  { page: '/guia/', name: 1, top: '#regiones', title: 'Guía y regiones', text: 'La portada de la guía. Explora los ríos por países y regiones, mira los mejor valorados y encuentra recursos para preparar el descenso.' },
  { page: '/rios/', name: 1, title: 'Ríos A–Z', text: 'Todos los ríos por orden alfabético. Despliega uno para ver sus tramos, o filtra por río, país o tramo.' },
  { page: '/tramos/', name: 1, title: 'Tramos', text: 'Todos los tramos en una lista. Fíltralos, ordénalos y agrúpalos como quieras.' },
  { page: '/calendario/', name: 1, title: 'Calendario y eventos', text: 'Los próximos encuentros, festivales y cursos, y los descensos que ya hemos hecho. Puedes añadirlo a tu propio calendario.' },
  { page: '/expediciones/', name: 1, title: 'Expediciones', text: 'Los viajes de packraft y kayak: los próximos, los que ya hemos hecho y la lista de deseos.' },
  { page: '/libros/', name: 1, title: 'Libros', text: 'Las guías en papel que usamos y en qué tramos aparece cada una.' },
  { page: '/participa/', name: 1, title: 'Participa', text: 'Valora un tramo, apunta un descenso o avisa de un peligro. Con tu cuenta, lo que se aprueba suma gotas.' },
  { page: '/proponer/', name: 1, title: 'Aporta', text: '¿Conoces un tramo que falta? Añádelo, con o sin GPX, o apunta un descenso a uno que ya está. Lo revisamos y lo publicamos.' },
  { page: '/proponer/', show: ['.acct-me, .acct-in', '.acct-menu'], open: 'cuenta', title: 'Tu cuenta', text: 'Este menú reúne lo tuyo y lo que no está en el menú principal: «Mi guía», con tus favoritos y los tramos que sigues, los ajustes, estadísticas, compañeros, podios, gotas y regalos, material y compras conjuntas. Aquí activas también las notificaciones y repites esta visita.' },
  { page: '/proponer/', show: ['.mainnav a[href="https://blog.packrafting.cat"]'], open: 'menu', title: 'El blog', text: 'Te invitamos a visitar nuestro blog. Aquí encuentras textos escritos con mucho amor sobre ríos, material, formación y mucho más.', out: ['Visitar el blog', 'https://blog.packrafting.cat'] },
  { page: '/proponer/', show: ['.brand-pc', '.mainnav .nav-pc'], open: 'web', title: 'Packrafting.cat', text: 'Te invitamos a visitar la web de nuestra asociación: packrafting.cat.', out: ['Visitar packrafting.cat', 'https://packrafting.cat'] },
  { page: '/proponer/', show: [], party: 1, title: '¡Has hecho toda la visita!', text: 'Enhorabuena: ya conoces toda la guía. Como te puedes imaginar, es mucho trabajo. ¿Nos ayudas a mantenerla? Si aún no eres socio, puedes hacerte socio o invitarnos a un café.' },
];
export const EXAMPLE = 'ter-packraft-al-riu-ter-del-pasteral-a-bonmati';

const plain = (path) => path.replace(/^\/(en|ca|fr|it|pl)(?=\/)/, '').replace(/index\.html$/, '');
/** Paso que toca al cargar una página: el guardado o, si se ha llegado con «atrás», el último de esa página. null si no es de la visita. */
export function stepFor(saved, path, steps = STEPS) {
  if (!/^\d{1,2}$/.test(saved ?? '')) return null;
  const n = Number(saved), here = plain(path);
  if (steps[n]?.page === here) return n;
  const last = steps.findLastIndex((s) => s.page === here);
  return last < 0 ? null : last;
}

const GAP = 12;
/**
 * Dónde va la ficha y qué queda a la vista. r: { x, y, w, h } de lo señalado, o null · card: { w, h } · view: { w, h }.
 * Va al lado que tenga sitio, sin tapar lo señalado; si no cabe en ninguno, abajo, y lo señalado se recorta por encima de ella.
 */
export function place(r, card, view) {
  const midX = Math.max(GAP, (view.w - card.w) / 2), clampX = (x) => Math.min(Math.max(GAP, x), Math.max(GAP, view.w - card.w - GAP)), clampY = (y) => Math.min(Math.max(GAP, y), Math.max(GAP, view.h - card.h - GAP));
  if (!r) return { hole: null, x: midX, y: Math.max(GAP, (view.h - card.h) / 2) };
  const x0 = Math.max(4, r.x - 6), y0 = Math.max(4, r.y - 6), hole = { x: x0, y: y0, w: Math.min(view.w - 4, r.x + r.w + 6) - x0, h: Math.min(view.h - 4, r.y + r.h + 6) - y0 };
  const need = card.h + 2 * GAP, wide = card.w + 2 * GAP, along = clampX(hole.x + hole.w / 2 - card.w / 2), level = clampY(hole.y);
  if (view.h - hole.y - hole.h >= need) return { hole, x: along, y: hole.y + hole.h + GAP };
  if (hole.y >= need) return { hole, x: along, y: hole.y - card.h - GAP };
  if (view.w - hole.x - hole.w >= wide) return { hole, x: hole.x + hole.w + GAP, y: level };
  if (hole.x >= wide) return { hole, x: hole.x - card.w - GAP, y: level };
  const y = view.h - card.h - GAP;
  return { hole: { ...hole, h: Math.max(60, y - GAP - hole.y) }, x: midX, y };
}
