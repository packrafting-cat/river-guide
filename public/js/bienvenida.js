// Guía de inicio (openWelcome), en fichas que se pueden saltar: sale sola en un dispositivo nuevo, al abrir el mapa. Pregunta si ya se
// tiene cuenta, deja elegir el mapa (bienvenida-mapa.js), enseña qué ríos están en su punto y acaba ofreciendo la cuenta y la
// visita virtual (visita.js), que recorre la web de verdad y nunca sale sola.
// Las dos se abren desde el menú de la cuenta, y con /?bienvenida=1 y /?tour=1. Lo visto se guarda en este navegador (localStorage «rg-bienvenida»).
// Los enlaces de las fichas no cortan el recorrido: en el navegador se abren en otra pestaña y, en la app instalada, que no tiene
// pestañas, se abren en la misma ventana y queda un botón «Seguir con la guía» (sessionStorage «rg-bienvenida-paso»).
import { asksTour, asksWelcome, examples, isEntry, inviteAgain, liveCount, resumeStep, aliasOf } from './bienvenida-modelo.js?v=4';
import { STEPS } from './visita-modelo.js?v=3';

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
const pause = (n) => { try { sessionStorage.setItem(STEP, `guia:${n}`); } catch { /* sin almacenamiento */ } };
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
  const l = el('link'); l.rel = 'stylesheet'; l.href = '/css/bienvenida.css?v=6'; l.onload = l.onerror = done; document.head.append(l);
}));

const get = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
let data;
const load = () => (data ||= Promise.all([get('/data/index.json'), get('/data/calendar.json'), get('/data/companeros.json'), get('/data/rivermap.json'), get('/data/wwguide.json'), get('/api/flow/levels'), import('./dashboard-model.js'), import('./guia-modelo.js')])
  .then(([index, calendar, people, rm, ww, flow, model, guia]) => ({ index, levels: flow?.tramos, sum: index && guia.totals([...index.filter((s) => s.ok), ...(rm?.sections || []), ...(ww?.sections || [])]), descents: index && calendar && people ? model.aggregate(index, calendar, people).descents : 0 })));

const p = (text, cls = '') => el('p', cls, text);
const list = (rows) => el('ul', 'bv-list', ...rows.map(([icon, title, text]) => { const i = el('span', 'bv-ico', icon); i.setAttribute('aria-hidden', 'true'); return el('li', '', i, el('div', '', el('b', '', title), el('span', '', text))); }));
/** Hueco para lo que llega después de abrir la ficha; si no llega, se quita. */
function later(cls, fill) {
  const box = el('div', cls); box.setAttribute('aria-busy', 'true');
  load().then(fill).then((kids) => { if (kids?.length) { box.append(...kids); box.removeAttribute('aria-busy'); } else box.remove(); }).catch(() => box.remove());
  return box;
}

