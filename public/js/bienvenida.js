// Dos recorridos en fichas que se pueden saltar:
//  · Guía de inicio (openWelcome): sale sola en un dispositivo nuevo, al abrir el mapa. Pregunta si ya se tiene cuenta, deja
//    elegir el mapa (bienvenida-mapa.js), enseña qué ríos están en su punto y acaba ofreciendo la cuenta y el tour.
//  · Tour de la app (openTour): qué se puede hacer con la guía. Nunca sale solo.
// Las dos se abren desde el menú de la cuenta, y con /?bienvenida=1 y /?tour=1. Lo visto se guarda en este navegador (localStorage «rg-bienvenida»).
// Los enlaces de las fichas no cortan el recorrido: en el navegador se abren en otra pestaña y, en la app instalada, que no tiene
// pestañas, se abren en la misma ventana y queda un botón «Seguir con la guía» (sessionStorage «rg-bienvenida-paso»).
import { asksTour, asksWelcome, examples, isEntry, inviteAgain, liveCount, resumeStep } from './bienvenida-modelo.js?v=3';

const KEY = 'rg-bienvenida';
const today = () => new Date().toLocaleDateString('sv');
/** Lo que hay que guardar si toca invitar hoy; null si no. */
const turn = () => { try { return inviteAgain(localStorage.getItem(KEY), today()); } catch { return null; } };
const remember = () => { try { localStorage.setItem(KEY, '1'); } catch { /* sin almacenamiento */ } };
/** Ya ha entrado en este dispositivo (la misma señal que usa la cabecera): no se le pide que cree una cuenta. */
const hasAccount = () => { try { return !!localStorage.getItem('rg-con-cuenta'); } catch { return false; } };
const lang = location.pathname.match(/^\/(en|ca|fr|it|pl)(\/|$)/)?.[1] || 'es';
const nf = (n) => Math.round(n).toLocaleString(lang, { useGrouping: 'always' });

function el(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; }
function button(cls, text, onclick) { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; }
function anchor(cls, text, href) { const a = el('a', cls, text); a.href = href; return a; }

const STEP = 'rg-bienvenida-paso';
const isApp = () => navigator.standalone === true || ['standalone', 'minimal-ui', 'fullscreen'].some((m) => matchMedia(`(display-mode: ${m})`).matches);
const pause = (kind, n) => { try { sessionStorage.setItem(STEP, `${kind}:${n}`); } catch { /* sin almacenamiento */ } };
const paused = () => { try { return resumeStep(sessionStorage.getItem(STEP)); } catch { return null; } };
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

let found = null; // lo que había en la cuenta al entrar
let mapa; // bienvenida-mapa.js, cargado al abrir
/** Ficha que elige algo del mapa. Si el módulo no llega, se manda a Ajustes. */
const mapCard = (title, card) => ({ icon: '🗺️', title, art: () => mapa?.preview(), body: (_, art) => mapa?.[card](art) || [el('p', '', anchor('', 'Elígelo en Ajustes', '/ajustes/'))] });
const HELLO = { icon: '🛶', title: 'Te damos la bienvenida', next: 'Empezar', body: (go) => [
    p('La guía de ríos de packraft y kayak de Packrafting.cat: gratuita y hecha por quienes los reman.'),
    ...(hasAccount() ? [] : [signIn(go)]),
    later('bv-stats', ({ all, rm }) => all && [[all.verified, 'tramos revisados'], [all.catalogKm, 'km de río'], [all.countries, 'países'], [all.descents, 'descensos registrados'], [rm, 'tramos más, importados de RiverMap']]
      .filter(([n]) => n).map(([n, t]) => el('div', '', el('b', '', nf(n)), el('span', '', t)))),
] };
const LAYERS = mapCard('¿Qué quieres ver en el mapa?', 'layersCard'), BASE = mapCard('¿Sobre qué mapa?', 'baseCard');
const FIND = { icon: '🔎', title: 'Encuentra tu próximo río', body: () => [
    p('Busca por nombre o filtra por país, dificultad y caudal de ahora mismo.'),
    later('bv-live', ({ index, levels }) => {
      const n = liveCount(levels), ex = examples(index || [], levels);
      return [...(n ? [el('p', 'bv-count', el('b', '', nf(n)), ' ', el('span', '', 'tramos con el caudal en directo'))] : []),
        ...(ex.length ? [p('En su nivel ideal ahora', 'bv-sub'), el('ul', 'bv-rivers', ...ex.map((s) => el('li', '', detour(`${s.r} · ${s.s}`, `/?t=${encodeURIComponent(s.id)}`), el('small', '', `${s.c} · ${s.g}`))))] : [])];
    }),
    p('La guía orienta, pero decides tú: mira siempre el río antes de embarcar.', 'bv-note'),
  ] };
