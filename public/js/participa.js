// /participa/: qué puedes hacer hoy, tus gotas, tu top 5, el top de la comunidad y el próximo artículo.
import { enviar } from './humano.js?v=1';
import { CATS, FIRST_AWARDS, MIN_VOTERS, SIZE, catOf, fits, nextCat, riverId, suggestions } from './preferidos-modelo.js?v=3';
import { cid } from './comunidad.js?v=7';
import { getSettings } from './settings.js?v=3';
import { loadAccount } from './cuenta.js?v=9';
import { descentsOf, getMe } from './me.js';
import { mountRiver } from './regalos.js?v=1';
import { chip } from './insignias.js?v=3';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (v) => String(v || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const nf = (n) => n.toLocaleString('es-ES');
const get = (u) => fetch(u, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const send = async (u, method, body) => {
  const r = await enviar(u, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).catch(() => null);
  const j = await r?.json().catch(() => ({})) || {};
  if (!r?.ok) throw new Error(j.error || 'No se ha podido guardar. Inténtalo más tarde.');
  return j;
};
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } } };

const [index, expeditions] = await Promise.all([get('/data/index.json'), get('/data/expediciones.json')]);
const byId = new Map((index || []).map((s) => [s.id, s])), rivers = new Map((index || []).map((s) => [riverId(s.r), s.r]));
const trips = new Map((expeditions || []).filter((e) => e.status === 'hecha').map((e) => [e.id, e]));
let rm = null;
/** Los tramos de RiverMap se piden solo al buscar o si alguno sale en un top. */
const loadRm = () => (rm ||= get('/data/rivermap.json').then((d) => { for (const s of d?.sections || []) { if (!byId.has(s.id)) byId.set(s.id, s); if (!rivers.has(riverId(s.r))) rivers.set(riverId(s.r), s.r); } }));
const known = (type, id) => (type === 'river' ? rivers : type === 'expedition' ? trips : byId).has(id);
const label = (type, id) => {
  if (type === 'river') return `<a href="/rios/${esc(id)}/"><b>${esc(rivers.get(id) || id)}</b></a>`;
  if (type === 'expedition') return `<a href="/expediciones/${esc(id)}/"><b>${esc(trips.get(id)?.name || id)}</b></a>`;
  const s = byId.get(id);
  return `<a href="/?t=${encodeURIComponent(id)}"><b>${esc(s?.r || id)}</b>${s ? ` · ${esc(s.s)}` : ''}</a>`;
};
const name = (type, id) => (type === 'river' ? rivers.get(id) : type === 'expedition' ? trips.get(id)?.name : [byId.get(id)?.r, byId.get(id)?.s].filter(Boolean).join(' · ')) || id;

/** Buscador de ríos, tramos o expediciones. pick(id) al elegir. */
function finder(el, { type, cat = '', skip = () => false, pick, label: text }) {
  el.innerHTML = `<label class="rt-find"><span>${text}</span><input type="search" autocomplete="off" spellcheck="false"></label><ul class="pa-found"></ul><p class="muted" role="status" data-none></p>`;
  const input = el.querySelector('input'), ul = el.querySelector('ul'), none = el.querySelector('[data-none]');
  const pool = () => (type === 'river' ? [...rivers].map(([id, r]) => ({ id, t: r, sub: '' }))
    : type === 'expedition' ? [...trips.values()].map((e) => ({ id: e.id, t: e.name, sub: e.countries.join(', ') }))
      : [...byId.values()].filter((s) => fits(cat, s)).map((s) => ({ id: s.id, t: `${s.r} · ${s.s}`, sub: [s.rg, s.c].filter(Boolean).join(', ') })));
  const paint = () => {
    const words = plain(input.value).split(/\s+/).filter(Boolean), first = words[0] || '';
    const all = type === 'expedition' && !words.length;
    const list = words.length || all ? pool().filter((x) => !skip(x.id) && words.every((w) => plain(`${x.t} ${x.sub}`).includes(w)))
      .sort((a, b) => plain(b.t).startsWith(first) - plain(a.t).startsWith(first)).slice(0, all ? 30 : 8) : [];
    ul.innerHTML = list.map((x) => `<li><button type="button" data-id="${esc(x.id)}"><b>${esc(x.t)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</button></li>`).join('');
    none.textContent = words.length && !list.length ? 'No hay nada con ese nombre.' : '';
  };
  input.oninput = paint;
  if (type !== 'expedition') loadRm().then(() => { if (input.isConnected) paint(); });
  else paint();
  ul.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) pick(b.dataset.id); };
}

