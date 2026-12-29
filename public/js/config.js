// Configuración general de The River Guide by Packrafting.cat

// Logo de relleno: se muestra siempre que un tramo (verificado, pendiente o propuesto) no tiene
// imagen destacada, tiene el logo/miniatura de relleno de la hoja o su imagen no carga.
export const PLACEHOLDER_LOGO = 'https://lh3.googleusercontent.com/pw/AP1GczMbyVIaEg66EuyBcaIvfmK1DaDV_a0zKVnZNWZWVtnQ2V6OBhNVhBTzUtIFigpEf0QMAyd3rey52GXdgfukbllnYhdEiRv1J7rxD2DgmMBJsDO2ll-a6w1zeUEsGhp4dDyLjxvE8F2d-9LEuFh4-Ag85g';
const PLACEHOLDER_RE = /AP1GczMbyVIaEg66EuyBcaIvfmK1DaDV|AP1GczMxw8kj-sddsYn8oA4YcJezl|^https?:\/\/(www\.)?packrafting\.cat\/content\//;
/** La imagen si es una foto real; null si falta, es el relleno o es de la web antigua. */
export const realImage = (u) => (u && /^https?:\/\//.test(u) && !PLACEHOLDER_RE.test(u) ? u : null);
/** Cabecera de relleno con el logo de Packrafting.cat (ficha del mapa). */
export const heroPlaceholder = (cls = 'hero hero-empty hero-logo') => `<div class="${cls}" role="img" aria-label="Packrafting.cat: tramo sin foto todavía"><img src="${PLACEHOLDER_LOGO}=w240-h240" alt="" loading="lazy" referrerpolicy="no-referrer"></div>`;
export const isRm = (id) => /^rm-\d+$/.test(id || '');
/** Tramos de whitewater.guide: sus fichas van repartidas en archivos por las dos primeras cifras de su id. */
export const isWw = (id) => /^ww-[0-9a-f-]{36}$/.test(id || '');
export const CONFIG = {
  appName: 'The River Guide',
  by: 'Packrafting.cat',
  logo: 'https://storage.ghost.io/c/0c/a7/0ca797d5-9193-4d00-9009-692677964eb1/content/images/2024/11/LogoPackraftingCatAllargatBlanc.png',
  dataUrl: '/data/index.json',
  // Los tramos importados de RiverMap («rm-…») van aparte, con su licencia (ODbL).
  sectionUrl: (id) => (isWw(id) ? `/data/ww/${id.slice(3, 5)}.json` : isRm(id) ? `/data/rivermap/${id}.json` : `/data/sections/${id}.json`),
  trackUrl: (id) => (isRm(id) ? `/data/rivermap/tracks/${id}.json` : `/data/tracks/${id}.json`),
  shareUrl: (id) => (isWw(id) ? `${location.origin}/?t=${id}` : `${location.origin}/t/${id}/`),
  links: {
    web: 'https://packrafting.cat',
    blog: 'https://blog.packrafting.cat',
    app: 'https://go.packrafting.cat/app',
    newsletter: 'https://blog.packrafting.cat/site/subscribe',
    donate: 'https://buymeacoffee.com/packrafting',
    instagram: 'https://www.instagram.com/packrafting_cat/',
    youtube: 'https://www.youtube.com/@packrafting_cat',
    facebook: 'https://www.facebook.com/p/packraftingcat-61563360628362/',
    wikiloc: 'https://es.wikiloc.com/wikiloc/user.do?id=82727',
    github: 'https://github.com/packrafting-cat/river-guide',
  },
  // Vista inicial: Pirineo / península
  initialView: { center: [42.2, 1.2], zoom: 6 },
};

/** Color por dificultad máxima (convención habitual de aguas bravas). */
export function gradeColor(gmax) {
  if (!gmax) return '#8a97a0';
  if (gmax <= 2) return '#2f9e5b';
  if (gmax === 3) return '#2378c8';
  if (gmax === 4) return '#e0671f';
  return '#1b1b1b';
}

/** Color del marcador / etiqueta de un tramo (las aguas tranquilas tienen el suyo). */
export const AT_COLOR = '#4fb3d9';
export const colorFor = (s) => (s.at || s.flatwater ? AT_COLOR : gradeColor(s.g1 ?? s.gmax));

/** Clase CSS de la etiqueta de dificultad (.gb y .grade): fondo claro y texto oscuro del mismo color (app.css). */
export const gradeClass = (s) => {
  const g = s.g1 ?? s.gmax;
  return `gr-${s.at || s.flatwater ? 'at' : !g ? 0 : g <= 2 ? 2 : g >= 5 ? 5 : g}`;
};

export const GRADES = [
  { id: 6, label: 'AT', title: 'Aguas tranquilas', test: (s) => !!s.at, color: AT_COLOR },
  { id: 1, label: 'I–II', test: (s) => !s.at && s.g1 && s.g1 <= 2, color: gradeColor(2) },
  { id: 3, label: 'III', test: (s) => s.g1 === 3, color: gradeColor(3) },
  { id: 4, label: 'IV', test: (s) => s.g1 === 4, color: gradeColor(4) },
  { id: 5, label: 'V+', test: (s) => s.g1 >= 5, color: gradeColor(5) },
  { id: 0, label: 'Sin grado', test: (s) => !s.g1, color: gradeColor(null) },
];

export const KINDS = { river: 'Río', lake: 'Lago / embalse', sea: 'Mar' };