const FINISH = { icon: '⭐', title: 'Todo listo', next: 'Ver el mapa', body: (go) => [
    ...(hasAccount() ? [p(found?.map ? 'Ya tienes aquí tu mapa, como lo dejaste.' : 'Ya has entrado en tu cuenta: tu mapa y tus favoritos te seguirán en todos tus dispositivos.'),
      ...(found?.n ? [el('p', '', anchor('', 'Ver mis ríos guardados', '/mi/#favoritos'))] : [])] : [account()]),
    el('div', 'bv-more', p('¿Quieres saber qué más puedes hacer?'), button('btn', 'Ver el tour de la app', go.tour)),
    p('Los dos recorridos están siempre en el menú de tu cuenta y en «Entrar».', 'bv-note'),
  ] };
/** Quien entra desde un dispositivo nuevo ya conoce la guía: si su cuenta aún no tiene un mapa guardado, solo lo elige. */
const START = () => [HELLO, LAYERS, BASE, FIND, FINISH], BACK = [HELLO, LAYERS, BASE, FINISH];
const TOUR = [
  { icon: '🌊', title: 'Antes de bajar, abre la ficha', body: () => [
    p('Toca un punto o un río del mapa para ver:'),
    list([['💧', 'Caudal', 'Cuánta agua lleva y si está en su rango, donde hay medidor.'],
      ['⚠️', 'Dificultad y peligros', 'Presas, sifones, porteos y rápidos que conviene mirar antes.'],
      ['📍', 'Cómo llegar', 'Dónde embarcar y dónde salir.']]),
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
  { icon: '🧭', title: '¿Por dónde empiezas?', body: ({ close }) => [
    hasAccount() ? p('Ya tienes cuenta: lo que aportes suma gotas y te sigue en todos tus dispositivos.')
      : p('Puedes usar la guía sin cuenta. Si la creas, tus aportaciones te siguen en todos tus dispositivos y suman gotas.'),
    el('div', 'bv-go', search(close), anchor('btn', '🛶 Añade un descenso', '/proponer/?descenso'), 
      hasAccount() ? anchor('btn', '🙌 Participa: qué puedes hacer hoy', '/participa/') : anchor('btn', '👤 Crea tu cuenta', '/mi/#cuenta')),
    p('Vuelve a verla cuando quieras: «Cómo funciona», en «Entrar», en el menú de tu cuenta o al pie de las páginas.', 'bv-note'),
  ] },
];

// ------------------------------------------------------------------ cuenta
const passkey = () => import('./passkey.js?v=1');
const failed = (x) => (x.code === 'unknown' ? 'Esta passkey no es de ninguna cuenta de la guía.' : x.message);
/** Avisa a la cabecera de quién ha entrado y devuelve la respuesta de /api/auth/me. */
async function tellHeader(k) {
  const me = await k.call('me');
  try { if (me.account) localStorage.setItem('rg-con-cuenta', '1'); } catch { /* sin almacenamiento */ }
  document.dispatchEvent(new CustomEvent('rg:cuenta', { detail: me.account || null }));
  return me;
}
/** Trae lo guardado en la cuenta y lo enseña ya en el mapa. → { map, n } si tenía mapa elegido y cuántos ríos guardados */
async function fromAccount() {
  const [g, m] = await Promise.all([import('./guardado.js'), import('./guardado-modelo.js')]).catch(() => []);
  const r = await g?.sync();
  if (!r) return { map: false, n: 0 };
  g.showOnMap(r.moved);
  return { map: m.hasMap(r.doc), n: new Set([...m.idsOf(r.doc.favs), ...m.idsOf(r.doc.go), ...m.idsOf(r.doc.sig)]).size };
}
/** Botón que hace algo con la passkey y enseña el error, si lo hay. */
function busy(b, msg, fn) {
  return async (e) => {
    e?.preventDefault(); b.disabled = true; msg.textContent = '';
    try { await fn(await passkey()); } catch (x) { msg.textContent = failed(x); }
    b.disabled = false;
  };
}
const status = () => { const m = el('p', 'bv-warn'); m.setAttribute('role', 'status'); return m; };
function signIn(go) {
  const msg = status(), b = button('btn', 'Ya tengo cuenta: entrar');
  const lost = anchor('', 'No puedo entrar', '/mi/#cuenta'); lost.hidden = true;
  b.onclick = busy(b, msg, async (k) => {
    lost.hidden = false; // si falla, queda a la vista cómo recuperarla
    await k.login(); await tellHeader(k); go.known(await fromAccount());
  });
  return el('div', 'bv-in', el('b', '', '¿No es tu primera vez?'), b, msg, lost);
}
function field(label, props) {
  const i = Object.assign(el('input'), props);
  return [el('label', '', el('span', '', label), i), i];
}
/** Crear la cuenta sin salir de la guía y, después, el email, que es opcional. */
function account() {
  const box = el('div', 'bv-acct');
  const ask = () => {
    const [l, i] = field('Nombre o alias', { name: 'name', maxLength: 40, autocomplete: 'nickname' }), b = el('button', 'btn primary', 'Crear mi cuenta'), msg = status(), f = el('form', '', l, b);
    f.noValidate = true;
    f.onsubmit = busy(b, msg, async (k) => {
      const name = i.value.trim();
      if (!name) { i.focus(); throw new Error('Pon un nombre o alias.'); }
      await k.signup(name, k.deviceName());
      const me = await tellHeader(k).catch(() => null); // la cuenta ya existe aunque falle esta consulta
      mail(me);
    });
    const link = anchor('', 'Privacidad', '/privacidad/'); link.target = '_blank'; link.rel = 'noopener';
    box.replaceChildren(p('Crea tu cuenta gratis: tu mapa, tus favoritos y tus descensos te siguen en todos tus dispositivos. Sin contraseña: con la huella, la cara o el PIN.'), f, msg,
      el('p', 'bv-note', el('b', '', '¿Eres socio de Packrafting.cat?'), ' ', el('span', '', 'Crea la cuenta y te reconoceremos por tu email.')),
      el('p', 'bv-note', el('span', '', 'Responsable: Asociación Packrafting.cat.'), ' ', link));
    // Sin passkeys o con las altas cerradas no se ofrece algo que no va a funcionar.
    passkey().then(async (k) => { if (!k.supported() || !(await k.call('me')).signup) box.replaceChildren(p('Puedes usar toda la guía sin cuenta.')); }).catch(() => {});
  };
  const mail = (me) => {
    const done = el('p', 'bv-done', '¡Cuenta creada! La próxima vez este dispositivo te recordará.'); done.setAttribute('role', 'status');
    if (!me?.mail || me.account?.email) { box.replaceChildren(done); return; }
    const [l, i] = field('Email (opcional)', { name: 'email', type: 'email', maxLength: 120, autocomplete: 'email' }), b = el('button', 'btn primary', 'Guardar'), msg = status(), f = el('form', '', l, b);
    f.noValidate = true;
    f.onsubmit = busy(b, msg, async (k) => {
      await k.call('email', 'PUT', { email: i.value, lang });
      f.remove(); msg.textContent = 'Te hemos enviado un email: abre el enlace para confirmarlo. Mira también en el correo no deseado.';
    });
    box.replaceChildren(done, p('Añade tu email para no perder la cuenta si cambias de dispositivo. Si eres socio, pon el que diste a la asociación y te reconoceremos.'), f, msg,
      p('Se guarda cifrado y no te enviaremos nada más.', 'bv-note'));
    i.focus();
  };
  ask();
  return box;
}
/** En el mapa, cierra y deja el cursor en el buscador; en otra página, lleva al mapa. */
function search(close) {
  const q = document.querySelector('.page-map #q');
  return q ? button('btn primary', '🔎 Busca un río', () => { close(); q.focus(); }) : anchor('btn primary', '🔎 Busca un río', '/');
}

const SAVED = { guia: START, tour: () => TOUR };
export const openWelcome = (start = 0) => open('guia', start);
export const openTour = (start = 0) => open('tour', start);

async function open(kind, start) {
  if (document.querySelector('.bv')) return;
  unpause();
  [mapa] = await Promise.all([kind === 'guia' ? import('./bienvenida-mapa.js').catch(() => null) : mapa, css()]);
  if (document.querySelector('.bv')) return;
  found = null;
  let cards = SAVED[kind](), at = 0;
  const d = el('dialog', 'bv'), close = () => d.close(), from = document.activeElement;
  d.setAttribute('aria-labelledby', 'bv-t');
  const art = el('div', 'bv-art'), step = el('p', 'bv-step'), h = el('h2'), body = el('div', 'bv-body'), dots = el('div', 'bv-dots');
  h.id = 'bv-t'; h.tabIndex = -1; art.setAttribute('aria-hidden', 'true'); dots.setAttribute('aria-hidden', 'true');
  const skip = button('bv-skip', 'Saltar', close), later = button('btn', 'Ahora no', close), back = button('btn', 'Atrás', () => show(at - 1)), next = button('btn primary', 'Siguiente', () => {
    if (at < cards.length - 1) { show(at + 1); return; }
    const map = cards[at] === FINISH && !document.querySelector('.page-map');
    close(); if (map) location.href = window.rgPath?.('/') || '/'; // «Ver el mapa», desde otra página
  });
  const go = { close, known: (got) => { found = got; cards = got.map ? [HELLO, FINISH] : BACK; show(1); }, tour: () => { kind = 'tour'; cards = TOUR; show(0); } };
  const paintArt = () => { const m = cards[at].art?.(); art.classList.toggle('has-map', !!m); art.replaceChildren(m || cards[at].icon); };
  function show(n) {
    at = n;
    const c = cards[n], last = n === cards.length - 1, hello = c === HELLO;
    paintArt(); step.textContent = `${n + 1} de ${cards.length}`; h.textContent = c.title;
    body.replaceChildren(...c.body(go, paintArt)); body.scrollTop = 0;
    dots.replaceChildren(...cards.map((_, i) => el('i', i === n ? 'on' : '')));
    later.hidden = !hello; back.hidden = !n; skip.hidden = last || hello;
    next.textContent = c.next || (last ? 'Cerrar' : 'Siguiente'); next.classList.toggle('primary', !last);
    h.focus({ preventScroll: true });
  }
  d.append(el('div', 'bv-head', step, skip), art, h, body, el('div', 'bv-foot', el('div', '', later, back), dots, next));
  // Los enlaces que abren otra pestaña dejan la guía donde está. Los demás navegan aquí: se cierra, para no encontrarla
  // abierta al volver atrás, y en la app se apunta por dónde iba.
  d.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (a?.target === '_blank') return;
    if (a?.classList.contains('bv-detour')) pause(kind, at);
    if (a || e.target === d) close();
  });
  d.addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; if (e.key === 'ArrowRight' && at < cards.length - 1) show(at + 1); if (e.key === 'ArrowLeft' && at) show(at - 1); });
  // Cerrarla, con cualquier botón, es haberla visto. Si solo se recarga la página, vuelve a salir otro día (inviteAgain).
  d.onclose = () => { remember(); document.documentElement.classList.remove('bv-open'); d.remove(); if (from?.isConnected && document.activeElement === document.body) from.focus(); };
  document.body.append(d); document.documentElement.classList.add('bv-open');
  d.showModal(); show(Math.min(start, cards.length - 1));
}