// ------------------------------------------------------------------ datos de la persona
const account = await loadAccount();
const [mine, own, pub, calendar, people, stats] = await Promise.all([
  get(`/api/community/mine?cid=${encodeURIComponent(cid())}`), account ? get('/api/preferidos/mios') : null, get('/api/preferidos'),
  getMe() ? get('/data/calendar.json') : null, getMe() ? get('/data/companeros.json') : null, get('/api/community/stats'),
]);
let picks = own?.picks || {}, profile = own?.profile || null, byDefault = own?.show !== false, tops = pub?.cats || {};
const me = people?.find((c) => c.id === getMe()) || null;
const rated = new Set((mine?.ratings || []).map((x) => x.sid)), days = new Map();
const rides = [...(me ? descentsOf(calendar || [], me).filter((e) => e.id).map((e) => [e.id, e.d]) : []), ...(mine?.descents || []).filter((x) => x.status !== 'rejected').map((x) => [x.sid, x.day || ''])]
  .filter(([id]) => byId.has(id)).sort((a, b) => b[1].localeCompare(a[1]));
for (const [id, d] of rides) if (!days.has(id)) days.set(id, d);
const votes = new Set([...store.get('rg-votes'), ...(mine?.votes || []).map((x) => x.sid)]);
const ids = [...Object.values(picks).flat(), ...Object.values(tops).flatMap((t) => (t.top || []).map((x) => x.item)), ...Object.values(pub?.awards || {}).flatMap((y) => Object.values(y).flat())];
if (ids.some((x) => !byId.has(x) && !rivers.has(x) && !trips.has(x))) await loadRm();

// ------------------------------------------------------------------ 1 · Qué puedes hacer hoy
let turn = 0, list = [];
const LOGIN = '<a class="btn primary" href="/mi/#cuenta">Entrar o crear cuenta</a>';
function today(focus = false) {
  // Si no se sabe qué ha valorado ya, no se le pide: podría borrar un comentario suyo.
  list = suggestions({ rides: mine ? [...days.keys()] : [], rated, picks: account ? picks : null, account: !!account, voted: votes.size });
  if (!mine) list = list.filter((x) => x.kind !== 'find');
  const x = list[turn % list.length], el = $('#pa-hoy');
  const more = '<button type="button" class="btn" data-next>Otra idea</button>';
  const simple = (h, p, a) => `<h3>${h}</h3><p>${p}</p><p class="pa-acts">${a} ${more}</p>`;
  if (x.kind === 'rate') { rate(el, x.sid, more); }
  else if (x.kind === 'find') {
    el.innerHTML = `<h3>¿Qué tramo has bajado?</h3><p>Búscalo y ponle nota. Es un minuto y ayuda a quien no lo conoce.</p><div data-find></div><p class="pa-acts">${more}</p>`;
    finder(el.querySelector('[data-find]'), { type: 'section', label: 'Busca un río o un tramo', skip: (id) => rated.has(id), pick: (id) => rate(el, id, more, true) });
  } else if (x.kind === 'pick') { const c = catOf(x.cat); el.innerHTML = simple(`<span aria-hidden="true">${c.icon}</span> <span>${c.title}</span>`, 'Todavía no has elegido el tuyo en esta categoría.', `<button type="button" class="btn primary" data-cat="${c.id}">Elegir</button>`); }
  else if (x.kind === 'account') el.innerHTML = simple('Crea tu cuenta', 'Con ella ganas gotas e insignias y eliges tus ríos preferidos. Basta con la huella, la cara o el PIN de tu dispositivo.', LOGIN);
  else if (x.kind === 'vote') el.innerHTML = simple('¿Qué artículo publicamos ahora?', 'Tu voto decide qué tramo contamos antes en el blog.', '<a class="btn primary" href="#pa-articulos">Votar</a>');
  else if (x.kind === 'descent') el.innerHTML = simple('¿Has salido al río?', 'Apunta tu descenso. Según los datos que lleve, ganas hasta 25 gotas.', '<a class="btn primary" href="/proponer/?descenso">Añadir un descenso</a>');
  else el.innerHTML = simple('Pon nivel a tu río', 'Hay tramos con el caudal en directo a los que les falta el rango. Si conoces alguno, ayúdanos.', '<a class="btn primary" href="/reto/">Ver el reto</a>');
  const next = el.querySelector('[data-next]'); if (next) next.onclick = () => { turn++; today(true); };
  const cat = el.querySelector('[data-cat]'); if (cat) cat.onclick = () => { current = cat.dataset.cat; choose(); $('#pa-elige').scrollIntoView({ block: 'start' }); };
  if (focus) el.focus({ preventScroll: true });
}

