import { placePath, countryList, regionCountries } from './places.js';
import { colorFor } from './config.js';
import { loadIndex, stars, esc } from './data.js';

const fmt = new Intl.NumberFormat('es-ES');
const mapLink = (p) => '/?' + new URLSearchParams(p).toString();
// 56 · País y región llevan a su página (con el mapa filtrado dentro).
const placeLink = (p) => placePath(p.pais, p.region);

(async function init() {
  const [list, meta] = await Promise.all([
    loadIndex(),
    fetch('/data/meta.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  const visible = list.filter((s) => s.ok);

  // Estadísticas
  const counts = meta?.counts || {
    sections: visible.length,
    rivers: new Set(visible.map((s) => `${s.c}|${s.r}`)).size,
    countries: new Set(visible.flatMap((s) => countryList(s.c, s.cs))).size,
    km: Math.round(visible.reduce((a, s) => a + (s.k || 0), 0)),
  };
  counts.sections = visible.length;
  counts.rivers = new Set(visible.map((s) => `${s.c}|${s.r}`)).size;
  counts.countries = new Set(visible.flatMap((s) => countryList(s.c, s.cs))).size;
  document.querySelectorAll('#stats [data-k]').forEach((el) => { el.textContent = fmt.format(counts[el.dataset.k] ?? 0); });
  if (meta?.generatedAt) {
    document.getElementById('updated').textContent =
      `Datos actualizados el ${new Date(meta.generatedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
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
  const countries = [...byCountry].sort((a, b) => b[1].n - a[1].n);
  document.getElementById('countries').innerHTML = countries.map(([name, c]) => `
    <article class="country">
      <a class="country-head" href="${placeLink({ pais: name })}">
        <h3>${esc(name)}</h3>
        <span>${c.n} tramos · ${c.rivers.size} ríos</span>
      </a>
      ${c.regions.size ? `<ul>${[...c.regions].sort((a, b) => b[1] - a[1]).map(([rg, n]) =>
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
