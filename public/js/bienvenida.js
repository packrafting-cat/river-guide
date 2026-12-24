// Bienvenida: una invitación pequeña en las primeras visitas al mapa y siete fichas que se pueden saltar. En dos de ellas
// (bienvenida-mapa.js) se eligen las capas y el mapa de fondo.
// «Cómo funciona» (menú de la cuenta y pie) y /?bienvenida=1 las abren cuando se quiera. Las cifras y los ríos son los de ahora.
// Lo visto se guarda en este navegador (localStorage «rg-bienvenida»).
// Los enlaces de las fichas no cortan la guía: en el navegador se abren en otra pestaña y, en la app instalada, que no tiene
// pestañas, se abren en la misma ventana y queda un botón «Seguir con la guía» (sessionStorage «rg-bienvenida-paso»).
import { asksWelcome, examples, isPlainMap, inviteAgain, liveCount, resumeStep } from './bienvenida-modelo.js?v=3';

const KEY = 'rg-bienvenida';
const today = () => new Date().toLocaleDateString('sv');
/** Lo que hay que guardar si toca invitar hoy; null si no. */
const turn = () => { try { return inviteAgain(localStorage.getItem(KEY), today()); } catch { return null; } };
const remember = () => { try { localStorage.setItem(KEY, '1'); } catch { /* sin almacenamiento */ } };
/** Ya ha entrado en este dispositivo (la misma señal que usa la cabecera): no se le pide que cree una cuenta. */
const hasAccount = () => { try { return !!localStorage.getItem('rg-con-cuenta'); } catch { return false; } };
const lang = location.pathname.match(/^\/(en|ca|fr|it)(\/|$)/)?.[1] || 'es';
const nf = (n) => Math.round(n).toLocaleString(lang, { useGrouping: 'always' });

function el(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; }
function button(cls, text, onclick) { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; }
function anchor(cls, text, href) { const a = el('a', cls, text); a.href = href; return a; }

const STEP = 'rg-bienvenida-paso';
const isApp = () => navigator.standalone === true || ['standalone', 'minimal-ui', 'fullscreen'].some((m) => matchMedia(`(display-mode: ${m})`).matches);
const pause = (n) => { try { sessionStorage.setItem(STEP, String(n)); } catch { /* sin almacenamiento */ } };
const paused = () => { try { return resumeStep(sessionStorage.getItem(STEP), CARDS.length); } catch { return null; } };
const unpause = () => { try { sessionStorage.removeItem(STEP); } catch { /* nada */ } };
/** Enlace para mirar algo sin dejar la guía. */
function detour(text, href) {
  const a = anchor('bv-detour', text, href);
  if (!isApp()) { a.target = '_blank'; a.rel = 'noopener'; a.title = 'Se abre en otra pestaña'; }
  return a;
}
let styles;
const css = () => (styles ||= new Promise((done) => {
  const l = el('link'); l.rel = 'stylesheet'; l.href = '/css/bienvenida.css?v=3'; l.onload = l.onerror = done; document.head.append(l);
}));

const get = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
let data;
const load = () => (data ||= Promise.all([get('/data/index.json'), get('/data/calendar.json'), get('/data/companeros.json'), get('/data/rivermap.json'), get('/api/flow/levels'), import('./dashboard-model.js')])
  .then(([index, calendar, people, rm, flow, model]) => ({ index, levels: flow?.tramos, rm: rm?.sections?.length || 0, all: index && calendar && people ? model.aggregate(index, calendar, people) : null })));

const p = (text, cls = '') => el('p', cls, text);
const list = (rows) => el('ul', 'bv-list', ...rows.map(([icon, title, text]) => { const i = el('span', 'bv-ico', icon); i.setAttribute('aria-hidden', 'true'); return el('li', '', i, el('div', '', el('b', '', title), el('span', '', text))); }));
/** Hueco para lo que llega después de abrir la ficha; si no llega, se quita. */
function later(cls, fill) {
  const box = el('div', cls); box.setAttribute('aria-busy', 'true');
  load().then((d) => { const kids = fill(d); if (kids?.length) { box.append(...kids); box.removeAttribute('aria-busy'); } else box.remove(); }).catch(() => box.remove());
  return box;
}

