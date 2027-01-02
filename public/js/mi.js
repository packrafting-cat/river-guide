import { mountCommunityNotices } from './community-notices.js?v=3';
// /mi/: favoritos, ríos donde quiero ir, tramos seguidos y aportaciones de este navegador a la comunidad.
import { realImage, PLACEHOLDER_LOGO } from './config.js?v=2';
import { countryList } from './places.js';
import { labels as companionLabels, publishLists } from './companion-proposals.js';
import { cid, favorites, toggleFav, wishlist, toggleGo } from './comunidad.js?v=7';
import { pushState, setFollow } from './push.js?v=3';
import { getMe, setMe, meFromAccount, meIsLinked, descentsOf } from './me.js?v=2';
import { attention, loadAccount, mountAccount } from './cuenta.js?v=9';
import { photo } from './foto-cuenta.js';
import { initials } from './cabecera-modelo.js';
import { mountActivity } from './actividad.js?v=5';
import { mountPermission } from './conocen.js?v=4';
import { mountAsks } from './preguntas.js?v=2';
import { thank } from './gracias.js?v=1';
import { mountDucks, pendingOuting } from './patos.js?v=2';
import { mountGifts, mountRiver } from './regalos.js?v=1';
import { gotasHtml } from './gotas.js?v=5';
import { mountTuyas } from './fotos-tuyas.js?v=1';
import { montarGaleria } from './fotos.js?v=11';
import { idDescenso } from './fotos-modelo.js?v=4';
import { HAZARD } from './hazards.js?v=1';
import { imprimirCopia } from './copia-papel.js?v=1';
import { profileWizard } from './companion-wizard.js';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const date = (s) => (s || '').slice(0, 10).split('-').reverse().join('/');
const ST = { ok: ['publicado', 'ok'], pending: ['pendiente de revisar', 'pend'], rejected: ['no publicado', 'rej'], open: ['abierta', 'pend'], accepted: ['aceptada, falta pasarla a la ficha', 'pend'], done: ['aceptada ✓', 'ok'], superseded: ['sustituida', ''] };
/** Motivo de un descarte, si lo hay. */
const why = (x) => (x.note ? `<p class="mi-text"><b>Motivo:</b> <span>${esc(x.note)}</span></p>` : '');
const HST = { rev: ['pendiente de revisar', 'pend'], open: ['Sin confirmar', 'pend'], ok: ['Confirmado', 'ok'], gone: ['Ya no está', ''], rejected: ['no publicado', 'rej'] };
const hzTag = (s) => { const [l, c] = HST[s] || [s, '']; return `<span class="mi-tag ${c}">${esc(l)}</span>`; };
const tag = (s) => { const [l, c] = ST[s] || [s, '']; return `<span class="mi-tag ${c}">${esc(l)}</span>`; };

let index = new Map();
const thumb = (s) => (realImage(s?.im) ? `<img class="mi-th" src="${esc(s.im.replace(/=[^/=]*$/, ''))}=w120-h90-c" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${PLACEHOLDER_LOGO}=w120-h120';this.classList.add('mi-th-logo')">` : `<img class="mi-th mi-th-logo" src="${PLACEHOLDER_LOGO}=w120-h120" alt="" loading="lazy" referrerpolicy="no-referrer">`);
const card = (id, extra = '') => {
  const s = index.get(id);
  return `<li class="mi-item">${thumb(s)}<div class="mi-body"><a href="/?t=${encodeURIComponent(id)}"><b>${esc(s ? s.r : id)}</b>${s ? ` · ${esc(s.s)}` : ''}</a>${s ? `<small>${esc([s.rg, s.c].filter(Boolean).join(', '))}${s.g ? ` · ${esc(s.g)}` : ''}</small>` : ''}${extra}</div></li>`;
};
const FEW = 6; // elementos a la vista de cada lista; el resto, con «Ver los N»
const section = (id, title, n, inner, empty) => `<section class="mi-sec" id="${id}"><h2>${title}${n ? ` <small>${n}</small>` : ''}</h2>${n ? `${inner}${n > FEW ? `<button type="button" class="mi-more" data-more>Ver los ${n}</button>` : ''}` : `<p class="mi-empty">${empty}</p>`}</section>`;
/** Apartados de aportaciones: los que tienen algo, uno detrás de otro; los vacíos, juntos y plegados. */
const contributions = (list) => {
  const none = list.filter((x) => !x[2]);
  return `${list.filter((x) => x[2]).map((x) => section(...x)).join('')}
    ${none.length ? `<details class="mi-none"${none.length === list.length ? ' open' : ''}><summary>Lo que aún no has probado <small>${none.length}</small></summary><ul>${none.map(([id, title, , , empty]) => `<li id="${id}"><b>${title}</b><span>${empty}</span></li>`).join('')}</ul></details>` : ''}`;
};

