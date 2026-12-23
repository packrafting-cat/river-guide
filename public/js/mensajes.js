// Mensajes destacados: un flotante al entrar, y la campana de la cabecera para volver a leerlos.
// Lo leído se guarda en este navegador (localStorage «rg-mensajes») y, con cuenta, también en ella. Se escriben en /admin/mensajes/.
import { KINDS, closed, inLang, plan, readSome, safeUrl } from './mensajes-modelo.js?v=1';
import { openPush } from './push.js?v=3';

const KEY = 'rg-mensajes';
const lang = location.pathname.match(/^\/(en|ca|fr|it)(\/|$)/)?.[1] || 'es';
// Formularios: el flotante taparía sus botones. La campana sí está.
const QUIET = /^(\/(en|ca|fr|it))?\/(proponer|editar|compra|compras|privacidad)\//;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } };

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
function css() {
  return new Promise((done) => {
    if (document.querySelector('link[data-mensajes]')) return done();
    const l = el('link'); l.rel = 'stylesheet'; l.href = '/css/mensajes.css?v=1'; l.dataset.mensajes = ''; l.onload = l.onerror = done;
    document.head.append(l);
  });
}
function link(m) {
  const url = safeUrl(m.url);
  if (!url) return null;
  const a = el('a', 'btn primary', m.cta || 'Ver más');
  a.href = url;
  if (!url.startsWith('/')) { a.target = '_blank'; a.rel = 'noopener'; }
  return a;
}
const tag = (m) => { const [icon, name] = KINDS[m.kind] || KINDS.novedad, t = el('p', 'mz-kind'), i = el('span', '', icon); i.setAttribute('aria-hidden', 'true'); t.append(i, ' ', el('span', '', name)); return t; };

/** El flotante. more: cuántos quedan por leer. También lo usa la vista previa de /admin/mensajes/. */
export function card(m, { more = 0, onClose = () => {}, onList = () => {} } = {}) {
  const c = el('section', `mz-card mz-${m.kind}`), x = el('button', 'mz-x', '×'), acts = el('div', 'mz-acts');
  c.setAttribute('aria-label', 'Mensaje destacado');
  x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.onclick = onClose;
  c.append(x, tag(m), el('h2', '', m.title));
  if (m.body) c.append(el('p', 'mz-body', m.body));
  const a = link(m);
  if (a) { a.addEventListener('click', onClose); acts.append(a); }
  const list = el('button', 'mz-list'); list.type = 'button'; list.onclick = onList;
  list.textContent = more ? (more === 1 ? 'Ver 1 mensaje más' : `Ver ${more} mensajes más`) : 'Leer más';
  list.hidden = !more;
  acts.append(list); c.append(acts);
  return c;
}
/** En el móvil el texto se corta a tres líneas: si no cabe, «Leer más» abre la lista. */
export function fit(c) {
  const p = c.querySelector('.mz-body'), b = c.querySelector('.mz-list');
  if (p && b.hidden && p.scrollHeight > p.clientHeight + 2) b.hidden = false;
}

/** Lo leído en la cuenta: [] si no hay cuenta o no se puede consultar. */
const remote = () => fetch('/api/mensajes/leidos', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).then((j) => { signed = !!j.ids; return j.ids || []; }).catch(() => []);
let signed = false;
function share(ids) {
  if (signed && ids.length) fetch('/api/mensajes/leidos', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids }) }).catch(() => {});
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
    const li = el('li'), box = el('details'), head = el('summary'), k = tag(m);
    const t = el('time', '', new Date(`${m.date}T12:00:00`).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' }));
    li.dataset.kind = m.kind; t.dateTime = m.date; k.append(' · ', t);
    if (fresh.includes(m.id)) { li.className = 'is-new'; k.append(' ', el('b', 'mz-new', 'Sin leer')); }
    head.append(k, el('h3', '', m.title)); box.append(head);
    if (m.body) box.append(el('p', 'mz-body', m.body));
    const a = link(m); if (a) { a.className = 'mz-link'; box.append(a); }
    // Solo cuenta como leída al abrirla.
    box.addEventListener('toggle', () => { if (box.open && li.className) { seen(li); onRead([m.id]); } });
    if (m.id === focus) box.open = true;
    li.append(box);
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
  const foot = el('div', 'mz-foot'), b = el('button', 'btn', '🔔 Avisos de rutas nuevas'); b.type = 'button';
  b.onclick = () => { d.close(); openPush(); };
  foot.append(el('p', 'pd-small', 'Recibe una notificación en este dispositivo cuando añadamos un tramo.'), b);
  d.append(foot);
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('a')) d.close(); });
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}

