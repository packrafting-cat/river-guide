// Lo que enseña /guia/ con los datos: cifras, países y mejor valorados. Sin DOM: lo escribe la compilación
// (scripts/build.mjs) en la página y, si no pasó por ella, el navegador (guia.js). Así siempre sale igual.
import { placePath, countryList, placesOf, countRivers, importedByCountry, importedMapHref } from './places.js';
import { colorFor } from './config.js';
import { mainZones, zoneHasPage } from './zonas.js';
import { stars, esc } from './data.js';

const big = (n) => n.toLocaleString('es-ES', { useGrouping: 'always' });
const mapLink = (p) => '/?' + new URLSearchParams(p).toString();
// 56 · País y región llevan a su página (con el mapa filtrado dentro).
const placeLink = (p) => placePath(p.pais, p.region);

const countriesOf = (list) => new Set(list.flatMap((s) => countryList(s.c, s.cs))).size;
export const totals = (list) => ({
  sections: list.length,
  rivers: countRivers(list.map((s) => s.r)),
  countries: countriesOf(list),
  km: Math.round(list.reduce((a, s) => a + (s.k || 0), 0)),
});

/** Cada cifra, con los importados (RiverMap y whitewater.guide) en un solo total: sin recuento por fuentes, que Sergi no quiere aquí. Un río o un país que está en varias no se repite. */
export function statsHtml(list, rm = []) {
  return Object.fromEntries(Object.entries(totals([...list.filter((s) => s.ok), ...rm])).map(([k, n]) => [k, big(n)]));
}

/** Países → regiones. Un tramo de Catalunya sale en España y en Catalunya (88). */
export function countriesHtml(list, rm = []) {
  const visible = list.filter((s) => s.ok), imported = importedByCountry(rm.filter((s) => !s.ww)), fromWw = importedByCountry(rm.filter((s) => s.ww));
  const byCountry = new Map();
  for (const s of visible) {
    const at = placesOf(s);
    for (const name of countryList(s.c, s.cs)) {
      if (!byCountry.has(name)) byCountry.set(name, { n: 0, rivers: new Set(), regions: new Map() });
      const c = byCountry.get(name);
      c.n++; c.rivers.add(s.r);
      for (const [n, z] of at) if (n === name) c.regions.set(z, [...(c.regions.get(z) || []), s]);
    }
  }
  // Los países que solo tienen tramos importados van al final, con su fuente.
  const countries = [...byCountry].sort((a, b) => b[1].n - a[1].n)
    .concat([...new Set([...imported.keys(), ...fromWw.keys()])].filter((c) => !byCountry.has(c)).map((c) => [c, null]));
  const rmRow = (name, from, source, label, icon) => {
    const x = from.get(name);
    return x ? `<a class="country-rm" href="${esc(importedMapHref(name, source))}" title="Verlos en el mapa"><img class="rm-ico" src="/img/fuentes/${icon}.png" alt="" width="14" height="14"><span>${x.n === 1 ? `1 tramo de ${label}` : `${big(x.n)} tramos de ${label}`}</span></a>` : '';
  };
  return countries.map(([name, c]) => `
    <article class="country">
      <a class="country-head" href="${placeLink({ pais: name })}">
        <h3>${esc(name)}</h3>
        <span>${c ? `${c.n} tramos · ${c.rivers.size} ríos` : 'Solo tramos importados'}</span>
      </a>
      ${rmRow(name, imported, 'rivermap', 'RiverMap', 'rivermap')}${rmRow(name, fromWw, 'wwguide', 'whitewater.guide', 'whitewater-guide')}
      ${c?.regions.size ? `<ul>${mainZones([...c.regions].filter(([z, l]) => zoneHasPage(z, l)), ([z]) => z).map(([z, l]) => [z, l.length]).sort((a, b) => b[1] - a[1]).map(([rg, n]) =>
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