/** Primera vez en este dispositivo: se abre sola, salvo que ya se esté escribiendo o haya otra ventana abierta. */
function firstTime() {
  const next = turn();
  if (!next || hasAccount() || document.querySelector('dialog[open]') || document.activeElement?.matches('input, select, textarea')) return;
  try { localStorage.setItem(KEY, next); } catch { return; }
  openWelcome();
}

/** En la app, en la página abierta desde una ficha y en las siguientes: vuelve a la guía por donde iba. */
async function showResume() {
  const was = paused();
  if (!was || document.querySelector('.bv, .bv-resume')) return;
  await css();
  const bar = el('section', 'bv-resume'), end = button('bv-end', '×', () => { unpause(); bar.remove(); });
  bar.setAttribute('aria-label', 'Bienvenida'); end.setAttribute('aria-label', 'Terminar la guía');
  bar.append(button('bv-on', 'Seguir con la guía', () => { bar.remove(); open(was.kind, was.n); }), end);
  document.body.append(bar);
}

/** No espera a nada: si sale un mensaje flotante, queda tapado hasta que se cierre la guía. */
export function initWelcome(url) {
  if (window.self !== window.top) return;
  if (asksWelcome(url)) { openWelcome(); return; }
  if (asksTour(url)) { openTour(); return; }
  // Al volver atrás, el navegador puede enseñar la página guardada sin cargarla de nuevo.
  window.addEventListener('pageshow', (e) => { if (e.persisted) showResume(); });
  if (paused()) { showResume(); return; }
  if (!isEntry(url) || !turn()) return;
  setTimeout(firstTime, 1500); // que se vea antes el mapa
}