const imgs = new Map();
async function loadImages(ids) {
  await Promise.all(ids.filter((id) => !imgs.has(id)).map((id) => fetch(`/data/${/^rm-/.test(id) ? 'rivermap' : 'sections'}/${encodeURIComponent(id)}.json`).then((r) => (r.ok ? r.json() : null)).then((d) => { imgs.set(id, d?.image || null); }).catch(() => imgs.set(id, null))));
  for (const [id, im] of imgs) { const s = index.get(id); if (s) s.im = im; }
}


// ------------------------------------------------------------------ «Quién eres» y «Mi paddle log»
// Opcional y solo en este navegador (rg-me): une /mi/ con la ficha del compañero en /companeros/<id>/.
let people = [], cal = [];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fmtDate = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };
const fmtKm = (k) => (Math.round(k * 10) / 10).toLocaleString('es-ES');
const kmOf = (e) => e.kp ?? e.k ?? 0;
const plain = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const avUrl = (u, px) => (/googleusercontent\.com/.test(u) ? `${u.replace(/=[^/=]*$/, '')}=w${px}-h${px}-p` : u);
const av = (c, px) => (c.avatar
  ? `<img class="mi-av" src="${esc(avUrl(c.avatar, px * 2))}" alt="" width="${px}" height="${px}" loading="lazy" referrerpolicy="no-referrer">`
  : `<span class="mi-av mi-av-ini" style="width:${px}px;height:${px}px;font-size:${Math.round(px / 2.4)}px">${esc(c.name.charAt(0))}</span>`);

