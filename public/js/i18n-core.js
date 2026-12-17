// Núcleo del traductor (lo usan el servidor —Pages Functions— y el navegador).
// Diccionario: { "texto en castellano": "traducción" }. Claves que empiezan por «~» son patrones:
//   "~{n} tramos": "{n} sections"  ({n} = número; {x} = cualquier texto, que también se traduce).
export const LANGS = ['es', 'en', 'ca', 'fr', 'it'];
export const LANG_NAMES = { es: 'Castellano', en: 'English', ca: 'Català', fr: 'Français', it: 'Italiano' };

// Rutas internas que no son páginas (no llevan prefijo de idioma).
const NOT_PAGES = /^\/(api|data|js|css|img|fonts|vendor|admin|i18n)\/|^\/(favicon|sw\.js|manifest|feed\.xml|sitemap\.xml|robots\.txt)/;
export function prefixPath(href, lang) {
  if (!href || lang === 'es' || !href.startsWith('/') || href.startsWith('//')) return href;
  if (NOT_PAGES.test(href) || new RegExp(`^/(${LANGS.join('|')})(/|$)`).test(href)) return href;
  return `/${lang}${href}`;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const decode = (s) => s.replace(/&nbsp;/g, '\u00a0').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function makeTranslator(dict) {
  const exact = new Map();
  const patterns = [];
  for (const [k, v] of Object.entries(dict || {})) {
    if (!v) continue;
    if (k.startsWith('~')) {
      const names = [];
      const src = k.slice(1).replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(n|x|y)\}/g, (_, n) => { names.push(n); return n === 'n' ? '(\\d[\\d.,]*)' : '(.+?)'; });
      patterns.push({ re: new RegExp(`^${src}$`), names, out: v });
    } else exact.set(k, v);
  }
  const norm = (s) => s.replace(/\s+/g, ' ').trim();

  function one(t, depth = 0) {
    if (!t) return t;
    const hit = exact.get(t);
    if (hit) return hit;
    if (depth > 2) return t;
    for (const p of patterns) {
      const m = t.match(p.re);
      if (!m) continue;
      let out = p.out;
      p.names.forEach((n, i) => { const val = m[i + 1]; out = out.replace(`{${n}}`, n === 'n' ? val : one(val, depth + 1)); });
      return out;
    }
    // Compuestos: «Cataluña, España · 25 km», «España › Zaragoza».
    for (const sep of [' · ', ' › ', ' | ']) {
      if (t.includes(sep)) {
        const parts = t.split(sep);
        const tr = parts.map((x) => one(x.trim(), depth + 1));
        if (tr.some((x, i) => x !== parts[i].trim())) return tr.join(sep);
      }
    }
    if (t.includes(', ')) {
      const parts = t.split(', ');
      const tr = parts.map((x) => exact.get(x) || x);
      if (tr.some((x, i) => x !== parts[i])) return tr.join(', ');
    }
    return t;
  }

  /** Traduce un texto plano conservando los espacios de los extremos. */
  function text(s) {
    const t = norm(s);
    if (!t || !/[A-Za-zÀ-ÿ]/.test(t)) return s;
    const tr = one(t);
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
