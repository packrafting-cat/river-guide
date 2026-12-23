// Mensajes destacados: un flotante al entrar, y la campana de la cabecera para volver a leerlos.
// Lo leído se guarda solo en este navegador (localStorage «rg-mensajes»). Se escriben en /admin/mensajes/.
import { KINDS, allRead, closed, inLang, plan, safeUrl } from './mensajes-modelo.js?v=1';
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

function panel(list, failed, fresh) {
  const d = el('dialog', 'push-dialog mz-panel');
  d.setAttribute('aria-labelledby', 'mz-t');
  const f = el('form', 'pd-close'), x = el('button', '', '×'); f.method = 'dialog'; x.setAttribute('aria-label', 'Cerrar'); f.append(x);
  const h = el('h2', '', 'Novedades y avisos'); h.id = 'mz-t';
  d.append(f, h);
  if (!list.length) d.append(el('p', 'mz-empty', failed ? 'No se han podido cargar los mensajes. Inténtalo más tarde.' : 'No hay mensajes por ahora.'));
  const ul = el('ul', 'mz-items');
  for (const m of list) {
    const li = el('li', fresh.includes(m.id) ? 'is-new' : '');
    li.dataset.kind = m.kind;
    const t = el('time', '', new Date(`${m.date}T12:00:00`).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' })), k = tag(m);
    t.dateTime = m.date; k.append(' · ', t);
    li.append(k, el('h3', '', m.title));
    if (m.body) li.append(el('p', 'mz-body', m.body));
    const a = link(m); if (a) { a.className = 'mz-link'; li.append(a); }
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
  if (list.length) d.append(ul);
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
  const openList = async () => {
    await Promise.all([styles, got]);
    if (document.querySelector('.mz-panel')) return;
    const fresh = now.unread; hide(); panel(list, failed, fresh);
    if (!failed) keep(allRead(list, now.state));
  };
  bell.addEventListener('click', openList);

  await Promise.all([styles, got]);
  if (failed) return;
  now = plan(list, load());
  // Sin almacenamiento no se podría recordar que está leído, y saldría en cada página: mejor solo la campana.
  const canSave = save(now.state);
  dot(); ring();
  if (!canSave || !now.show || QUIET.test(location.pathname)) return;
  const m = now.show;
  setTimeout(() => {
    // Puede haberse leído mientras tanto, aquí o en otra pestaña.
    if ((load()?.r || []).includes(m.id) || document.querySelector('.mz-panel')) return;
    box = card(m, { more: now.unread.length - 1, onClose: () => { hide(); keep(closed(list, load() || now.state, m.id)); }, onList: openList });
    document.body.append(box); fit(box);
  }, 1200);
}
