/**
 * /canales-slalom/: los canales y campos de slalom de la guía, por país, con filtros de acceso y de agua.
 * El acceso, el agua y las puertas salen de canales-slalom.json (id del tramo → datos), tomados del mapa de
 * Fernando Alonso Gutiérrez (2021), con su permiso. Un canal sin datos sale igual, sin etiquetas.
 */
import { readFileSync } from 'node:fs';

const INFO = JSON.parse(readFileSync(new URL('./canales-slalom.json', import.meta.url), 'utf8'));
export const SL_TITLE = 'Canales de slalom', SL_LEAD = 'Sitios con puertas o agua preparada para aprender y entrenar. Mira cuáles son de acceso libre y cuáles tienen agua todo el año.',
  SL_DESC = 'Canales y campos de slalom de aguas bravas en España, Portugal, Francia y otros países: dónde están, si el acceso es libre y de dónde viene el agua.';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt()};`);
const WATER = { anual: 'Todo el año', bombeo: 'Bombeo', presa: 'Suelta de presa', deshielo: 'Deshielo', invierno: 'Invierno' };
const ACCESS = { libre: 'Acceso libre', pago: 'De pago' };
const GATES = { s: 'Con puertas', n: 'Sin puertas', o: 'Puertas a veces' };
const FIRST = ['España', 'Portugal', 'Francia'];

/** ¿Es un canal? Los campos de slalom de la guía, sin los tramos largos que solo pasan por uno. */
export const isCourse = (s) => (!!s.slalom && !(s.km > 3)) || (s.id in INFO);

const tag = (cls, t) => `<span class="sl-tag${cls}">${t}</span>`;
function item(s) {
  const x = INFO[s.id] || {}, water = x.agua || [];
  return `<li data-acceso="${x.acceso || ''}" data-agua="${water.join(' ')}"><a href="${esc(s.page || `/?t=${s.id}`)}"><b translate="no">${esc(s.area || s.section)}</b> <span translate="no">${esc(s.river)} · ${esc(s.section)}</span></a>
        <p>${[x.estado === 'cerrado' && tag(' no', 'Cerrado al público'), ACCESS[x.acceso] && tag(x.acceso === 'libre' ? ' ok' : '', ACCESS[x.acceso]), ...water.map((w) => tag(w === 'anual' ? ' ok' : '', WATER[w])), GATES[x.puertas] && tag('', GATES[x.puertas])].filter(Boolean).join(' ')}</p></li>`;
}

export function slalomBody(list) {
  const by = new Map();
  for (const s of list) { const c = s.country || '—'; if (!by.has(c)) by.set(c, []); by.get(c).push(s); }
  const rank = (c) => (FIRST.includes(c) ? FIRST.indexOf(c) : 9);
  const groups = [...by].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], 'es'));
  const name = (s) => s.area || s.section || '';
  return `<div class="chips sl-filter" role="group" aria-label="Filtrar los canales"><button type="button" class="chip" data-f="libre" aria-pressed="false">Acceso libre</button><button type="button" class="chip" data-f="anual" aria-pressed="false">Agua todo el año</button></div>
    ${groups.map(([c, l]) => `<section class="sl-group"><h2>${esc(c)}</h2><ul class="sl-list">${l.sort((a, b) => name(a).localeCompare(name(b), 'es')).map(item).join('')}</ul></section>`).join('\n    ')}
    <p class="idx-empty" hidden>No hay canales con esos filtros.</p>
    <p class="muted"><span>El acceso y el agua son de 2021: confirma antes de ir que el canal está abierto.</span> <span>Datos del</span> <a href="https://www.google.com/maps/d/viewer?mid=1vqV5BdnBzt8wJb90o0OFlQpimuM" target="_blank" rel="noopener">mapa de Fernando Alonso Gutiérrez</a><span>, con su permiso.</span></p>`;
}
