// Las dos fichas de la bienvenida en las que se elige el mapa: qué capas y qué fondo salen al entrar.
// Se carga al abrir la bienvenida, no en cada página. Cada cambio se guarda en el momento, igual que en /ajustes/
// (`base` y `layers` de settings.js, y «rg-capa»), y el mapa, si está detrás, lo aplica al recibir «rg:mapa».
// Si no se toca nada, no se guarda nada: así un cambio futuro de lo que viene de entrada llega también a esa persona.
import { getSettings, setSettings } from './settings.js?v=3';
import { MAIN, mapName, tileUrl } from './fondos.js';
import { GRADES } from './config.js';
import { FLOW_LEVELS, WATER } from './flow-levels.js';
import { currentLayers, toggleLayer } from './bienvenida-modelo.js?v=4';

const KEY = 'rg-capa'; // la misma que usan map.js y ajustes.js
const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const layersNow = () => currentLayers(new URLSearchParams(document.querySelector('.page-map') ? location.search : '').get('capa'), stored(), getSettings().layers);
const tell = (detail) => document.dispatchEvent(new CustomEvent('rg:mapa', { detail }));

function el(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; }

// ------------------------------------------------------------- mapa de ejemplo
// Ubaye (Alpes franceses) entre Jausiers y Le Lauzet: seis tramos de la guía, simplificados, sobre tres teselas del zoom 11.
// Los niveles de caudal son inventados, para que se vean varios colores: por eso lleva el rótulo «Ejemplo».
const TILE = { z: 11, x: 1060, y: 741 };
const RIVERS = [
  [3, 'low', 'M601 -71 601 -63 604 -56 608 -53 609 -48 615 -44 620 -31 626 -24 630 -16 629 -7 614 11 613 17 602 30 605 40 604 49 607 52 607 57 605 65 602 65 601 68 598 68 595 73 598 83 598 91'],
  [1, 'good', 'M598 91 595 97 587 101 584 110 584 116 581 116 581 119 577 121 569 124 565 123 561 126 549 132 543 132 533 137 529 146 525 150 513 154 510 153 496 154 481 166 470 165 457 161 439 161 418 163 414 167 410 168 405 168 401 165 399 166 384 160 382 158 380 158 378 155 372 156 368 155 366 156 362 152 354 150'],
  [4, 'high', 'M354 150 349 149 342 151 324 147 321 143 311 141 308 138 306 140 295 139 287 135 282 134 279 135 273 131'],
  [4, 'good', 'M273 131 262 134 258 133 256 135 253 133 249 135 244 133 241 137 232 139'],
  [4, 'vhigh', 'M232 139 226 141 222 137 217 137 214 132 210 135 205 127 198 123 193 119 190 119 188 115 187 115 185 112 183 106 181 105 179 107 176 106 175 103 176 99 175 93 171 89 170 85 166 82 164 78 160 74 156 73 156 70 152 67 151 64 145 60 141 60'],
  [4, 'vlow', 'M419 289 417 287 415 283 415 277 417 274 415 271 420 263 420 258 423 258 425 253 424 249 426 247 425 245 427 240 426 237 433 219 433 212 435 210 436 193 432 178 422 164 415 165'],
];
const gradeColor = (id) => GRADES.find((g) => g.id === id).color;
const flowColor = (id) => FLOW_LEVELS.find((l) => l.id === id).color;

function tile(id, x) {
  const i = el('img'); i.alt = ''; i.width = i.height = 256; i.decoding = 'async';
  i.onerror = () => { i.style.visibility = 'hidden'; }; // sin conexión con ese mapa queda el color de fondo
  i.src = tileUrl(id, TILE.z, x, TILE.y);
  return i;
}
/** Cabecera de la ficha: el mapa tal como quedará. */
export function preview() {
  const s = getSettings(), on = new Set(layersNow()), base = MAIN.includes(s.base) ? s.base : 'esri';
  const line = (d, color, w) => `<path d="${d}" stroke="${color}" stroke-width="${w}"/>`;
  const dot = ([g, , d]) => { const [x, y] = d.slice(1).split(' '); return `<circle cx="${x}" cy="${y}" r="6.5" fill="${gradeColor(g)}" stroke="#fff" stroke-width="2"/>`; };
  // Agrupados: tres tramos y el afluente pasan a ser un círculo con su número.
  const group = s.cluster, seen = group ? RIVERS.slice(0, 2) : RIVERS;
  const stage = el('div', 'bv-stage', ...[0, 1, 2].map((i) => tile(base, TILE.x + i)));
  stage.insertAdjacentHTML('beforeend', `<svg width="768" height="256" fill="none" stroke-linecap="round" stroke-linejoin="round">${on.has('trazados') ? seen.map(([g, , d]) => line(d, gradeColor(g), 4)).join('') : ''}${on.has('caudales') ? seen.map(([, l, d]) => line(d, flowColor(l), 6)).join('') : ''}${on.has('puntos') ? seen.map(dot).join('') : ''}${group ? '<circle cx="300" cy="138" r="17" fill="#12303d" stroke="#19a7a0" stroke-width="4"/><text x="300" y="143" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">4</text>' : ''}</svg>`);
  return el('div', 'bv-map', stage, el('span', 'bv-cr', '© OpenStreetMap · OpenTopoMap · Esri'), el('span', 'bv-eg', 'Ejemplo'));
}

