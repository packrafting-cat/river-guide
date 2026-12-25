/**
 * /caudales/: cómo se decide el color del caudal y qué rangos faltan o no cuadran (Sergi, 25/12/2026). Se rehace en cada sincronización con
 * lo publicado, sin consultar ninguna web: un caso desaparece solo cuando se resuelve. La explicación tiene que decir lo mismo que
 * scripts/flow-ranges.mjs (orden de los rangos) y functions/api/flow (medidor que manda). Resumen corto: public/js/nota-caudal.js.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { FLOW_LEVELS } from '../public/js/flow-levels.js';

export const FLOW_TITLE = 'Caudales y rangos', FLOW_LEAD = 'Cómo sabemos si un río está en su punto y qué datos faltan por resolver.',
  FLOW_DESC = 'Cómo calcula The River Guide el estado de cada río según su caudal, de dónde salen los rangos de navegación y qué falta por resolver.';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt()};`);
const NAME = { Rivermap: 'RiverMap' }, name = (s) => NAME[s] || s;
const km = (a, b) => { const k = Math.PI / 180, x = (b[1] - a[1]) * k * Math.cos(((a[0] + b[0]) / 2) * k), y = (b[0] - a[0]) * k; return 6371 * Math.hypot(x, y); };
const near = (p, l) => Math.min(...l.map((q) => km(p, q)));
/** Puntos cada unos 150 m, para que dos trazados con distinto detalle se puedan comparar. */
const dense = (l) => { const o = []; for (let i = 0; i < l.length - 1; i++) { const n = Math.min(200, Math.max(1, Math.ceil(km(l[i], l[i + 1]) / 0.15))); for (let j = 0; j < n; j++) o.push([0, 1].map((k) => l[i][k] + ((l[i + 1][k] - l[i][k]) * j) / n)); } if (l.length) o.push(l.at(-1)); return o; };
/** Parte del recorrido `a` que va por el de `b` (0–1). */
const share = (a, b) => a.filter((p) => b.some((q) => Math.abs(p[0] - q[0]) < 0.004 && Math.abs(p[1] - q[1]) < 0.006 && km(p, q) < 0.2)).length / a.length;
const live = (s) => (s.flow?.stations || []).some((x) => x.api || x.src === 'saih-ebro');
const nf = (v) => (v == null ? '–' : String(+(+v).toFixed(2)).replace('.', ','));
const unit = (on) => (on === 'q' ? 'm³/s' : 'm');
const text = (r) => `${[r.min, r.gmin, r.gmax, r.max].map(nf).join(' / ')} ${unit(r.on)}`;
const KEYS = ['lw', 'mwMin', 'mw', 'mwMax', 'hw'];
/** ¿La zona ideal o el máximo de una fuente es más del doble que el de otra? */
export function disagree(ranges) {
  return ['q', 'h'].some((on) => {
    const R = ranges.filter((r) => r.on === on), far = (v) => { const p = v.filter((x) => x > 0); return p.length > 1 && Math.max(...p) / Math.min(...p) > 2; };
    return far(R.map((r) => (r.gmin != null ? (r.gmin + (r.gmax ?? r.gmin)) / 2 : r.min != null && r.max != null ? (r.min + r.max) / 2 : 0))) || far(R.map((r) => r.max));
  });
}
/** { ours, imported, sources, cases }. candidates y paths: extracto de RiverMap; tracks: tracks-all.json; doubt: rangos sin unidad de la hoja. */
export function analyse(sections, { imported = [], candidates = [], paths = {}, tracks = {}, doubt = {} } = {}) {
  const S = sections.filter((s) => s.verified && s.kind === 'river' && s.river), has = (s) => !!s.flow?.ranges?.length;
  const out = { ours: { n: S.length, ok: S.filter(has).length }, imported: { n: imported.length, ok: imported.filter(has).length }, sources: {}, rm: [], own: [], unit: [], cited: [], clash: [], none: [] };
  for (const s of S) for (const src of new Set((s.flow?.ranges || []).map((r) => r.src))) out.sources[src] = (out.sources[src] || 0) + 1;
  const line = new Map(S.map((s) => {
    const c = tracks[s.id]?.c, l = c?.length ? (Array.isArray(c[0]?.[0]) ? c.flat() : c) : null;
    return [s.id, l?.length > 1 && s.start && near(s.start, l) < 2 ? dense(l) : null]; // un trazado lejos del embarque es de otro sitio
  }));
  const rm = candidates.filter((x) => x.type === 'section' && x.flow?.units && KEYS.some((k) => x.flow[k] != null)).map((x) => ({ x, l: paths[x.uuid]?.length > 1 ? dense(paths[x.uuid]) : null }));
  const cover = (s, start, end, l) => {
    const a = line.get(s.id);
    const ends = km(s.start, start) < 1 && s.end && end && km(s.end, end) < 1.5;
    return Math.max(a && l ? share(a, l) : 0, ends ? 1 : 0);
  };
  for (const s of S) {
    if (has(s)) { if (disagree(s.flow.ranges)) out.clash.push({ s, rows: s.flow.ranges.map((r) => [name(r.src), text(r)]) }); continue; }
    const hit = (list, min) => list.filter((h) => h.c >= min).sort((a, b) => b.c - a.c).slice(0, 2);
    const a = s.start ? hit(rm.filter(({ x }) => km(s.start, x.p) < 60).map(({ x, l }) => ({ c: cover(s, x.p, x.e, l), x })), 0.4) : [];
    const b = s.start ? hit(S.filter((o) => o !== s && has(o) && o.start && km(s.start, o.start) < 60).map((o) => ({ c: cover(s, o.start, o.end, line.get(o.id)), o })), 0.7) : [];
    const said = [s.flow?.gauge, s.description, s.highlights].filter(Boolean).join(' ¶ ').match(/[^.;¶]*\d\s*(?:m³\/s|m3\/s)[^.;¶]*/i)?.[0].trim();
    if (b.length) out.own.push({ s, rows: b.map(({ c, o }) => [`${o.river} · ${o.section}`, text(o.flow.ranges[0]), c]) });
    else if (a.length) out.rm.push({ s, rows: a.map(({ c, x }) => [`RiverMap ${x.id}`, `${KEYS.map((k) => nf(x.flow[k])).join(' / ')} ${x.flow.units}`, c, x.url]) });
    else if (doubt[s.id]?.length) out.unit.push({ s, rows: doubt[s.id] });
    else if (said) out.cited.push({ s, said: said.slice(0, 200) });
    else if (live(s)) out.none.push({ s });
  }
  out.live = S.filter((s) => !has(s) && live(s)).length;
  return out;
}

