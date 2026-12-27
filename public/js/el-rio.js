// /el-rio/: las salidas de todos, una detrás de otra, con caudales, recuerdos, juegos y maneras de aportar por el medio.
import { outings, brief, caption, photosOf, cards, weave, listOf } from '/js/el-rio-modelo.js';
import { recent } from '/js/compartir-modelo.js';
import { MEDALS, bare, isUsable } from '/js/wrapped-modelo.js';
import { flagUrl } from '/js/wrapped-lienzo.js';
import { getMe } from '/js/me.js?v=2';
import { wishlist, toggleGo } from '/js/comunidad.js?v=6';

const box = document.querySelector('#el-rio'), PAGE = 8, params = new URLSearchParams(location.search);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null), q = encodeURIComponent;
const day = (d, o = {}) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC', ...o });
const size = (u, w) => (/^\//.test(u) ? u : `${bare(u)}=w${w}`), img = (u, alt = '', w = 1080, cls = '') => `<img src="${esc(size(u, w))}" alt="${esc(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer"${cls ? ` class="${cls}"` : ''}>`;
const store = { get: () => { try { return JSON.parse(localStorage.getItem('rg-juego-rio')) || []; } catch { return []; } }, set: (v) => { try { localStorage.setItem('rg-juego-rio', JSON.stringify(v.slice(-200))); } catch { /* sin almacenamiento */ } } };

const [cal, people0, index, events, blogs, trips, levels, faces] = await Promise.all([...['calendar', 'companeros', 'index', 'eventos', 'blogs', 'expediciones'].map((f) => get(`/data/${f}.json`)), get('/api/flow/levels'), get('/api/companions/public-photos')]);
let names, posts, list = [], shown = 0, mine = false;
const people = (people0 || []).map((p) => { const f = faces?.[p.id]; return { ...p, avatar: f && Object.hasOwn(f, 'avatar') ? f.avatar?.url || null : p.avatar }; });
const face = (p, cls = '') => (p.avatar && isUsable(p.avatar) ? `<img class="er-face ${cls}" data-l="${esc(p.name.trim()[0].toUpperCase())}" src="${esc(/^\//.test(p.avatar) ? p.avatar : `${bare(p.avatar)}=w120-h120-c`)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="er-face ${cls}" aria-hidden="true">${esc(p.name.trim()[0].toUpperCase())}</span>`);
const place = (o) => { const f = flagUrl(o.c); return `${f ? `<img class="er-flag" src="${f}" alt="" width="20" height="15">` : ''}${esc([o.rg, o.c].filter(Boolean).filter((x, i, l) => l.indexOf(x) === i).join(', '))}`; };

// ------------------------------------------------------------- salidas
function slides(photos, o, tramo) {
  const alt = `${listOf(o.rivers)}, ${day(o.d)}`;
  return `<div class="er-roll" tabindex="0" role="group" aria-label="Fotos de la salida">${photos.map((u) => `<div>${img(u, alt)}</div>`).join('')}</div>${photos.length > 1 ? `<span class="er-n" data-n>1/${photos.length}</span><button type="button" class="er-ar prev" data-go="-1" aria-label="Foto anterior">‹</button><button type="button" class="er-ar next" data-go="1" aria-label="Foto siguiente">›</button>` : ''}${tramo ? '<span class="er-tramo">Foto del tramo</span>' : ''}`;
}
function outing(o) {
  const crew = o.who.map((id) => names.get(id)), first = o.sections[0], saved = first && wishlist().has(first.id);
  return `<article class="er-post" data-post="${esc(o.id)}"><header><div class="er-faces">${[...crew].sort((a, b) => !!b.avatar - !!a.avatar).slice(0, 3).map((p) => face(p)).join('')}</div><div><h2>${esc(listOf(o.rivers))}</h2><p>${place(o)} · <time datetime="${o.d}">${day(o.d)}</time></p></div></header>
    <div class="er-photos" data-photos>${o.albums.length ? '<div class="er-roll wait"></div>' : slides(o.photos, o, true)}</div>
    <dl class="er-facts">${o.km ? `<div><dd>${(Math.round(o.km * 10) / 10).toLocaleString('es-ES')}</dd><dt>km</dt></div>` : ''}${o.grade ? `<div><dd>${esc(o.grade)}</dd><dt>grado</dt></div>` : ''}<div><dd>${crew.length + o.others || 1}</dd><dt>en el agua</dt></div></dl>
    <p class="er-text">${esc(caption(o, names))}${o.blog ? ` <a href="${esc(o.blog)}" target="_blank" rel="noopener">Leer la crónica</a>` : ''}</p>
    ${crew.length > 1 ? `<p class="er-crew">${crew.map((p) => `<a href="/companeros/${q(p.id)}/">${esc(p.name)}</a>`).join(', ')}</p>` : ''}
    <div class="er-acts">${first ? `<a class="btn" href="/?t=${q(first.id)}">Ver el tramo</a><button type="button" class="btn" data-save="${esc(first.id)}" aria-pressed="${saved}">${saved ? '★ Guardado' : '☆ Quiero ir'}</button><a class="btn" href="/proponer/?descenso=${q(first.id)}">Yo también estuve</a>` : ''}<a class="btn" href="/compartir/?salida=${q(o.id)}">Compartir</a></div></article>`;
}
async function album(el, o) {
  const { photos, tramo } = await photosOf(o), slot = el.querySelector('[data-photos]');
  if (!photos.length) { if (el.dataset.post) el.remove(); else slot.remove(); return; } // sin ninguna foto no hay post
  if (el.dataset.post) { slot.innerHTML = slides(photos, o, tramo); roll(slot); } else slot.innerHTML = img(photos[0]);
}
function roll(slot) {
  const r = slot.querySelector('.er-roll'), n = slot.querySelector('[data-n]'), of = r.children.length; if (!n) return;
  const at = () => Math.round(r.scrollLeft / r.clientWidth), paint = () => { n.textContent = `${at() + 1}/${of}`; slot.querySelector('.prev').disabled = at() < 1; slot.querySelector('.next').disabled = at() >= of - 1; };
  r.addEventListener('scroll', paint, { passive: true }); slot.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => r.scrollBy({ left: Number(b.dataset.go) * r.clientWidth, behavior: 'smooth' }); }); paint();
}

