// Peligros de la ficha: decide cuánto destacar el texto «Rápidos, peligros…» de la hoja y lo pinta.
// Lo usan el mapa (navegador) y las páginas generadas (Node). El texto va entero en un solo nodo, para que se traduzca.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** [etiqueta ('' = sin ella), nivel (2 = grave, 1 = aviso, 0 = solo etiqueta), palabras sin tildes]. En este orden salen. */
const KINDS = [
  ['Posible prohibición', 2, /\b(?:no autorizad|prohibid)/],
  ['Infranqueable', 2, /\binfranqueabl|\bimpracticabl|\bno se puede(?:n)? (?:bajar|pasar|hacer)\b/],
  ['Sifones', 2, /\bsifon/],
  ['Permisos', 1, /\bpermisos?\b|\bautorizacion|\bparque nacional\b/],
  ['Presas', 1, /\bpresas?\b|\brepresas?\b|\bazud/],
  ['Porteos', 1, /\bporte(?:o|os|a|an|ar|arlo|arla)\b/],
  ['Rebufos', 1, /\brebuf|\bdros(?:s)?aj|\bcontra (?:la pared|el muro)/],
  ['Árboles', 1, /\btroncos?\b|\barbol(?:es)?\b|\bramas\b/],
  ['Hierros', 1, /\bhierros?\b|\bferralla|\bvagoneta|\bchapa\b/],
  ['Crecidas', 1, /\bcrecidas?\b|\bsubidas? repentin/],
  ['', 1, /\b(?:ojo|cuidado|precaucion|atencion|peligros[oa]s?|obstaculos?|madera|hueco|agujero)\b|\breconoc(?:e|er|imiento|erlo|erla|elo|ela)\b/],
  ['Saltos', 0, /\bsaltos?\b|\bcascadas?\b|\bcatarata/],
];
/** «Sin sifones», «ningún porteo» o «Porteos: ninguno» no son un peligro. */
const NOT = /\b(?:sin|ningun[oa]?s?|no hay|no tiene)\s+(?:(?!de\b)[a-z]+\s+){0,1}(?:sifon\w*|presas?|azud\w*|porteos?|rebufos?|troncos?|arbol\w*|infranqueabl\w*|peligros?)|\b(?:porteos?|presas?|sifon\w*|peligros?):\s*ningun\w*/g;

/** @returns {null | {level: 'alert'|'warn'|'info', tags: string[], text: string}} */
export function hazardInfo(s) {
  const text = String(s?.highlights || '').trim();
  if (!text) return null;
  const t = plain(text).replace(NOT, ' ');
  const found = KINDS.filter(([, , re]) => re.test(t));
  // La X del grado («IV (5, X)») es un paso infranqueable aunque el texto no lo diga.
  if (/\([^)]*\bX\b[^)]*\)/.test(String(s.grade || '')) && !found.some(([k]) => k === 'Infranqueable')) found.push(KINDS[1]);
  const top = Math.max(0, ...found.map(([, n]) => n), text.includes('⛔') ? 2 : 0, text.includes('⚠') ? 1 : 0);
  return { level: ['info', 'warn', 'alert'][top], tags: KINDS.filter((k) => top && k[0] && found.includes(k)).map(([k]) => k), text };
}

const TITLE = { alert: '⚠️ Peligros importantes', warn: '⚠️ Rápidos y peligros', info: 'Rápidos y puntos de interés' };
const tagsHtml = (tags) => (tags.length ? `<span class="hz-tags">${tags.map((k) => `<span>${k}</span>`).join('')}</span>` : '');

/** Bloque bajo el título. En el mapa, un aviso largo que no es grave se abre al tocarlo; lo grave va siempre abierto. */
export function hazardBox(s, { compact = false } = {}) {
  const h = hazardInfo(s);
  if (!h || h.level === 'info') return '';
  const head = `<b class="hz-title">${TITLE[h.level]}</b>${tagsHtml(h.tags)}`;
  if (compact && h.level === 'warn' && h.text.length > 160) return `<details class="hz-box hz-warn"><summary>${head}</summary><p>${esc(h.text)}</p></details>`;
  return `<section class="hz-box hz-${h.level}"${compact ? '' : ' id="peligros"'} aria-label="Peligros del tramo"><div class="hz-head">${head}</div><p>${esc(h.text)}</p></section>`;
}

/** Línea para las listas de tramos: solo lo grave, para que destaque. */
export function hazardLine(s) {
  const h = hazardInfo(s);
  if (h?.level !== 'alert') return '';
  const tags = h.tags.filter((k) => KINDS.find(([n]) => n === k)[1] === 2);
  return `<small class="tl-hz"><span>⛔</span>${(tags.length ? tags : ['Peligros importantes']).map((k) => `<span>${k}</span>`).join('')}</small>`;
}
