// Mensajes destacados: un flotante al entrar, un botón en su esquina para volver a leer los flotantes, y la campana de la cabecera para volver a leerlos.
// Lo leído se guarda en este navegador (localStorage «rg-mensajes») y, con cuenta, también en ella. Se escriben en /admin/mensajes/.
import { KINDS as WRITTEN, PERSONAL, SHAPES, closed, floated, inLang, plan, readSome, rich, safeUrl } from './mensajes-modelo.js?v=4';
import { deviceEndpoint, openPush } from './push.js?v=3';

const KINDS = { ...WRITTEN, ...PERSONAL };
const KEY = 'rg-mensajes', CACHE = 'rg-mios';
const lang = location.pathname.match(/^\/(en|ca|fr|it|pl)(\/|$)/)?.[1] || 'es';
// Formularios: el flotante taparía sus botones. La campana sí está.
const QUIET = /^(\/(en|ca|fr|it|pl))?\/(proponer|editar|compra|compras|privacidad)\//;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } };

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
function css() {
  return new Promise((done) => {
    if (document.querySelector('link[data-mensajes]')) return done();
    const l = el('link'); l.rel = 'stylesheet'; l.href = '/css/mensajes.css?v=5'; l.dataset.mensajes = ''; l.onload = l.onerror = done;
    document.head.append(l);
  });
}
function anchor(cls, text, url) {
  const a = el('a', cls, text);
  a.href = url;
  if (!url.startsWith('/')) { a.target = '_blank'; a.rel = 'noopener'; }
  return a;
}
function link(m) {
  const url = safeUrl(m.url);
  return url && anchor('btn primary', m.cta || 'Ver más', url);
}
/** El texto, con sus enlaces. */
function text(m) {
  const p = el('p', 'mz-body');
  p.append(...rich(m.body).map((x) => (x.url ? anchor('', x.text, x.url) : x.text)));
  return p;
}
function picture(m) {
  if (!m.img) return null;
  const i = el('img', 'mz-img'); i.alt = m.img.alt || ''; i.decoding = 'async'; i.style.aspectRatio = (SHAPES[m.img.r] || SHAPES['16:9'])[0];
  i.onerror = () => i.remove(); i.src = m.img.src;
  return i;
}
const tag = (m) => { const [icon, name] = KINDS[m.kind] || KINDS.novedad, t = el('p', 'mz-kind'), i = el('span', '', icon); i.setAttribute('aria-hidden', 'true'); t.append(i, ' ', el('span', '', name)); return t; };

/** El flotante. more: cuántos quedan por leer. También lo usa la vista previa de /admin/mensajes/. */
export function card(m, { more = 0, onClose = () => {}, onList = () => {} } = {}) {
  const c = el('section', `mz-card mz-${m.kind}`), x = el('button', 'mz-x', '×'), acts = el('div', 'mz-acts');
  c.setAttribute('aria-label', 'Mensaje destacado');
  x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.onclick = onClose;
  c.append(x, tag(m), el('h2', '', m.title));
  const pic = picture(m); if (pic) c.append(pic);
  if (m.body) c.append(text(m));
  const a = link(m);
  if (a) acts.append(a);
  const list = el('button', 'mz-list'); list.type = 'button'; list.onclick = onList;
  list.textContent = more ? (more === 1 ? 'Ver 1 mensaje más' : `Ver ${more} mensajes más`) : 'Leer más';
  list.hidden = !more;
  acts.append(list); c.append(acts);
  for (const x of c.querySelectorAll('a')) x.addEventListener('click', onClose);
  return c;
}
/** Pantalla de móvil, también en horizontal: el flotante sale en una línea. En ordenador, entero. */
const small = () => matchMedia('(max-width: 600px), (max-height: 500px)').matches;
/** El flotante al entrar en el móvil: una línea con el título y «Leer más», que lo abre entero. Sin texto ni imagen que ampliar, su enlace. «Importante» sale entero. */
export function strip(m, { onClose = () => {}, onOpen = () => {} } = {}) {
  if (m.kind === 'importante') return null;
  const c = el('section', `mz-card mz-strip mz-${m.kind}`), x = el('button', 'mz-x', '×'), [icon, name] = KINDS[m.kind] || KINDS.novedad, i = el('span', 'mz-ico', icon);
  c.setAttribute('aria-label', 'Mensaje destacado');
  i.setAttribute('role', 'img'); i.setAttribute('aria-label', name); i.title = name;
  x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.onclick = onClose;
  c.append(i, el('h2', '', m.title));
  if (m.body || m.img) { const b = el('button', 'mz-list', 'Leer más'); b.type = 'button'; b.onclick = onOpen; c.append(b); }
  else { const a = link(m); if (a) { a.className = 'mz-list'; a.addEventListener('click', onClose); c.append(a); } }
  c.append(x);
  return c;
}
/** En el móvil el texto se corta a tres líneas: si no cabe, «Leer más» abre la lista. */
export function fit(c) {
  const p = c.querySelector('.mz-body'), b = c.querySelector('.mz-list');
  if (p && b.hidden && p.scrollHeight > p.clientHeight + 2) b.hidden = false;
}

