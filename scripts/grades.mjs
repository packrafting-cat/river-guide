// Dificultad de un tramo según cada fuente («grades» de la ficha). La principal (grade, gmin, gmax) no cambia: es la del
// mapa, los filtros y las listas. Aquí se guarda, además, lo que dice cada una, para el selector de public/js/grades.js.
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
/** «IV(5) 2X», «IV, 1X» y «IV +X»: los infranqueables escritos fuera del paréntesis pasan dentro, «IV (5, 2X)». */
const foldX = (v) => {
  const m = clean(v).match(/^([IV][IV+\-–—/ ]*?)\s*(?:\(([^()]*)\))?(?:\s*,|\s+\+)?\s*(\d*)\s*X(?![A-Za-z])/i);
  return m ? `${m[1].trim()} (${[m[2]?.trim(), `${m[3]}X`].filter(Boolean).join(', ')})` : v;
};
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 };
const toRoman = (n) => Object.keys(ROMAN).find((k) => ROMAN[k] === n);

/** Extrae el rango de dificultad principal: «III-IV (V)» → {min:3,max:4,label:'III-IV (V)'} */
export function grade(...candidates) {
  for (const c of candidates.map(foldX)) {
    const s = clean(c).toUpperCase();
    if (!s) continue;
    const main = s.replace(/\(.*?\)/g, ' ');
    const found = [...main.matchAll(/\b(VI|IV|V|I{1,3})\+?/g)].map((m) => ROMAN[m[1]]);
    if (found.length) {
      const min = Math.min(...found);
      const max = Math.max(...found);
      const label = min === max ? toRoman(min) : `${toRoman(min)}-${toRoman(max)}`;
      const extra = (clean(c).match(/\((.*?)\)/) || [])[1];
      return { min, max, label: extra ? `${label} (${extra.trim()})` : label };
    }
  }
  return null;
}

/** El grado tal como lo escribe la fuente, con sus «+» y «−», sin restos de la página: «II-III(IV)  zoom…» → «II-III (IV)». */
export function gradeLabel(v) {
  const t = clean(foldX(v)).toUpperCase().replace(/&AMP;/g, '&').replace(/[–—]/g, '-').replace(/\s*&\s*/g, '-').replace(/\bIII\.IV\b/, 'III-IV').replace(/\s*-\s*(?=[IV])/g, '-');
  const m = t.match(/^(?:VI|IV|V|I{1,3})[+-]?(?:\s*[-/]\s*(?:VI|IV|V|I{1,3})[+-]?(?![A-Z]))*(?![A-Z])/);
  if (!m) return null;
  let main = m[0].replace(/\s*\/\s*/g, '-');
  const p = main.split(/(?<=[+IV])-(?=[IV])/);
  if (p.length === 2 && p[0] === p[1]) main = p[0];
  const extra = t.slice(m[0].length).match(/^\s*\(([^()]*)\)/)?.[1].trim();
  return extra && /^[-+IVXPORU\d, /]+$/.test(extra) ? `${main} (${extra.replace(/ O[RU]? /, ' o ')})` : main;
}

// De quién es el grado de «river_class» y «WW» en las filas sacadas de otra guía («Fuente de datos»).
const SOURCE = { 'sup-embalses-rios': 'Rutas SUP en embalses y ríos', 'al-sur-del-pirineo': 'Al sur del Pirineo', 'mayan-whitewater': 'Mayan Whitewater', 'slalom-fernando-alonso': 'Mapa de canales de slalom', 'whitewater-guide': 'whitewater.guide' };
const OURS = 'Packrafting.cat';

/**
 * [{ src, g, max }] con la principal la primera, o undefined si no hay al menos dos fuentes que comparar.
 * main = grado principal ya calculado; eauxVives = clase del recorrido enlazado (data-cache/external/eauxvives.json).
 * «river_class» y «WW» son nuestros salvo en las filas de otra guía y en las que solo citan un libro (sin grado en
 * «Categoría»): ahí llevan su título. En las filas propias «WW» son estrellas y no cuenta.
 */
export function gradesOf(get, main, eauxVives) {
  if (!main) return undefined;
  const from = clean(get('Fuente de datos')).toLowerCase();
  const book = !from && !grade(get('Categoría')) && /^Al sur del Pirineo/i.test(clean(get('Libro1'))) ? 'al-sur-del-pirineo' : '';
  const base = from || book ? SOURCE[from || book] : OURS;
  const list = [];
  const add = (src, v) => {
    const g = grade(v), label = gradeLabel(v);
    if (src && g && label && !list.some((x) => x.src === src)) list.push({ src, g: label, max: g.max });
  };
  // La nuestra se enseña igual que en el mapa y en las listas.
  const own = base === OURS && grade(get('river_class'), get('Categoría'));
  if (own) list.push({ src: OURS, g: own.label, max: own.max });
  add(base, get('river_class'));
  add(base, get('WW'));
  add('RiverApp', get('RiverApp Class'));
  add('Eaux-Vives', get('Eaux Vives level'));
  add('RiverMap', get('Rivermap Level'));
  add('whitewater.guide', get('WW level'));
  add('Eaux-Vives', eauxVives);
  return list.length > 1 ? list : undefined;
}