async function loadPeople() {
  const [roster, calendar, photos] = await Promise.all([
    fetch('/data/companeros.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch('/data/calendar.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch('/api/companions/public-photos', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]);
  people = roster.map((c) => { const p = photos[c.id] || {}; return Object.hasOwn(p, 'avatar') ? { ...c, avatar: p.avatar?.url || null } : c; });
  cal = calendar;
}

function meSection() {
  const id = getMe();
  const cur = id && people.find((c) => c.id === id);
  if (!people.length) return '';
  if (id && !cur) {
    return `<section class="mi-me" id="yo"><p>Habías indicado que eres <b>${esc(id)}</b>, pero esa ficha ya no es pública. <button type="button" class="btn-link" data-me-clear>Elegir otra vez</button></p></section>`;
  }
  if (!cur) {
    return `<section class="mi-me mi-me-pick" id="yo">
      <h2>🙋 ¿Remas con Packrafting.cat?</h2>
      <p>Si sales en <a href="/companeros/">Compañeros de ruta</a>, dinos quién eres y aquí verás tu ficha y tu paddle log. Es opcional.</p>
      <label class="mi-me-search"><span class="sr-only">Busca tu nombre</span><input type="search" id="mi-me-q" placeholder="Busca tu nombre…" autocomplete="off"></label>
      <div class="mi-me-results" id="mi-me-results"></div>
      <p class="muted"><small>Solo se guarda en este navegador (pasa a otros con tu código de <a href="/ajustes/">Ajustes → Tus datos</a>). ¿No sales en la lista? <a href="mailto:info@packrafting.cat?subject=${encodeURIComponent('Quiero aparecer en Compañeros de ruta')}">Escríbenos</a>.</small></p>
    </section>`;
  }
  const days = descentsOf(cal, cur).sort((a, b) => b.d.localeCompare(a.d));
  const km = Math.max(days.reduce((t, e) => t + kmOf(e), 0), Number(cur.km) || 0);
  const years = [...new Set(days.map((e) => e.d.slice(0, 4)))];
  const thisYear = String(new Date().getFullYear());
  const yDays = days.filter((e) => e.d.startsWith(thisYear));
  const pById = new Map(people.map((c) => [c.id, c]));
  const kpis = [['Descensos', Math.max(days.length, cur.descents || 0)], ['Km', Math.round(km).toLocaleString('es-ES')], ['Días de río', new Set(days.map((e) => e.d)).size], ['Ríos', new Set(days.map((e) => plain(e.r))).size], ['Países', new Set(days.flatMap((e) => countryList(e.c, e.cs))).size]];
  const ride = (e, hide) => {
    const s = e.id && index.get(e.id);
    const mates = (e.p || []).filter((o) => o !== cur.id).map((o) => pById.get(o)).filter(Boolean);
    const who = (o) => `<a href="/companeros/${encodeURIComponent(o.id)}/">${esc(o.name)}</a>`, first = mates.length > 4 ? 3 : mates.length;
    return `<li${hide ? ' class="is-more"' : ''}><time datetime="${e.d}">${fmtDate(e.d)}</time><div>${s ? `<a href="/?t=${encodeURIComponent(e.id)}">${esc(e.r)}${e.s ? ` · ${esc(e.s)}` : ''}</a>` : `${esc(e.r)}${e.s ? ` · ${esc(e.s)}` : ''}`}${mates.length ? `<small>con ${mates.slice(0, first).map(who).join(', ')}${mates.length > first ? `<span hidden>, ${mates.slice(first).map(who).join(', ')}</span> <button type="button" class="mi-mates" data-mates>y ${mates.length - first} más</button>` : ''}</small>` : ''}</div>${kmOf(e) ? `<span class="mi-km">${fmtKm(kmOf(e))} km</span>` : ''}</li>`;
  };
  const LOG = 10; // descensos a la vista al abrir un año
  return `<section class="mi-me" id="yo">
      <dl class="mi-me-kpis">${kpis.map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl>
      ${yDays.length ? `<p class="mi-me-year">${thisYear}: <b>${yDays.length}</b> descensos · <b>${fmtKm(yDays.reduce((t, e) => t + kmOf(e), 0))}</b> km · <b>${new Set(yDays.map((e) => plain(e.r))).size}</b> ríos</p>` : ''}
      <p class="mi-me-actions"><a class="btn" href="/wrapped/?quien=${encodeURIComponent(cur.id)}">🎁 Mi Wrapped del año</a> <button type="button" class="btn" data-me-wizard>✏️ ${cur.about || Object.keys(cur.links || {}).length ? 'Actualizar' : 'Completar'} mi ficha</button> <button type="button" class="btn" data-copia>🖨️ Copia en papel o PDF</button> ${meIsLinked() ? '' : `<button type="button" class="btn-link" data-me-clear>No soy ${esc(cur.name.split(/\s+/)[0])}</button>`}</p>
    </section>
    <section class="mi-me" id="paddle-log"><h2>🛶 Mi paddle log <small>${days.length}</small></h2>
      ${days.length ? years.map((y, i) => { const ds = days.filter((e) => e.d.startsWith(y)); return `<details class="mi-log"${i === 0 ? ' open' : ''}><summary><b>${y}</b> <small>${ds.length} descenso${ds.length > 1 ? 's' : ''} · ${fmtKm(ds.reduce((t, e) => t + kmOf(e), 0))} km</small></summary><ol>${ds.map((e, n) => ride(e, n >= LOG)).join('')}</ol>${ds.length > LOG ? `<button type="button" class="mi-more" data-more>Ver los ${ds.length}</button>` : ''}</details>`; }).join('') : '<p class="mi-empty">Todavía no hay descensos con fecha a tu nombre.</p>'}
      <p class="mi-foot">Calendario, mapa y «Lo más destacado» en <a href="/companeros/${encodeURIComponent(cur.id)}/">tu ficha</a>. ¿Falta algún descenso? <a href="/proponer/?descenso">Apórtalo aquí</a>.${meIsLinked() ? ' Tu cuenta está enlazada con esta ficha. Si no es la tuya, <a href="mailto:info@packrafting.cat">escríbenos</a>.' : ' Lo de «quién eres» solo se guarda en este navegador.'}</p>
    </section>`;
}

/** Quién eres, una sola vez y arriba: la cuenta y, si la hay, la ficha de compañero. Sin ninguna de las dos no sale. */
function headHtml(account) {
  const cur = people.find((c) => c.id === getMe());
  if (!account && !cur) return '';
  const name = account?.name || cur.name;
  const facts = cur ? [cur.socio || cur.role === 'socio' ? '<span>🤝 Socio de Packrafting.cat</span>' : '', cur.first ? `<span>remando desde ${cur.first.slice(0, 4)}</span>` : '', cur.last ? `<span>último descenso el ${fmtDate(cur.last)}</span>` : ''].filter(Boolean) : [];
  return `<header class="mi-id"><span class="mi-id-face" data-face>${cur ? av(cur, 64) : `<span class="mi-av mi-av-ini" translate="no">${esc(initials(name))}</span>`}</span>
    <div><h2 translate="no">${esc(name)}</h2>${facts.length ? `<p>${facts.join(' ')}</p>` : ''}</div>
    <p class="mi-id-acts">${cur ? `<a class="btn" href="/companeros/${encodeURIComponent(cur.id)}/">Ver mi ficha pública</a>` : ''}${account ? '<a class="btn primary" href="/participa/">🙌 Participa</a>' : ''}</p></header>`;
}

// ------------------------------------------------------------------ Vistas: la página se reparte en pestañas
// Cada enlace a un apartado (/mi/#regalos, los avisos de la campana…) abre la suya: basta con que el apartado esté dentro.
let view = '';
function showView(name, { focus = false } = {}) {
  const panels = [...document.querySelectorAll('#mi [data-view]')];
  if (!panels.some((p) => p.dataset.view === name)) name = panels[0]?.dataset.view;
  if (!name) return;
  view = name;
  panels.forEach((p) => { p.hidden = p.dataset.view !== name; });
  document.querySelectorAll('#mi-tabs [role=tab]').forEach((t) => {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
    if (on) { if (focus) t.focus({ preventScroll: true }); const bar = t.parentElement; bar.scrollLeft = t.offsetLeft - (bar.clientWidth - t.offsetWidth) / 2; }
  });
}
/** Abre la vista (y lo plegado) donde está el apartado y salta a él. */
function goSection(id) {
  const el = id && document.getElementById(id);
  if (!el || !el.closest('#mi')) return false;
  const panel = el.closest('[data-view]');
  if (panel) showView(panel.dataset.view);
  for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
  // Lo primero de su vista se enseña con las pestañas a la vista; lo demás, desde su título.
  (panel && (el === panel || el === panel.firstElementChild) ? $('#mi-tabs') : el).scrollIntoView({ block: 'start' });
  return true;
}
function bindTabs() {
  const bar = $('#mi-tabs');
  bar.onclick = (e) => { const t = e.target.closest('[data-tab]'); if (!t) return; showView(t.dataset.tab); history.replaceState(null, '', `#${t.getAttribute('aria-controls')}`); };
  bar.onkeydown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return;
    const all = [...bar.querySelectorAll('[data-tab]')], i = all.findIndex((t) => t.dataset.tab === view);
    e.preventDefault(); showView(all[(i + step + all.length) % all.length].dataset.tab, { focus: true });
  };
  $('#mi').onclick = (e) => {
    const more = e.target.closest('[data-more]'), mates = e.target.closest('[data-mates]');
    if (more) { more.parentElement.classList.add('is-all'); more.remove(); }
    if (mates) { mates.previousElementSibling.hidden = false; mates.remove(); }
  };
}
addEventListener('hashchange', () => { if (!['#preguntas', '#gracias'].includes(location.hash)) goSection(location.hash.slice(1)); });

function bindMe() {
  const root = $('#yo');
  if (!root) return;
  const q = $('#mi-me-q');
  if (q) {
    const paint = () => {
      const words = plain(q.value).split(/\s+/).filter(Boolean);
      const list = words.length ? people.filter((c) => words.every((w) => plain(c.name).includes(w))).slice(0, 8) : [];
      $('#mi-me-results').innerHTML = list.map((c) => `<button type="button" class="mi-me-opt" data-me="${esc(c.id)}">${av(c, 32)}<span>${esc(c.name)}</span><small>${c.descents || 0} descensos</small></button>`).join('') || (words.length ? '<p class="muted">No hay nadie con ese nombre.</p>' : '');
    };
    q.addEventListener('input', paint);
  }
  root.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-me]');
    if (pick) { setMe(pick.dataset.me); render(); return; }
    if (e.target.closest('[data-me-clear]')) { setMe(''); render(); return; }
    if (e.target.closest('[data-me-wizard]')) { const c = people.find((x) => x.id === getMe()); if (c) profileWizard(c); }
  });
}