const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 15a2 2 0 0 1-2 2H9l-5 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/><path d="M8.5 9h7M8.5 12.5h4.5"/></svg>';
/**
 * El botón de la esquina: el historial de los flotantes y cada uno entero, en el mismo sitio donde salen.
 * all(): los que hay · fresh(): ids sin leer · onRead(ids). → { sync(busy) }: se esconde mientras flota un mensaje (busy).
 */
function corner({ all, fresh, onRead }) {
  const b = el('button', 'mz-corner'); b.type = 'button'; b.innerHTML = ICON; b.hidden = true;
  b.setAttribute('aria-expanded', 'false'); document.body.append(b);
  let view = null, busy = false;
  const unread = () => { const ids = fresh(); return all().filter((m) => ids.includes(m.id)); };
  const sync = (now = busy) => {
    busy = now;
    const n = unread().length, label = n ? 'Mensajes destacados: hay mensajes sin leer' : 'Mensajes destacados';
    b.hidden = busy || !!view || !all().length; b.classList.toggle('has-new', !!n); b.title = label; b.setAttribute('aria-label', label);
  };
  const show = (next, focus) => {
    view?.remove(); view = next; b.setAttribute('aria-expanded', String(!!view));
    if (view) { view.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); }); document.body.append(view); view.querySelector(focus)?.focus({ preventScroll: true }); }
    sync();
  };
  const close = () => { show(null); b.focus({ preventScroll: true }); };
  const read = (m) => {
    const c = card(m, { onClose: close });
    c.classList.add('mz-full');
    if (all().length > 1) { const back = el('button', 'mz-list mz-back', '← Todos los mensajes'); back.type = 'button'; back.onclick = () => history(m.id); c.querySelector('.mz-acts').append(back); }
    show(c, '.mz-x'); onRead([m.id]);
  };
  const history = (id) => {
    const c = el('section', 'mz-card mz-history'), x = el('button', 'mz-x', '×'), h = el('h2', '', 'Mensajes destacados'), ul = el('ul'), ids = unread().map((m) => m.id);
    x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.onclick = close; c.setAttribute('aria-label', 'Mensajes destacados');
    for (const m of all()) {
      const li = el('li'), go = el('button'), words = el('span', 'mz-words'), k = tag(m), t = el('time', '', new Date(`${m.date}T12:00:00`).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }));
      go.type = 'button'; go.dataset.id = m.id; go.onclick = () => read(m); t.dateTime = m.date;
      const small = el('span', 'mz-kind'); small.append(...k.childNodes, ' · ', t);
      if (ids.includes(m.id)) small.append(' ', el('b', 'mz-new', 'Sin leer'));
      words.append(el('b', '', m.title), small);
      const pic = picture(m); if (pic) { pic.alt = ''; pic.loading = 'lazy'; pic.style.aspectRatio = ''; go.append(pic); }
      go.append(words); li.append(go); ul.append(li);
    }
    c.append(x, h, ul); show(c, id ? `[data-id="${id}"]` : '.mz-x');
  };
  b.onclick = () => { const l = all(); if (l.length === 1) read(l[0]); else history(); };
  return { sync, read, hide: () => { if (view) show(null); } };
}

