// Enlaces a los tramos de RiverMap.
// No se enlaza a su mapa (/map/?inf=<id>): quien tiene RiverMap instalado en el móvil abre ahí la app, que recupera
// su último mapa e ignora el tramo del enlace. La página del tramo (nivel, notas y botón «Karte») queda fuera de la app
// y funciona siempre.
export const riverMapUrl = (id) => `https://rivermap.org/hinweise.php?id=${Number(id)}`;
/** Id del tramo en cualquiera de las dos formas de enlace; null si no es un tramo de RiverMap. */
export const riverMapId = (u) => Number(String(u || '').match(/^https?:\/\/(?:www\.)?rivermap\.\w+\/(?:.*?[?&]inf=|hinweise\.php\?id=)(\d+)/i)?.[1]) || null;
/** Pasa un enlace al mapa (como los de la hoja) a la página del tramo; cualquier otro se queda igual. */
export const riverMapLink = (u) => (riverMapId(u) ? riverMapUrl(riverMapId(u)) : u);