/** Las tres notas de un tramo, como en la ficha. Solo la general es obligatoria. */
const NOTES = [['stars', 'Valoración general'], ['scenery', 'Paisaje'], ['ww', 'Aguas bravas']];
/** Tres pasos: estrellas (general, paisaje y aguas bravas), cómo bajaba (opcional) y seguir con una foto o un comentario (opcional). */
function rate(el, sid, more, focus = false) {
  const s = byId.get(sid), day = days.get(sid) || '';
  const head = `<h3><a href="/?t=${encodeURIComponent(sid)}">${esc(s.r)} · ${esc(s.s)}</a></h3>`;
  const notes = { stars: 0, scenery: 0, ww: 0 };
  const msg = (t) => { const m = el.querySelector('[data-msg]'); if (m) m.textContent = t; };
  const post = (extra = {}) => send('/api/community/rate', 'POST', { sid, stars: notes.stars, ...(notes.scenery ? { scenery: notes.scenery } : {}), ...(notes.ww ? { ww: notes.ww } : {}), cid: cid(), day, ...extra });
  // La ficha enseña lo que ya has puesto (la misma clave que js/comunidad.js).
  const remember = (extra = {}) => { try { const all = JSON.parse(localStorage.getItem('rg-ratings')) || {}; all[sid] = { stars: notes.stars, text: '', name: '', ...extra }; localStorage.setItem('rg-ratings', JSON.stringify(all)); } catch { /* sin almacenamiento */ } };
  const wire = () => { const n = el.querySelector('[data-next]'); if (n) n.onclick = () => { turn = 0; today(true); }; };
  el.innerHTML = `${day.length === 10 ? `<p class="muted">Lo bajaste el ${day.split('-').reverse().join('/')}</p>` : ''}${head}<p>¿Qué te pareció?</p>
    <div class="pa-notes">${NOTES.map(([k, t]) => `<div><span id="pa-n-${k}"><b>${t}</b>${k === 'stars' ? '' : ' <small>Opcional</small>'}</span><div class="pa-stars" role="group" aria-labelledby="pa-n-${k}" data-note="${k}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" aria-pressed="false" aria-label="${n} de 5">★</button>`).join('')}</div></div>`).join('')}</div>
    <p class="pa-msg" role="status" data-msg></p><p class="pa-acts"><button type="button" class="btn primary" data-save>Guardar valoración</button> ${more}</p>`;
  el.querySelector('[data-next]').onclick = () => { turn++; today(true); };
  if (focus) el.focus({ preventScroll: true });
  el.querySelectorAll('[data-note]').forEach((g) => { g.onclick = (e) => {
    const b = e.target.closest('[data-star]'); if (!b) return;
    const k = g.dataset.note, n = Number(b.dataset.star);
    notes[k] = notes[k] === n ? 0 : n; // pulsar otra vez la misma la quita
    g.querySelectorAll('[data-star]').forEach((x) => { const v = Number(x.dataset.star); x.classList.toggle('is-on', v <= notes[k]); x.setAttribute('aria-pressed', String(v === notes[k])); });
    msg('');
  }; });
  el.querySelector('[data-save]').onclick = async () => {
    if (!notes.stars) { msg('Pon al menos la valoración general.'); el.querySelector('[data-note=stars] button').focus(); return; }
    const buttons = el.querySelectorAll('[data-star], [data-save]');
    buttons.forEach((x) => { x.disabled = true; });
    try { await post(); } catch (e) { msg(e.message); buttons.forEach((x) => { x.disabled = false; }); return; }
    rated.add(sid); remember();
    el.innerHTML = `${head}<p><b>¡Gracias!</b> <span>¿Cómo bajaba?</span></p>
      <div class="ds-chips" role="group" aria-label="Sensación de agua">${[['low', '🟦 Poca agua'], ['ok', '🟩 En su punto'], ['high', '🟥 Mucha agua'], ['', 'No lo sé']].map(([k, t]) => `<button type="button" data-feel="${k}">${t}</button>`).join('')}</div><p class="pa-msg" role="status" data-msg></p>`;
    el.focus({ preventScroll: true });
    el.querySelectorAll('[data-feel]').forEach((f) => { f.onclick = async () => {
      if (f.dataset.feel) try { await post({ feel: f.dataset.feel }); } catch (e) { msg(e.message); return; }
      const can = notes.stars === 5 && account && !(picks.tramo || []).includes(sid) && (picks.tramo || []).length < SIZE;
      el.innerHTML = `${head}<p><b>¡Apuntado!</b> ${can ? '<span>Le has puesto un 5: ¿lo añades a tus mejores tramos?</span>' : '<span>Si quieres, cuenta algo más.</span>'}</p>
        ${can ? '<p class="pa-acts"><button type="button" class="btn primary" data-add>Añadir a mi top 5</button></p>' : ''}
        <form class="pa-comment" novalidate><label><span>Tu comentario (opcional)</span><textarea rows="3" maxlength="1000" placeholder="Nivel de agua, consejos… Se publica cuando lo revisemos."></textarea></label>
          <label><span>Tu nombre o alias (opcional)</span><input maxlength="60" autocomplete="nickname" value="${esc(getSettings().alias || account?.name || '')}"></label>
          <button class="btn">Enviar comentario</button></form>
        <p class="pa-acts"><a class="btn" href="/proponer/?descenso=${encodeURIComponent(sid)}">Añadir fotos del descenso</a><button type="button" class="btn" data-next>Seguir</button></p><p class="pa-msg" role="status" data-msg></p>`;
      wire(); el.focus({ preventScroll: true });
      // Se escribe aquí mismo. Va con las estrellas: es la misma valoración que en la ficha.
      const form = el.querySelector('.pa-comment'), [area, who] = form.querySelectorAll('textarea, input'), go = form.querySelector('button');
      form.onsubmit = async (e) => {
        e.preventDefault();
        const text = area.value.trim(), name = who.value.trim();
        if (!text) { msg('Escribe algo antes de enviarlo.'); area.focus(); return; }
        go.disabled = true; msg('Enviando…');
        let sent;
        try { sent = await post({ text, name, ...(f.dataset.feel ? { feel: f.dataset.feel } : {}) }); } catch (x) { msg(x.message); go.disabled = false; return; }
        remember({ text, name });
        form.remove(); msg(sent?.pending === false ? '¡Gracias! Ya está publicado.' : '¡Gracias! Publicaremos tu comentario cuando lo revisemos.');
      };
      const add = el.querySelector('[data-add]');
      if (add) add.onclick = async () => { add.disabled = true; try { await save('tramo', [...(picks.tramo || []), sid]); current = 'tramo'; choose(); msg('Añadido a «Mejor tramo».'); add.remove(); } catch (e) { msg(e.message); add.disabled = false; } };
    }; });
  };
}

// ------------------------------------------------------------------ 2 · Tú
function you() {
  const el = $('#pa-tu');
  if (!account || !mine?.gotas) {
    el.innerHTML = `<p>Con tu cuenta verás aquí tus gotas, tus insignias y el próximo regalo.</p><p class="pa-acts">${LOGIN}<a class="btn" href="/gotas/">Cómo funcionan las gotas</a></p>`;
    return;
  }
  const won = mine.badges.filter((b) => b.level), near = mine.badges.filter((b) => b.next && b.n).sort((a, b) => b.n / b.next - a.n / a.next)[0];
  const year = String(new Date().getFullYear()), rode = me ? descentsOf(calendar || [], me).filter((e) => e.d.startsWith(year)).length : 0;
  el.innerHTML = `<div class="pa-kpis"><a href="/mi/#gotas"><b>${nf(mine.gotas.total)}</b><span>gotas</span></a><a href="/mi/#insignias"><b>${won.length}</b><span>insignias</span></a>${me ? `<a href="/companeros/${encodeURIComponent(me.id)}/"><b>${rode}</b><span>descensos este año</span></a>` : `<a href="/mi/#valoraciones"><b>${rated.size}</b><span>valoraciones</span></a>`}</div>
    ${won.length ? `<p class="pa-chips">${won.map(chip).join(' ')}</p>` : ''}
    ${near ? `<p class="muted"><span>La insignia que tienes más cerca:</span> ${chip({ id: near.id, level: 0 }).replace(/<span class="bd-palas">.*$/s, '</span>')} <b>${near.n}/${near.next}</b></p>` : ''}
    <div data-gift></div><p><a href="/mi/">Todo lo tuyo, en Mi guía →</a></p>`;
  get('/api/regalos').then((d) => {
    const g = d?.gifts?.find((x) => x.price > d.gotas && x.left !== 0);
    if (g) el.querySelector('[data-gift]').innerHTML = `<progress max="${g.price}" value="${d.gotas}" aria-label="Próximo regalo"></progress><p class="muted"><span>Próximo regalo:</span> <b>${esc(g.name)}</b> · <span>Te faltan ${nf(g.price - d.gotas)} gotas</span></p>`;
  });
}

// ------------------------------------------------------------------ 3 · Elige tus ríos y top de la comunidad
// En ordenador el top de la comunidad empieza plegado, para que todo quepa en la parte visible.
let topOpen = !matchMedia('(min-width: 900px)').matches;
let current = CATS.some((c) => c.id === location.hash.slice(1)) ? location.hash.slice(1) : nextCat(picks), note = '';
/** Por defecto el top 5 sale en la ficha: se pide solo, y el equipo comprueba una vez que la cuenta es de esa persona. */
async function publish() {
  if (!byDefault || profile || !me || !Object.values(picks).some((l) => l.length)) return;
  try { await askProfile(); } catch { /* se vuelve a pedir en la próxima visita */ }
}
async function askProfile() {
  await send('/api/community/companion-proposal', 'POST', { id: me.id, kind: 'top5', permission: true, cid: cid() });
  profile = { companion: me.id, status: 'open' };
}
async function save(cat, items) {
  const j = await send('/api/preferidos/mios', 'PUT', { cat, items });
  picks = { ...picks, [cat]: items }; byDefault = j.show !== false;
  await publish();
  // El resultado común se guarda un minuto en caché: se pide de nuevo sin ella.
  const d = await get(`/api/preferidos?t=${Date.now()}`); if (d) { tops = d.cats; cifras(d.figures); }
}
function choose(focus = '') {
  const c = catOf(current), items = picks[current] || [], el = $('#pa-elige-in'), t = tops[current] || { voters: 0, top: null };
  const left = CATS.filter((x) => !(picks[x.id] || []).length).length;
  el.innerHTML = `<label class="pa-cat"><span>Categoría</span><select>${CATS.map((x) => `<option value="${x.id}"${x.id === current ? ' selected' : ''}>${x.title}</option>`).join('')}</select></label>
    <div class="pa-two"><section><h3>Tu top 5</h3>${account ? `
      ${current === 'bravas' ? '<p class="muted">El que más te gusta, no el más difícil.</p>' : ''}
      ${items.length ? `<ol class="pa-top">${items.map((id, i) => `<li><b class="pa-pos">${i + 1}</b><span>${label(c.type, id)}</span><button type="button" data-up="${i}" aria-label="Subir ${esc(name(c.type, id))}"${i ? '' : ' disabled'}>↑</button><button type="button" data-del="${i}" aria-label="Quitar ${esc(name(c.type, id))}">×</button></li>`).join('')}</ol>` : '<p class="muted">Todavía no has elegido ninguno.</p>'}
      ${items.length < SIZE ? '<div data-find></div>' : '<p class="muted">Ya tienes los cinco. Quita uno para cambiarlo.</p>'}
      <p class="pa-msg" role="status" data-msg>${note}</p>
      <p class="muted">${left ? `Te faltan ${left} categorías para la insignia «Jurado».` : 'Tienes la insignia «Jurado».'}</p>
      ${inProfile()}` : `<p>Para elegir hace falta una cuenta: así hay un voto por persona.</p><p class="pa-acts">${LOGIN}</p>`}</section>
    <details class="pa-com"${topOpen ? ' open' : ''}><summary><h3>Top de la comunidad</h3></summary>${t.top ? `<p class="muted">${t.voters === 1 ? 'Ha elegido 1 persona' : `Han elegido ${t.voters} personas`}</p><ol class="pa-top">${t.top.map((x) => `<li><b class="pa-pos">${x.place}</b><span>${label(c.type, x.item)}</span><small>${x.points} puntos</small></li>`).join('')}</ol>`
    : `<p class="pa-locked"><span aria-hidden="true">🔒</span> <span>${MIN_VOTERS - t.voters === 1 ? 'Falta 1 persona para abrir este top' : `Faltan ${MIN_VOTERS - t.voters} personas para abrir este top`}</span></p><progress max="${MIN_VOTERS}" value="${t.voters}" aria-label="Personas que ya han elegido"></progress>`}
      <p class="muted">El primero de cada persona suma 5 puntos y el quinto, 1. Puedes cambiarlos cuando quieras.</p>${awards()}</details></div>`;
  el.querySelector('.pa-com').ontoggle = (e) => { topOpen = e.target.open; };
  note = '';
  el.querySelector('select').onchange = (e) => { current = e.target.value; choose('select'); };
  if (focus) el.querySelector(focus)?.focus({ preventScroll: true });
  if (!account) return;
  const put = async (next, text, back) => {
    el.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try { await save(current, next); note = text; choose(back); } catch (e) { choose(back); el.querySelector('[data-msg]').textContent = e.message; }
  };
  const f = el.querySelector('[data-find]');
  if (f) finder(f, { type: c.type, cat: c.id, skip: (id) => items.includes(id), label: { river: 'Añade un río', section: 'Añade un tramo', expedition: 'Añade una expedición' }[c.type], pick: (id) => put([...items, id], 'Guardado', '[data-find] input') });
  el.querySelectorAll('[data-up]').forEach((b) => { b.onclick = () => { const i = Number(b.dataset.up), n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; put(n, 'Guardado', i > 1 ? `[data-up="${i - 1}"]` : '[data-del="0"]'); }; });
  el.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => put(items.filter((_, i) => i !== Number(b.dataset.del)), 'Guardado', '[data-find] input'); });
  const show = el.querySelector('[data-show]'), hide = el.querySelector('[data-hide]');
  if (show) show.onclick = async () => {
    show.disabled = true;
    try { await askProfile(); choose(); } catch (e) { el.querySelector('[data-msg]').textContent = e.message; show.disabled = false; }
  };
  if (hide) hide.onclick = async () => { hide.disabled = true; try { await send('/api/preferidos/ficha', 'DELETE'); profile = null; byDefault = false; choose(); } catch (e) { el.querySelector('[data-msg]').textContent = e.message; hide.disabled = false; } };
}
/** Publicarlo en la ficha: el equipo comprueba una vez que la cuenta es de esa persona. */
function inProfile() {
  if (profile?.status === 'ok') return `<p class="pa-public"><span>Tu top 5 sale en</span> <a href="/companeros/${encodeURIComponent(profile.companion)}/">tu ficha pública</a>. <button type="button" class="btn-link" data-hide>Dejar de enseñarlo</button></p>`;
  if (profile) return '<p class="pa-public"><span>Tu top 5 saldrá en tu ficha pública cuando comprobemos que eres tú.</span> <button type="button" class="btn-link" data-hide>Cancelar</button></p>';
  if (me && byDefault) return '<p class="pa-public muted">Tu top 5 saldrá en tu ficha pública.</p>';
  // Lo ha quitado de su ficha: no vuelve solo.
  if (me) return '<p class="pa-public"><span>Tu top 5 no sale en tu ficha pública.</span> <button type="button" class="btn-link" data-show>Volver a enseñarlo</button></p>';
  return `<p class="pa-public muted">Si tienes ficha en Compañeros de ruta, <a href="/mi/#yo">dinos quién eres</a> y tu top 5 saldrá en ella.</p>`;
}
function awards() {
  const y = Object.keys(pub?.awards || {}).sort().reverse();
  if (!y.length) return `<p class="muted pa-prize"><span aria-hidden="true">🏆</span> <span>El 31 de diciembre de ${FIRST_AWARDS} guardaremos el resultado: serán los premios del año.</span></p>`;
  const c = catOf(current), won = y.filter((k) => pub.awards[k][current]?.length);
  return won.map((k) => `<p class="pa-prize"><span aria-hidden="true">🏆</span> <b>${k}</b> · ${label(c.type, pub.awards[k][current][0])}</p>`).join('');
}

// ------------------------------------------------------------------ 4 · Entre todos
function cifras(f) {
  const el = $('#pa-cifras');
  if (!f) { el.innerHTML = ''; return; }
  el.innerHTML = [[f.approved, 'aportaciones aprobadas'], [f.ratings, 'valoraciones'], [f.votes, 'votos a artículos'], [f.choosers, 'personas han elegido sus ríos']].map(([n, t]) => `<div><b>${nf(n)}</b><span>${t}</span></div>`).join('');
}

// ------------------------------------------------------------------ 6 · El próximo artículo del blog
function articles() {
  const el = $('#pa-art-in'), n = (id) => stats?.v?.[id] || 0;
  // A igualdad de votos, el orden cambia cada día: así todos los borradores pasan por aquí.
  const turnOf = (id) => { let h = Math.floor(Date.now() / 864e5); for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
  const drafts = (index || []).filter((s) => s.b === 1).sort((a, b) => n(b.id) - n(a.id) || turnOf(a.id) - turnOf(b.id));
  const row = (s, i) => `<li><span>${i === 0 && n(s.id) ? '<b class="pa-lead">Va primero</b> ' : ''}<a href="/?t=${encodeURIComponent(s.id)}"><b>${esc(s.r)}</b> · ${esc(s.s)}</a><br><small>${esc([s.rg, s.c].filter(Boolean).join(', '))}</small></span><button type="button" class="cm-btn vote-btn${votes.has(s.id) ? ' is-on' : ''}" data-vote="${esc(s.id)}" aria-pressed="${votes.has(s.id)}" aria-label="Votar ${esc(`${s.r} · ${s.s}`)}">♥ <b class="cm-n">${n(s.id)}</b></button></li>`;
  const paint = (q = '') => {
    const words = plain(q).split(/\s+/).filter(Boolean);
    const l = words.length ? drafts.filter((s) => words.every((w) => plain([s.r, s.s, s.rg, s.c].join(' ')).includes(w))) : drafts;
    el.querySelector('ul').innerHTML = l.slice(0, 6).map((s) => row(s, words.length ? -1 : drafts.indexOf(s))).join('');
    el.querySelector('[data-none]').textContent = l.length ? '' : 'No hay ningún borrador con ese nombre.';
  };
  el.innerHTML = `<label class="rt-find"><span>Busca un artículo pendiente</span><input type="search" autocomplete="off" spellcheck="false"></label><ul class="gt-list"></ul><p class="muted" role="status" data-none></p><p class="pa-msg" role="status" data-msg></p><p><a href="/borradores/">Ver todos los artículos pendientes →</a></p>`;
  paint();
  el.querySelector('input').oninput = (e) => paint(e.target.value);
  el.querySelector('ul').onclick = async (e) => {
    const b = e.target.closest('[data-vote]'); if (!b) return;
    const sid = b.dataset.vote, on = !votes.has(sid);
    b.disabled = true; el.querySelector('[data-msg]').textContent = '';
    try {
      const j = await send('/api/community/vote', 'POST', { sid, cid: cid(), on });
      if (on) votes.add(sid); else votes.delete(sid);
      const l = new Set(store.get('rg-votes')); if (on) l.add(sid); else l.delete(sid); store.set('rg-votes', [...l]);
      if (stats?.v) stats.v[sid] = j.votes;
      b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); b.querySelector('.cm-n').textContent = j.votes;
    } catch (x) { el.querySelector('[data-msg]').textContent = x.message; }
    b.disabled = false;
  };
}

if (!index) {
  $('#pa-hoy').innerHTML = '<p>No se han podido cargar los tramos. Inténtalo más tarde.</p>';
  // Sin tramos no hay nada que elegir ni que votar: esos apartados no se quedan con la silueta puesta.
  for (const id of ['pa-tu', 'pa-elige-in', 'pa-art-in']) document.getElementById(id)?.closest('section').setAttribute('hidden', '');
}
else { today(); you(); choose(); articles(); if (byDefault && !profile) publish().then(() => profile && choose()); }
cifras(pub?.figures);
mountRiver($('#pa-rio'));
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