let mapa; // bienvenida-mapa.js, cargado al abrir
/** Ficha que elige algo del mapa. Si el módulo no llega, se manda a Ajustes. */
const mapCard = (title, card) => ({ icon: '🗺️', title, art: () => mapa?.preview(), body: (_, art) => mapa?.[card](art) || [el('p', '', anchor('', 'Elígelo en Ajustes', '/ajustes/'))] });
const CARDS = [
  { icon: '🛶', title: 'Ríos contados por quienes los reman', body: () => [
    p('Una guía de packraft y kayak gratuita, hecha por voluntarios de la asociación Packrafting.cat.'),
    later('bv-stats', ({ all, rm }) => all && [[all.verified, 'tramos revisados'], [all.catalogKm, 'km de río'], [all.countries, 'países'], [all.descents, 'descensos registrados'], [rm, 'tramos más, importados de RiverMap']]
      .filter(([n]) => n).map(([n, t]) => el('div', '', el('b', '', nf(n)), el('span', '', t)))),
  ] },
  mapCard('¿Qué quieres ver en el mapa?', 'layersCard'),
  mapCard('¿Sobre qué mapa?', 'baseCard'),
  { icon: '🔎', title: 'Encuentra tu próximo río', body: () => [
    p('Busca por nombre o filtra por país, dificultad y caudal de ahora mismo.'),
    later('bv-live', ({ index, levels }) => {
      const n = liveCount(levels), ex = examples(index || [], levels);
      return [...(n ? [el('p', 'bv-count', el('b', '', nf(n)), ' ', el('span', '', 'tramos con el caudal en directo'))] : []),
        ...(ex.length ? [p('En su nivel ideal ahora', 'bv-sub'), el('ul', 'bv-rivers', ...ex.map((s) => el('li', '', detour(`${s.r} · ${s.s}`, `/?t=${encodeURIComponent(s.id)}`), el('small', '', `${s.c} · ${s.g}`))))] : [])];
    }),
    p('La guía orienta, pero decides tú: mira siempre el río antes de embarcar.', 'bv-note'),
  ] },
  { icon: '⭐', title: 'Hazla tuya', body: () => [
    list([['☆', 'Favoritos y «Quiero ir»', 'Guarda los ríos que te gustan y los que tienes pendientes.'],
      ['🔔', 'Sigue un tramo', 'Te avisamos cuando cambie su ficha.'],
      ['🌊', 'Aviso de caudal', 'En los tramos que lo permiten, te avisamos cuando el río esté en su punto.']]),
    p('En iPhone y iPad, para recibir avisos añade antes la guía a la pantalla de inicio.', 'bv-note'),
  ] },
  { icon: '💧', title: 'Lo que sabes ayuda a todos', body: () => [
    p('Avisa de un peligro, corrige un dato o apunta un descenso: quien vaya después irá mejor informado.'),
    list([['💧', 'Gotas', 'Con cada aportación aprobada.'],
      ['🏅', 'Insignias', 'Junto a tu nombre, si quieres.'],
      ['🏆', 'Podios del año', 'Para quienes tienen ficha pública.'],
      ['🎁', 'Regalos', 'Canjea gotas cuando los haya.']]),
    el('p', '', detour('Cómo funcionan las gotas y los regalos →', '/gotas/')),
  ] },
  { icon: '🧭', title: '¿Por dónde empiezas?', body: (close) => [
    hasAccount() ? p('Ya tienes cuenta: lo que aportes suma gotas y te sigue en todos tus dispositivos.')
      : p('Puedes usar la guía sin cuenta. Si la creas, tus aportaciones te siguen en todos tus dispositivos y suman gotas.'),
    el('div', 'bv-go', search(close), anchor('btn', '🛶 Añade un descenso', '/proponer/?descenso'), 
      hasAccount() ? anchor('btn', '🙌 Participa: qué puedes hacer hoy', '/participa/') : anchor('btn', '👤 Crea tu cuenta', '/mi/#cuenta')),
    p('Vuelve a verla cuando quieras: «Cómo funciona», en «Entrar», en el menú de tu cuenta o al pie de las páginas.', 'bv-note'),
  ] },
];
/** En el mapa, cierra y deja el cursor en el buscador; en otra página, lleva al mapa. */
function search(close) {
  const q = document.querySelector('.page-map #q');
  return q ? button('btn primary', '🔎 Busca un río', () => { close(); q.focus(); }) : anchor('btn primary', '🔎 Busca un río', '/');
}