// ------------------------------------------------------------- tarjetas intercaladas
const card = (k, tag, html, photo = '') => `<article class="er-card ${k}" data-card="${k}">${photo ? `<div class="er-pic">${img(photo)}</div>` : ''}<div class="er-in"><p class="er-tag">${tag}</p>${html}</div></article>`;
const DRAW = {
  caudal: ({ s, v, on, t, photo }) => card('caudal', 'Caudal de ahora', `<h2>${esc(s.r)} está en su punto</h2><p class="er-big">${v.toLocaleString('es-ES', { maximumFractionDigits: v < 10 ? 2 : 0 })} <small>${on === 'q' ? 'm³/s' : 'm'}</small></p><p>${esc(s.s)} · ${esc(s.g)} · ${s.k ? `${s.k.toLocaleString('es-ES')} km · ` : ''}${esc(s.rg || s.c)}</p><p class="er-small">Lectura de las ${new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}. Es orientativa: compruébala antes de salir.</p><a class="btn primary" href="/?t=${q(s.id)}">Ver el tramo</a>`, photo),
  recuerdo: ({ post: o, years }) => card('recuerdo', years === 1 ? 'Hace un año' : `Hace ${years} años`, `<h2>${esc(listOf(o.rivers))}</h2><p>${esc(caption(o, names))}</p><p class="er-small">${day(o.d)}</p><a class="btn primary" href="/compartir/?salida=${q(o.id)}&formato=whatsapp">Mandárselo al grupo</a>`, o.albums.length ? '' : o.photos[0]).replace('<div class="er-in">', o.albums.length ? '<div class="er-pic er-wait" data-photos></div><div class="er-in">' : '<div class="er-in">').replace('data-card=', `data-of="${esc(o.id)}" data-card=`),
  socio: ({ p }) => card('socio', p.socio ? 'Socio de Packrafting.cat' : 'Compañero de río', `<div class="er-who">${face(p, 'big')}<h2>${esc(p.name)}</h2></div><dl class="er-facts"><div><dd>${p.descents}</dd><dt>descensos</dt></div><div><dd>${p.rivers || '–'}</dd><dt>ríos</dt></div><div><dd>${(p.countries || []).length || '–'}</dd><dt>países</dt></div></dl><a class="btn primary" href="/companeros/${q(p.id)}/">Ver su ficha</a>`),
  evento: ({ e, trip }) => card('evento', e.own ? 'Vamos nosotros' : 'En la agenda', `<h2>${esc(e.name)}</h2><p class="er-big">${day(e.start, { year: undefined, month: 'short' })}${e.end && e.end !== e.start ? ` <small>al ${day(e.end, { year: undefined, month: 'short' })}</small>` : ''}</p>${trip?.description ? `<p>${esc(brief(trip.description))}</p>` : `<p>${esc(e.org || '')}</p>`}<a class="btn primary" href="${trip ? `/expediciones/#${q(trip.id)}` : '/eventos/'}">Ver ${trip ? 'la expedición' : 'los eventos'}</a>`),
  blog: ({ b }) => card('blog', `En el blog de ${esc(b.n)}`, `<h2>${esc(b.title)}</h2><p class="er-small">${day(b.d)}</p><a class="btn primary" href="${esc(b.url)}" target="_blank" rel="noopener">Leerlo</a>`),
  medalla: ({ what, year, v, first }) => card('medalla', `Podio de ${year}`, `<div class="er-who">${first.slice(0, 2).map((p) => face(p, 'big')).join('')}<h2>${esc(listOf(first.map((p) => p.name)))}</h2></div><p class="er-big">🥇 ${v.toLocaleString('es-ES', { maximumFractionDigits: 0 })}</p><p>${esc(MEDALS[what] || what)}. Aún se puede mover.</p><a class="btn primary" href="/podios/">Ver los podios</a>`),
  aportar: ({ title, text, href, cta, drops, photo }) => card('aportar', `💧 ${esc(drops)} gotas`, `<h2>${esc(title)}</h2><p>${esc(text)}</p><a class="btn primary" href="${esc(href)}">${esc(cta)}</a><p class="er-small">Las gotas llegan al aprobarlo. <a href="/gotas/">Para qué sirven</a></p>`, photo),
  juego: (x) => card('juego', '¿Qué río es?', `<div class="er-opts" data-quiz="${esc(x.id)}">${x.options.map((o) => `<button type="button" class="btn" data-opt="${esc(o)}">${esc(o)}</button>`).join('')}</div><p class="er-res" role="status" data-res></p>`, x.photo),
  wrapped: () => card('wrapped', 'Se acaba el año', '<h2>Tu 2026 en el río ya está listo</h2><p>Tus km, tu mapa y tu gente, en láminas y en un vídeo con tu propia música.</p><a class="btn primary" href="/wrapped/">Ver mi Wrapped</a>'),
};

// ------------------------------------------------------------- pantalla
const near = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { near.unobserve(e.target); const o = posts.find((p) => p.id === (e.target.dataset.post || e.target.dataset.of)); if (o?.albums.length) album(e.target, o); } }, { rootMargin: '900px 0px' });
const more = new IntersectionObserver((l) => { if (l[0].isIntersecting) add(); }, { rootMargin: '1600px 0px' });
function add() {
  const feed = box.querySelector('#er-feed'), part = list.slice(shown, shown + PAGE), t = document.createElement('template'); shown += part.length;
  t.innerHTML = part.map((x) => (x.kind === 'salida' ? outing(x) : DRAW[x.kind](x))).join(''); const els = [...t.content.children]; feed.append(t.content);
  for (const el of els) { if (el.dataset.post) roll(el.querySelector('[data-photos]')); if (el.dataset.post || el.dataset.of) near.observe(el); }
  const end = box.querySelector('#er-end'); if (shown < list.length) { more.unobserve(end); more.observe(end); return; }
  more.disconnect(); end.innerHTML = list.length ? '<h2>Ya lo has visto todo</h2><p>¿Salimos al río?</p><p class="er-acts"><a class="btn primary" href="/donde-remar-hoy/">Dónde remar hoy</a><a class="btn" href="/proponer/?descenso">Añadir mi salida</a></p>' : '<h2>Aún no sales en ninguna</h2><p>Apunta tu primera salida y la verás aquí.</p><p class="er-acts"><a class="btn primary" href="/proponer/?descenso">Añadir mi salida</a></p>';
}
/** «¿Has remado?»: a quien ha salido en las últimas tres semanas, compartirlo; al resto, apuntarlo. */
function invite(today, me) {
  const last = me && names.has(me) ? recent(posts, me, today)[0] : null, ago = last ? Math.round((Date.parse(today) - Date.parse(last.d)) / 864e5) : 0;
  return `<aside class="er-ask"><p><b>${!last ? '¿Has remado últimamente?' : `¿Compartes ${ago === 0 ? 'lo de hoy' : ago === 1 ? 'lo de ayer' : 'tu última salida'}?`}</b> ${last ? `${esc(listOf(last.rivers))}, en una historia, un reel o por WhatsApp.` : 'Prepara una historia, un reel o un mensaje con tus fotos.'}</p><a class="btn primary" href="/compartir/${last ? `?salida=${q(last.id)}` : ''}">Prepararlo</a></aside>`;
}
function start() {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }), me = getMe(), pin = params.get('salida');
  let p = mine ? posts.filter((o) => o.who.includes(me)) : posts; const at = p.findIndex((o) => o.id === pin); if (at > 0) p = [p[at], ...p.filter((_, i) => i !== at)];
  const lv = levels?.tramos && Math.abs(Date.now() - levels.now) < 3e5 ? levels.tramos : null;
  list = mine ? p : weave(p, cards({ posts, cal, index: index || [], people, events: events || [], blogs, trips: trips || [], levels: lv, today, me })); shown = 0; more.disconnect(); near.disconnect();
  box.innerHTML = `${me && names.has(me) ? `<div class="er-tabs" role="group" aria-label="Qué ver"><button type="button" class="btn" aria-pressed="${!mine}" data-tab="0">Todo</button><button type="button" class="btn" aria-pressed="${mine}" data-tab="1">Donde salgo yo</button></div>` : ''}${invite(today, me)}<div id="er-feed"></div><div id="er-end" class="er-end"></div>`;
  box.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { mine = b.dataset.tab === '1'; start(); }; }); add();
}
box.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.save) { toggleGo(b.dataset.save); const on = wishlist().has(b.dataset.save); box.querySelectorAll('[data-save]').forEach((x) => { if (x.dataset.save === b.dataset.save) { x.setAttribute('aria-pressed', String(on)); x.textContent = on ? '★ Guardado' : '☆ Quiero ir'; } }); }
  if (b.dataset.opt) {
    const g = b.closest('[data-quiz]'), x = list.find((c) => c.id === g.dataset.quiz), ok = b.dataset.opt === x.answer, res = g.parentElement.querySelector('[data-res]'), log = [...store.get(), ok]; store.set(log);
    g.querySelectorAll('button').forEach((o) => { o.disabled = true; if (o.dataset.opt === x.answer) o.classList.add('yes'); else if (o === b) o.classList.add('no'); });
    const hits = log.filter(Boolean).length; res.innerHTML = `${ok ? '¡Sí!' : 'Casi.'} Es ${esc(x.answer)} (${esc(x.c)}). Llevas ${hits} de ${log.length}. ${x.section ? `<a href="/?t=${q(x.section)}">Ver el tramo</a>` : ''}`;
  }
});
// Una foto que ya no existe no deja un hueco.
box.addEventListener('error', (e) => { const i = e.target; if (i.tagName !== 'IMG') return; const pic = i.closest('.er-pic'); if (pic) pic.remove(); else if (i.matches('.er-face')) i.replaceWith(Object.assign(document.createElement('span'), { className: i.className, textContent: i.dataset.l })); else i.closest('.er-roll > div')?.classList.add('lost'); }, true);
if (!cal || !people0) box.innerHTML = '<p>No se han podido cargar las salidas. Inténtalo más tarde.</p>';
else { names = new Map(people.map((p) => [p.id, p])); posts = outings(cal, people); start(); document.addEventListener('rg:me', () => { if (!box.querySelector('.er-tabs')) start(); }); }
