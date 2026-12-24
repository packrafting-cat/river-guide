// Instalar la guía como app: reglas sin DOM.
/** ios | android | ordenador. El iPad moderno se presenta como un Mac con pantalla táctil. */
export function deviceOf({ ua = '', platform = '', touch = 0 }) {
  if (/iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && touch > 1)) return 'ios';
  return /Android/i.test(ua) ? 'android' : 'ordenador';
}

/** Qué hace «Instalar la app»: nada (no sale), la ventana del navegador o los pasos a mano. */
export function installWay({ device, installed, canPrompt }) {
  if (installed || device === 'ordenador') return '';
  return canPrompt ? 'ventana' : 'pasos';
}

/** Pasos a mano. En Android, solo Chrome y Samsung Internet la dejan como una app de verdad. */
export function stepsFor({ device, ua = '' }) {
  if (device === 'ios') {
    return ['Pulsa el botón Compartir del navegador (el cuadrado con una flecha hacia arriba).', 'Baja en la lista y elige «Añadir a pantalla de inicio».', 'Pulsa «Añadir». La guía queda con su icono, como una app más.'];
  }
  const last = 'Confirma. La guía queda con su icono, como una app más.';
  if (/SamsungBrowser/.test(ua)) return ['Abre el menú del navegador (☰, abajo a la derecha).', 'Elige «Añadir página a» y luego «Pantalla de inicio».', last];
  if (/Firefox|EdgA|OPR\//.test(ua) || !/Chrome\//.test(ua)) return ['Abre esta página en Chrome: con este navegador solo se crea un acceso directo.', 'Pulsa el menú ⋮, arriba a la derecha.', 'Elige «Instalar app» o «Añadir a pantalla de inicio».'];
  return ['Pulsa el menú ⋮ de Chrome, arriba a la derecha.', 'Elige «Instalar app» o «Añadir a pantalla de inicio».', last];
}

/** Botón ‹ de la app: en el mapa no sale (es la primera pantalla, y su ficha y su menú ya tienen cierre). */
export const showsBack = (path) => !/^\/((en|ca|fr|it|pl)\/?)?$/.test(path);