/** Las fotos que ha subido: verlas todas, esconderlas o quitarlas. Sin ninguna, solo sale a los socios, que son quienes pueden subirlas. */
const mountMyPhotos = (el, member) => new Promise((ok) => {
  el.innerHTML = '<h2>📷 Mis fotos</h2><div data-gal></div><p class="muted" data-uso hidden></p>';
  const peso = (n) => { const g = n >= 1e9; return `${(n / (g ? 1e9 : 1e6)).toLocaleString(document.documentElement.lang || 'es', { maximumFractionDigits: 1 })} ${g ? 'GB' : 'MB'}`; }, uso = el.querySelector('[data-uso]');
  const sitio = (ctx) => { if (ctx === 'calendario') return { t: 'Calendario 2027', href: '/calendario-2027/#propias' }; const cp = /^persona:(.+)/.exec(ctx || '')?.[1]; if (cp) return { t: people.find((c) => c.id === cp)?.name || cp, href: `/companeros/${encodeURIComponent(cp)}/#cp-galeria` }; const out = /^descenso:((\d{4})-(\d\d)-(\d\d).*)/.exec(ctx || ''); const day = out && cal.find((e) => e.id && idDescenso(e.d, e.r) === out[1]); if (day) return { t: `${day.r}, ${out[4]}/${out[3]}/${out[2]}`, href: `/?t=${encodeURIComponent(day.id)}` }; if (out) return { t: `Remanso, ${out[4]}/${out[3]}/${out[2]}`, href: `/remanso/?salida=${encodeURIComponent(out[1])}` }; const id = /^tramo:(.+)/.exec(ctx || '')?.[1], s = id && index.get(id); return s ? { t: `${s.r} · ${s.s}`, href: `/?t=${encodeURIComponent(id)}` } : null; };
  montarGaleria(el.querySelector('[data-gal]'), { mias: true, max: 6, sitio, vacio: 'Todavía no has subido ninguna. Entra en la ficha de un tramo y pulsa «Añadir fotos».', alCargar: (r) => {
    el.hidden = !member && !r.fotos.length; uso.hidden = !r.uso;
    if (r.uso) uso.textContent = `Ocupan ${peso(r.uso)} de ${peso(r.max)}.`;
    ok();
  } });
  setTimeout(ok, 6000);
});