/** Foto pequeña de un tramo, de su ficha; null si no tiene una de verdad. */
const photoOf = async (id) => {
  const [d, c] = await Promise.all([get(`/data/sections/${encodeURIComponent(id)}.json`), import('./config.js')]), url = c.realImage(d?.image);
  return url && (/googleusercontent\.com/.test(url) ? `${url.replace(/=[^/=]*$/, '')}=w192-h144-c` : url);
};
/** Miniatura de adorno: el nombre del río va al lado. Sin foto, o si no carga, queda la piragua. */
function thumb(src) {
  const box = el('span', 'bv-th', '🛶'); box.setAttribute('aria-hidden', 'true');
  if (src) { const i = Object.assign(el('img'), { alt: '', decoding: 'async', referrerPolicy: 'no-referrer', src }); i.onerror = () => i.remove(); box.append(i); }
  return box;
}
let found = null; // lo que había en la cuenta al entrar
let mapa; // bienvenida-mapa.js, cargado al abrir
/** Ficha que elige algo del mapa. Si el módulo no llega, se manda a Ajustes. */
const mapCard = (title, card) => ({ icon: '🗺️', title, art: () => mapa?.preview(), body: (_, art) => mapa?.[card](art) || [el('p', '', anchor('', 'Elígelo en Ajustes', '/ajustes/'))] });
/** Foto de portada de packrafting.cat. Si no llega, queda el icono sobre el degradado. */
function photo(art) {
  const i = el('img'); i.alt = ''; i.width = 960; i.height = 400; i.decoding = 'async';
  i.onerror = () => { if (i.isConnected) { art.classList.remove('has-photo'); art.replaceChildren(HELLO.icon); } };
  i.src = '/img/bienvenida.webp';
  return i;
}
const HELLO = { icon: '🛶', photo, title: 'Te damos la bienvenida', next: 'Empezar', body: (go) => [
    p('La guía de ríos de packraft y kayak de Packrafting.cat: gratuita y hecha por quienes los reman.'),
    ...(hasAccount() ? [] : [signIn(go)]),
    later('bv-stats', ({ sum, descents }) => sum && [[sum.sections, 'tramos'], [sum.km, 'km de río'], [sum.countries, 'países'], [descents, 'descensos registrados']] // las cifras de /guia/: muchos tramos vienen de otras guías, no son «revisados»
      .filter(([n]) => n).map(([n, t]) => el('div', '', el('b', '', nf(n)), el('span', '', t)))),
] };
const LAYERS = mapCard('¿Qué quieres ver en el mapa?', 'layersCard'), BASE = mapCard('¿Sobre qué mapa?', 'baseCard');
const FIND = { icon: '🔎', title: 'Encuentra tu próximo río', body: () => [
    p('Busca por nombre o filtra por país, dificultad y caudal de ahora mismo.'),
    later('bv-live', async ({ index, levels }) => {
      // De los seis primeros, tres: antes los que tienen foto (Sergi, 31/12/2026).
      const n = liveCount(levels), six = await Promise.all(examples(index || [], levels, 6).map(async (s) => ({ ...s, src: await photoOf(s.id).catch(() => null) })));
      const ex = six.sort((a, b) => !!b.src - !!a.src).slice(0, 3);
      return [...(n ? [el('p', 'bv-count', el('b', '', nf(n)), ' ', el('span', '', 'tramos con el caudal en directo'))] : []),
        ...(ex.length ? [p('En su nivel ideal ahora', 'bv-sub'), el('ul', 'bv-rivers', ...ex.map((s) => el('li', '', thumb(s.src), el('div', '', detour(`${s.r} · ${s.s}`, `/?t=${encodeURIComponent(s.id)}`), el('small', '', `${s.c} · ${s.g}`)))))] : [])];
    }),
    p('La guía orienta, pero decides tú: mira siempre el río antes de embarcar.', 'bv-note'),
  ] };
const FINISH = { icon: '⭐', title: 'Todo listo', next: 'Empezar la visita virtual', body: () => [
    ...(hasAccount() ? [p(found?.map ? 'Ya tienes aquí tu mapa, como lo dejaste.' : 'Ya has entrado en tu cuenta: tu mapa y tus favoritos te seguirán en todos tus dispositivos.'),
      ...(found?.n ? [el('p', '', anchor('', 'Ver mis ríos guardados', '/mi/#favoritos'))] : [])] : [account()]),
    // El botón es el principal, al pie. Con cuenta no hay formulario y la ficha quedaba vacía: se adelanta qué enseña (Sergi, 31/12/2026).
    el('div', 'bv-more', p('¿Te enseñamos la web, apartado por apartado?', 'bv-sub'),
      ...(hasAccount() ? [list([
        ['🗺️', 'El mapa', 'Leyenda, buscador, filtros y capas'],
        ['💧', 'La ficha de un tramo', 'Caudal, dificultad y peligros'],
        ['📚', 'Los apartados', 'Ríos, calendario, libros y más'],
        ['🙌', 'Participa y aporta', 'Valora, apunta y añade ríos'],
      ])] : []),
      el('p', 'bv-note', el('b', '', nf(STEPS.length)), ' ', el('span', '', hasAccount() ? 'pasos cortos, siempre en tu menú.' : 'pasos cortos. Puedes salir cuando quieras.'))),
    ...(hasAccount() ? [] : [p('Los dos recorridos están siempre en el menú de tu cuenta y en «Entrar».', 'bv-note')]),
  ] };