const cid = () => { try { return JSON.parse(localStorage.getItem('rg-cid')) || ''; } catch { return ''; } };
const NONE = { account: false, read: [], items: [] };
const ask = async (path, data) => {
  const r = await fetch(`/api/mensajes/${path}`, { method: 'POST', cache: 'no-store', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...data, cid: cid(), endpoint: await deviceEndpoint() }) });
  if (!r.ok) throw Error(r.status);
  return r.json();
};
/**
 * Lo leído en la cuenta y los avisos personales. now: preguntar siempre (al abrir la campana). Si no, solo cuando puede
 * haber algo (cuenta, avisos activados o algo enviado desde este navegador) y como mucho cada dos minutos.
 */
async function mine(now) {
  try {
    if (!now) {
      const c = JSON.parse(sessionStorage.getItem(CACHE));
      if (c && Date.now() - c.at < 12e4) return c.data;
      if (!cid() && !localStorage.getItem('rg-con-cuenta') && !await deviceEndpoint()) return NONE;
    }
    const data = await ask('mios', {});
    sessionStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), data }));
    if (data.account) localStorage.setItem('rg-con-cuenta', '1'); else localStorage.removeItem('rg-con-cuenta');
    return data;
  } catch { return NONE; }
}
/** Apunta lo leído en la cuenta (generales) y en el historial personal («a…»). */
async function share(ids) {
  if (!ids.length) return;
  try { sessionStorage.removeItem(CACHE); } catch { /* sin almacenamiento */ }
  if (ids.some((x) => typeof x === 'string') || localStorage.getItem('rg-con-cuenta')) await ask('leidos', { ids }).catch(() => {});
}
/** Viene de tocar una notificación push: ?leido=m12 (general) o ?leido=a34 (personal). Se quita de la dirección. */
function arrival() {
  const u = new URL(location.href), ref = u.searchParams.get('leido');
  if (!ref) return null;
  u.searchParams.delete('leido'); history.replaceState(history.state, '', u);
  return /^m\d{1,9}$/.test(ref) ? Number(ref.slice(1)) : /^a\d{1,12}$/.test(ref) ? ref : null;
}

/** Para las páginas sin campana (/admin/compras/). */
export async function readArrival() { const from = arrival(); if (from) await share([from]); }

/** «Avisarme también por email»: a quien le han apuntado en un descenso y dio su email cuando solo servía para recuperar la cuenta. */
function mailOffer() {
  const p = el('p', 'mz-offer'), b = el('button', 'btn', '📧 Avisarme también por email'); b.type = 'button';
  b.onclick = async () => {
    b.disabled = true;
    const r = await fetch('/api/auth/avisos', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ companion: true, lang }) }).catch(() => null);
    if (r?.ok) { try { sessionStorage.removeItem(CACHE); } catch { /* sin almacenamiento */ } p.textContent = 'Hecho. Puedes quitarlo cuando quieras en «Mi guía».'; } else { b.disabled = false; b.textContent = 'No se ha podido activar. Reintentar'; }
  };
  p.setAttribute('role', 'status'); p.append(b);
  return p;
}

