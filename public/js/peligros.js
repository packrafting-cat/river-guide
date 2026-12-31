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

const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 }, toRoman = (n) => Object.keys(ROMAN)[n - 1];
/**
 * Lo puntual que cada fuente pone entre paréntesis en la dificultad: «IV (V, 2X)» → un paso de V y dos infranqueables. Basta con
 * que lo diga una: es un tema de seguridad. Los tramos de RiverMap llevan su propio aviso (riverMapNote).
 * @returns {{x: string[]|null, porteo: boolean, steps: {g: string, src: string[]}|null}} x = quién la pone ([] = no consta); null = nadie
 */
export function gradeSteps(s) {
  const out = { x: null, porteo: false, steps: null };
  if (!s || s.flatwater || s.rivermap) return out;
  let top = Math.floor(Number(s.gmax)) || 0;
  if (!top) return out;
  for (const { src, g } of s.grades?.length ? s.grades : [{ src: '', g: s.grade }]) {
    const inside = [...String(g || '').toUpperCase().matchAll(/\(([^)]*)\)/g)].map((m) => m[1]).join(',');
    if (/(?:^|[^A-Z])X(?![A-Z])/.test(inside)) { out.x ||= []; if (src) out.x.push(src); }
    if (/(?:^|[^A-Z])P(?![A-Z])/.test(inside)) out.porteo = true;
    const n = Math.max(0, ...[...inside.replace(/\d+\s*X/g, ' ').matchAll(/VI|IV|V|I{1,3}|[1-6]/g)].map(([v]) => ROMAN[v] || Number(v)));
    if (n > top) { top = n; out.steps = { g: toRoman(n), src: src ? [src] : [] }; } else if (n && n === top && out.steps && src) out.steps.src.push(src);
  }
  return out;
}

/** @returns {null | {level: 'alert'|'warn'|'info', tags: string[], text: string, marks: object}} */
export function hazardInfo(s) {
  const text = String(s?.highlights || '').trim(), marks = gradeSteps(s);
  if (!text && !marks.x && !marks.porteo) return null;
  const t = plain(text).replace(NOT, ' ');
  const found = KINDS.filter(([k, , re]) => re.test(t) || (k === 'Infranqueable' && marks.x) || (k === 'Porteos' && marks.porteo));
  const top = Math.max(0, ...found.map(([, n]) => n), text.includes('⛔') ? 2 : 0, text.includes('⚠') ? 1 : 0);
  return { level: ['info', 'warn', 'alert'][top], tags: found.filter(([k]) => top && k).map(([k]) => k), text, marks };
}
const who = (src) => (src.length ? ` (${esc(src.join(', '))})` : ''); // cada frase va en su propio nodo, para que se traduzca
const xHtml = ({ x }) => (x ? `<p><b>Marcado con una X: paso infranqueable</b>${who(x)}. <span>Localízalo y mira por dónde se portea antes de embarcar.</span></p>` : '');
/** Pasos de más nivel que no se ven en la etiqueta de la dificultad. Es un dato, no un aviso: va en una línea suelta. */
function stepsHtml(s) {
  const { steps } = gradeSteps(s);
  if (!steps || gradeSteps({ grade: s.grade, gmax: s.gmax }).steps?.g === steps.g) return '';
  return `<p class="hz-steps"><span>Con pasos de más nivel:</span> <b>${steps.g}</b>${who(steps.src)}</p>`;
}

const TITLE = { alert: '⚠️ Peligros importantes', warn: '⚠️ Rápidos y peligros', info: 'Rápidos y puntos de interés' };
const tagsHtml = (tags) => (tags.length ? `<span class="hz-tags">${tags.map((k) => `<span>${k}</span>`).join('')}</span>` : '');

/** Bloque bajo el título. En el mapa, un aviso largo que no es grave se abre al tocarlo; lo grave va siempre abierto. */
export function hazardBox(s, { compact = false } = {}) {
  const h = hazardInfo(s);
  const steps = stepsHtml(s);
  if (!h || h.level === 'info') return steps;
  const head = `<b class="hz-title">${TITLE[h.level]}</b>${tagsHtml(h.tags)}`, body = xHtml(h.marks) + (h.text ? `<p>${esc(h.text)}</p>` : '');
  if (compact && h.level === 'warn' && h.text.length > 160) return `<details class="hz-box hz-warn"><summary>${head}</summary>${body}</details>${steps}`;
  return `<section class="hz-box hz-${h.level}"${compact ? '' : ' id="peligros"'} aria-label="Peligros del tramo"><div class="hz-head">${head}</div>${body}</section>${steps}`;
}

/** Línea para las listas de tramos: solo lo grave, para que destaque. */
export function hazardLine(s) {
  const h = hazardInfo(s);
  if (h?.level !== 'alert') return '';
  const tags = h.tags.filter((k) => KINDS.find(([n]) => n === k)[1] === 2);
  return `<small class="tl-hz"><span>⛔</span>${(tags.length ? tags : ['Peligros importantes']).map((k) => `<span>${k}</span>`).join('')}</small>`;
}
