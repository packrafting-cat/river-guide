// Núcleo del traductor (lo usan el servidor —Pages Functions— y el navegador).
// Diccionario: { "texto en castellano": "traducción" }. Claves que empiezan por «~» son patrones:
//   "~{n} tramos": "{n} sections"  ({n} = número; {x} = cualquier texto, que también se traduce).
//   Plural con tres formas (polaco), en la traducción: "{n} {n:odcinek|odcinki|odcinków}" → 1 odcinek, 2 odcinki, 5 odcinków.
export const LANGS = ['es', 'en', 'ca', 'fr', 'it', 'pl'];
export const LANG_NAMES = { es: 'Castellano', en: 'English', ca: 'Català', fr: 'Français', it: 'Italiano', pl: 'Polski' };

// Rutas internas que no son páginas (no llevan prefijo de idioma).
const NOT_PAGES = /^\/(api|data|js|css|img|fonts|vendor|admin|i18n)\/|^\/(favicon|sw\.js|manifest|feed\.xml|sitemap[\w-]*\.xml|robots\.txt)/;
export function prefixPath(href, lang) {
  if (!href || lang === 'es' || !href.startsWith('/') || href.startsWith('//')) return href;
  if (NOT_PAGES.test(href) || new RegExp(`^/(${LANGS.join('|')})(/|$)`).test(href)) return href;
  return `/${lang}${href}`;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const decode = (s) => s.replace(/&nbsp;/g, '\u00a0').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Qué forma del plural polaco toca: 0 (1), 1 (2–4, 22–24…) o 2 (el resto). «1.116» es mil ciento dieciséis; con decimales, la 2. */
export function pluralForm(value) {
  const s = String(value).replace(/[.,]$/, '');
  if (/,/.test(s)) return 2;
  const n = Number(s.replace(/\./g, ''));
  if (n === 1) return 0;
  return n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? 1 : 2;
}

export function makeTranslator(dict) {
  const exact = new Map();
  const patterns = [];
  const seen = new Map();
  for (const [k, v] of Object.entries(dict || {})) {
    if (!v) continue;
    if (k.startsWith('~')) {
      const names = [];
      const src = k.slice(1).replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(n|m|x|y|z)\}/g, (_, n) => { names.push(n); return n === 'n' || n === 'm' ? '(\\d[\\d.,]*)' : '(.+?)'; });
      patterns.push({ re: new RegExp(`^${src}$`), names, out: v, sep: /[·›|]/.test(k) });
    } else exact.set(k, v);
  }
  const norm = (s) => s.replace(/\s+/g, ' ').trim();

  function one(t, depth = 0) {
    if (!t) return t;
    const hit = exact.get(t);
    if (hit) return hit;
    if (depth > 2) return t;
    const tryPatterns = (sep) => {
      for (const p of patterns) {
        if (p.sep !== sep) continue;
        const m = t.match(p.re);
        if (!m) continue;
        let out = p.out;
        out = out.replace(/\{(n|m):([^|{}]*)\|([^|{}]*)\|([^{}]*)\}/g, (_, n, ...forms) => forms[pluralForm(m[p.names.indexOf(n) + 1])]);
        p.names.forEach((n, i) => { const val = m[i + 1]; out = out.replace(`{${n}}`, n === 'n' || n === 'm' ? val : one(val, depth + 1)); });
        return out;
      }
      return null;
    };
    // Primero los patrones que incluyen separadores («… · The River Guide»), luego los compuestos
    // («Cataluña, España · 25 km») y por último el resto de patrones.
    const withSep = tryPatterns(true);
    if (withSep !== null) return withSep;
    // Compuestos: «Cataluña, España · 25 km», «España › Zaragoza».
    for (const sep of [' · ', ' › ', ' | ']) {
      if (t.includes(sep)) {
        const parts = t.split(sep);
        const tr = parts.map((x) => one(x.trim(), depth + 1));
        if (tr.some((x, i) => x !== parts[i].trim())) return tr.join(sep);
      }
    }
    const plain = tryPatterns(false);
    if (plain !== null) return plain;
    // Listas de nombres («Cataluña, España»). Las frases largas no se trocean: quedarían a medio traducir.
    if (t.includes(', ') && t.split(', ').every((x) => x.length <= 40)) {
      const parts = t.split(', ');
      const tr = parts.map((x) => exact.get(x) || x);
      if (tr.some((x, i) => x !== parts[i])) return tr.join(', ');
    }
    // Textos recortados («Primeras palabras del texto…», en descripciones y avisos): se busca el texto
    // completo que empieza igual y se recorta su traducción a la misma longitud.
    if (t.length > 40 && t.endsWith('…')) {
      const head = t.slice(0, -1).trimEnd();
      for (const [k, v] of exact) if (k.startsWith(head)) return v.length <= t.length ? v : `${v.slice(0, t.length - 1).replace(/\s+\S*$/, '')}…`;
    }
    return t;
  }

  /** Traduce un texto plano conservando los espacios de los extremos. */
  function text(s) {
    const t = norm(s);
    if (!t || !/[A-Za-zÀ-ÿ]/.test(t)) return s;
    let tr = seen.get(t); // en los índices, los mismos textos salen cientos de veces
    if (tr === undefined) { tr = one(t); if (seen.size > 5000) seen.clear(); seen.set(t, tr); }
    if (tr === t) return s;
    const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
    return lead + tr + trail;
  }
  /** Igual, para texto tal y como viene en el HTML (con entidades). */
  function html(raw) {
    const plain = decode(raw);
    const tr = text(plain);
    return tr === plain ? raw : esc(tr);
  }
  return { text, html, has: (t) => exact.has(norm(t)) };
}
