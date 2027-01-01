/**
 * Pantalla de carga de la app instalada: logo, packrafting.cat, lema y «Cargando…».
 *
 * La pantalla de arranque la pone Android y solo admite icono, nombre y color; dura hasta que la página pinta algo. Esta es lo
 * primero que pinta la página, con el mismo fondo, y tapa el resto hasta que está listo. Sale antes de que lleguen las hojas de
 * estilo y se quita sola en cuanto hay algo que ver debajo, pero dura al menos 0,9 s: una ficha completa ya trae su contenido
 * y, sin ese mínimo, no daba tiempo a verla (Sergi, 1/1/2027). Lo de debajo sigue cargando mientras tanto.
 *
 *  - Todas las páginas: la compilación (scripts/build.mjs) mete `loaderScript()` delante de la primera hoja de estilo. Solo hace
 *    algo en la app instalada y en la primera página de cada arranque (`rg-dentro` en sessionStorage).
 *  - Dice qué se abre: el tramo con su grado, km y región, o el título de la página. Sale del <title> y de la descripción.
 *  - /t/<id>/: `loaderMarkup()` va escrita en la página, con el nombre del tramo (sharePage, en site-pages.mjs).
 *  - /admin/: sigue hasta que la página tiene sus datos o pide entrar. session.js pone `rgEspera` y avisa con «rg:listo».
 *  - A los 8 segundos se quita pase lo que pase.
 *  - Para verla en un navegador: añadir ?carga=1 a cualquier dirección (dura 3 segundos).
 */
import ui from '../i18n/ui.mjs';
import { readFileSync } from 'node:fs';

const LOGO = readFileSync(new URL('../public/img/favicon.svg', import.meta.url), 'utf8').trim().replace('<svg ', '<svg aria-hidden="true" ');
const MOTTO = 'Rutas de packraft y kayak contadas por quienes las reman';
const LOADING = 'Cargando…';

const plText = JSON.parse(readFileSync(new URL('../i18n/pl/interfaz.json', import.meta.url), 'utf8'));
const texts = (es) => {
  const [, en, ca, fr, it] = ui.find(([k]) => k === es);
  return { es, en, ca, fr, it, pl: plText[es] };
};

export const LOADER_CSS = '#rg-carga{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:#0b2230;color:#fff;font:16px/1.4 system-ui,sans-serif;text-align:center;transition:opacity .18s}'
  + '#rg-carga>div{padding:24px;max-width:340px}#rg-carga svg{width:104px;height:104px}#rg-carga b,#rg-carga strong,#rg-carga em,#rg-carga span{display:block}'
  + '#rg-carga b{font-size:17px;font-weight:600;color:#b9d0da}#rg-carga strong{font-size:33px;line-height:1.2;font-weight:800;letter-spacing:-.5px;color:#ff7a2f}'
  + '#rg-carga em{margin-top:10px;font-style:normal;color:#e4eef2}#rg-carga .t{margin-top:22px;font-size:19px;font-weight:700}'
  + '#rg-carga .d{color:#b9d0da}#rg-carga i{display:block;width:200px;height:5px;margin:28px auto 10px;border-radius:5px;background:linear-gradient(90deg,#1d4354 30%,#5fd0c5 50%,#1d4354 70%) 0/300% 100%;animation:rgc 1.1s linear infinite}'
  + '#rg-carga .c{font-size:15px;color:#b9d0da}@keyframes rgc{from{background-position:100% 0}to{background-position:0 0}}@media (prefers-reduced-motion:reduce){#rg-carga i{animation:none;background:#5fd0c5}}';

/** `title` y `facts` ya vienen escapados. */
export const loaderMarkup = ({ motto = MOTTO, loading = LOADING, title = '', facts = '' } = {}) => `<div id="rg-carga" role="status" translate="no"><div>${LOGO}<b>The River Guide</b><strong>Packrafting.cat</strong><em>${motto}</em><span class="t">${title}</span><span class="d">${facts}</span><i></i><span class="c">${loading}</span></div></div>`;

