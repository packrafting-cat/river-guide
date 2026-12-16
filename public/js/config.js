// Configuración general de The River Guide by Packrafting.cat
export const CONFIG = {
  appName: 'The River Guide',
  by: 'Packrafting.cat',
  logo: 'https://storage.ghost.io/c/0c/a7/0ca797d5-9193-4d00-9009-692677964eb1/content/images/2024/11/LogoPackraftingCatAllargatBlanc.png',
  dataUrl: '/data/index.json',
  sectionUrl: (id) => `/data/sections/${id}.json`,
  trackUrl: (id) => `/data/tracks/${id}.json`,
  shareUrl: (id) => `${location.origin}/t/${id}/`,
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

export const GRADES = [
  { id: 6, label: 'AT', title: 'Aguas tranquilas', test: (s) => !!s.at, color: AT_COLOR },
  { id: 1, label: 'I–II', test: (s) => !s.at && s.g1 && s.g1 <= 2, color: gradeColor(2) },
  { id: 3, label: 'III', test: (s) => s.g1 === 3, color: gradeColor(3) },
  { id: 4, label: 'IV', test: (s) => s.g1 === 4, color: gradeColor(4) },
  { id: 5, label: 'V+', test: (s) => s.g1 >= 5, color: gradeColor(5) },
  { id: 0, label: 'Sin grado', test: (s) => !s.g1, color: gradeColor(null) },
];

export const KINDS = { river: 'Río', lake: 'Lago / embalse', sea: 'Mar' };
