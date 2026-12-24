// Lo que enseña /guia/ con los datos: cifras, países y mejor valorados. Sin DOM: lo escribe la compilación
// (scripts/build.mjs) en la página y, si no pasó por ella, el navegador (guia.js). Así siempre sale igual.
import { placePath, countryList, regionCountries, countRivers, importedByCountry, importedMapHref } from './places.js';
import { colorFor } from './config.js';
import { stars, esc } from './data.js';

const big = (n) => n.toLocaleString('es-ES', { useGrouping: 'always' });
const mapLink = (p) => '/?' + new URLSearchParams(p).toString();
// 56 · País y región llevan a su página (con el mapa filtrado dentro).
const placeLink = (p) => placePath(p.pais, p.region);

const countriesOf = (list) => new Set(list.flatMap((s) => countryList(s.c, s.cs))).size;
const totals = (list) => ({
  sections: list.length,
  rivers: countRivers(list.map((s) => s.r)),
  countries: countriesOf(list),
  km: Math.round(list.reduce((a, s) => a + (s.k || 0), 0)),
});

/** HTML de cada cifra. Con los importados es el total, y debajo dice cuánto es de cada fuente. Un río o un país que está en las dos no se repite. */
export function statsHtml(list, rm = []) {
  const visible = list.filter((s) => s.ok), own = totals(visible), all = totals([...visible, ...rm]);
  const part = (label, n) => `<small><span>${label}</span> ${big(n)}</small>`;
  return Object.fromEntries(Object.keys(all).map((k) => [k, big(all[k]) + (rm.length ? part('Guía', own[k]) + part('RiverMap', all[k] - own[k]) : '')]));
}

/** Países → regiones. Un tramo de Catalunya sale en España y en Catalunya (88). */
export function countriesHtml(list, rm = []) {
  const visible = list.filter((s) => s.ok), imported = importedByCountry(rm);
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
  return countries.map(([name, c]) => `
    <article class="country">
      <a class="country-head" href="${placeLink({ pais: name })}">
        <h3>${esc(name)}</h3>
        <span>${c ? `${c.n} tramos · ${c.rivers.size} ríos` : 'Solo tramos importados'}</span>
      </a>
      ${rmRow(name)}
      ${c?.regions.size ? `<ul>${[...c.regions].sort((a, b) => b[1] - a[1]).map(([rg, n]) =>
        `<li><a href="${placeLink({ pais: name, region: rg })}">${esc(rg)} <small>${n}</small></a></li>`).join('')}</ul>` : ''}
    </article>`).join('');
}

/** Mejor valorados con crónica. */
export function topHtml(list) {
  const top = list.filter((s) => s.ok && s.b === 1 && s.v).sort((a, b) => b.v - a.v || (b.g1 || 0) - (a.g1 || 0)).slice(0, 12);
  return top.map((s) => `
    <li><a href="${mapLink({ t: s.id })}">
      <i style="background:${colorFor(s)}">${esc(s.g || '–')}</i>
      <span><b>${esc(s.r)}</b> · ${esc(s.s)}<small>${esc([s.rg, s.c].filter(Boolean).join(', '))}${s.k ? ` · ${String(s.k).replace('.', ',')} km` : ''}</small></span>
      <em>${stars(s.v)}</em>
    </a></li>`).join('');
}

export const updatedText = (at) => `Datos actualizados el ${new Date(at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' })}.`;

/** Escribe todo en el HTML de /guia/. Si falta algún hueco, devuelve null y la página se queda como estaba. */
export function fillGuide(html, { list, rm = [], generatedAt }) {
  const stats = statsHtml(list, rm);
  let missing = false;
  const put = (s, re, fn) => { if (!re.test(s)) missing = true; return s.replace(re, fn); };
  let out = put(html, /(<dl [^>]*id="stats")[^>]*>/, (_, a) => `${a}>`); // sin aria-busy: guia.js no pide nada
  for (const k of Object.keys(stats)) out = put(out, new RegExp(`(<dd data-k="${k}">).*?(</dd>)`), (_, a, z) => a + stats[k] + z);
  out = put(out, /(<div id="countries"[^>]*>)(<\/div>)/, (_, a, z) => a + countriesHtml(list, rm) + z);
  out = put(out, /(<ol id="top"[^>]*>)(<\/ol>)/, (_, a, z) => a + topHtml(list) + z);
  if (generatedAt) out = put(out, /(<p [^>]*id="updated"[^>]*>)(<\/p>)/, (_, a, z) => a + updatedText(generatedAt) + z);
  return missing ? null : out;
}
