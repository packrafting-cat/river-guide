// Derecha de la cabecera (café, idioma, «?», campana y cuenta) en el HTML de todas las páginas, para que se vea desde el
// primer momento y no al cargar el JavaScript. Tras cambiar algo aquí: node scripts/cabecera-html.mjs
// Los generadores copian la cabecera de guia/index.html, así que las páginas nuevas ya salen con ella.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const COFFEE = '<a class="nav-coffee" href="https://buymeacoffee.com/packrafting" target="_blank" rel="noopener" title="Invítanos a un café: apoya The River Guide" aria-label="Invítanos a un café">☕<span class="hide-sm"> Invítanos a un café</span></a>';
const LANG = '<span class="lang-sw" id="lang-sw"><button type="button" class="lang-btn" aria-haspopup="true" aria-expanded="false" title="Idioma / Language">🌐 ES</button></span>';
const HOW = '<a class="nav-how" href="/?bienvenida=1" title="Cómo funciona"><b aria-hidden="true">?</b><span>Cómo funciona</span></a>';
const BELL = '<button type="button" class="nav-bell" data-push title="Novedades y avisos" aria-label="Novedades y avisos"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a2.5 2.5 0 002.45-2h-4.9A2.5 2.5 0 0012 22zm7-6V11a7 7 0 00-5.5-6.84V3a1.5 1.5 0 00-3 0v1.16A7 7 0 005 11v5l-2 2v1h18v-1z"/></svg><b class="mz-num" aria-hidden="true" hidden></b></button>';
const ACCOUNT = '<div class="acct"><button type="button" class="acct-in" aria-haspopup="dialog">Entrar</button></div>';
const TOGGLE = '<button type="button" class="nav-toggle" aria-controls="mainnav" aria-expanded="false" aria-label="Menú"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="l1" d="M3 6h18"/><path class="l2" d="M3 12h18"/><path class="l3" d="M3 18h18"/></svg></button>';

/**
 * Se ejecuta antes de pintar, con lo que guardó este navegador la última vez: idioma, sitio de cada cosa según el ancho,
 * cuenta (iniciales y foto) y campana (sin leer y push). js/cabecera.js, mensajes.js y push.js lo ponen al día después.
 */
function first() {
  try {
    const bar = document.querySelector('.topbar'), $ = (s) => bar.querySelector(s), get = (k) => localStorage.getItem(k);
    const lang = (location.pathname.match(/^\/(en|ca|fr|it)(\/|$)/) || [])[1], nav = $('.mainnav'), bell = $('.nav-bell');
    if (lang && $('.lang-btn')) $('.lang-btn').textContent = '🌐 ' + lang.toUpperCase();
    if (!matchMedia('(min-width: 1641px)').matches) {
      ['.nav-how', '.lang-sw', matchMedia('(min-width: 720px)').matches ? '' : '.nav-coffee'].forEach((s) => { if (s && $(s)) nav.append($(s)); });
      bar.append(nav);
    }
    if (get('rg-con-cuenta') && get('rg-iniciales')) {
      const b = document.createElement('button'), f = document.createElement('span'), i = document.createElement('span');
      b.type = 'button'; b.className = 'acct-me'; f.className = 'acct-face'; i.translate = false; i.textContent = get('rg-iniciales');
      f.append(i); b.append(f); $('.acct').replaceChildren(b);
      const p = JSON.parse(sessionStorage.getItem('rg-foto') || '{}');
      if (p.url && p.id === get('rg-me')) { const m = new Image(); m.alt = ''; m.referrerPolicy = 'no-referrer'; m.src = p.url; f.replaceChildren(m); }
    }
    const n = get('rg-sin-leer');
    if (n) { $('.mz-num').textContent = n; $('.mz-num').hidden = false; }
    if (get('rg-push-on')) bell.classList.add('is-on');
  } catch { /* sin almacenamiento: queda «Entrar» */ }
}
export const SCRIPT = `<script>(${first.toString().replace(/\n\s*/g, ' ').replace(/ \/\* .*? \*\/ /, '')})()</script>`;

/** Pone la derecha de la cabecera al día en una página. Se puede repetir sin cambiar nada. */
export function withHeader(html) {
  const a = html.indexOf('<header class="topbar">'), z = html.indexOf('</header>', a);
  if (a < 0 || z < 0) return html;
  let h = html.slice(a, z);
  const full = h.includes('<a class="nav-coffee"'); // las de compras no llevan café, idioma ni «?»
  h = h.replace(/\s*<div class="nav-end">[\s\S]*$/, '\n')
    .replace(/\s*<span class="lang-sw"[^>]*><\/span>/, '').replace(/\s*<a class="nav-coffee"[\s\S]*?<\/a>/, '').replace(/\s*<button type="button" class="nav-bell"[\s\S]*?<\/button>/, '')
    .replace('<nav class="mainnav" aria-label', '<nav class="mainnav" id="mainnav" aria-label').trimEnd();
  const end = `<div class="nav-end">${full ? `${COFFEE}${LANG}${HOW}` : ''}${BELL}${ACCOUNT}</div>`;
  return `${html.slice(0, a)}${h}\n    ${end}\n    ${TOGGLE}\n    ${SCRIPT}\n  ${html.slice(z)}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../public', import.meta.url));
  const files = (await readdir(root, { recursive: true })).filter((f) => f.endsWith('.html'));
  let n = 0;
  for (const f of files) {
    const p = path.join(root, f), html = await readFile(p, 'utf8'), out = withHeader(html);
    if (out !== html) { await writeFile(p, out); n++; }
  }
  console.log(`${n} páginas con la cabecera al día`);
}