/** Una entrada de la lista de la campana. También la usa la vista previa de /admin/mensajes/. */
export function entry(m, isNew) {
  const li = el('li'), box = el('details'), head = el('summary'), k = tag(m);
  const t = el('time', '', new Date(`${m.date}T12:00:00`).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' }));
  li.dataset.kind = m.kind; t.dateTime = m.date; k.append(' · ', t);
  if (isNew) { li.className = 'is-new'; k.append(' ', el('b', 'mz-new', 'Sin leer')); }
  head.append(k, el('h3', '', m.title)); box.append(head);
  // La imagen se pide al abrir la entrada, no al abrir la lista.
  if (m.img) box.addEventListener('toggle', () => { const pic = picture(m); if (pic) head.after(pic); }, { once: true });
  if (m.body) box.append(text(m));
  const a = link(m); if (a) { a.className = 'mz-link'; box.append(a); }
  if (m.offer) box.append(mailOffer());
  li.append(box);
  return li;
}

/** fresh: sin leer · focus: la que sale ya abierta · onRead(ids): al abrir una o al marcarlas todas. */
function panel(list, failed, { fresh, focus, onRead }) {
  const d = el('dialog', 'push-dialog mz-panel');
  d.setAttribute('aria-labelledby', 'mz-t');
  const f = el('form', 'pd-close'), x = el('button', '', '×'); f.method = 'dialog'; x.setAttribute('aria-label', 'Cerrar'); f.append(x);
  const h = el('h2', '', 'Novedades y avisos'); h.id = 'mz-t';
  d.append(f, h);
  if (!list.length) d.append(el('p', 'mz-empty', failed ? 'No se han podido cargar los mensajes. Inténtalo más tarde.' : 'No hay mensajes por ahora.'));
  const ul = el('ul', 'mz-items'), all = el('button', 'mz-list mz-all', 'Marcar todas como leídas');
  all.type = 'button'; all.hidden = !fresh.length;
  const seen = (li) => { li.className = ''; li.querySelector('.mz-new')?.remove(); all.hidden = !ul.querySelector('.is-new'); };
  all.onclick = () => { ul.querySelectorAll('.is-new').forEach(seen); onRead(fresh); d.querySelector('.pd-close button').focus(); };
  for (const m of list) {
    const li = entry(m, fresh.includes(m.id)), box = li.firstChild;
    // Solo cuenta como leída al abrirla.
    box.addEventListener('toggle', () => { if (box.open && li.className) { seen(li); onRead([m.id]); } });
    if (m.id === focus) box.open = true;
    ul.append(li);
  }
  // Filtro por tipo: solo los tipos que hay, y solo si hay más de uno.
  const kinds = Object.keys(KINDS).filter((k) => list.some((m) => m.kind === k));
  if (kinds.length > 1) {
    const bar = el('div', 'mz-filter'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Filtrar por tipo');
    for (const k of ['', ...kinds]) {
      const c = el('button', '', k ? '' : 'Todas'); c.type = 'button'; c.setAttribute('aria-pressed', String(!k));
      if (k) { const i = el('span', '', KINDS[k][0]); i.setAttribute('aria-hidden', 'true'); c.append(i, ' ', el('span', '', KINDS[k][1])); }
      c.onclick = () => {
        for (const x of bar.children) x.setAttribute('aria-pressed', String(x === c));
        for (const li of ul.children) li.hidden = !!k && li.dataset.kind !== k;
      };
      bar.append(c);
    }
    d.append(bar);
  }
  if (list.length) d.append(all, ul);
  const foot = el('div', 'mz-foot'), b = el('button', 'btn', '🔔 Elegir notificaciones push'); b.type = 'button';
  b.onclick = () => { d.close(); openPush(); };
  foot.append(el('p', 'pd-small', 'Las notificaciones push te llegan a este dispositivo aunque no tengas la web abierta.'), b);
  d.append(foot);
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('a')) d.close(); });
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}

