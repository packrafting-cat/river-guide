// Sugerencias de embarque y desembarque para /proponer/ a partir del río, el país y el tramo ya escritos:
// los accesos de los tramos de la guía y los tramos de whitewater.guide con licencia abierta (/api/puntos).
// Del resto de fuentes (Eaux-Vives, RiverApp, Trail Code…) solo se enlaza la ficha: no dejan copiar sus datos.
import { loadIndex, findSections, riverKey, isRm } from '/js/tramo-existente.js?v=5';
import { lineKm } from '/js/point-picker.js?v=2';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'a', 'al', 'y', 'en', 'the', 'to', 'of', 'tramo', 'section', 'rio', 'river']);
const words = (s) => riverKey(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w));

/** Fuentes de la propuesta: una línea «Nombre · Tramo URL» por enlace (en la ficha salen como fuentes). */
export const sourceList = (f) => String(f.sources || '').split('\n').map((l) => l.match(/^(.*?)\s+(https:\/\/\S+)$/)).filter(Boolean).map((m) => ({ name: m[1], url: m[2] }));
export function setSource(f, add, drop) {
  const list = sourceList(f).filter((x) => x.url !== drop?.url && x.url !== add?.url);
  if (add) list.push(add);
  if (list.length) f.sources = list.slice(-6).map((x) => `${x.name.replace(/\s+/g, ' ').slice(0, 140)} ${x.url}`).join('\n'); else delete f.sources;
}

const getPoints = (name) => fetch(`/api/puntos?rio=${encodeURIComponent(name)}`).then((r) => (r.ok ? r.json() : { sections: [] })).catch(() => ({ sections: [] }));
let riversIndex = null;
const loadRivers = () => (riversIndex ||= fetch('/data/fuentes-rios.json').then((r) => (r.ok ? r.json() : { rivers: {} })).catch(() => ({ rivers: {} })));
/** «P4» no dice nada solo: se enseña «Ésera · P4» y va detrás de los que tienen nombre. */
const isCode = (name) => /^[a-z]{0,2}\d{1,2}\b/i.test(name);
export const fullName = (river, name) => (isCode(name) ? `${river} · ${name}` : name);
export const byName = (list) => [...list].sort((a, b) => isCode(a.name) - isCode(b.name));
const NAMES = { ev: 'Eaux-Vives', tc: 'The Trail Code' };

/**
 * Tramos de ese río en otras guías que la nuestra no tiene. Busca sin bloquear: pinta el aviso al momento
 * y cada resultado cuando llega. onPick(tramo | null) al elegir o quitar uno.
 */
