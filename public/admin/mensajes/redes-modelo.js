// Un mensaje destacado, adaptado a cada red social. Sin DOM: lo usan el panel y las pruebas.
import { inLang, plain, safeUrl } from '../../js/mensajes-modelo.js';

export const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
/** shape: forma de la imagen · words: si el título va escrito en ella · max: tope de caracteres del texto. */
export const NETS = {
  instagram: { name: 'Instagram', shape: 'post', words: true, max: 2200 },
  historia: { name: 'Historia', shape: 'story', words: true, max: 0 },
  facebook: { name: 'Facebook', shape: 'post', words: false, max: 5000 },
  x: { name: 'X', shape: 'wide', words: false, max: 280 },
};
export const SIZES = { post: [1080, 1350], story: [1080, 1920], wide: [1200, 675] };
export const TONGUES = { es: 'Castellano', ca: 'Català', en: 'English', fr: 'Français', it: 'Italiano', pl: 'Polski' };
export const TAGS = '#PackraftingCat #Packrafting #Kayak #AguasBravas';
const BIO = { es: 'Enlace en la biografía', ca: 'Enllaç a la biografia', en: 'Link in bio', fr: 'Lien dans la bio', it: 'Link in bio', pl: 'Link w bio' };

/** Idiomas en los que está escrito el mensaje: castellano y los traducidos. */
export const tongues = (m) => Object.keys(TONGUES).filter((l) => l === 'es' || (m.tr?.[l]?.title && (m.tr[l].body || !m.body)));
/** La dirección del botón, en el idioma y con la marca que lee /admin/estadisticas/. Las webs de fuera van sin marca. */
export function netUrl(m, net, lang = 'es') {
  const url = safeUrl(m.url) || '/';
  if (!url.startsWith('/')) return url;
  const u = new URL((lang === 'es' ? '' : `/${lang}`) + url, SITE);
  u.searchParams.set('utm_source', net === 'historia' ? 'instagram' : net);
  return u.href.replace('?descenso=&', '?descenso&');
}
/** Como cuenta X: cada enlace, 23; cada emoji, 2. */
export function xLength(text) {
  let n = 0;
  const rest = text.replace(/https?:\/\/\S+/g, () => { n += 23; return ''; });
  for (const { segment } of new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(rest)) {
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(segment)) n += 2;
    else for (const c of segment) { const p = c.codePointAt(0); n += p <= 4351 || (p >= 8192 && p <= 8205) || (p >= 8208 && p <= 8223) || (p >= 8242 && p <= 8247) ? 1 : 2; }
  }
  return n;
}
export const lengthOf = (net, text) => (net === 'x' ? xLength(text) : text.length);

/** El texto propuesto. langs: el primero es el principal y los demás van detrás, como traducción. En la historia no hay texto. */
export function netText(m, net, langs = ['es']) {
  const [main, ...more] = langs, t = inLang(m, main), url = netUrl(m, net, main);
  if (net === 'historia') return '';
  if (net === 'x') {
    const first = plain(t.body).split('\n')[0].trim(), fits = [[t.title, first, url], [t.title, url]].map((x) => x.filter(Boolean).join('\n\n'));
    return fits.find((x) => xLength(x) <= NETS.x.max) || fits[1];
  }
  const block = (l) => { const x = inLang(m, l); return [x.title, plain(x.body)].filter(Boolean).join('\n\n'); };
  const end = net === 'instagram' ? `👉 ${BIO[main]}` : `👉 ${url}`;
  return [block(main), end, ...more.map((l) => `🌍 ${TONGUES[l]}\n${block(l)}`), TAGS].join('\n\n');
}

/** El trozo de foto que llena w × h, centrado en el recorte del mensaje. move: { x, y } de -1 a 1, z: zoom desde 1. */
export function coverRect(iw, ih, w, h, focus = { x: 0.5, y: 0.5 }, { x = 0, y = 0, z = 1 } = {}) {
  const sw = Math.min(iw, ih * (w / h)) / z, sh = sw * (h / w), fit = (room, f, d) => { const at = Math.min(room, Math.max(0, f)); return d < 0 ? at * (1 + d) : at + (room - at) * d; };
  return { sx: fit(iw - sw, focus.x * iw - sw / 2, x), sy: fit(ih - sh, focus.y * ih - sh / 2, y), sw, sh };
}