/** Quien entra desde un dispositivo nuevo ya conoce la guía: si su cuenta aún no tiene un mapa guardado, solo lo elige. */
const START = () => [HELLO, LAYERS, BASE, FIND, FINISH], BACK = [HELLO, LAYERS, BASE, FINISH];
// ------------------------------------------------------------------ cuenta
const passkey = () => import('./passkey.js?v=2');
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
/** Crear la cuenta sin salir de la guía. Solo se pide el email, y es opcional; el alias sale de él y se cambia en «Mi guía» (Sergi, 25/12/2026). */
function account() {
  const box = el('div', 'bv-acct');
  const [l, i] = field('Email (opcional)', { name: 'email', type: 'email', maxLength: 120, autocomplete: 'email' }), b = el('button', 'btn', 'Crear mi cuenta'), msg = status(), f = el('form', '', l, b);
  const why = p('Añade tu email para no perder la cuenta si cambias de dispositivo. Si eres socio, pon el que diste a la asociación y te reconoceremos.', 'bv-note');
  const safe = el('span', '', 'Se guarda cifrado. Solo te escribiremos por tu cuenta y cuando alguien te apunte en un descenso, y eso puedes quitarlo.'), link = anchor('', 'Privacidad', '/privacidad/'); link.target = '_blank'; link.rel = 'noopener';
  const alias = p('Si creas la cuenta solo con el email, tu alias es lo que va antes de la @. Puedes cambiarlo en «Mi guía».', 'bv-note');
  let created = false;
  f.noValidate = true;
  f.onsubmit = busy(b, msg, async (k) => {
    const email = l.hidden ? '' : i.value.trim();
    // Se mira antes de crear la cuenta: después, una errata la dejaría sin forma de recuperarla.
    if ((email && !i.checkValidity()) || (created && !email)) { i.focus(); throw new Error('Revisa el email: parece que no está bien escrito.'); }
    if (!created) {
      await k.signup(undefined, k.deviceName(), aliasOf(email));
      created = true;
      await tellHeader(k).catch(() => null); // la cuenta ya existe aunque falle esta consulta
      const done = p('¡Cuenta creada! La próxima vez este dispositivo te recordará.', 'bv-done'); done.setAttribute('role', 'status');
      box.firstChild.replaceWith(done);
      b.textContent = 'Guardar'; // si falla el email, se reintenta solo el email
    }
    if (email) await k.call('email', 'PUT', { email, lang });
    f.remove(); why.remove(); safe.remove(); if (!email) alias.remove();
    if (email) msg.textContent = 'Te hemos enviado un email: abre el enlace para confirmarlo. Mira también en el correo no deseado.';
  });
  box.append(p('Crea tu cuenta gratis: tu mapa, tus favoritos y tus descensos te siguen en todos tus dispositivos. Sin contraseña: con la huella, la cara o el PIN.'), f, msg, why,
    el('p', 'bv-note', safe, ' ', el('span', '', 'Responsable: Asociación Packrafting.cat.'), ' ', link), alias);
  // Sin passkeys o con las altas cerradas no se ofrece algo que no va a funcionar. Sin envío de emails, no se pide.
  passkey().then(async (k) => {
    const me = k.supported() ? await k.call('me') : {};
    if (!me.signup) box.replaceChildren(p('Puedes usar toda la guía sin cuenta.'));
    else if (!me.mail) l.hidden = why.hidden = safe.hidden = alias.hidden = true;
  }).catch((x) => { if (x.code === 'down') box.replaceChildren(p('Puedes usar toda la guía sin cuenta.')); });
  return box;
}
export const openWelcome = (start = 0) => open(start);
export const openTour = () => { remember(); return import('./visita.js?v=3').then((m) => m.startVisit()); };

