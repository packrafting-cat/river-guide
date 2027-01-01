// Lo que enseña /guia/ con los datos: cifras, países y mejor valorados. Sin DOM: lo escribe la compilación
// (scripts/build.mjs) en la página y, si no pasó por ella, el navegador (guia.js). Así siempre sale igual.
import { riverSlugOf, placePath, countryList, placesOf, countRivers } from './places.js';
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

/** Países → regiones, con un solo total de todas las fuentes. Regiones, por orden alfabético (Sergi, 1/1/2027). Un tramo de Catalunya sale en España y en Catalunya (88). */
export function countriesHtml(list, rm = []) {
  const byCountry = new Map(), imported = new Set(rm);
  for (const s of [...list.filter((x) => x.ok), ...rm]) {
    const own = !imported.has(s), at = placesOf(s);
    for (const name of countryList(s.c, s.cs)) {
      if (!byCountry.has(name)) byCountry.set(name, { n: 0, rivers: new Set(), regions: new Map() });
      const c = byCountry.get(name);
      c.n++; c.rivers.add(s.r);
      for (const [n, z] of at) if (n === name) { const r = c.regions.get(z) || { n: 0, own: [] }; r.n++; if (own) r.own.push(s); c.regions.set(z, r); }
    }
  }
  const by = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' });
  return [...byCountry].sort((a, b) => b[1].n - a[1].n || by(a[0], b[0])).map(([name, c]) => {
    const regions = mainZones([...c.regions].filter(([z, r]) => r.own.length && zoneHasPage(z, r.own)), ([z]) => z).sort((a, b) => by(a[0], b[0]));
    return `
    <article class="country">
      <a class="country-head" href="${placeLink({ pais: name })}">
        <h3>${esc(name)}</h3>
        <span>${c.n === 1 ? '1 tramo' : `${big(c.n)} tramos`} · ${c.rivers.size === 1 ? '1 río' : `${big(c.rivers.size)} ríos`}</span>
      </a>
      ${regions.length ? `<ul>${regions.map(([rg, r]) => `<li><a href="${placeLink({ pais: name, region: rg })}">${esc(rg)} <small>${big(r.n)}</small></a></li>`).join('')}</ul>` : ''}
    </article>`;
  }).join('');
}

/** Los ríos mejor valorados de un tipo (vp: paisaje, vw: aguas bravas): media de sus tramos, con tres o más valorados. Sin mar, lagos ni filas de dos ríos. */
export function topRivers(list, key, max = 8) {
  const by = new Map();
  for (const s of list) if (s.ok && s[key] && !['sea', 'lake'].includes(s.t) && !/ [+] /.test(s.r)) by.set(s.r, [...(by.get(s.r) || []), s]);
  return [...by].filter(([, l]) => l.length >= 3).map(([r, l]) => ({ r, n: l.length, mean: l.reduce((a, s) => a + s[key], 0) / l.length, countries: [...new Set(l.map((s) => s.c))] }))
    .sort((a, b) => b.mean - a.mean || b.n - a.n || a.r.localeCompare(b.r, 'es')).slice(0, max);
}
/** «Ríos top»: una lista por tipo. Vacío si no hay valoraciones. */
export function topRiversHtml(list) {
  const lists = [['vp', 'Por paisaje'], ['vw', 'Por aguas bravas']].map(([k, title]) => [title, topRivers(list, k)]).filter(([, l]) => l.length);
  if (!lists.length) return '';
  return `
      <h2>Ríos top</h2>
      <p class="sub">Media de las valoraciones de Packrafting.cat en ríos con tres tramos valorados o más.</p>
      <div class="tops">${lists.map(([title, l]) => `<div><h3>${title}</h3><ol class="toplist">${l.map((x, i) => `<li><a href="/rios/${riverSlugOf(x.r)}/"><b class="top-n">${i + 1}</b><span><b translate="no">${esc(x.r)}</b><small>${x.countries.map((c) => `<span>${esc(c)}</span>`).join(', ')} · <span>${x.n} tramos valorados</span></small></span><em><span aria-hidden="true">★</span> ${x.mean.toFixed(1).replace('.', ',')}</em></a></li>`).join('')}</ol></div>`).join('')}</div>`;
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
  out = put(out, /(<section [^>]*id="rios-top"[^>]*>)(<\/section>)/, (_, a, z) => a + topRiversHtml(list) + z);
  out = put(out, /(<ol id="top"[^>]*>)(<\/ol>)/, (_, a, z) => a + topHtml(list) + z);
  if (generatedAt) out = put(out, /(<p [^>]*id="updated"[^>]*>)(<\/p>)/, (_, a, z) => a + updatedText(generatedAt) + z);
  return missing ? null : out;
}