const bar = (label, { n, ok }) => `<div class="cq-bar"><h3>${label}: ${n}</h3><progress max="${n || 1}" value="${ok}">${ok}</progress><p><span>${ok} con rango</span> · <span>${n - ok} sin rango</span></p></div>`;
const li = ({ s, rows = [], said }) => `<li><a href="${esc(s.page || `/?t=${s.id}`)}"><b>${esc(s.river)}</b> · <span>${esc(s.section)}</span></a>${rows.map(([who, v, c, url]) => `<small>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(who)}</a>` : `<span>${esc(who)}</span>`}: <span translate="no">${esc(v)}</span>${c != null && c < 0.95 ? ` · <span>cubre el ${Math.round(c * 100)} %</span>` : ''}</small>`).join('')}${said ? `<small>«<span>${esc(said)}</span>»</small>` : ''}<small><a href="/editar/?t=${encodeURIComponent(s.id)}#rango">Proponer un rango</a></small></li>`;
const group = (id, title, why, list) => (list.length ? `<details id="${id}"><summary><span>${title}</span> <b>${list.length}</b></summary><p>${why}</p><ul>${list.map(li).join('')}</ul></details>` : '');
export function flowMain(a) {
  const none = {};
  for (const x of a.none) (none[x.s.country || '—'] ||= []).push(x);
  return `<main class="wrap idx prv cq">
    <section class="sect" id="como"><h2>Cómo mostramos el caudal</h2><ol>
      <li>Leemos el medidor del tramo. Si no da un dato reciente y el tramo está en RiverMap, usamos el medidor de RiverMap.</li>
      <li><span>Comparamos esa lectura con un solo rango, y de ahí sale el color:</span><ul class="cq-levels">${FLOW_LEVELS.filter((l) => ['vlow', 'low', 'good', 'high', 'vhigh', 'norange'].includes(l.id)).map((l) => `<li><i style="background:${l.color}"></i><span><b>${l.label}</b>: <span>${l.title}</span></span></li>`).join('')}</ul></li>
      <li><span>Si hay varios rangos, usamos el primero de esta lista que sirva para esa lectura:</span><ol><li>Packrafting.cat o un libro, si tiene mínimo, ideal y máximo</li><li>RiverMap</li><li>whitewater.guide</li><li>RiverApp</li><li>Packrafting.cat o un libro, si está incompleto</li></ol></li>
      <li><span>Con «Rango según» puedes elegir otra fuente: en la leyenda del mapa, para todos los tramos; en una ficha, solo para ese. Los avisos siguen usando el primero.</span></li>
      <li id="combinado"><span>«Combinado» mezcla los rangos de un tramo: con tres o más, el valor central; con dos parecidos, la media; si no se parecen, el de la fuente que va primero en la lista. Si alguna fuente lo da por pasado, sale como mínimo «Alto».</span></li>
      <li>whitewater.guide y RiverApp dan un valor óptimo, no una zona ideal: la calculamos a medio camino entre ese valor y su mínimo y su máximo.</li></ol>
      <p><b>Es orientativo: comprueba el río antes de entrar.</b></p></section>
    <section class="sect" id="cuantos"><h2>Cuántos tramos tienen rango</h2>${bar('Tramos de la guía', a.ours)}${bar('Tramos importados de RiverMap', a.imported)}
      <h3>De dónde salen los rangos de la guía</h3><ul class="cq-src">${Object.entries(a.sources).sort((x, y) => y[1] - x[1]).map(([s, n]) => `<li><span>${esc(name(s))}</span> <b>${n}</b></li>`).join('')}</ul><p class="muted">Un tramo puede tener rangos de varias fuentes.</p></section>
    <section class="sect" id="resolver"><h2>Qué falta por resolver</h2><p>Si conoces alguno de estos ríos, propón un rango o corrígelo: lo revisamos antes de publicarlo.</p>
      ${group('no-coinciden', 'Las fuentes no coinciden', 'La zona ideal o el máximo de una fuente es más del doble que el de otra. Valores: mínimo, ideal desde, ideal hasta y máximo.', a.clash)}
      ${group('en-rivermap', 'RiverMap tiene un rango para parte o todo el tramo', 'Falta confirmar que es el mismo tramo y el mismo medidor. Valores: mínimo, ideal desde, medio, ideal hasta y máximo.', a.rm)}
      ${group('en-otro-tramo', 'Otro tramo de la guía pasa por ahí y tiene rango', 'Falta decidir si el rango vale también para este. Valores: mínimo, ideal desde, ideal hasta y máximo.', a.own)}
      ${group('sin-unidad', 'El rango no dice la unidad o no cuadra', 'No lo usamos: confundir metros con m³/s sería peligroso.', a.unit)}
      ${group('en-el-texto', 'La ficha cita un caudal, pero falta el rango', 'El dato se lee en el texto, pero no da color.', a.cited)}
      ${a.none.length ? `<details id="sin-rango"><summary><span>Tienen lectura, pero ningún rango</span> <b>${a.none.length}</b></summary><p>Sabemos cuánta agua llevan, pero no si es poca o mucha.</p>${Object.entries(none).sort((x, y) => y[1].length - x[1].length).map(([c, l]) => `<h3><span>${esc(c)}</span> <b>${l.length}</b></h3><ul>${l.map(li).join('')}</ul>`).join('')}</details>` : ''}
      <p class="muted">Esta lista se actualiza sola con los datos de la guía. De whitewater.guide y RiverApp solo tenemos los rangos que hemos recogido, no su base completa.</p></section>
    <section class="sect"><h2>Más información</h2><ul><li><a href="/fuentes/">Fuentes</a></li><li><a href="/reto/">Reto: pon nivel a tu río</a></li></ul></section>
  </main>

  `;
}
export async function flowData(publicDir, sections, imported) {
  const J = (f, d) => readFile(path.join(publicDir, 'data', f), 'utf8').then(JSON.parse).catch(() => d);
  const [c, p, tracks, doubt] = [await J('rivermap-candidatos.json', {}), await J('rivermap-trazados.json', {}), await J('tracks-all.json', {}), await J('rangos-dudosos.json', {})];
  return analyse(sections, { imported, candidates: c.sections || [], paths: p.paths || {}, tracks, doubt });
}
