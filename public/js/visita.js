// Visita virtual: recorre la web de verdad, apartado por apartado. Lo que se explica queda a la vista y el resto, oscurecido.
// Los pasos están en visita-modelo.js. Al entrar en otra página, el paso va en sessionStorage «rg-visita» y allí se sigue.
// Abre los filtros, las capas, la ficha y el menú sin pasar por sus botones: así no deja entradas en el historial.
import { EXAMPLE, STEPS, place, stepFor } from './visita-modelo.js?v=4';

const KEY = 'rg-visita';
const save = (n) => { try { if (n === null) sessionStorage.removeItem(KEY); else sessionStorage.setItem(KEY, String(n)); } catch { /* sin almacenamiento */ } };
const read = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
const url = (p) => window.rgPath?.(p) || p;
const go = (n) => { save(n); location.assign(url(STEPS[n].page)); };
const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const button = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
const NS = 'http://www.w3.org/2000/svg', svg = (tag, cls) => { const e = document.createElementNS(NS, tag); e.setAttribute('class', cls); return e; };

/** Lo que se abre en un paso; devuelve cómo dejarlo como estaba. */
const OPEN = {
  filtros() { const f = $('#filters'), was = f.hidden; f.hidden = false; f.querySelector('.drawer-body').scrollTop = 0; return () => { f.hidden = was; }; },
  capas() { const c = $('.leaflet-control-layers'), cls = 'leaflet-control-layers-expanded', was = c.classList.contains(cls); c.classList.add(cls); return () => c.classList.toggle(cls, was); },
  meteo() { const b = $('.rain-btn'), on = () => b.getAttribute('aria-expanded') === 'true'; if (on()) return null; b.click(); return () => { if (on()) b.click(); }; }, // lluvia.js; si ya estaba puesta, se queda
  ficha() { document.dispatchEvent(new CustomEvent('rg:visita', { detail: EXAMPLE })); return () => document.dispatchEvent(new CustomEvent('rg:visita', { detail: null })); },
  menu() { if (matchMedia('(min-width: 1641px)').matches) return null; const b = $('.topbar'), was = b.classList.contains('nav-open'); b.classList.add('nav-open'); return () => b.classList.toggle('nav-open', was); },
  web() { return seen($('.brand-pc')) ? null : OPEN.menu(); }, // el enlace va en el nombre de la izquierda; donde no cabe, en el menú
  cuenta() { const tell = (on) => document.dispatchEvent(new CustomEvent('rg:visita-cuenta', { detail: on })); tell(true); return () => tell(false); }, // lo abre cabecera.js
};
const seen = (e) => { const r = e?.getBoundingClientRect(); return r && r.width && r.height && getComputedStyle(e).visibility !== 'hidden' ? r : null; };
const box = (list) => {
  const r = list.map(seen).filter(Boolean);
  if (!r.length) return null;
  const x = Math.min(...r.map((q) => q.left)), y = Math.min(...r.map((q) => q.top));
  return { x, y, w: Math.max(...r.map((q) => q.right)) - x, h: Math.max(...r.map((q) => q.bottom)) - y };
};
/** Un apartado: todo lo que hay bajo la cabecera, desde su título. */
const section = () => {
  const r = box([...document.querySelectorAll('.hero-guide, main')]), top = $('.topbar')?.getBoundingClientRect().bottom || 0;
  return r && { x: r.x, y: Math.max(r.y, top + 8), w: r.w, h: r.y + r.h - Math.max(r.y, top + 8) };
};
/** Su enlace en el menú si está a la vista; en pantallas estrechas, el botón del menú. */
const link = (page) => {
  const inline = matchMedia('(min-width: 1641px)').matches && [...document.querySelectorAll('.mainnav a[href]')].find((a) => a.pathname === new URL(url(page), location.href).pathname);
  return box([inline || $('.nav-toggle')]);
};

let styles;
const css = () => (styles ||= new Promise((done) => { const l = el('link'); l.rel = 'stylesheet'; l.href = '/css/visita.css?v=3'; l.onload = l.onerror = done; document.head.append(l); }));

/** Enlace a otra web, en otra pestaña: la visita sigue en esta. */
const out = (cls, text, href) => { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };

/** El final: el remero que llega y cómo apoyar la guía. */
async function party() {
  const [{ DROPS, SCENE }, { SUPPORT }] = await Promise.all([import('./gracias.js?v=1'), import('./comunidad.js?v=7'), new Promise((done) => { const l = el('link'); l.rel = 'stylesheet'; l.href = '/css/escena.css?v=1'; l.onload = l.onerror = done; document.head.append(l); })]);
  const scene = el('div', 'vs-scene'), acts = el('div', 'vs-help');
  scene.innerHTML = SCENE + DROPS; acts.append(out('btn primary', '🛶 Hazte socio', SUPPORT.member), out('btn coffee', '☕ Invítanos a un café', SUPPORT.coffee));
  return { scene, acts };
}

/** Empieza la visita, en el mapa. */
export function startVisit() {
  if (stepFor('0', location.pathname) === 0) return visit(0);
  go(0);
}
/** Al cargar una página: sigue por donde iba. → true si está en marcha. */
export function resumeVisit() {
  const saved = read();
  if (saved === null) return false;
  const n = stepFor(saved, location.pathname);
  if (n === null) { save(null); return false; }
  visit(n);
  return true;
}

