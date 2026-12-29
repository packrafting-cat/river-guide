// Publicar en Instagram y Facebook: qué se admite. Sin DOM: lo usan el panel, la API y las pruebas.
export const NETS = { instagram: 'Instagram', facebook: 'Facebook' };
export const KINDS = { post: 'Publicación', story: 'Historia' };
/** text: tope de Instagram, que es el más corto de los dos · imgs: fotos de un carrusel · mb: peso de cada imagen ya preparada. */
export const MAX = { text: 2200, tags: 30, mentions: 20, imgs: 10, link: 300, bytes: 900e3 };
/** Lo ancha que puede ser una foto de Instagram respecto a su alto: de 4:5 a 1,91:1. */
export const RATIO = { min: 0.8, max: 1.91, story: 9 / 16 };
export const STATUS = { draft: 'Borrador', scheduled: 'Programada', sending: 'Publicando', done: 'Publicada', error: 'No ha salido', late: 'Se pasó la hora' };
/** Estado de cada envío (una red y, en las historias, una imagen). check: Meta no contestó y hay que mirarlo a mano. */
export const STEPS = { pending: 'en espera', preparing: 'preparando', publishing: 'publicando', done: 'publicada', error: 'no ha salido', check: 'sin confirmar' };

export const isImg = (id) => /^[0-9a-f]{32}$/.test(id);
export const isAt = (s) => /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(s) && !Number.isNaN(Date.parse(`${s}Z`)) && new Date(`${s}Z`).toISOString().startsWith(s);
export const sizeOf = (kind, w, h) => { const r = kind === 'story' ? RATIO.story : Math.min(RATIO.max, Math.max(RATIO.min, w / h)); return [1080, Math.round(1080 / r)]; };
const count = (s, re) => (s.match(re) || []).length;

/** Qué falta para poder publicarlo, o ''. Un borrador puede estar a medias. */
export function problem(p) {
  if (!p.nets.length) return 'Elige Instagram, Facebook o las dos.';
  if (!p.imgs.length) return 'Añade al menos una foto.';
  if (p.kind === 'post' && !p.text) return 'Falta el texto.';
  if (p.nets.includes('instagram') && count(p.text, /#[\p{L}\p{N}_]+/gu) > MAX.tags) return `Instagram admite ${MAX.tags} etiquetas como mucho.`;
  if (p.nets.includes('instagram') && count(p.text, /(^|[^\p{L}\p{N}_.])@[\w.]+/gu) > MAX.mentions) return `Instagram admite ${MAX.mentions} menciones como mucho.`;
  return '';
}
/** Un tramo de la guía, como texto de una publicación. s: su ficha. */
export function sectionText(s) {
  const tag = (x) => `#${String(x).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]/gu, '')}`;
  const facts = [s.km ? `${String(s.km).replace('.', ',')} km` : '', s.grade && s.grade !== 'AT' ? `grado ${s.grade}` : ''].filter(Boolean).join(' · ');
  return [`${s.river}: ${s.section} 🛶`, [s.region, s.country].filter(Boolean).join(', '), facts, 'El tramo completo, en app.packrafting.cat', [...new Set(['#packraft', '#packrafting', '#aguasbravas', tag(s.river), ...(s.region ? [tag(s.region)] : []), '#packraftingcat'])].join(' ')].filter(Boolean).join('\n\n').slice(0, MAX.text);
}
