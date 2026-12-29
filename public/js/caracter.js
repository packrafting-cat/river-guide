// Cómo es el río de cada tramo: tipo de río, tipo de kayak y de dónde viene el agua.
// Tres columnas de «Rutas» con uno o varios valores separados por comas. Lo usan la ficha, los formularios, los filtros del mapa y la sincronización. Sin DOM.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const low = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s-]+/g, ' ').trim().toLowerCase();

/** campo: { header: columna de la hoja, label, tags: { id: [nombre, qué quiere decir, nombre en inglés de las guías] } }. Los id no se repiten entre grupos y no cambian: van en el índice y en los enlaces. */
export const CHARACTER = {
  riverType: { header: 'Tipo de río', label: 'Tipo de río', tags: {
    roca: ['Lecho de roca', 'El agua corre sobre roca madre pulida, con toboganes y escalones.', 'Bedrock'],
    volumen: ['Gran volumen', 'Mucha agua: olas grandes, remolinos y corrientes potentes.', 'Big volume'],
    bloques: ['Campos de bloques', 'Rápidos entre piedras grandes, con muchos pasos y contras.', 'Boulder gardens'],
    canon: ['Cañón', 'Encajonado entre paredes: cuesta salir o mirar los pasos desde la orilla.', 'Canyon'],
    continuo: ['Continuo', 'Rápidos seguidos, casi sin remansos para parar.', 'Continuous'],
    pozas: ['Rápido y poza', 'Cada rápido acaba en una zona tranquila para agruparse.', 'Pool-drop'],
    cascadas: ['Cascadas', 'Saltos verticales en el recorrido.', 'Waterfalls'],
  } },
  boatType: { header: 'Tipo de kayak', label: 'Tipo de kayak', tags: {
    creeking: ['Creeking', 'Ríos estrechos y con pendiente, para barcos con volumen.', 'Creeking'],
    playboating: ['Playboating', 'Olas y rebufos para jugar.', 'Playboating'],
    slalom: ['Eslalon', 'Campo o tramo con puertas de eslalon.', 'Slalom'],
    carrera: ['Descenso y carreras', 'Tramo donde se compite o se entrena contra el reloj.', 'Race course'],
    travesia: ['Travesía de varios días', 'Se baja con el material de acampada a bordo.', 'Multiday'],
    salto: ['Park and huck', 'Un salto o un paso corto junto a la carretera, para repetirlo.', 'Park and Huck'],
  } },
  supply: { header: 'Suministro del río', label: 'De dónde viene el agua', tags: {
    presa: ['Suelta de presa', 'El caudal depende de lo que suelte una presa o una central.', 'Dam release'],
    glaciar: ['Glaciar', 'Agua de glaciar: sube por la tarde, sobre todo en verano.', 'Glacier'],
    acuifero: ['Manantiales', 'Agua subterránea: caudal bastante estable.', 'Groundwater'],
    lago: ['Lago', 'Sale de un lago, que suaviza las crecidas.', 'Lakes'],
    lluvia: ['Lluvia', 'Sube y baja con la lluvia.', 'Rains'],
    deshielo: ['Deshielo', 'Agua de la nieve: lo mejor suele ser la primavera.', 'Snowmelt'],
  } },
};
export const CHARACTER_KEYS = Object.keys(CHARACTER);

/** Texto de la hoja o del formulario → { ids en el orden de la lista, otros: lo que no se conoce }. Admite el nombre, el id o el nombre en inglés. */
export function readTags(key, v) {
  const tags = Object.entries(CHARACTER[key].tags), ids = new Set(), otros = [];
  for (const x of String(v ?? '').split(/\s*[,;|\n]\s*/).map((s) => s.trim()).filter(Boolean)) {
    const hit = tags.find(([id, [name, , en]]) => [id, name, en].some((n) => low(n) === low(x)));
    if (hit) ids.add(hit[0]); else otros.push(x);
  }
  return { ids: tags.map(([id]) => id).filter((id) => ids.has(id)), otros };
}
/** Como se guarda en la hoja: los nombres, en orden y sin repetir. Lo que no se conoce se quita. */
export const cleanTags = (key, v) => readTags(key, v).ids.map((id) => CHARACTER[key].tags[id][0]).join(', ');
/** Suma datos (ids) a los que ya tiene el tramo. Devuelve solo los grupos que cambian. */
export function addTags(s, ids) {
  const out = {};
  for (const k of CHARACTER_KEYS) { const add = ids.filter((id) => CHARACTER[k].tags[id]); if (add.length) out[k] = cleanTags(k, [s[k] || '', ...add].join(', ')); }
  return out;
}
/** Los tres grupos en una lista de ids, para el índice del mapa. */
export const tagIds = (s) => CHARACTER_KEYS.flatMap((k) => readTags(k, s[k]).ids);

/** Datos de la ficha: [[título, html]], solo los que hay. */
export function characterFacts(s) {
  return CHARACTER_KEYS.map((k) => [CHARACTER[k].label, readTags(k, s[k]).ids.map((id) => { const [name, help] = CHARACTER[k].tags[id]; return `<span class="transport" title="${esc(help)}">${esc(name)}</span>`; }).join(' · ')]).filter(([, h]) => h);
}
/** Casillas para el formulario, con lo que quiere decir cada una. */
export function tagPicker(key, value, attr) {
  const on = readTags(key, value).ids;
  return `<div class="tp" role="group" aria-label="${esc(CHARACTER[key].label)}" data-multi ${attr}>${Object.entries(CHARACTER[key].tags).map(([id, [name, help]]) => `<label class="tp-i" title="${esc(help)}"><input type="checkbox" value="${esc(name)}"${on.includes(id) ? ' checked' : ''}><span>${esc(name)}</span></label>`).join('')}</div>`;
}
/** ¿Cumple el filtro? Dentro de un grupo basta con uno; entre grupos, todos. sel: Set de ids; have: ids del tramo. */
export function matchTags(sel, have = []) {
  return CHARACTER_KEYS.every((k) => { const want = Object.keys(CHARACTER[k].tags).filter((id) => sel.has(id)); return !want.length || want.some((id) => have.includes(id)); });
}