/* Va como texto dentro de cada página: corta, sin dependencias y sin romper nada si falla. */
function boot(css, html, T) {
  try {
    var d = document, w = window, s = sessionStorage, force = /[?&]carga=1(&|$)/.test(location.search), t0 = Date.now(), over;
    var app = navigator.standalone === true || matchMedia('(display-mode:standalone),(display-mode:minimal-ui),(display-mode:fullscreen)').matches;
    var first = !s.getItem('rg-dentro'), name = (s.getItem('rg-tramo') || '').split('\n');
    s.setItem('rg-dentro', '1'); s.removeItem('rg-tramo');
    if (!(force || (app && first))) return;
    // Lo que se escribe abre <body>: las hojas de estilo que vienen detrás ya no retrasan este primer pintado.
    // Qué se abre: lo que dejó /t/<id>/ o, si no, el título de la página (sin el nombre de la guía) y, en un tramo, sus datos.
    if (!name[0] && !/^\/admin\//.test(location.pathname)) {
      var full = String(d.title || ''), short = full.replace(/ · The River Guide( by Packrafting\.cat)?$/, '');
      if (short !== full) name[0] = short;
      if (name[0] && /\/rios\/[^/]+\/[^/]+\/?$/.test(location.pathname)) {
        var m = d.querySelector('meta[name=description]'), f = (m ? m.content : '').split('. ')[0];
        if (f.indexOf(' · ') > 0 && f.length < 90) name[1] = f;
      }
    }
    d.write('<style>' + css + '</style><body>' + html);
    var el = d.getElementById('rg-carga'), l = d.documentElement.lang, q = function (c) { return el.querySelector(c); };
    q('em').textContent = T[0][l] || T[0].es; q('.c').textContent = T[1][l] || T[1].es; q('.t').textContent = name[0]; q('.d').textContent = name[1] || '';
    var end = function () {
      if (over) return; over = 1;
      setTimeout(function () { el.style.opacity = 0; el.style.pointerEvents = 'none'; setTimeout(function () { el.remove(); }, 200); }, Math.max(0, (force ? 3000 : 900) - (Date.now() - t0)));
    };
    // Se quita en cuanto hay algo que ver debajo: el contenido de la página o, si el enlace es de un tramo, su ficha.
    var tramo = /[?&]t=\w/.test(location.search), admin = /^\/admin\//.test(location.pathname);
    var look = function () { if (over) return; if (d.querySelector(tramo ? '#detail:not([hidden])' : 'main')) end(); else requestAnimationFrame(look); };
    if (!admin) requestAnimationFrame(look);
    w.addEventListener('rg:listo', end);
    d.addEventListener('DOMContentLoaded', function () { if (!w.rgEspera) setTimeout(end, tramo ? 2500 : 60); });
    setTimeout(end, 8000); // si algo falla, la página no se queda tapada
  } catch (e) { /* sin almacenamiento: se carga como siempre */ }
}

const inline = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
/** `minify` recibe y devuelve código; la compilación pasa el suyo. La función va como argumento porque, suelta, se borraría por no usarse. */
export const loaderScript = async (minify = (x) => x) => `<script>${(await minify(`rgCarga(${boot})`)).trim().replace(/^rgCarga/, '').replace(/;$/, '')}(${inline(LOADER_CSS)},${inline(loaderMarkup({ motto: '', loading: '' }))},${inline([texts(MOTTO), texts(LOADING)])})</script>`;

/** Mete la pantalla en una página, delante de su primera hoja de estilo: lo de antes (títulos, manifiesto) sigue en <head>. */
export function withLoader(html, script) {
  if (html.includes('id="rg-carga"')) return html; // /t/<id>/ ya la lleva
  const head = html.indexOf('</head>');
  if (head < 0) return html;
  const at = html.slice(0, head).search(/<link rel="stylesheet"|<style/);
  const i = at < 0 ? head : at;
  return html.slice(0, i) + script + html.slice(i);
}