export async function mountDiscovery(box, f, picked, onPick) {
  if (!box) return;
  const token = {}; box.rgToken = token;
  const alive = () => box.isConnected && box.rgToken === token;
  if (riverKey(f.river).length < 2) { box.innerHTML = ''; return; }
  box.innerHTML = '<p class="pp-src-load"><i class="pp-spin" aria-hidden="true"></i> <span>Buscando tramos en nuestras fuentes habituales: whitewater.guide, Eaux-Vives y The Trail Code… Puedes seguir mientras tanto.</span></p>';
  const index = await loadIndex(), key = riverKey(f.river);
  const own = findSections(index, { river: f.river, country: f.country }).river;
  // «Es otro río, en otro país»: lo de los tramos de la guía ya no sirve para situarlo.
  const near = f._other === key ? [] : own.map((s) => s.p).filter(Boolean);
  const far = f._other === key ? findSections(index, { river: f.river }).river.map((s) => s.p).filter(Boolean) : [];
  const first = getPoints(own[0]?.r || f.river).then((d) => rank(d.sections || [], { section: f.section, near })
      .filter((x) => !far.some((p) => lineKm(p, x.start) < 250) && !findSections(index, { start: x.start, end: x.end }).same.length)
      .map((x) => ({ src: 'whitewater.guide', name: x.name || x.river, info: [x.region, x.km && `${String(x.km).replace('.', ',')} km`, x.grade].filter(Boolean).join(' · '), url: x.url, license: x.license, licenseUrl: x.licenseUrl, start: x.start, end: x.end, km: x.km, grade: x.grade })));
  // Primero whitewater.guide, que rellena más datos: las demás esperan un momento para que la lista no salte.
  const jobs = [first, Promise.race([first.catch(() => {}), new Promise((r) => setTimeout(r, 1500))]).then(loadRivers)
    .then((d) => byName((d.rivers?.[key] || []).map(([s, name, path, country]) => ({ src: NAMES[s], name, info: country || '', url: (d.bases?.[s] || '') + path }))))];
  const found = [];
  let left = jobs.length;
  const draw = () => {
    if (!alive()) return;
    const add = found.filter((x) => x.name), pages = found.filter((x) => !x.name);
    const item = (x) => { const on = picked()?.url === x.url; return `<li><div><b>${esc(fullName(f.river, x.name))}</b>${x.info ? `<small>${esc(x.info)}</small>` : ''}<small><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.src)}</a>${x.license ? ` · <a href="${esc(x.licenseUrl)}" target="_blank" rel="noopener license">${esc(x.license)}</a>` : ''}</small></div>
      <button type="button" class="pp-btn alt" data-add="${found.indexOf(x)}" aria-pressed="${on}">${on ? '✓ Elegido' : 'Elegir'}</button></li>`; };
    box.innerHTML = `${left ? '<p class="pp-src-load"><i class="pp-spin" aria-hidden="true"></i> <span>Seguimos buscando…</span></p>' : ''}
      ${add.length ? `<div class="pp-src"><b>Tramos de este río en otras guías</b><p>Si el tuyo no está en la nuestra, elígelo y rellenamos lo que sepamos. La guía de la que sale quedará como fuente.</p><ul>${add.slice(0, 4).map(item).join('')}</ul>${add.length > 4 ? `<details${add.slice(4).some((x) => picked()?.url === x.url) ? ' open' : ''}><summary>Ver más tramos</summary><ul>${add.slice(4).map(item).join('')}</ul></details>` : ''}</div>` : ''}
      ${pages.length ? `<p class="pp-src-links"><span>Consúltalo también en:</span> ${pages.slice(0, 4).map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.src)}${x.info ? ` (${esc(x.info)})` : ''}</a>`).join(' ')}</p>` : ''}
      ${!left && !found.length ? '<p class="pp-src-load">No hemos encontrado más tramos de este río en otras guías. Sigue y lo añadimos contigo.</p>' : ''}`;
  };
  box.onclick = (e) => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    const x = found[+b.dataset.add];
    onPick(picked()?.url === x.url ? null : x);
    draw();
    box.querySelector(`[data-add="${b.dataset.add}"]`)?.focus({ preventScroll: true });
  };
  for (const j of jobs) j.then((l) => found.push(...l)).catch(() => {}).finally(() => { left--; draw(); });
}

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
  // Los accesos que se copian con un toque son solo los nuestros: los de RiverMap tienen otra licencia y van con su fuente.
  const own = findSections(await loadIndex(), { river: f.river, country: f.country }).river.filter((s) => !isRm(s));
  if (!alive()) return;
  picker.access(accesses(own));
  if (f.startLat && f.endLat) { box.innerHTML = ''; return; } // ya hay puntos (p. ej. del tramo elegido en el primer paso)
  box.innerHTML = '<p class="pp-src-load">Buscando puntos de este río en otras guías…</p>';
  // El nombre de la guía lleva los acentos bien puestos («Ésera»), y su buscador los distingue.
  const name = own[0]?.r || f.river;
  const [ext, links] = await Promise.all([
    getPoints(name),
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
    onPick({ start: x.start, end: x.end, from: `whitewater.guide · ${x.river} · ${x.name} (${x.license}) ${x.url}`, source: { name: `whitewater.guide · ${x.river} · ${x.name}`, url: x.url } });
  };
}

/** Si al final los puntos están lejos de los sugeridos, ya no vienen de esa fuente. */
export function keepSource(f, picked) {
  if (!f.pointsFrom || !picked) return;
  const p = (k) => [+f[`${k}Lat`], +f[`${k}Lon`]];
  if (lineKm(p('start'), picked.start) > 0.5 && lineKm(p('end'), picked.end) > 0.5) delete f.pointsFrom;
}