async function open(start) {
  if (document.querySelector('.bv')) return;
  unpause();
  [mapa] = await Promise.all([import('./bienvenida-mapa.js').catch(() => null), css()]);
  if (document.querySelector('.bv')) return;
  found = null;
  let cards = START(), at = 0;
  const d = el('dialog', 'bv'), close = () => d.close(), from = document.activeElement;
  d.setAttribute('aria-labelledby', 'bv-t');
  const art = el('div', 'bv-art'), step = el('p', 'bv-step'), h = el('h2'), body = el('div', 'bv-body'), dots = el('div', 'bv-dots');
  h.id = 'bv-t'; h.tabIndex = -1; art.setAttribute('aria-hidden', 'true'); dots.setAttribute('aria-hidden', 'true');
  const skip = button('bv-skip', 'Saltar', () => {
    const map = cards[at] === FINISH && !document.querySelector('.page-map');
    close(); if (map) location.href = window.rgPath?.('/') || '/'; // «Ver el mapa», desde otra página
  }), later = button('btn', 'Ahora no', close), back = button('btn', 'Atrás', () => show(at - 1)), next = button('btn primary', 'Siguiente', () => {
    if (at < cards.length - 1) { show(at + 1); return; }
    go.tour();
  });
  const foot = el('div', 'bv-foot', el('div', '', later, back), dots, next);
  const go = { close, known: (got) => { found = got; cards = got.map ? [HELLO, FINISH] : BACK; show(1); }, tour: () => { d.close(); openTour(); } };
  const paintArt = () => { const c = cards[at], m = c.art?.(); art.classList.toggle('has-map', !!m); art.classList.toggle('has-photo', !!c.photo); art.replaceChildren(m || c.photo?.(art) || c.icon); };
  function show(n) {
    at = n;
    const c = cards[n], last = n === cards.length - 1, hello = c === HELLO;
    paintArt(); step.textContent = `${n + 1} de ${cards.length}`; h.textContent = c.title;
    body.replaceChildren(...c.body(go, paintArt)); body.scrollTop = 0;
    dots.replaceChildren(...cards.map((_, i) => el('i', i === n ? 'on' : '')));
    later.hidden = !hello; back.hidden = !n; skip.hidden = hello; skip.textContent = last ? 'Ver el mapa' : 'Saltar';
    next.textContent = c.next || 'Siguiente'; foot.classList.toggle('is-last', last);
    h.focus({ preventScroll: true });
  }
  d.append(el('div', 'bv-head', step, skip), art, h, body, foot);
  // Los enlaces que abren otra pestaña dejan la guía donde está. Los demás navegan aquí: se cierra, para no encontrarla
  // abierta al volver atrás, y en la app se apunta por dónde iba.
  d.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (a?.target === '_blank') return;
    if (a?.classList.contains('bv-detour')) pause(at);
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
  bar.append(button('bv-on', 'Seguir con la guía', () => { bar.remove(); open(was.n); }), end);
  document.body.append(bar);
}

const visiting = () => { try { return sessionStorage.getItem('rg-visita') !== null; } catch { return false; } };
/** No espera a nada: si sale un mensaje flotante, queda tapado hasta que se cierre la guía. */
export async function initWelcome(url) {
  if (window.self !== window.top) return;
  if (asksWelcome(url)) { openWelcome(); return; }
  if (visiting() && (await import('./visita.js?v=3')).resumeVisit()) return;
  if (asksTour(url)) { openTour(); return; }
  // Al volver atrás, el navegador puede enseñar la página guardada sin cargarla de nuevo.
  window.addEventListener('pageshow', (e) => { if (e.persisted) showResume(); });
  if (paused()) { showResume(); return; }
  if (!isEntry(url) || !turn()) return;
  setTimeout(firstTime, 1500); // que se vea antes el mapa
}