let invite = null;
/** start: ficha por la que se empieza. */
export async function openWelcome(start = 0) {
  if (document.querySelector('.bv')) return;
  invite?.remove(); invite = null; remember(); unpause();
  [mapa] = await Promise.all([import('./bienvenida-mapa.js').catch(() => null), css()]);
  if (document.querySelector('.bv')) return;
  const d = el('dialog', 'bv'), close = () => d.close(), from = document.activeElement;
  d.setAttribute('aria-labelledby', 'bv-t');
  const art = el('div', 'bv-art'), step = el('p', 'bv-step'), h = el('h2'), body = el('div', 'bv-body'), dots = el('div', 'bv-dots', ...CARDS.map(() => el('i')));
  h.id = 'bv-t'; h.tabIndex = -1; art.setAttribute('aria-hidden', 'true'); dots.setAttribute('aria-hidden', 'true');
  const skip = button('bv-skip', 'Saltar', close), back = button('btn', 'Atrás', () => show(at - 1)), next = button('btn primary', 'Siguiente', () => (at === CARDS.length - 1 ? close() : show(at + 1)));
  let at = 0;
  const paintArt = () => { const m = CARDS[at].art?.(); art.classList.toggle('has-map', !!m); art.replaceChildren(m || CARDS[at].icon); };
  function show(n) {
    at = n;
    const c = CARDS[n], last = n === CARDS.length - 1;
    paintArt(); step.textContent = `${n + 1} de ${CARDS.length}`; h.textContent = c.title;
    body.replaceChildren(...c.body(close, paintArt)); body.scrollTop = 0;
    [...dots.children].forEach((x, i) => x.classList.toggle('on', i === n));
    back.hidden = !n; skip.hidden = last;
    next.textContent = last ? 'Cerrar' : 'Siguiente'; next.classList.toggle('primary', !last);
    h.focus({ preventScroll: true });
  }
  d.append(el('div', 'bv-head', step, skip), art, h, body, el('div', 'bv-foot', back, dots, next));
  // Los enlaces que abren otra pestaña dejan la guía donde está. Los demás navegan aquí: se cierra, para no encontrarla
  // abierta al volver atrás, y en la app se apunta por dónde iba.
  d.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (a?.target === '_blank') return;
    if (a?.classList.contains('bv-detour')) pause(at);
    if (a || e.target === d) close();
  });
  d.addEventListener('keydown', (e) => { if (e.target.type === 'radio') return; if (e.key === 'ArrowRight' && at < CARDS.length - 1) show(at + 1); if (e.key === 'ArrowLeft' && at) show(at - 1); });
  d.onclose = () => { document.documentElement.classList.remove('bv-open'); d.remove(); if (from?.isConnected && document.activeElement === document.body) from.focus(); };
  document.body.append(d); document.documentElement.classList.add('bv-open');
  d.showModal(); show(start);
}

function showInvite() {
  const next = turn();
  if (invite || !next || document.querySelector('dialog[open]')) return;
  try { localStorage.setItem(KEY, next); } catch { return; }
  const close = () => { remember(); invite?.remove(); invite = null; };
  invite = el('section', 'bv-invite', el('b', '', '¿Primera vez aquí?'), p('Elige cómo quieres ver el mapa y te enseñamos la guía.'), el('div', 'bv-acts', button('btn primary', 'Empezar', () => openWelcome()), button('btn', 'Ahora no', close)));
  invite.setAttribute('aria-label', 'Bienvenida');
  document.body.append(invite);
}

/** En la app, en la página abierta desde una ficha y en las siguientes: vuelve a la guía por donde iba. */
async function showResume() {
  const n = paused();
  if (n === null || document.querySelector('.bv, .bv-resume')) return;
  await css();
  const bar = el('section', 'bv-resume'), end = button('bv-end', '×', () => { unpause(); bar.remove(); });
  bar.setAttribute('aria-label', 'Bienvenida'); end.setAttribute('aria-label', 'Terminar la guía');
  bar.append(button('bv-on', 'Seguir con la guía', () => { bar.remove(); openWelcome(n); }), end);
  document.body.append(bar);
}

/** ready: cuando la campana ya ha decidido si sale un mensaje flotante. Si sale, la invitación espera a que se cierre. */
export async function initWelcome(url, ready) {
  if (window.self !== window.top) return;
  if (asksWelcome(url)) { openWelcome(); return; }
  // Al volver atrás, el navegador puede enseñar la página guardada sin cargarla de nuevo.
  window.addEventListener('pageshow', (e) => { if (e.persisted) showResume(); });
  if (paused() !== null) { showResume(); return; }
  if (!isPlainMap(url) || !turn()) return;
  await Promise.all([css(), Promise.resolve(ready).catch(() => {})]);
  // El flotante sale 1,2 s después de decidirse (mensajes.js).
  setTimeout(() => {
    const busy = () => document.querySelector('.mz-card, dialog[open]');
    if (!busy()) { showInvite(); return; }
    const o = new MutationObserver(() => { if (!busy()) { o.disconnect(); setTimeout(() => { if (!busy()) showInvite(); }, 800); } });
    o.observe(document.body, { childList: true });
  }, 1600);
}
