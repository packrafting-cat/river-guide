/**
 * Páginas en otros idiomas: /en/…, /ca/…, /fr/…, /it/…, /pl/… sirven la página en castellano traducida al
 * vuelo con HTMLRewriter y el diccionario /i18n/<idioma>.json (textos de la interfaz y de la hoja).
 * Lo que pinta el JavaScript lo traduce en el navegador /js/i18n-runtime.js con el mismo diccionario.
 */
import { makeTranslator, prefixPath, LANGS } from '../../public/js/i18n-core.js';
import { note } from './uso.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const dicts = new Map();

async function dictFor(env, lang, url) {
  const c = dicts.get(lang);
  if (c && Date.now() - c.at < 300e3) return c.tr;
  const r = await env.ASSETS.fetch(new URL(`/i18n/${lang}.json`, url));
  const d = r.ok ? await r.json() : {};
  const tr = makeTranslator(d);
  dicts.set(lang, { at: Date.now(), tr });
  return tr;
}

export async function onRequest(ctx) {
  const { request, env } = ctx;
  note(ctx);
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/(en|ca|fr|it|pl)(\/.*|$)/);
  if (!m) return env.ASSETS.fetch(request);
  const lang = m[1];
  const rest = m[2] || '/';
  if (!m[2]) return Response.redirect(`${url.origin}/${lang}/${url.search}`, 301);
  const res = await env.ASSETS.fetch(new Request(new URL(rest + url.search, url), request));

  // Redirecciones internas (p. ej. /rios/x → /rios/x/): mantener el prefijo.
  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get('location') || '';
    const h = new Headers(res.headers);
    const l = loc.startsWith('/') ? loc : loc.replace(url.origin, '');
    if (l.startsWith('/')) h.set('location', `/${lang}${l}`);
    return new Response(null, { status: res.status, headers: h });
  }
  if (!(res.headers.get('content-type') || '').includes('text/html')) return res;

  const tr = await dictFor(env, lang, url);
  const alt = (l) => `${SITE}${l === 'es' ? '' : `/${l}`}${rest}`;
  let buf = '';
  let skip = 0;
  const attrs = ['title', 'placeholder', 'aria-label', 'alt'];
  const rewriter = new HTMLRewriter()
    .on('html', { element(e) { e.setAttribute('lang', lang); } })
    .on('head', {
      element(e) {
        e.append(`<script>window.RG_LANG=${JSON.stringify(lang)}</script>`
          + `<link rel="preload" href="/i18n/${lang}.json" as="fetch" crossorigin>`
          + `<script src="/js/i18n-runtime.js?v=2" defer></script>`
          + LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${alt(l)}">`).join('')
          + `<link rel="alternate" hreflang="x-default" href="${alt('es')}">`, { html: true });
      },
    })
    .on('link[rel="canonical"]', { element(e) { e.setAttribute('href', alt(lang)); } })
    .on('link[rel="alternate"][hreflang]', { element(e) { e.remove(); } })
    .on('meta[property="og:url"]', { element(e) { e.setAttribute('content', alt(lang)); } })
    .on('meta[name="description"], meta[property="og:title"], meta[property="og:description"], meta[name="twitter:title"], meta[name="twitter:description"]', {
      element(e) { const v = e.getAttribute('content'); if (v) e.setAttribute('content', tr.text(v)); },
    })
    .on('meta[property="og:locale"]', { element(e) { e.setAttribute('content', { en: 'en_GB', ca: 'ca_ES', fr: 'fr_FR', it: 'it_IT', pl: 'pl_PL' }[lang]); } })
    .on('[title], [placeholder], [aria-label], [alt]', {
      element(e) { for (const a of attrs) { const v = e.getAttribute(a); if (v) { const t = tr.text(v); if (t !== v) e.setAttribute(a, t); } } },
    })
    // El idioma del botón de la cabecera, ya escrito: así no parpadea «ES» hasta que carga el JavaScript.
    .on('.lang-btn', { element(e) { e.setInnerContent(`🌐 ${lang.toUpperCase()}`); } })
    .on('a[href]', { element(e) { const h = e.getAttribute('href'); const p = prefixPath(h, lang); if (p !== h) e.setAttribute('href', p); } })
    .on('script, style, textarea, code, pre', { element(e) { skip++; e.onEndTag(() => { skip--; }); } })
    .onDocument({
      text(chunk) {
        if (skip > 0) return;
        buf += chunk.text;
        if (!chunk.lastInTextNode) { chunk.remove(); return; }
        const full = buf; buf = '';
        chunk.replace(tr.html(full), { html: true });
      },
    });
  const out = rewriter.transform(res);
  const h = new Headers(out.headers);
  h.set('content-language', lang);
  h.set('cache-control', 'public, max-age=300');
  return new Response(out.body, { status: out.status, headers: h });
}
