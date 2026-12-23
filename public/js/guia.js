import { placePath, countryList, regionCountries, countRivers, importedByCountry, importedMapHref } from './places.js';
import { colorFor } from './config.js';
import { loadIndex, stars, esc } from './data.js';

const fmt = new Intl.NumberFormat('es-ES');
const big = (n) => n.toLocaleString('es-ES', { useGrouping: 'always' });
const mapLink = (p) => '/?' + new URLSearchParams(p).toString();
// 56 · País y región llevan a su página (con el mapa filtrado dentro).
const placeLink = (p) => placePath(p.pais, p.region);

(async function init() {
  const [list, meta, rm] = await Promise.all([
    // Los importados llegan aparte: si fallan, la página sale igual con lo nuestro.
    loadIndex(),
    fetch('/data/meta.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch('/data/rivermap.json').then((r) => (r.ok ? r.json() : null)).then((d) => d?.sections || []).catch(() => []),
  ]);
  const visible = list.filter((s) => s.ok);

  // Estadísticas
  const counts = meta?.counts || {
    sections: visible.length,
    rivers: countRivers(visible.map((s) => s.r)),
    countries: new Set(visible.flatMap((s) => countryList(s.c, s.cs))).size,
    km: Math.round(visible.reduce((a, s) => a + (s.k || 0), 0)),
  };
  counts.sections = visible.length;
  counts.rivers = countRivers(visible.map((s) => s.r));
  counts.countries = new Set(visible.flatMap((s) => countryList(s.c, s.cs))).size;
  counts.km = Math.round(visible.reduce((a, s) => a + (s.k || 0), 0));
  document.querySelectorAll('#stats [data-k]').forEach((el) => { el.textContent = fmt.format(counts[el.dataset.k] ?? 0); });
  if (meta?.generatedAt) {
    document.getElementById('updated').textContent =
      `Datos actualizados el ${new Date(meta.generatedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
  }

  const imported = importedByCountry(rm);
  // Con los importados, cada cifra es el total y debajo dice cuánto es de cada fuente. Un río o un país que está en las dos no se repite.
  if (rm.length) {
    const own = { ...counts };
    counts.sections += rm.length;
    counts.rivers = countRivers([...visible, ...rm].map((s) => s.r));
    counts.countries = new Set([...visible.flatMap((s) => countryList(s.c, s.cs)), ...imported.keys()]).size;
    counts.km = Math.round([...visible, ...rm].reduce((a, s) => a + (s.k || 0), 0));
    document.querySelectorAll('#stats [data-k]').forEach((el) => {
      const k = el.dataset.k, part = (label, n) => { const e = document.createElement('small'); e.append(Object.assign(document.createElement('span'), { textContent: label }), ` ${big(n)}`); return e; };
      el.replaceChildren(big(counts[k]), part('Guía', own[k]), part('RiverMap', counts[k] - own[k]));
    });
  }

  // Países → regiones. Un tramo de Catalunya sale en España y en Catalunya (88).
  const byCountry = new Map();
  for (const s of visible) {
    const inRegion = regionCountries(s.c, s.cs, s.rg);
    for (const name of countryList(s.c, s.cs)) {
      if (!byCountry.has(name)) byCountry.set(name, { n: 0, rivers: new Set(), regions: new Map() });
      const c = byCountry.get(name);
      c.n++; c.rivers.add(s.r);
      if (inRegion.includes(name)) c.regions.set(s.rg, (c.regions.get(s.rg) || 0) + 1);
    }
  }
  // Los países que solo tienen tramos de RiverMap van al final, con su fuente.
  const countries = [...byCountry].sort((a, b) => b[1].n - a[1].n)
    .concat([...imported.keys()].filter((c) => !byCountry.has(c)).map((c) => [c, null]));
  const rmRow = (name) => {
    const x = imported.get(name);
    return x ? `<a class="country-rm" href="${esc(importedMapHref(name))}" title="Verlos en el mapa"><img class="rm-ico" src="/img/fuentes/rivermap.png" alt="" width="14" height="14"><span>${x.n === 1 ? '1 tramo de RiverMap' : `${big(x.n)} tramos de RiverMap`}</span></a>` : '';
  };
  document.getElementById('countries').innerHTML = countries.map(([name, c]) => `
    <article class="country">
      <a class="country-head" href="${placeLink({ pais: name })}">
        <h3>${esc(name)}</h3>
        <span>${c ? `${c.n} tramos · ${c.rivers.size} ríos` : 'Solo tramos importados'}</span>
      </a>
      ${rmRow(name)}
      ${c?.regions.size ? `<ul>${[...c.regions].sort((a, b) => b[1] - a[1]).map(([rg, n]) =>
        `<li><a href="${placeLink({ pais: name, region: rg })}">${esc(rg)} <small>${n}</small></a></li>`).join('')}</ul>` : ''}
    </article>`).join('');

  // Mejor valorados con crónica
  const top = visible.filter((s) => s.b === 1 && s.v).sort((a, b) => b.v - a.v || (b.g1 || 0) - (a.g1 || 0)).slice(0, 12);
  document.getElementById('top').innerHTML = top.map((s) => `
    <li><a href="${mapLink({ t: s.id })}">
      <i style="background:${colorFor(s)}">${esc(s.g || '–')}</i>
      <span><b>${esc(s.r)}</b> · ${esc(s.s)}<small>${esc([s.rg, s.c].filter(Boolean).join(', '))}${s.k ? ` · ${String(s.k).replace('.', ',')} km` : ''}</small></span>
      <em>${stars(s.v)}</em>
    </a></li>`).join('');
})();
