// Sugerencias de embarque y desembarque para /proponer/ a partir del río, el país y el tramo ya escritos:
// los accesos de los tramos de la guía y los tramos de whitewater.guide con licencia abierta (/api/puntos).
// Del resto de fuentes (Eaux-Vives, RiverApp, Trail Code…) solo se enlaza la ficha: no dejan copiar sus datos.
import { loadIndex, findSections, riverKey } from '/js/tramo-existente.js?v=1';
import { lineKm } from '/js/point-picker.js?v=2';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'a', 'al', 'y', 'en', 'the', 'to', 'of', 'tramo', 'section', 'rio', 'river']);
const words = (s) => riverKey(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w));

/** Ordena los tramos externos: primero los que comparten palabras con el nombre del tramo escrito. */
export function rank(list, { section = '', near = [] } = {}) {
  const w = words(section);
  const score = (x) => { const n = words(`${x.name} ${x.region}`); return w.filter((t) => n.some((o) => o === t || (t.length > 4 && o.length > 4 && o.slice(0, 5) === t.slice(0, 5)))).length; };
  // Ríos con el mismo nombre en sitios distintos: si la guía ya tiene ese río en ese país, solo lo que esté cerca.
  const close = near.length ? list.filter((x) => near.some((p) => lineKm(p, x.start) < 250)) : list;
  return close.map((x) => ({ ...x, hits: score(x) })).sort((a, b) => b.hits - a.hits || a.name.localeCompare(b.name, 'es'));
}

/** Accesos (sin repetir a menos de 150 m) de los tramos de la guía de ese río. */
export function accesses(sections) {
  const out = [];
  for (const s of sections) for (const [p, name, what] of [[s.p, s.pi, 'Embarque'], [s.e, s.to, 'Desembarque']]) {
    if (!p) continue;
    const same = out.find((o) => lineKm(o.p, p) < 0.15);
    if (same) continue;
    out.push({ p, name: name || what, of: s.s });
  }
  return out;
}

async function otherLinks(section) {
  if (!section) return [];
  const s = await fetch(`/data/sections/${section.id}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const l = s?.links || {}, out = [];
  const host = [['Eaux-Vives', /eauxvives\.org/], ['Rivermap', /rivermap/], ['RiverApp', /riverapp/], ['The Trail Code', /thetrailcode/]];
  for (const [n, re] of host) { const u = Object.values(l).find((v) => typeof v === 'string' && /^https:/.test(v) && re.test(v)); if (u) out.push([n, u]); }
  return out;
}

/**
 * Pinta las sugerencias en box y los accesos de la guía en el mapa (picker.access).
 * onPick({ start, end, from, name }) al elegir un tramo entero.
 */
export async function mountSources(box, f, picker, onPick) {
  if (!box || !f.river) { if (box) box.innerHTML = ''; return; }
  const token = {}; box.rgToken = token;
  const alive = () => box.isConnected && box.rgToken === token;
  const own = findSections(await loadIndex(), { river: f.river, country: f.country }).river;
  if (!alive()) return;
  picker.access(accesses(own));
  box.innerHTML = '<p class="pp-src-load">Buscando puntos de este río en otras guías…</p>';
  // El nombre de la guía lleva los acentos bien puestos («Ésera»), y su buscador los distingue.
  const name = own[0]?.r || f.river;
  const [ext, links] = await Promise.all([
    fetch(`/api/puntos?rio=${encodeURIComponent(name)}`).then((r) => (r.ok ? r.json() : { sections: [] })).catch(() => ({ sections: [] })),
    otherLinks(own[0]),
  ]);
  if (!alive()) return;
  const list = rank(ext.sections || [], { section: f.section, near: own.map((s) => s.p).filter(Boolean) });
  const card = (x, i) => `<li><div><b>${esc(x.name || x.river)}</b><small>${[x.river, x.region].filter(Boolean).map(esc).join(' · ')}${x.km ? ` · ${String(x.km).replace('.', ',')} km` : ''}</small>
    <small><a href="${esc(x.url)}" target="_blank" rel="noopener">whitewater.guide</a> · <a href="${esc(x.licenseUrl)}" target="_blank" rel="noopener license">${esc(x.license)}</a></small></div>
    <button type="button" class="pp-btn alt" data-src="${i}">Usar</button></li>`;
  if (!list.length && !own.length && !links.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="pp-src">
    ${list.length ? `<b>${list[0].hits ? 'Puede que tu tramo sea uno de estos' : 'Tramos de este río en otras guías'}</b><p>Pulsa «Usar» para poner sus dos puntos en el mapa. Después puedes moverlos.</p>
      <ul>${list.slice(0, 3).map(card).join('')}</ul>${list.length > 3 ? `<details><summary>Ver más tramos</summary><ul>${list.slice(3).map((x, i) => card(x, i + 3)).join('')}</ul></details>` : ''}` : ''}
    ${own.length ? '<p>Los puntos amarillos del mapa son accesos de tramos de la guía: toca uno para usarlo.</p>' : ''}
    ${links.length ? `<p class="pp-src-links"><span>Consúltalo también en:</span> ${links.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${n}</a>`).join(' ')}</p>` : ''}</div>`;
  box.onclick = (e) => {
    const b = e.target.closest('[data-src]');
    if (!b) return;
    const x = list[+b.dataset.src];
    box.querySelectorAll('[data-src]').forEach((o) => { o.textContent = o === b ? '✓ Puesto' : 'Usar'; });
    onPick({ start: x.start, end: x.end, from: `whitewater.guide · ${x.river} · ${x.name} (${x.license}) ${x.url}` });
  };
}

/** Si al final los puntos están lejos de los sugeridos, ya no vienen de esa fuente. */
export function keepSource(f, picked) {
  if (!f.pointsFrom || !picked) return;
  const p = (k) => [+f[`${k}Lat`], +f[`${k}Lon`]];
  if (lineKm(p('start'), picked.start) > 0.5 && lineKm(p('end'), picked.end) > 0.5) delete f.pointsFrom;
}
