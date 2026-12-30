// /remanso/: las salidas de todos, una detrás de otra, con caudales, recuerdos, juegos y maneras de aportar por el medio.
import { enviar } from '/js/humano.js?v=1';
import { openGallery } from '/js/gallery.js?v=2';
import { outings, brief, caption, photosOf, cards, weave, withStops, resume, listOf, shortDay, shortGrade } from '/js/el-rio-modelo.js';
import { recent } from '/js/compartir-modelo.js';
import { MEDALS, bare, isUsable } from '/js/wrapped-modelo.js';
import { flagUrl } from '/js/wrapped-lienzo.js';
import { getMe } from '/js/me.js?v=2';
import { reportDialog } from '/js/denuncia.js?v=1';
import { cid, wishlist, toggleGo } from '/js/comunidad.js?v=7';
import { gauge, rightNow, thatDay } from '/js/el-rio-caudal.js';
import { LOCALE, PREFIX, T, ready } from '/js/idioma.js';

const box = document.querySelector('#el-rio'), PAGE = 8, params = new URLSearchParams(location.search);
/** Relanzar (que una salida vuelva arriba con el nombre de quien la relanza) está hecho pero escondido hasta que se decida si se queda. Con `true` vuelve todo; falta entonces devolver su frase a privacy-page.mjs. */
const RELAY = false;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null), q = encodeURIComponent;
const day = (d, o = {}) => new Date(`${d}T12:00:00Z`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC', ...o });
const size = (u, w) => (/^\//.test(u) ? u : `${bare(u)}=w${w}`), img = (u, alt = '', w = 1080, cls = '') => `<img src="${esc(size(u, w))}" alt="${esc(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer"${cls ? ` class="${cls}"` : ''}>`;
const store = { get: () => { try { return JSON.parse(localStorage.getItem('rg-juego-rio')) || []; } catch { return []; } }, set: (v) => { try { localStorage.setItem('rg-juego-rio', JSON.stringify(v.slice(-200))); } catch { /* sin almacenamiento */ } } };

const [cal, people0, index, events, blogs, trips, levels, faces, rio] = await Promise.all([...['calendar', 'companeros', 'index', 'eventos', 'blogs', 'expediciones'].map((f) => get(`/data/${f}.json`)), get('/api/flow/levels'), get('/api/companions/public-photos'), get('/api/rio'), ready]);
let names, posts, list = [], shown = 0, mine = false, lv = null;
const people = (people0 || []).map((p) => { const f = faces?.[p.id]; return { ...p, avatar: f && Object.hasOwn(f, 'avatar') ? f.avatar?.url || null : p.avatar }; });
const face = (p, cls = '') => (p.avatar && isUsable(p.avatar) ? `<img class="er-face ${cls}" data-l="${esc(p.name.trim()[0].toUpperCase())}" src="${esc(/^\//.test(p.avatar) ? p.avatar : `${bare(p.avatar)}=w120-h120-c`)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="er-face ${cls}" aria-hidden="true">${esc(p.name.trim()[0].toUpperCase())}</span>`);
/** La bandera ya dice el país: escrito, solo si no hay bandera o no se sabe la región. */
const place = (o) => { const f = flagUrl(o.c); return `${f ? `<img class="er-flag" src="${f}" alt="${o.rg ? esc(o.c) : ''}" width="20" height="15">` : ''}${esc(f && o.rg ? T(o.rg) : [o.rg, o.c].filter(Boolean).map((x) => T(x)).join(', '))}`; };
const TODAY = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

// ------------------------------------------------------------- paladas, relanzar y compartir
const ICON = {
  pala: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="st" d="M8 16 16 8"/><path class="bl" d="M8.6 15.4c1.2 1.6-.2 4.3-2.3 5.5-1.7.9-3.3.4-3.7-.1-.5-.5-1-2-.1-3.7 1.2-2.1 3.9-3.5 5.5-2.3zM15.4 8.6c-1.2-1.6.2-4.3 2.3-5.5 1.7-.9 3.3-.4 3.7.1.5.5 1 2 .1 3.7-1.200 2.100-3.9 3.5-5.5 2.3z"/></svg>',
  contra: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="st" d="M4 11a8 8 0 0 1 14-4.3M20 13a8 8 0 0 1-14 4.3M18.5 2.5v4.5H14M5.5 21.5V17H10"/></svg>',
  ir: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="bl" d="M6 3.500h12v17l-6-4.500-6 4.500z"/></svg>',
  todas: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z"/></svg>',
  enviar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="st" d="M21 3 10 14M21 3l-6.5 18L10 14 3 9.5z"/></svg>',
};
const mineLiked = () => { try { return new Set(JSON.parse(localStorage.getItem('rg-paladas')) || []); } catch { return new Set(); } }, keepLiked = (s) => { try { localStorage.setItem('rg-paladas', JSON.stringify([...s].slice(-1000))); } catch { /* sin almacenamiento */ } };
const likes = new Map(Object.entries(rio?.paladas || {})), relays = new Map(); for (const x of (RELAY && rio?.relanzadas) || []) { if (!relays.has(x.id)) relays.set(x.id, []); relays.get(x.id).push(x); }
const post = (what, b) => enviar(`/api/rio/${what}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(async (r) => ({ ok: r.ok, status: r.status, ...(await r.json().catch(() => ({}))) })).catch(() => ({ ok: false, status: 0 }));
const relayed = (id) => (relays.get(id) || []).some((x) => x.who === getMe());
const count = (id) => Math.max(likes.get(id) || 0, mineLiked().has(id) ? 1 : 0);
const SAVE = (on) => `${ICON.ir}<span>${on ? 'Guardado' : 'Quiero ir'}</span>`;
const react = (o) => { const go = o.sections[0], saved = go && wishlist().has(go.id), on = mineLiked().has(o.id), n = count(o.id), r = relayed(o.id), k = (relays.get(o.id) || []).length; return `<div class="er-react"><button type="button" data-like="${esc(o.id)}" aria-pressed="${on}" aria-label="Dar una palada">${ICON.pala}<span>${n || ''}</span></button>${RELAY ? `<button type="button" data-relay="${esc(o.id)}" aria-pressed="${r}" aria-label="Relanzar: vuelve arriba del todo">${ICON.contra}<span>${k || ''}</span></button>` : ''}<button type="button" data-send="${esc(o.id)}" aria-label="Compartir">${ICON.enviar}</button>${go ? `<button type="button" class="er-go" data-save="${esc(go.id)}" aria-pressed="${!!saved}">${SAVE(saved)}</button>` : ''}<p role="status"></p></div>`; };
const say = (id, t) => { const p = box.querySelector(`[data-post="${CSS.escape(id)}"] .er-react p`); if (p) p.innerHTML = t; };
/** Se ve al momento y, si no se ha podido guardar, vuelve atrás. */
async function like(id, on) {
  const s = mineLiked(), was = s.has(id); if (was === on) return; const n = likes.get(id) || 0, set = (v, k) => { const l = mineLiked(); if (v) l.add(id); else l.delete(id); keepLiked(l); likes.set(id, Math.max(0, k)); const b = box.querySelector(`[data-like="${CSS.escape(id)}"]`); b?.setAttribute('aria-pressed', String(v)); if (b) b.querySelector('span').textContent = count(id) || ''; };
  set(on, n + (on ? 1 : -1)); if (!rio) return; // en las ramas de prueba no hay dónde guardarlas
  const r = await post('palada', { id, on, cid: cid() }); if (r.ok) set(on, r.n); else { set(was, n); say(id, esc(r.error || 'No se ha podido guardar. Prueba otra vez.')); }
}
async function relayIt(id) {
  if (!rio) { say(id, 'En la versión de prueba no se puede relanzar.'); return; }
  const on = !relayed(id), r = await post('relanzar', { id, on });
  if (!r.ok) { say(id, r.code === 'cuenta' ? '<a href="/mi/">Entra con tu cuenta</a> para relanzarla.' : r.code === 'ficha' ? 'Te falta enlazar tu ficha de compañero. <a href="/mi/">Ir a Mi guía</a>' : esc(r.error || 'No se ha podido. Prueba otra vez.')); return; }
  const me = r.who || getMe(), l = (relays.get(id) || []).filter((x) => x.who !== me); if (on) l.unshift({ id, who: me, at: new Date().toISOString() }); relays.set(id, l);
  const b = box.querySelector(`[data-relay="${CSS.escape(id)}"]`); b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = l.length || ''; say(id, on ? 'Relanzada. Saldrá arriba del todo.' : 'Ya no la relanzas.');
}
function send(id) {
  const o = posts.find((p) => p.id === id), url = `${location.origin}${PREFIX}/remanso/?${new URLSearchParams({ salida: id })}`, t = caption(o, names), d = document.createElement('dialog'), nets = [['WhatsApp', `https://wa.me/?text=${q(`${t} ${url}`)}`], ['Telegram', `https://t.me/share/url?url=${q(url)}&text=${q(t)}`], ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${q(url)}`], ['X', `https://x.com/intent/post?text=${q(t)}&url=${q(url)}`]]; d.className = 'er-send'; d.setAttribute('aria-label', 'Compartir la salida');
  d.innerHTML = `<h2>${T('Compartir {a}', { a: esc(listOf(o.rivers)) })}</h2><p>Con fotos y datos</p><div class="er-nets"><a class="btn primary" href="/compartir/?salida=${q(id)}&formato=story">Historia</a><a class="btn primary" href="/compartir/?salida=${q(id)}&formato=reel">Reel</a><a class="btn primary" href="/compartir/?salida=${q(id)}&formato=post">Post</a><a class="btn primary" href="/compartir/?salida=${q(id)}&formato=whatsapp">WhatsApp</a></div><p>Solo el enlace</p><div class="er-nets">${nets.map(([n, h]) => `<a class="btn" href="${esc(h)}" target="_blank" rel="noopener">${n}</a>`).join('')}<button type="button" class="btn" data-copy>Copiar</button>${navigator.share ? '<button type="button" class="btn" data-more>Otra app</button>' : ''}</div><button type="button" class="btn-link" data-x>Cerrar</button>`;
  document.body.append(d); d.onclose = () => d.remove(); d.onclick = (e) => { if (e.target === d || e.target.closest('[data-x]')) d.close(); };
  d.querySelector('[data-copy]').onclick = async (e) => { const b = e.target; b.textContent = await navigator.clipboard.writeText(url).then(() => 'Copiado', () => 'No se ha podido'); }; const m = d.querySelector('[data-more]'); if (m) m.onclick = () => navigator.share({ text: t, url }).then(() => d.close(), () => {}); d.showModal();
}
/** Doble toque en una foto: palada. Nunca la quita, para no perderla sin querer. */
let tap = { t: 0 };
box.addEventListener('click', (e) => {
  const slot = e.target.closest('.er-post .er-photos'); if (!slot || e.target.closest('button,a')) return;
  const now = performance.now(), twice = now - tap.t < 320 && tap.slot === slot && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 40; tap = twice ? { t: 0 } : { t: now, slot, x: e.clientX, y: e.clientY }; if (!twice) return;
  const id = slot.closest('.er-post').dataset.post, pop = document.createElement('span'); pop.className = 'er-pop'; pop.innerHTML = ICON.pala; slot.append(pop); setTimeout(() => pop.remove(), 900); like(id, true);
});
/** Caudal de aquel día y de ahora, del primer tramo de la salida que lo tenga. */
async function flows(el, o) {
  const slot = el.querySelector('[data-flow]'); if (!slot) return; const now = o.sections.map((s) => rightNow(lv?.[s.id])).find(Boolean); let then = null;
  for (const s of o.sections.slice(0, 3)) { const [r, f] = await Promise.all([get(`/api/flow/day?t=${q(s.id)}&d=${o.d}`), get(`/data/sections/${q(s.id)}.json`)]); then = thatDay(r?.readings, f?.flow); if (then) break; }
  slot.innerHTML = `${then ? gauge(then, 'Aquel día') : ''}${now ? gauge(now, 'Ahora') : ''}`; slot.hidden = !slot.innerHTML;
}

// ------------------------------------------------------------- «Yo también estuve» (el-rio-estuve.js)
/** En las ramas de prueba no hay dónde guardarlo: se enseña entero, sin enviar nada. ?demo=sesion es como lo ve quien ha entrado con su cuenta. */
const DEMO = params.has('demo') ? params.get('demo') || 'si' : !rio && /(\.pages\.dev|^localhost)$/.test(location.hostname) ? 'si' : '';
const joined = () => { try { return JSON.parse(localStorage.getItem('rg-estuve')) || {}; } catch { return {}; } };
const wasIn = (o) => (o.who.includes(getMe()) ? 'Cuenta cómo fue' : joined()[o.id] ? '✓ Enviado' : 'Yo también estuve');
const estuve = () => import('/js/el-rio-estuve.js?v=1');
async function wasThere(b, open = '') {
  const o = posts.find((p) => p.id === (b.dataset.was || b.dataset.mine)), me = getMe(), name = joined()[o.id], start = open || (o.who.includes(me) ? 'entrevista' : name ? 'fin' : '');
  b.disabled = true;
  try {
    const m = await estuve(), first = start ? null : await m.ask(o, {}, DEMO);
    await m.openJoin({ o, where: `${listOf(o.rivers)}, ${shortDay(o.d, TODAY)}`, people, posts, face, me, demo: DEMO, first, start, name: name || names.get(me)?.name || '', onJoin: () => { b.textContent = '✓ Enviado'; } });
  } catch { say(o.id, 'No se ha podido abrir. Prueba otra vez.'); }
  b.disabled = false;
}
const mail = location.hash.match(/^#(alta|baja)=([\w-]{43})$/);
if (mail) { history.replaceState(history.state, '', location.pathname + location.search); estuve().then((m) => m.fromMail(mail[1], mail[2])).catch(() => {}); }

// ------------------------------------------------------------- salidas
function slides(photos, o, tramo) {
  const alt = `${listOf(o.rivers)}, ${day(o.d)}`;
  return `<div class="er-roll" tabindex="0" role="group" aria-label="Fotos de la salida">${photos.map((u) => `<div>${img(u, alt)}</div>`).join('')}</div>${photos.length > 1 ? `<span class="er-n" data-n>1/${photos.length}</span><button type="button" class="er-ar prev" data-go="-1" aria-label="Foto anterior">‹</button><button type="button" class="er-ar next" data-go="1" aria-label="Foto siguiente">›</button>` : ''}${tramo ? '<span class="er-tramo">Foto del tramo</span>' : ''}<div class="er-more">${o.albums.length || photos.length > 1 ? `<button type="button" data-all="${esc(o.id)}">${ICON.todas}Ver todas</button>` : ''}<button type="button" data-mine="${esc(o.id)}">＋ Faltan mis fotos</button></div>`;
}
const byPhoto = (crew) => [...crew].sort((a, b) => !!b.avatar - !!a.avatar);
/** «Con Ana, Leo y 3 más»: cuatro nombres; el resto, al tocar. Cuántos van en total ya lo dice la cifra de arriba. */
function team(crew, others) {
  const link = (p) => `<a translate="no" href="${PREFIX}/companeros/${q(p.id)}/">${esc(p.name)}</a>`, top = crew.slice(0, 4), rest = crew.slice(4), out = others ? ` ${T('y {n} más', { n: others })}` : '';
  if (!top.length) return '';
  // Con más de tres, las caras de todos: arriba solo caben tres. Primero quien tiene foto; cada una lleva a su ficha.
  const all = crew.length > 3 ? `<div class="er-team">${byPhoto(crew).map((p) => `<a href="/companeros/${q(p.id)}/" title="${esc(p.name)}" aria-label="${esc(p.name)}">${face(p)}</a>`).join('')}</div>` : '';
  return `${all}<p class="er-crew">${crew.length > 1 || others ? 'Con ' : ''}${rest.length ? `${top.map(link).join(', ')} <button type="button" data-crew>${T('y {n} más', { n: rest.length + others })}</button><span hidden>, ${rest.map(link).join(', ')}${out}</span>` : `${others ? top.map(link).join(', ') : top.length > 1 ? `${top.slice(0, -1).map(link).join(', ')} y ${link(top.at(-1))}` : link(top[0])}${out}`}</p>`;
}
function outing(o) {
  const crew = o.who.map((id) => names.get(id)), first = o.sections[0];
  return `<article class="er-post" data-post="${esc(o.id)}">${relays.get(o.id)?.length ? `<p class="er-relay">${ICON.contra} ${esc(listOf([...new Set(relays.get(o.id).map((x) => names.get(x.who)?.name).filter(Boolean))].slice(0, 3)))} la relanza</p>` : ''}<header>${crew.length > 3 ? `<button type="button" class="er-faces" data-all-crew aria-expanded="false" aria-label="${T('Ver a los {n} que iban', { n: crew.length })}">` : '<div class="er-faces">'}${byPhoto(crew).slice(0, 3).map((p) => face(p)).join('')}${crew.length > 3 ? `<span class="er-face more" aria-hidden="true">+${crew.length - 3}</span></button>` : '</div>'}<div><h2 translate="no">${esc(listOf(o.rivers))}</h2><p>${place(o)} · <time datetime="${o.d}" title="${day(o.d)}">${shortDay(o.d, TODAY)}</time></p></div></header>${crew.length > 3 ? `<div class="er-everyone" hidden>${byPhoto(crew).map((p) => `<a href="/companeros/${q(p.id)}/">${face(p)}<span translate="no">${esc(p.name)}</span></a>`).join('')}${o.others ? `<p>${T('y {n} más sin ficha', { n: o.others })}</p>` : ''}</div>` : ''}
    <div class="er-photos" data-photos>${o.albums.length ? '<div class="er-roll wait"></div>' : slides(o.photos, o, true)}</div>${react(o)}
    <div class="er-body"><dl class="er-facts">${o.km ? `<div><dd>${(Math.round(o.km * 10) / 10).toLocaleString(LOCALE)}</dd><dt>km</dt></div>` : ''}${o.grade ? `<div><dd>${esc(shortGrade(o.grade))}</dd><dt>grado</dt></div>` : ''}<div><dd>${crew.length + o.others || 1}</dd><dt>en el agua</dt></div></dl>
    <div class="er-flow" data-flow hidden></div>
    ${team(crew, o.others)}
    <div class="er-acts">${first ? `<a class="btn" href="/?t=${q(first.id)}">Ver el tramo</a>` : ''}${o.blog ? `<a class="er-link" href="${esc(o.blog)}" target="_blank" rel="noopener">Crónica</a>` : ''}${first ? `<button type="button" class="er-link" data-was="${esc(o.id)}">${wasIn(o)}</button>` : ''}<button type="button" class="er-link" data-report="${esc(o.id)}">Denunciar</button></div></div></article>`;
}
/** Las que ha subido la gente a esta salida. Solo se piden si hay. */
const sent = new Map();
const uploaded = (o) => { if (!rio?.fotos?.[o.id]) return Promise.resolve([]); if (!sent.has(o.id)) sent.set(o.id, get(`/api/fotos?ctx=${q(`descenso:${o.id}`)}`).then((r) => r?.fotos || [])); return sent.get(o.id); };
/** «Ver todas»: las de ese día, sin tope, en el visor de la guía, con enlace a los álbumes. */
async function gallery(b) {
  const o = posts.find((p) => p.id === b.dataset.all); b.disabled = true; const [a, mine] = await Promise.all([photosOf(o, 500), uploaded(o)]); b.disabled = false; const alt = `${listOf(o.rivers)}, ${day(o.d)}`;
  const l = [...a.photos.map((u) => ({ u })), ...mine.map((f) => ({ u: f.src, by: f.autor }))].map(({ u, by }) => ({ src: size(u, 2048), thumb: size(u, 800), mosaic: size(u, 400), alt, caption: alt, ...(by ? { credit: T('Foto: {a}', { a: by }) } : {}) }));
  if (l.length) openGallery(l, 0, { mosaic: true, albums: o.albums }); else say(o.id, 'No se han podido cargar las fotos.');
}
async function album(el, o) {
  const [a, mine] = await Promise.all([photosOf(o), el.dataset.post ? uploaded(o) : []]), photos = [...(a.tramo && mine.length ? [] : a.photos), ...mine.slice(0, 10).map((f) => f.src)], tramo = a.tramo && !mine.length, slot = el.querySelector('[data-photos]');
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
  caudal: ({ s, v, on, t, photo }) => card('caudal', 'Caudal de ahora', `<h2>${T('{a} está en su punto', { a: esc(s.r) })}</h2><p class="er-big">${v.toLocaleString(LOCALE, { maximumFractionDigits: v < 10 ? 2 : 0 })} <small>${on === 'q' ? 'm³/s' : 'm'}</small></p><p>${esc(s.s)} · ${esc(s.g)} · ${s.k ? `${s.k.toLocaleString(LOCALE)} km · ` : ''}${esc(T(s.rg || s.c))}</p><p class="er-small">${T('Lectura de las {a}. Es orientativa: compruébala antes de salir.', { a: new Date(t).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }) })}</p><a class="btn primary" href="/?t=${q(s.id)}">Ver el tramo</a>`, photo),
  recuerdo: ({ post: o, years }) => card('recuerdo', years === 1 ? 'Hace un año' : T('Hace {n} años', { n: years }), `<h2 translate="no">${esc(listOf(o.rivers))}</h2><p translate="no">${esc(caption(o, names))}</p><p class="er-small">${day(o.d)}</p><a class="btn primary" href="/compartir/?salida=${q(o.id)}&formato=whatsapp">Mandárselo al grupo</a>`, o.albums.length ? '' : o.photos[0]).replace('<div class="er-in">', o.albums.length ? '<div class="er-pic er-wait" data-photos></div><div class="er-in">' : '<div class="er-in">').replace('data-card=', `data-of="${esc(o.id)}" data-card=`),
  socio: ({ p }) => card('socio', p.socio ? 'Socio de Packrafting.cat' : 'Compañero de río', `<div class="er-who">${face(p, 'big')}<h2 translate="no">${esc(p.name)}</h2></div><dl class="er-facts"><div><dd>${p.descents}</dd><dt>descensos</dt></div><div><dd>${p.rivers || '–'}</dd><dt>ríos</dt></div><div><dd>${(p.countries || []).length || '–'}</dd><dt>países</dt></div></dl><a class="btn primary" href="/companeros/${q(p.id)}/">Ver su ficha</a>`),
  evento: ({ e, trip }) => card('evento', e.own ? 'Vamos nosotros' : 'En la agenda', `<h2>${esc(e.name)}</h2><p class="er-big">${day(e.start, { year: undefined, month: 'short' })}${e.end && e.end !== e.start ? ` <small>${T('al {a}', { a: day(e.end, { year: undefined, month: 'short' }) })}</small>` : ''}</p>${trip?.description ? `<p>${esc(brief(trip.description))}</p>` : `<p>${esc(e.org || '')}</p>`}<a class="btn primary" href="${trip ? `/expediciones/${q(trip.id)}/` : '/eventos/'}">Ver ${trip ? 'la expedición' : 'los eventos'}</a>`),
  blog: ({ b }) => card('blog', T('En el blog de {a}', { a: esc(b.n) }), `<h2>${esc(b.title)}</h2><p class="er-small">${day(b.d)}</p><a class="btn primary" href="${esc(b.url)}" target="_blank" rel="noopener">Leerlo</a>`),
  medalla: ({ what, year, v, first }) => card('medalla', T('Podio de {n}', { n: year }), `<div class="er-who">${first.slice(0, 2).map((p) => face(p, 'big')).join('')}<h2>${esc(listOf(first.map((p) => p.name)))}</h2></div><p class="er-big">🥇 ${v.toLocaleString(LOCALE, { maximumFractionDigits: 0 })}</p><p>${T('{a}. Aún se puede mover.', { a: esc(T(MEDALS[what] || what)) })}</p><a class="btn primary" href="/podios/">Ver los podios</a>`),
  aportar: ({ title, text, href, cta, drops, photo }) => card('aportar', T('💧 {a} gotas', { a: esc(drops) }), `<h2>${esc(title)}</h2><p>${esc(text)}</p><a class="btn primary" href="${esc(href)}">${esc(cta)}</a><p class="er-small">Las gotas llegan al aprobarlo. <a href="/gotas/">Para qué sirven</a></p>`, photo),
  juego: (x) => card('juego', 'Un juego', `<h2>¿Qué río es?</h2><div class="er-opts" data-quiz="${esc(x.id)}">${x.options.map((o) => `<button type="button" class="btn" translate="no" data-opt="${esc(o)}">${esc(o)}</button>`).join('')}</div><p class="er-res" role="status" data-res></p>`, x.photo),
  pausa: (x) => card('pausa', 'Parada en la orilla', x.what === 'juego' ? `<h2>${T('{n} salidas ya. ¿Una partida?', x)}</h2>${DRAW.juego(x).match(/<div class="er-opts"[\s\S]*?<p class="er-res"[^>]*><\/p>/)[0]}` : x.what === 'remar' ? `<h2>${T('Llevas {n} salidas de otros', x)}</h2><p>¿Miramos la tuya? Estos son los ríos con buen caudal cerca de ti.</p><a class="btn primary" href="/donde-remar-hoy/">Dónde remar hoy</a>` : `<h2>¿Te falta alguna por apuntar?</h2><p>${T('Ya has visto {n}. La tuya se apunta en un par de minutos, con sus fotos y su gente.', x)}</p><a class="btn primary" href="/proponer/?descenso">Apuntar mi salida</a>`, x.what === 'juego' ? x.photo : ''),
  wrapped: () => card('wrapped', 'Se acaba el año', '<h2>Tu 2026 en el río ya está listo</h2><p>Tus km, tu mapa y tu gente, en láminas y en un vídeo con tu propia música.</p><a class="btn primary" href="/wrapped/">Ver mi Wrapped</a>'),
};

// ------------------------------------------------------------- pantalla
const near = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { near.unobserve(e.target); const o = posts.find((p) => p.id === (e.target.dataset.post || e.target.dataset.of)); if (o && (o.albums.length || (rio?.fotos?.[o.id] && e.target.dataset.post))) album(e.target, o); if (o && e.target.dataset.post) flows(e.target, o); } }, { rootMargin: '900px 0px' });
const more = new IntersectionObserver((l) => { if (l[0].isIntersecting) add(); }, { rootMargin: '1600px 0px' });
function add() {
  const feed = box.querySelector('#er-feed'), part = list.slice(shown, shown + PAGE), t = document.createElement('template'); shown += part.length;
  t.innerHTML = part.map((x) => (x.kind === 'salida' ? outing(x) : DRAW[x.kind](x))).join(''); const els = [...t.content.children]; feed.append(t.content);
  for (const el of els) { if (el.dataset.post) roll(el.querySelector('[data-photos]')); if (el.dataset.post || el.dataset.of) near.observe(el); if (el.dataset.post && !mine) seen.observe(el); }
  const end = box.querySelector('#er-end'); if (shown < list.length) { more.unobserve(end); more.observe(end); return; }
  more.disconnect(); end.innerHTML = list.length ? '<h2>Ya lo has visto todo</h2><p>¿Salimos al río?</p><p class="er-acts"><a class="btn primary" href="/donde-remar-hoy/">Dónde remar hoy</a><a class="btn" href="/proponer/?descenso">Añadir mi salida</a></p>' : '<h2>Aún no sales en ninguna</h2><p>Apunta tu primera salida y la verás aquí.</p><p class="er-acts"><a class="btn primary" href="/proponer/?descenso">Añadir mi salida</a></p>';
}
/** «¿Has remado?»: a quien ha salido en las últimas tres semanas, compartirlo; al resto, apuntarlo. */
function invite(today, me) {
  const last = me && names.has(me) ? recent(posts, me, today)[0] : null, ago = last ? Math.round((Date.parse(today) - Date.parse(last.d)) / 864e5) : 0;
  return `<aside class="er-ask"><p><b>${!last ? '¿Has remado hace poco?' : `¿Compartes ${ago === 0 ? 'lo de hoy' : ago === 1 ? 'lo de ayer' : 'tu última salida'}?`}</b><span>${last ? T('{a}: historia, reel o WhatsApp', { a: esc(listOf(last.rivers)) }) : 'Historia, reel o WhatsApp'}</span></p><a class="btn primary" href="/compartir/${last ? `?salida=${q(last.id)}` : ''}">Preparar</a></aside>`;
}
/** Por dónde va, para ofrecer seguir otro día. Solo en este navegador. */
const LAST = 'rg-rio-visto', was = (() => { try { return JSON.parse(localStorage.getItem(LAST)); } catch { return null; } })();
const seen = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { const id = e.target.dataset.post, i = list.findIndex((x) => x.id === id); if (i >= 3) try { localStorage.setItem(LAST, JSON.stringify({ id, i, t: Date.now() })); } catch { /* sin almacenamiento */ } } }, { rootMargin: '-45% 0px -45% 0px' });
let asked = false;
function back() {
  const i = asked ? -1 : resume(was, list); asked = true; if (i < 0) return;
  const bar = document.createElement('div'); bar.className = 'er-back'; bar.innerHTML = `<p>${T('¿Seguimos? Te quedaste en {a}.', { a: esc(listOf(list[i].rivers)) })}</p><button type="button" class="btn primary" data-on>Seguir</button><button type="button" class="btn-link" aria-label="No, empezar por arriba">✕</button>`; document.body.append(bar);
  const off = () => { bar.remove(); removeEventListener('scroll', far); }, far = () => { if (scrollY > 2500) off(); }; addEventListener('scroll', far, { passive: true });
  bar.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; off(); if (!('on' in b.dataset)) return; while (shown <= i && shown < list.length) add(); const go = () => box.querySelector(`[data-post="${CSS.escape(list[i].id)}"]`)?.scrollIntoView({ block: 'start' }); go(); setTimeout(go, 700); };
}
function start() {
  const today = TODAY, me = getMe(), pin = params.get('salida');
  const when = (o) => (relays.get(o.id)?.[0]?.at || '').slice(0, 10); // relanzada: cuenta el día en que se relanzó
  let p = mine ? posts.filter((o) => o.who.includes(me)) : relays.size ? [...posts].sort((a, b) => (when(b) || b.d).localeCompare(when(a) || a.d)) : posts; const at = p.findIndex((o) => o.id === pin); if (at > 0) p = [p[at], ...p.filter((_, i) => i !== at)];
  lv = levels?.tramos && Math.abs(Date.now() - levels.now) < 3e5 ? levels.tramos : null;
  list = mine ? p : withStops(weave(p, cards({ posts, cal, index: index || [], people, events: events || [], blogs, trips: trips || [], levels: lv, today, me })), today); seen.disconnect(); shown = 0; more.disconnect(); near.disconnect();
  box.innerHTML = `${me && names.has(me) ? `<div class="er-tabs" role="group" aria-label="Qué ver"><button type="button" class="btn" aria-pressed="${!mine}" data-tab="0">Todo</button><button type="button" class="btn" aria-pressed="${mine}" data-tab="1">Donde salgo yo</button></div>` : ''}${invite(today, me)}<div id="er-feed"></div><div id="er-end" class="er-end"></div>`;
  box.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { mine = b.dataset.tab === '1'; start(); }; }); add(); if (!mine && !pin) back();
}
/** ?fotos=1, desde el aviso de los lunes (_lib/fotos-pedir.js): abre directamente la subida de esa salida. */
function askedPhotos() { const id = params.has('fotos') && params.get('salida'); if (id && posts.some((p) => p.id === id)) wasThere({ dataset: { mine: id } }, 'fotos'); }
box.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.like) like(b.dataset.like, b.getAttribute('aria-pressed') !== 'true');
  if (b.dataset.relay) relayIt(b.dataset.relay);
  if (b.dataset.send) send(b.dataset.send);
  if (b.dataset.was) wasThere(b);
  if (b.dataset.report) { const o = posts.find((p) => p.id === b.dataset.report); reportDialog({ what: `Remanso · ${o ? `${listOf(o.rivers)} · ${o.d}` : b.dataset.report}`, sid: o?.sections[0]?.id || '', url: `/remanso/?salida=${q(b.dataset.report)}` }); }
  if (b.dataset.mine) wasThere(b, 'fotos');
  if (b.dataset.all) gallery(b);
  if (b.dataset.save) { toggleGo(b.dataset.save); const on = wishlist().has(b.dataset.save); box.querySelectorAll('[data-save]').forEach((x) => { if (x.dataset.save === b.dataset.save) { x.setAttribute('aria-pressed', String(on)); x.innerHTML = SAVE(on); } }); }
  if ('allCrew' in b.dataset) { const el = b.closest('.er-post').querySelector('.er-everyone'), on = el.hidden; el.hidden = !on; b.setAttribute('aria-expanded', String(on)); b.querySelector('.more').textContent = on ? '✕' : `+${el.querySelectorAll('a').length - 3}`; }
  if ('crew' in b.dataset) { b.nextElementSibling.hidden = false; b.nextElementSibling.querySelector('a').focus(); b.previousSibling.data = ''; b.remove(); }
  if (b.dataset.opt) {
    const g = b.closest('[data-quiz]'), x = list.find((c) => c.id === g.dataset.quiz), ok = b.dataset.opt === x.answer, res = g.parentElement.querySelector('[data-res]'), log = [...store.get(), ok]; store.set(log);
    g.querySelectorAll('button').forEach((o) => { o.disabled = true; if (o.dataset.opt === x.answer) o.classList.add('yes'); else if (o === b) o.classList.add('no'); });
    const hits = log.filter(Boolean).length; res.innerHTML = `${T(ok ? '¡Sí!' : 'Casi.')} ${T('Es {a} ({b}). Llevas {n} de {m}.', { a: esc(x.answer), b: esc(T(x.c)), n: hits, m: log.length })} ${x.section ? `<a href="/?t=${q(x.section)}">Ver el tramo</a>` : ''}`;
  }
});
// Una foto que ya no existe no deja un hueco.
box.addEventListener('error', (e) => { const i = e.target; if (i.tagName !== 'IMG') return; const pic = i.closest('.er-pic'); if (pic) pic.remove(); else if (i.matches('.er-face')) i.replaceWith(Object.assign(document.createElement('span'), { className: i.className, textContent: i.dataset.l })); else i.closest('.er-roll > div')?.classList.add('lost'); }, true);
if (!cal || !people0) box.innerHTML = '<p>No se han podido cargar las salidas. Inténtalo más tarde.</p>';
else { names = new Map(people.map((p) => [p.id, p])); posts = outings(cal, people); start(); askedPhotos(); document.addEventListener('rg:me', () => { if (!box.querySelector('.er-tabs')) start(); }); }
