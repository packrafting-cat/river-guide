// Selector de país: desplegable que se filtra al escribir (sin acentos y en cualquiera de los idiomas de la
// guía). Se guarda siempre el nombre en castellano, que es el de la hoja, y se enseña en el idioma de la página.
const CODES = 'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FO FR GA GB GD GE GF GH GL GM GN GQ GR GT GW GY HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NZ OM PA PE PF PG PH PK PL PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW'.split(' ');
const LANGS = ['es', 'en', 'ca', 'fr', 'it'];
// Otros nombres que la gente escribe.
const ALIAS = { US: 'EEUU, EE. UU., USA, Norteamérica', GB: 'UK, Inglaterra, England, Gales, Wales, Gran Bretaña, Great Britain', NL: 'Holanda, Holland', CZ: 'República Checa, Czech Republic', BA: 'Bosnia', MK: 'Macedonia', MM: 'Birmania', CI: 'Costa de Marfil', TR: 'Turquía, Turkey' };
// En la guía, Catalunya y Escocia también son países.
const OWN = [['Catalunya', 'Catalonia', 'Catalunya', 'Catalogne', 'Catalogna', 'Cataluña'], ['Escocia', 'Scotland', 'Escòcia', 'Écosse', 'Scozia']];
// Los que más salen en la guía, primero mientras no se escribe nada.
const FIRST = ['España', 'Francia', 'Catalunya', 'Italia', 'Portugal', 'Reino Unido', 'Escocia', 'Suiza', 'Austria', 'Eslovenia', 'Georgia', 'Montenegro', 'Bosnia y Herzegovina', 'Grecia', 'Noruega', 'Suecia', 'Marruecos', 'Estados Unidos'];

const key = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const lang = () => Math.max(0, LANGS.indexOf(globalThis.RG_LANG || 'es'));

let list = null;
/** [{ es, names: [es, en, ca, fr, it], keys }] */
export function countries() {
  if (list) return list;
  const dn = LANGS.map((l) => { try { return new Intl.DisplayNames([l], { type: 'region' }); } catch { return null; } });
  const all = CODES.map((c) => { const names = dn.map((d) => d?.of(c) || c); return { es: names[0], names, more: (ALIAS[c] || '').split(', ').filter(Boolean) }; });
  for (const [es, en, ca, fr, it, ...more] of OWN) all.push({ es, names: [es, en, ca, fr, it], more });
  list = all.map((c) => ({ ...c, keys: [...new Set([...c.names, ...c.more].map(key))] }));
  return list;
}

/** Nombre como va en la hoja; si no es un país de la lista (p. ej. «Suiza-Francia»), el texto tal cual. */
export function canonicalCountry(text) {
  const k = key(text);
  return (k && countries().find((c) => c.keys.includes(k))?.es) || String(text || '').trim();
}
export const countryLabel = (es) => countries().find((c) => c.es === es)?.names[lang()] || es || '';

/** Primero los que empiezan por lo escrito, luego los que tienen una palabra que empieza así. */
export function searchCountries(text) {
  const k = key(text), n = lang(), all = countries();
  const byName = (a, b) => a.names[n].localeCompare(b.names[n], LANGS[n]);
  if (!k) return [...FIRST.map((es) => all.find((c) => c.es === es)).filter(Boolean), ...all.filter((c) => !FIRST.includes(c.es)).sort(byName)];
  const rank = (c) => (key(c.names[n]).startsWith(k) ? 0 : c.keys.some((x) => x.startsWith(k)) ? 1 : c.keys.some((x) => ` ${x}`.includes(` ${k}`)) ? 2 : 9);
  return all.map((c) => [rank(c), c]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0] || byName(a[1], b[1])).map(([, c]) => c);
}

let seq = 0;
/** Convierte un <input> o un texto editable en desplegable con filtro. Lanza «input» y «change» al elegir. */
export function countryPicker(el) {
  const isInput = 'value' in el;
  const get = () => (isInput ? el.value : el.textContent);
  const put = (v) => { if (isInput) el.value = v; else el.textContent = v; };
  const fire = (t) => el.dispatchEvent(new Event(t, { bubbles: true }));
  const id = `pais-${++seq}`;
  for (const [k, v] of Object.entries({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': id, autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false' })) el.setAttribute(k, v);
  if (!el.closest('label')) el.setAttribute('aria-label', 'País');
  let box = null, items = [], at = -1;

  const close = () => { box?.remove(); box = null; at = -1; el.setAttribute('aria-expanded', 'false'); el.removeAttribute('aria-activedescendant'); };
  const place = () => {
    if (!box) return;
    const r = el.getBoundingClientRect(), w = Math.min(Math.max(r.width, 260), innerWidth - 24);
    box.style.width = `${w}px`;
    box.style.left = `${Math.max(12, Math.min(r.left, innerWidth - w - 12)) + scrollX}px`;
    box.style.top = `${r.bottom + 4 + scrollY}px`;
  };
  const mark = (n) => {
    if (!box || !items.length) return;
    at = (n + items.length) % items.length;
    [...box.children].forEach((o, i) => o.setAttribute('aria-selected', String(i === at)));
    const o = box.children[at];
    el.setAttribute('aria-activedescendant', o.id);
    if (o.offsetTop < box.scrollTop) box.scrollTop = o.offsetTop;
    else if (o.offsetTop + o.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = o.offsetTop + o.offsetHeight - box.clientHeight;
  };
  const choose = (c) => {
    put(c.names[lang()]);
    close(); fire('input'); close(); fire('change');
    if (!isInput) { const s = getSelection(); s.selectAllChildren(el); s.collapseToEnd(); }
  };
  const open = (text) => {
    items = searchCountries(text);
    if (!box) { box = document.createElement('ul'); box.id = id; box.className = 'pais-list'; box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', 'País'); document.body.appendChild(box); box.addEventListener('mousedown', (e) => e.preventDefault()); }
    box.replaceChildren(...items.map((c, i) => {
      const o = document.createElement('li');
      o.id = `${id}-${i}`; o.setAttribute('role', 'option'); o.setAttribute('aria-selected', 'false'); o.textContent = c.names[lang()];
      o.addEventListener('click', () => choose(c));
      return o;
    }));
    if (!items.length) { const o = document.createElement('li'); o.className = 'none'; o.setAttribute('role', 'presentation'); o.textContent = 'Ningún país coincide'; box.appendChild(o); }
    box.scrollTop = 0; at = -1; el.removeAttribute('aria-activedescendant');
    el.setAttribute('aria-expanded', 'true');
    place();
    if (text && items.length) mark(0);
  };
  // Con un país ya puesto se abre la lista entera, para poder cambiarlo.
  const locked = () => el.readOnly || el.getAttribute('contenteditable') === 'false';
  const openAll = () => { if (!box && !locked()) open(countries().some((c) => c.keys.includes(key(get()))) ? '' : get()); };
  el.addEventListener('focus', openAll);
  el.addEventListener('click', openAll);
  el.addEventListener('input', (e) => { if (e.isTrusted && !locked()) open(get()); });
  el.addEventListener('keydown', (e) => {
    if (locked()) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!box) openAll(); mark(at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (box && at >= 0) choose(items[at]); else close(); }
    else if (e.key === 'Escape' && box) { e.stopPropagation(); close(); }
  });
  el.addEventListener('blur', () => {
    close();
    // «espana» o «Spain» → el nombre bien escrito.
    const t = get().trim(), v = countryLabel(canonicalCountry(t));
    if (v !== t) { put(v); fire('input'); fire('change'); close(); }
  });
  addEventListener('resize', place);
}