// -------------------------------------------------------------------- capas
const key = (list) => el('span', 'bv-key', ...list.map(([color, label]) => { const i = el('i'); i.style.background = color; return el('span', '', i, label); }));
// Los tramos de RiverMap no se preguntan: salen en las tres, como los nuestros (Sergi, 24/12/2026).
const LAYERS = [
  ['puntos', 'Puntos de inicio', 'Dónde empieza cada tramo, con el color de su dificultad.', () => key([1, 3, 4, 5].map((id) => { const g = GRADES.find((x) => x.id === id); return [g.color, g.label]; }))],
  ['trazados', 'Trazados (GPS o cauce)', 'El recorrido por el río, con el mismo color de dificultad.'],
  ['caudales', 'Caudal actual en el cauce', 'El río pintado según el agua que lleva ahora.', () => key(['vlow', 'low', 'good', 'high', 'vhigh'].map((id) => { const l = FLOW_LEVELS.find((x) => x.id === id); return [l.color, l.label]; }).concat([[WATER.color, WATER.label]]))],
];

/** refresh: vuelve a pintar el mapa de ejemplo. */
export function layersCard(refresh) {
  const warn = el('p', 'bv-warn'); warn.setAttribute('role', 'status');
  const rows = LAYERS.map(([id, name, text, extra]) => {
    const box = el('input'); box.type = 'checkbox'; box.name = id;
    box.checked = layersNow().includes(id);
    box.onchange = () => {
      warn.textContent = '';
      const next = toggleLayer(layersNow(), id, box.checked);
      if (!next) { box.checked = true; warn.textContent = 'Deja al menos una: sin ellas no se ve ningún río.'; return; }
      try { localStorage.setItem(KEY, next.join(',')); } catch { /* sin almacenamiento */ }
      setSettings({ layers: next.filter((l) => ['puntos', 'trazados', 'caudales', 'vueltas'].includes(l)) });
      tell({ layer: id, on: box.checked });
      refresh();
    };
    return el('label', 'bv-layer', box, el('span', '', el('b', '', name), el('span', '', text), ...(extra ? [extra()] : [])));
  });
  const box = el('input'); box.type = 'checkbox'; box.name = 'cluster'; box.checked = !!getSettings().cluster;
  box.onchange = () => { setSettings({ cluster: box.checked }); tell({ cluster: box.checked }); refresh(); };
  const group = el('label', 'bv-layer bv-group', box, el('span', '', el('b', '', 'Agrupar tramos cercanos en un número'), el('span', '', 'De lejos verás círculos en lugar de ríos. Al acercarte, se separan.')));
  return [el('div', 'bv-layers', ...rows), warn, group];
}

// -------------------------------------------------------------------- fondo
const ABOUT = { topo: 'Relieve, curvas de nivel y senderos', esri: 'Más limpio: los ríos destacan más', osm: 'Pueblos, carreteras y accesos', sat: 'El río y sus orillas desde el aire' };
export function baseCard(refresh) {
  const group = el('div', 'bv-bases', ...MAIN.map((id) => {
    const r = el('input'); r.type = 'radio'; r.name = 'bv-base'; r.value = id; r.checked = getSettings().base === id;
    r.onchange = () => { setSettings({ base: id }); tell({ base: id }); refresh(); };
    const pic = el('span', 'bv-tile', tile(id, TILE.x + 1)); pic.setAttribute('aria-hidden', 'true');
    return el('label', '', r, pic, el('b', '', mapName(id)), el('span', '', ABOUT[id]));
  }));
  group.setAttribute('role', 'radiogroup'); group.setAttribute('aria-labelledby', 'bv-t');
  return [group, el('p', 'bv-note', 'Se recuerda para la próxima vez. Cámbialo en Ajustes o en el botón de capas del mapa, donde hay más mapas.')];
}