// El aviso de la campana lleva a /mi/#preguntas: si ya se está en esta página, no se recarga.
addEventListener('hashchange', () => { const el = $('#preguntas'); if (location.hash === '#preguntas' && el) mountAsks(el).then(() => el.scrollIntoView({ block: 'start' })); });
// El aviso del «¡Gracias!» estando ya en esta página: se vuelve a pintar, porque el estado ha cambiado.
addEventListener('hashchange', () => { if (location.hash === '#gracias') { goTo = 'gracias'; render(); } });
let goTo = /^#[a-z-]+$/.test(location.hash) ? location.hash.slice(1) : '';
async function render(giftNote = '', duckNote = '') {
  const account = await loadAccount();
  if (account) {
    meFromAccount(account.ficha || null);
    // Antes de pintar, lo guardado en la cuenta desde otros dispositivos. Sin conexión no se espera más de tres segundos.
    await Promise.race([import('./guardado.js').then((g) => g.sync()).catch(() => null), new Promise((ok) => { setTimeout(ok, 3000); })]);
  }
  const favs = [...favorites()], gos = [...wishlist()];
  const [mine, st] = await Promise.all([
    fetch(`/api/community/mine?cid=${encodeURIComponent(cid())}`).then((r) => r.json()).catch(() => ({ ratings: [], votes: [], corrections: [] })),
    pushState().catch(() => ({ follows: [] })),
  ]);
  const follows = st.follows || [];
  // Rutas y mejoras enviadas desde /proponer/ y /editar/ (con su clave, guardada en este navegador).
  const local = (() => { try { return JSON.parse(localStorage.getItem('rg-propuestas')) || []; } catch { return []; } })();
  // Las de la cuenta vienen con su estado.
  const own = (mine.proposals || []).map((x) => {
    const s = index.get(x.sid), name = [x.river || s?.r, x.section || s?.s].filter(Boolean).join(' · ');
    return { ...x, name: x.kind === 'edit' ? `Mejora: ${name}` : name, key: local.find((l) => l.id === x.id)?.key || '' };
  });
  const props = [...own, ...await Promise.all(local.filter((p) => !own.some((x) => x.id === p.id)).slice(0, 30)
    .map((p) => fetch(`/api/propuestas/${p.id}?key=${encodeURIComponent(p.key)}`).then((x) => (x.ok ? x.json() : null)).then((d) => ({ ...p, status: d?.status || 'desconocido' })).catch(() => ({ ...p, status: 'desconocido' }))))]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const editUrl = (p) => `/proponer/?id=${p.id}${p.key ? `&key=${encodeURIComponent(p.key)}` : ''}`; // sin clave, con la cuenta
  const PST = { pending: ['en revisión', ''], approved: ['aprobada', 'ok'], imported: ['publicada', 'ok'], rejected: ['descartada', 'no'], desconocido: ['—', ''] };
  const r = mine.ratings || [], v = mine.votes || [], c = mine.corrections || [];
  const cp=mine.companionProposals||[], ds=mine.descents||[], hz=mine.hazards||[], covers=mine.coverProposals||[];
  const free = mine.comments || [];
  await loadImages([...new Set([...favs, ...gos, ...follows, ...r.map((x) => x.sid), ...v.map((x) => x.sid), ...c.map((x) => x.sid), ...ds.map(x => x.sid), ...hz.map((x) => x.sid), ...free.map((x) => x.sid)])].slice(0, 120));
  const me = people.find((x) => x.id === getMe()), logged = me ? Math.max(descentsOf(cal, me).length, me.descents || 0) : 0;
  const given = [
    ['valoraciones', '⭐ Mis valoraciones y comentarios', r.length, `<ul class="mi-list">${r.map((x) => card(x.sid, `<div class="mi-rate"><span class="stars">${stars(x.stars)}</span> ${[['Paisaje', x.scenery], ['Aguas bravas', x.ww]].filter(([, n]) => n).map(([t, n]) => `<small><span>${t}</span> <span class="stars">${stars(n)}</span></small> `).join('')}${x.text || x.status !== 'ok' ? tag(x.status) : ''} <small>${date(x.date)}</small></div>${x.text ? `<p class="mi-text">${esc(x.text)}</p>` : ''}<a class="btn-link" href="/?t=${encodeURIComponent(x.sid)}">Editar en la ficha</a>`)).join('')}</ul>`, 'Aún no has valorado ningún tramo.'],
    ['comentarios', '💬 Mis comentarios', free.length, `<ul class="mi-list">${free.map((x) => card(x.sid, `<div>${tag(x.status)} <small>${date(x.date)}</small></div><p class="mi-text">${esc(x.text)}</p>${why(x)}`)).join('')}</ul>`, 'Aún no has dejado ningún comentario.'],
    ['descensos', 'Mis descensos aportados', ds.length, `<ul class="mi-list">${ds.map((x) => card(x.sid, `<div>${tag(x.status === 'open' ? 'pending' : x.status)} <small>Descenso: ${date(x.day) || 'sin fecha'}</small></div>${why(x)}`)).join('')}</ul>`, 'Todavía no has aportado descensos. <a href="/proponer/?descenso">Añadir un descenso</a>'],
    ['aportaciones', '🛶 Mis rutas y mejoras de fichas', props.length, `<ul class="mi-list mi-props">${props.map((p) => `<li><a href="${p.kind === 'edit' ? `/?t=${encodeURIComponent(p.sid || '')}` : editUrl(p)}">${esc(p.name || `Propuesta ${p.id}`)}</a> <span class="mi-tag ${PST[p.status]?.[1] || ''}">${esc(PST[p.status]?.[0] || p.status)}</span> <small>${date(p.date)}</small>${p.kind !== 'edit' && p.status !== 'rejected' ? ` <a class="btn-link" href="${editUrl(p)}">Editar la ruta</a>` : ''}</li>`).join('')}</ul>`, 'Todavía no has aportado ninguna ruta. <a href="/proponer/">Aporta una ruta con tu GPX</a> o pulsa «✏️ Editar la ficha» en cualquier tramo.'],
    ['correcciones', '✎ Mis correcciones propuestas', c.length, `<ul class="mi-list">${c.map((x) => card(x.sid, `<div>${tag(x.status)} <small>${date(x.date)}</small></div><p class="mi-text">${esc(x.text)}</p>${why(x)}`)).join('')}</ul>`, 'No has propuesto ninguna corrección.'],
    ['peligros', '⚠️ Mis avisos de peligro', hz.length, `<ul class="mi-list">${hz.map((x) => card(x.sid, `<div>${hzTag(x.status)} <small>${date(x.day)}</small></div><p class="mi-text"><b>${HAZARD[x.kind] || HAZARD.other}</b> · <span>${esc(x.place)}</span></p>${why(x)}`)).join('')}</ul>`, 'No has avisado de ningún peligro.'],
    ['votos', '♥ Mis votos a próximos artículos', v.length, `<ul class="mi-list">${v.map((x) => card(x.sid, `<small>${x.total} voto${x.total === 1 ? '' : 's'} en total · votado el ${date(x.date)}</small>`)).join('')}</ul>`, 'No has votado ningún artículo. <a href="/borradores/">Vota los próximos artículos</a>.'],
    ['companeros', 'Propuestas de compañeros', cp.length, `<ul class="mi-list mi-props">${cp.map((p) => `<li><a href="/companeros/${encodeURIComponent(p.companion)}/">${esc(p.label)}</a> · ${esc(companionLabels[p.kind] || p.kind)} ${tag(p.status)} <small>${date(p.date)}</small></li>`).join('')}</ul>`, 'No has propuesto cambios en compañeros.'],
    ['portadas', 'Mis fotos de eventos y expediciones', covers.length, `<ul class="mi-list mi-props">${covers.map((x) => `<li>${esc(x.label)} ${tag(x.status)} <small>${date(x.date)}</small></li>`).join('')}</ul>`, 'Todavía no has propuesto portadas.'],
  ];
  const total = given.reduce((t, x) => t + x[2], 0);
  // La primera es la que se abre de entrada. Sin ficha de compañero, «Mis descensos» enseña los que ha enviado.
  // Pestaña: [vista, id del panel, nombre, cifra]. El id es también la dirección (/mi/#cuenta).
  const tabs = [['diario', 'mi-diario', 'Mis descensos', me ? logged : ds.length], ['rios', 'mis-rios', 'Mis ríos', favs.length + gos.length + follows.length], ['aportaciones', 'aportaciones-todas', 'Aportaciones', total],
    ...(mine.gotas ? [['gotas', 'mis-gotas', 'Gotas y regalos', mine.gotas.total]] : []), ...(account ? [['cuenta', 'mi-cuenta', 'Cuenta', 0]] : [])];
  const panel = (name, html) => { const t = tabs.find((x) => x[0] === name); return t ? `<div class="mi-view" role="tabpanel" id="${t[1]}" data-view="${name}" aria-labelledby="tab-${name}" hidden>${html}</div>` : ''; };
  const notices = '<section class="mi-me set" id="avisos"><h2>Avisos en este dispositivo</h2><div class="set-body" id="mi-notices"></div></section>';
  const accountHtml = '<section class="mi-me" id="cuenta"></section>';
  $('#mi').innerHTML = `
    ${headHtml(account)}
    <section class="mi-me" id="preguntas" hidden></section>
    ${account ? '' : accountHtml}
    <div class="mi-tabs" id="mi-tabs" role="tablist" aria-label="En esta página">${tabs.map(([name, id, label, n]) => `<button type="button" role="tab" id="tab-${name}" data-tab="${name}" aria-controls="${id}"><span>${label}</span>${n ? ` <small>${n.toLocaleString('es-ES')}</small>` : ''}</button>`).join('')}</div>
    ${panel('diario', `${me ? '' : section('mis-descensos', ...given.find((x) => x[0] === 'descensos').slice(1))}${me || !ds.length ? '' : '<p class="mi-foot"><button type="button" class="btn" data-copia>🖨️ Copia en papel o PDF</button></p>'}${meSection()}<section class="mi-me" id="fotos-tuyas" hidden></section><section class="mi-me" id="mis-fotos" hidden></section>`)}
    ${panel('rios', `${section('favoritos', '★ Ríos favoritos', favs.length, `<ul class="mi-list">${favs.map((id) => card(id, `<button type="button" class="btn-link" data-unfav="${esc(id)}">Quitar de favoritos</button>`)).join('')}</ul>`, 'Todavía no tienes favoritos. Pulsa «☆ Favorito» en la ficha de un tramo.')}
    ${section('quiero-ir', '📌 Ríos donde quiero ir', gos.length, `<ul class="mi-list">${gos.map((id) => card(id, `<button type="button" class="btn-link" data-ungo="${esc(id)}">Quitar de la lista</button>`)).join('')}</ul>`, 'Todavía no has guardado ninguno. Pulsa «📌 Quiero ir» en la ficha de un tramo.')}
    ${section('sigo', '🔔 Tramos que sigo', follows.length, `<ul class="mi-list">${follows.map((id) => card(id, `${(st.flowFollows || []).includes(id) ? '<span class="mi-flow" title="Aviso cuando el caudal está en su punto">🌊 aviso de caudal</span> · ' : ''}<button type="button" class="btn-link" data-unfollow="${esc(id)}">Dejar de seguir</button>`)).join('')}</ul>`, 'No sigues ningún tramo. Con «🔔 Seguir» te avisamos cuando un tramo cambia, y con «🌊 Aviso de caudal», cuando está en su punto.')}
    ${me ? '<p><button type="button" class="btn" data-publish-lists>📤 Publicar mis listas en mi ficha</button></p>' : favs.length || gos.length ? '<p class="mi-foot">Estas dos listas solo las ves tú. Si tienes ficha en Compañeros de ruta, <a href="#yo">dinos quién eres</a> y podrás publicarlas en ella.</p>' : ''}`)}
    ${panel('aportaciones', `${contributions(given)}<div class="mi-two">${mine.gotas ? '<section class="mi-me" id="conozco"></section>' : ''}<section class="mi-me" id="patos" hidden></section></div>${account ? '' : notices}`)}
    ${panel('gotas', `${gotasHtml(mine.gotas, mine.badges, (id) => { const s = index.get(id); return s ? `${s.r} · ${s.s}` : id; })}<div class="mi-two"><section class="mi-me" id="regalos"></section><section class="mi-me" id="rio-comun" hidden></section></div>`)}
    ${panel('cuenta', `${accountHtml}${notices}
    ${mine.gotas ? '<section class="mi-me set" id="actividad"></section><section class="mi-me set" id="compras"><h2>Compras conjuntas</h2><div class="set-body"><div class="set-row"><p>Si eres socio, puedes proponer un pedido en grupo y gestionarlo.</p><a class="btn" href="/compras/">Mis compras conjuntas</a></div></div></section>' : ''}<div class="mi-me" id="salir"></div>`)}
    ${mine.gotas ? '<p class="mi-foot">Tus aportaciones, favoritos, listas, tramos que sigues y ajustes están en tu cuenta: los tendrás en cualquier dispositivo en el que entres.</p>' : `<p class="mi-foot">Esta página muestra lo que has hecho desde este navegador (y quién has dicho que eres). Para verlo en otro dispositivo, copia tu código en <a href="/ajustes/">Ajustes → Tus datos</a> y pégalo allí.</p>`}`;
  bindTabs();
  showView(view || (account && attention() ? 'cuenta' : pendingOuting() ? 'aportaciones' : ''));
  // La foto de la cuenta manda sobre la de la ficha, que puede ser otra.
  if (account) photo().then((url) => { const f = $('[data-face]'); if (!url || !f) return; const i = new Image(); i.alt = ''; i.className = 'mi-av'; i.referrerPolicy = 'no-referrer'; i.onload = () => f.replaceChildren(i); i.src = url; });
  bindMe();
  mountCommunityNotices($('#mi-notices'), cid(), { ask: false });
  if (goTo) goSection(goTo);
  const parts = [mountAsks($('#preguntas'))], open = (id) => () => goSection(id);
  if ($('#actividad')) parts.push(mountActivity($('#actividad')));
  if ($('#conozco')) parts.push(mountPermission($('#conozco'), { index }));
  if (account) parts.push(mountTuyas($('#fotos-tuyas')));
  parts.push(mountMyPhotos($('#mis-fotos'), !!account?.google));
  const patos = $('#patos');
  parts.push(mountDucks(patos, { index, account, note: duckNote, reload: (t) => render('', t).then(() => goSection('patos')) }).then(() => { patos.hidden = false; }));
  const rio = $('#rio-comun'); if (rio) parts.push(mountRiver(rio).then(() => { rio.hidden = false; }));
  if ($('#regalos')) parts.push(mountGifts($('#regalos'), (t) => render(t).then(open('regalos')), giftNote));
  parts.push(mountAccount($('#cuenta'), { unlinked: mine.unlinked || 0, own: own.map((x) => x.id), reload: () => render(), exit: $('#salir'), open: open('cuenta'), flag: () => { const t = $('#tab-cuenta'); if (t && !t.querySelector('i')) t.insertAdjacentHTML('beforeend', '<i><span class="sr-only">Tienes algo pendiente aquí</span></i>'); } }));
  const replay = goTo === 'gracias'; if (replay) goTo = '';
  const thanks = () => thank(own.map((x) => ({ ...x, name: [x.river || index.get(x.sid)?.r, x.section || index.get(x.sid)?.s].filter(Boolean).join(' · ') })), { again: replay, who: account?.name, index, asks: !$('#preguntas').hidden });
  parts[0].then(thanks);
  // Los avisos llevan a un apartado (/mi/#regalos): se salta cuando ya está todo pintado, y solo la primera vez.
  if (goTo) { const id = goTo; goTo = ''; Promise.allSettled(parts).then(() => goSection(id)); }
  $('#mi').querySelectorAll('[data-unfav]').forEach((b) => { b.onclick = () => { toggleFav(b.dataset.unfav); render(); }; });
  $('#mi').querySelectorAll('[data-ungo]').forEach((b) => { b.onclick = () => { toggleGo(b.dataset.ungo); render(); }; });
  const copia = $('#mi [data-copia]'); if (copia) copia.onclick = () => imprimirCopia({ name: account?.name || me?.name || '', me: me?.id, log: me ? descentsOf(cal, me) : [], sent: ds, people: new Map(people.map((x) => [x.id, x])), index, today: new Date().toLocaleDateString('sv') });
  const pub = $('#mi [data-publish-lists]'); if (pub) pub.onclick = () => publishLists(people.find((x) => x.id === getMe()));
  $('#mi').querySelectorAll('[data-unfollow]').forEach((b) => { b.onclick = async () => { b.disabled = true; await setFollow(b.dataset.unfollow, false).catch(() => {}); render(); }; });
}

Promise.all([
  fetch('/data/index.json').then((r) => r.json()).then((list) => { index = new Map(list.map((s) => [s.id, s])); }).catch(() => {}),
  loadPeople(),
]).then(async () => {
  // Favoritos y seguidos de RiverMap: solo se pide su lista si hay alguno.
  if (/"rm-\d+"/.test(JSON.stringify(Object.values({ ...localStorage })))) for (const s of (await fetch('/data/rivermap.json').then((r) => r.json()).catch(() => ({}))).sections || []) index.set(s.id, s);
  if (/"ww-[0-9a-f-]{36}"/.test(JSON.stringify(Object.values({ ...localStorage })))) for (const s of (await fetch('/data/wwguide.json').then((r) => r.json()).catch(() => ({}))).sections || []) index.set(s.id, s);
}).finally(render);