async function visit(start) {
  if ($('.vs')) return;
  await css();
  if ($('.vs')) return;
  let at = start, undo = null, timer = 0, last = '';
  const from = document.activeElement, d = el('dialog', 'vs'), art = svg('svg', 'vs-dim'), dim = svg('path', 'vs-shade'), ring = svg('path', 'vs-ring');
  const card = el('div', 'vs-card'), step = el('p', 'vs-step'), h = el('h2'), text = el('p', 'vs-text'), bar = el('div', 'vs-bar'), fill = el('i');
  h.id = 'vs-t'; h.tabIndex = -1; text.id = 'vs-x'; art.setAttribute('aria-hidden', 'true'); bar.setAttribute('aria-hidden', 'true');
  d.setAttribute('aria-labelledby', 'vs-t'); d.setAttribute('aria-describedby', 'vs-x');
  const quit = button('vs-quit', 'Saltar', () => d.close()), back = button('btn', 'Atrás', () => move(at - 1)), next = button('btn primary', 'Siguiente', () => (at === STEPS.length - 1 ? home() : move(at + 1)));
  const head = el('div', 'vs-head'), foot = el('div', 'vs-foot');
  head.append(step, quit); bar.append(fill); foot.append(back, next); card.append(head, bar, h, text, foot); art.append(dim, ring); d.append(art, card);

  const home = () => { save(null); close(); location.assign(url('/')); };
  const move = (n) => { if (!STEPS[n]) return; if (STEPS[n].page !== STEPS[at].page) { undo?.(); undo = null; next.disabled = back.disabled = true; go(n); } else show(n); };
  const round = ({ x, y, w, h: t }, q = 10) => { const k = Math.min(q, w / 2, t / 2); return `M${x + k} ${y}h${w - 2 * k}a${k} ${k} 0 0 1 ${k} ${k}v${t - 2 * k}a${k} ${k} 0 0 1 ${-k} ${k}h${2 * k - w}a${k} ${k} 0 0 1 ${-k} ${-k}v${2 * k - t}a${k} ${k} 0 0 1 ${k} ${-k}z`; };
  function draw() {
    const s = STEPS[at], view = { w: innerWidth, h: innerHeight };
    const target = s.show ? box(s.show.map($)) : section(), extra = s.name ? link(s.page) : null;
    const p = place(target, { w: card.offsetWidth, h: card.offsetHeight }, view), holes = [p.hole, extra && { x: extra.x - 4, y: extra.y - 4, w: extra.w + 8, h: extra.h + 8 }].filter(Boolean).map((r) => round(r)).join('');
    const key = `${view.w},${view.h},${holes},${p.x},${p.y}`;
    if (key === last) return; // se mide a menudo, pero solo se pinta si algo se ha movido
    last = key;
    dim.setAttribute('d', `M0 0h${view.w}v${view.h}h${-view.w}z${holes}`); ring.setAttribute('d', holes);
    card.style.left = `${Math.round(p.x)}px`; card.style.top = `${Math.round(p.y)}px`;
  }
  function show(n) {
    undo?.(); undo = null; at = n; save(n);
    const s = STEPS[n], end = n === STEPS.length - 1; d.classList.toggle('vs-clear', !!s.clear);
    step.textContent = `${n + 1} de ${STEPS.length}`; h.textContent = s.title; text.textContent = s.text;
    fill.style.width = `${((n + 1) / STEPS.length) * 100}%`;
    back.hidden = !n; quit.textContent = end ? 'Cerrar' : 'Saltar'; next.textContent = end ? 'Volver al mapa' : 'Siguiente';
    try { undo = s.open ? OPEN[s.open]() : null; } catch { undo = null; } // si falta algo, la ficha se explica igual, en el centro
    if (!s.show) scrollTo({ top: Math.max(0, ($(s.top || '.hero-guide h1')?.getBoundingClientRect().top || 0) + scrollY - ($('.topbar')?.offsetHeight || 0) - 20), behavior: 'instant' });
    card.querySelectorAll('.vs-scene, .vs-help').forEach((e) => e.remove()); card.classList.toggle('vs-party', !!s.party); next.classList.toggle('primary', !end);
    if (s.out) { const acts = el('div', 'vs-help'); acts.append(out('btn', ...s.out)); foot.before(acts); s.show.map($).find((e) => e?.getClientRects().length)?.scrollIntoView({ block: 'nearest', behavior: 'instant' }); } // el menú puede no caber entero
    if (s.party) party().then(({ scene, acts }) => { if (at !== n || card.querySelector('.vs-help')) return; card.prepend(scene); foot.before(acts); draw(); }).catch(() => {}); // sin la escena, queda el texto
    draw(); h.focus({ preventScroll: true });
  }
  function close() { clearInterval(timer); undo?.(); undo = null; removeEventListener('resize', draw); document.documentElement.classList.remove('vs-open'); if (d.open) d.close(); d.remove(); }
  d.addEventListener('click', (e) => e.stopPropagation()); // la página cierra el menú con cualquier clic de fuera
  d.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' && at < STEPS.length - 1) move(at + 1); if (e.key === 'ArrowLeft' && at) move(at - 1); });
  d.onclose = () => { save(null); close(); if (from?.isConnected) from.focus?.(); };
  // Al volver con «atrás», el navegador puede enseñar la página como estaba: se apunta por qué paso va.
  addEventListener('pageshow', (e) => { if (e.persisted && d.open) { next.disabled = back.disabled = false; show(at); } });
  document.body.append(d); document.documentElement.classList.add('vs-open');
  d.showModal(); show(start);
  addEventListener('resize', draw); timer = setInterval(draw, 200); // el mapa, la ficha y las listas acaban de llegar después
}