export async function initMensajes() {
  const from = arrival();
  const bar = document.querySelector('.topbar'), bell = bar?.querySelector('.nav-bell');
  if (!bell || window.self !== window.top) return;
  bell.title = 'Novedades y avisos'; bell.setAttribute('aria-label', 'Novedades y avisos');
  let num = bell.querySelector('.mz-num');
  if (!num) { num = el('b', 'mz-num'); num.hidden = true; num.setAttribute('aria-hidden', 'true'); bell.append(num); }

  let start; const ready = new Promise((done) => { start = done; });
  let list = [], own = [], failed = false, now = { show: null, state: { r: [], f: [] }, unread: [] }, box = null, spot = null;
  const pending = () => [...now.unread, ...own.filter((m) => !m.read).map((m) => m.id)];
  const dot = () => {
    const n = pending().length;
    num.hidden = !n; num.textContent = n > 9 ? '9+' : n;
    // La página siguiente lo enseña desde el principio (scripts/cabecera-html.mjs).
    try { if (n) localStorage.setItem('rg-sin-leer', num.textContent); else localStorage.removeItem('rg-sin-leer'); } catch { /* sin almacenamiento */ }
    bell.setAttribute('aria-label', n ? 'Novedades y avisos: hay mensajes sin leer' : 'Novedades y avisos');
    spot?.sync();
  };
  // La campana se mueve una vez por visita y mensaje nuevo, no en cada página.
  const ring = () => {
    try {
      const before = JSON.parse(sessionStorage.getItem('rg-campana')) || [], ids = pending();
      if (!ids.some((x) => !before.includes(x))) return;
      sessionStorage.setItem('rg-campana', JSON.stringify([...new Set([...before, ...ids])]));
    } catch { return; }
    bell.classList.add('ring'); setTimeout(() => bell.classList.remove('ring'), 2500);
  };
  const keep = (st) => { save(st); now = plan(list, st); dot(); };
  const hide = () => { box?.remove(); box = null; spot?.hide(); spot?.sync(false); };
  /** Al leer algo: se descuenta aquí y se apunta en la cuenta o en el historial personal. */
  const onRead = (ids) => {
    for (const m of own) if (ids.includes(m.id)) m.read = true;
    keep(readSome(now.state, ids.filter((x) => typeof x === 'number')));
    return share(ids);
  };
  const styles = css();
  // Desde una notificación, la lista guardada en el navegador puede no tener todavía ese mensaje.
  const got = fetch('/api/mensajes', from ? { cache: 'reload' } : {}).then((r) => { if (!r.ok) throw Error(r.status); return r.json(); })
    .then((j) => { list = j.messages.map((m) => inLang(m, lang)); }).catch(() => { failed = true; });
  const merge = async (fresh) => { const d = await mine(fresh); own = d.items; if (d.offer) for (const m of own) m.offer = m.kind === 'companeros'; keep(readSome(now.state, d.read)); };
  const openList = async (focus) => {
    await Promise.all([styles, got, ready]);
    if (!failed) await merge(true);
    if (document.querySelector('.mz-panel')) return;
    hide();
    panel([...list, ...own].sort((a, b) => b.date.localeCompare(a.date)), failed, { fresh: pending(), focus, onRead });
  };
  bell.addEventListener('click', () => openList());

  await Promise.all([styles, got]);
  if (failed) { start(); return; }
  now = plan(list, load());
  // Reactivado: lo que la cuenta tenía apuntado como leído ya no vale.
  if (now.back.length) try { sessionStorage.removeItem(CACHE); } catch { /* sin almacenamiento */ }
  // Lo que se acaba de abrir desde una notificación push ya está leído. En la portada no se ve cuál era: se abre la lista.
  const home = /^(\/(en|ca|fr|it|pl))?\/$/.test(location.pathname) && !location.search && !location.hash;
  if (from && !home) await onRead([from]);
  await merge();
  start();
  // Sin almacenamiento no se podría recordar que está leído, y saldría en cada página: mejor solo la campana.
  const canSave = save(now.state);
  dot(); ring();
  if (from && home) { openList(from); return; }
  if (QUIET.test(location.pathname)) return;
  const m = canSave && now.show;
  spot = corner({ all: () => floated(list), fresh: () => now.unread, onRead });
  spot.sync(!!m);
  if (!m) return;
  setTimeout(() => {
    // Puede haberse leído mientras tanto, aquí o en otra pestaña.
    if ((load()?.r || []).includes(m.id) || document.querySelector('.mz-panel')) { spot.sync(false); return; }
    const onClose = () => { hide(); keep(closed(list, load() || now.state, m.id)); share([m.id]); };
    box = (small() && strip(m, { onClose, onOpen: () => { hide(); keep(closed(list, load() || now.state)); spot.read(m); } })) || card(m, { more: pending().length - 1, onClose, onList: () => { hide(); keep(closed(list, load() || now.state)); openList(m.id); } });
    document.body.append(box); fit(box);
  }, 1200);
}