export async function initMensajes() {
  const bar = document.querySelector('.topbar'), bell = bar?.querySelector('.nav-bell');
  if (!bell || window.self !== window.top) return;
  const nav = bell.parentNode, narrow = matchMedia('(max-width: 1500px)');
  bell.title = 'Novedades y avisos'; bell.setAttribute('aria-label', 'Novedades y avisos');
  const num = el('b', 'mz-num'); num.hidden = true; num.setAttribute('aria-hidden', 'true'); bell.append(num);
  // Con el menú de hamburguesa, la campana sale de él: así se ve siempre el número de mensajes sin leer.
  const place = () => (narrow.matches ? bar.insertBefore(bell, bar.querySelector('.nav-toggle')) : nav.append(bell));
  place(); narrow.addEventListener('change', place);

  let start; const ready = new Promise((done) => { start = done; });
  let list = [], failed = false, now = { show: null, state: { r: [], f: [] }, unread: [] }, box = null;
  const dot = () => {
    const n = now.unread.length;
    num.hidden = !n; num.textContent = n > 9 ? '9+' : n;
    bell.setAttribute('aria-label', n ? 'Novedades y avisos: hay mensajes sin leer' : 'Novedades y avisos');
  };
  // La campana se mueve una vez por visita y mensaje nuevo, no en cada página.
  const ring = () => {
    const top = String(Math.max(0, ...now.unread));
    try { if (top === '0' || sessionStorage.getItem('rg-campana') === top) return; sessionStorage.setItem('rg-campana', top); } catch { return; }
    bell.classList.add('ring'); setTimeout(() => bell.classList.remove('ring'), 2500);
  };
  const keep = (st) => { save(st); now = plan(list, st); dot(); };
  const hide = () => { box?.remove(); box = null; };
  const styles = css();
  const got = fetch('/api/mensajes').then((r) => { if (!r.ok) throw Error(r.status); return r.json(); })
    .then((j) => { list = j.messages.map((m) => inLang(m, lang)); }).catch(() => { failed = true; });
  const merge = async () => { const ids = await remote(); if (ids.length) keep(readSome(now.state, ids)); };
  const openList = async (focus) => {
    await Promise.all([styles, got, ready]);
    if (!failed && !signed) await merge(); // puede haber entrado en su cuenta después de cargar la página
    if (document.querySelector('.mz-panel')) return;
    hide();
    panel(list, failed, { fresh: now.unread, focus, onRead: (ids) => { share(ids); keep(readSome(now.state, ids)); } });
  };
  bell.addEventListener('click', () => openList());

  await Promise.all([styles, got]);
  if (failed) { start(); return; }
  now = plan(list, load());
  if (now.unread.length) await merge(); // sin nada pendiente no hace falta preguntar
  start();
  // Sin almacenamiento no se podría recordar que está leído, y saldría en cada página: mejor solo la campana.
  const canSave = save(now.state);
  dot(); ring();
  if (!canSave || !now.show || QUIET.test(location.pathname)) return;
  const m = now.show;
  setTimeout(() => {
    // Puede haberse leído mientras tanto, aquí o en otra pestaña.
    if ((load()?.r || []).includes(m.id) || document.querySelector('.mz-panel')) return;
    box = card(m, { more: now.unread.length - 1, onClose: () => { hide(); share([m.id]); keep(closed(list, load() || now.state, m.id)); }, onList: () => { hide(); keep(closed(list, load() || now.state)); openList(m.id); } });
    document.body.append(box); fit(box);
  }, 1200);
}
