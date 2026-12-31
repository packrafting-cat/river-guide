import { mountCommunityNotices } from './community-notices.js?v=2';
// /mi/: favoritos, ríos donde quiero ir, tramos seguidos y aportaciones de este navegador a la comunidad.
import { realImage, PLACEHOLDER_LOGO } from './config.js?v=2';
import { countryList } from './places.js';
import { labels as companionLabels, publishLists } from './companion-proposals.js';
import { cid, favorites, toggleFav, wishlist, toggleGo } from './comunidad.js?v=7';
import { pushState, setFollow } from './push.js?v=3';
import { getMe, setMe, meFromAccount, meIsLinked, descentsOf } from './me.js?v=2';
import { loadAccount, mountAccount } from './cuenta.js?v=7';
import { mountActivity } from './actividad.js?v=4';
import { mountPermission } from './conocen.js?v=3';
import { mountAsks } from './preguntas.js?v=1';
import { thank } from './gracias.js?v=1';
import { mountDucks } from './patos.js?v=2';
import { mountGifts, mountRiver } from './regalos.js?v=1';
import { gotasHtml } from './gotas.js?v=4';
import { montarGaleria } from './fotos.js?v=10';
import { HAZARD } from './hazards.js?v=1';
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
const section = (id, title, n, inner, empty) => `<section class="mi-sec" id="${id}"><h2>${title} <small>${n}</small></h2>${n ? inner : `<p class="muted">${empty}</p>`}</section>`;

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
  const ride = (e) => {
    const s = e.id && index.get(e.id);
    const mates = (e.p || []).filter((o) => o !== cur.id).map((o) => pById.get(o)).filter(Boolean);
    return `<li><time datetime="${e.d}">${fmtDate(e.d)}</time> ${s ? `<a href="/?t=${encodeURIComponent(e.id)}">${esc(e.r)}${e.s ? ` · ${esc(e.s)}` : ''}</a>` : `${esc(e.r)}${e.s ? ` · ${esc(e.s)}` : ''}`}${kmOf(e) ? ` <small>${fmtKm(kmOf(e))} km</small>` : ''}${mates.length ? ` <small class="muted">con ${mates.map((o) => `<a href="/companeros/${encodeURIComponent(o.id)}/">${esc(o.name)}</a>`).join(', ')}</small>` : ''}</li>`;
  };
  return `<section class="mi-me" id="yo">
      <div class="mi-me-head">${av(cur, 72)}<div><h2>${esc(cur.name)}</h2>
        <p class="muted">${cur.socio || cur.role === 'socio' ? '🤝 Socio de Packrafting.cat · ' : ''}${cur.first ? `remando desde ${cur.first.slice(0, 4)}` : ''}${cur.last ? ` · último descenso el ${fmtDate(cur.last)}` : ''}</p>
        <p class="mi-me-actions"><a class="btn" href="/companeros/${encodeURIComponent(cur.id)}/">Ver mi ficha pública</a> <a class="btn" href="/wrapped/?quien=${encodeURIComponent(cur.id)}">🎁 Mi Wrapped del año</a> <button type="button" class="btn" data-me-wizard>✏️ ${cur.about || Object.keys(cur.links || {}).length ? 'Actualizar' : 'Completar'} mi ficha</button> ${meIsLinked() ? '' : `<button type="button" class="btn-link" data-me-clear>No soy ${esc(cur.name.split(/\s+/)[0])}</button>`}</p></div></div>
      <dl class="mi-me-kpis">${kpis.map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl>
      ${yDays.length ? `<p class="mi-me-year">${thisYear}: <b>${yDays.length}</b> descensos · <b>${fmtKm(yDays.reduce((t, e) => t + kmOf(e), 0))}</b> km · <b>${new Set(yDays.map((e) => plain(e.r))).size}</b> ríos</p>` : ''}
      <h3>🛶 Mi paddle log <small>${days.length}</small></h3>
      ${days.length ? years.map((y, i) => { const ds = days.filter((e) => e.d.startsWith(y)); return `<details class="mi-log"${i === 0 ? ' open' : ''}><summary><b>${y}</b> <small>${ds.length} descenso${ds.length > 1 ? 's' : ''} · ${fmtKm(ds.reduce((t, e) => t + kmOf(e), 0))} km</small></summary><ol>${ds.map(ride).join('')}</ol></details>`; }).join('') : '<p class="muted">Todavía no hay descensos con fecha a tu nombre.</p>'}
      <p class="muted"><small>Calendario, mapa y «Lo más destacado» en <a href="/companeros/${encodeURIComponent(cur.id)}/">tu ficha</a>. ¿Falta algún descenso? <a href="/proponer/?descenso">Apórtalo aquí</a>.${meIsLinked() ? ' Tu cuenta está enlazada con esta ficha. Si no es la tuya, <a href="mailto:info@packrafting.cat">escríbenos</a>.' : ' Lo de «quién eres» solo se guarda en este navegador.'}</small></p>
    </section>`;
}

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
  const sitio = (ctx) => { if (ctx === 'calendario') return { t: 'Calendario 2027', href: '/calendario-2027/#propias' }; const cp = /^persona:(.+)/.exec(ctx || '')?.[1]; if (cp) return { t: people.find((c) => c.id === cp)?.name || cp, href: `/companeros/${encodeURIComponent(cp)}/#cp-galeria` }; const out = /^descenso:((\d{4})-(\d\d)-(\d\d).*)/.exec(ctx || ''); if (out) return { t: `Remanso, ${out[4]}/${out[3]}/${out[2]}`, href: `/remanso/?salida=${encodeURIComponent(out[1])}` }; const id = /^tramo:(.+)/.exec(ctx || '')?.[1], s = id && index.get(id); return s ? { t: `${s.r} · ${s.s}`, href: `/?t=${encodeURIComponent(id)}` } : null; };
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
  const comments = r.filter((x) => x.text), free = mine.comments || [];
  await loadImages([...new Set([...favs, ...gos, ...follows, ...r.map((x) => x.sid), ...v.map((x) => x.sid), ...c.map((x) => x.sid), ...ds.map(x => x.sid), ...hz.map((x) => x.sid), ...free.map((x) => x.sid)])].slice(0, 120));
  $('#mi').innerHTML = `
    ${mine.gotas ? `<div class="mi-bar"><a class="btn primary" href="/participa/"><span class="mi-long">🙌 Participa: qué puedes hacer hoy</span><span class="mi-short">🙌 Participa</span></a><nav class="mi-jump" aria-label="En esta página">${[['gotas', 'Gotas'], ['insignias', 'Insignias'], ['regalos', 'Regalos'], ['patos', 'Salidas'], ['favoritos', 'Favoritos'], ['aportaciones-todas', 'Aportaciones']].map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</nav></div>` : ''}
    <section class="mi-me" id="preguntas" hidden></section>
    <section class="mi-me" id="cuenta"></section>
    ${gotasHtml(mine.gotas, mine.badges, (id) => { const s = index.get(id); return s ? `${s.r} · ${s.s}` : id; })}
    ${mine.gotas ? '<section class="mi-me" id="actividad"></section><section class="mi-me" id="regalos"></section>' : ''}
    ${mine.gotas ? '<section class="mi-me" id="compras"><h2>🛒 Compras conjuntas</h2><p>Si eres socio, puedes proponer un pedido en grupo y gestionarlo.</p><p><a class="btn" href="/compras/">Mis compras conjuntas</a></p></section>' : ''}
    ${mine.gotas ? '<section class="mi-me" id="conozco"></section>' : ''}
    <section class="mi-me" id="mis-fotos" hidden></section>
    <section class="mi-me" id="patos" hidden></section>
    <section class="mi-me" id="rio-comun" hidden></section>
    ${meSection()}
    <section class="mi-sec" id="avisos"><h2>🔔 Avisos de mis propuestas</h2><div id="mi-notices"></div></section>
    <div class="mi-stats" id="aportaciones-todas">
      <a href="#favoritos"><b>${favs.length}</b>favoritos</a><a href="#quiero-ir"><b>${gos.length}</b>donde quiero ir</a><a href="#sigo"><b>${follows.length}</b>tramos que sigo</a>
      <a href="#valoraciones"><b>${r.length}</b>valoraciones${comments.length ? ` · ${comments.length} con comentario` : ''}</a>
      <a href="#comentarios"><b>${free.length}</b>comentarios</a>
      <a href="#votos"><b>${v.length}</b>votos a artículos</a><a href="#correcciones"><b>${c.length}</b>correcciones propuestas</a><a href="#aportaciones"><b>${props.length}</b>rutas y mejoras</a><a href="#companeros"><b>${cp.length}</b>propuestas de compañeros</a><a href="#descensos"><b>${ds.length}</b>descensos aportados</a><a href="#peligros"><b>${hz.length}</b>avisos de peligro</a><a href="#portadas"><b>${covers.length}</b>fotos propuestas</a>
    </div>
    ${section('favoritos', '★ Ríos favoritos', favs.length, `<ul class="mi-list">${favs.map((id) => card(id, `<button type="button" class="btn-link" data-unfav="${esc(id)}">Quitar de favoritos</button>`)).join('')}</ul>`, 'Todavía no tienes favoritos. Pulsa «☆ Favorito» en la ficha de un tramo.')}
    ${section('quiero-ir', '📌 Ríos donde quiero ir', gos.length, `<ul class="mi-list">${gos.map((id) => card(id, `<button type="button" class="btn-link" data-ungo="${esc(id)}">Quitar de la lista</button>`)).join('')}</ul>`, 'Todavía no has guardado ninguno. Pulsa «📌 Quiero ir» en la ficha de un tramo.')}
    ${people.some((x) => x.id === getMe()) ? '<p><button type="button" class="btn" data-publish-lists>📤 Publicar mis listas en mi ficha</button></p>' : favs.length || gos.length ? '<p class="muted">Estas dos listas solo las ves tú. Si tienes ficha en Compañeros de ruta, <a href="#yo">dinos quién eres</a> y podrás publicarlas en ella.</p>' : ''}
    ${section('sigo', '🔔 Tramos que sigo', follows.length, `<ul class="mi-list">${follows.map((id) => card(id, `${(st.flowFollows || []).includes(id) ? '<span class="mi-flow" title="Aviso cuando el caudal está en su punto">🌊 aviso de caudal</span> · ' : ''}<button type="button" class="btn-link" data-unfollow="${esc(id)}">Dejar de seguir</button>`)).join('')}</ul>`, 'No sigues ningún tramo. Con «🔔 Seguir» te avisamos cuando un tramo cambia, y con «🌊 Aviso de caudal», cuando está en su punto.')}
    ${section('valoraciones', '⭐ Mis valoraciones y comentarios', r.length, `<ul class="mi-list">${r.map((x) => card(x.sid, `<div class="mi-rate"><span class="stars">${stars(x.stars)}</span> ${[['Paisaje', x.scenery], ['Aguas bravas', x.ww]].filter(([, n]) => n).map(([t, n]) => `<small><span>${t}</span> <span class="stars">${stars(n)}</span></small> `).join('')}${x.text || x.status !== 'ok' ? tag(x.status) : ''} <small>${date(x.date)}</small></div>${x.text ? `<p class="mi-text">${esc(x.text)}</p>` : ''}<a class="btn-link" href="/?t=${encodeURIComponent(x.sid)}">Editar en la ficha</a>`)).join('')}</ul>`, 'Aún no has valorado ningún tramo.')}
    ${section('comentarios', '💬 Mis comentarios', free.length, `<ul class="mi-list">${free.map((x) => card(x.sid, `<div>${tag(x.status)} <small>${date(x.date)}</small></div><p class="mi-text">${esc(x.text)}</p>${why(x)}`)).join('')}</ul>`, 'Aún no has dejado ningún comentario.')}
    ${section('votos', '♥ Mis votos a próximos artículos', v.length, `<ul class="mi-list">${v.map((x) => card(x.sid, `<small>${x.total} voto${x.total === 1 ? '' : 's'} en total · votado el ${date(x.date)}</small>`)).join('')}</ul>`, 'No has votado ningún artículo. <a href="/borradores/">Vota los próximos artículos</a>.')}
    ${section('correcciones', '✎ Mis correcciones propuestas', c.length, `<ul class="mi-list">${c.map((x) => card(x.sid, `<div>${tag(x.status)} <small>${date(x.date)}</small></div><p class="mi-text">${esc(x.text)}</p>${why(x)}`)).join('')}</ul>`, 'No has propuesto ninguna corrección.')}
    ${section('companeros','Propuestas de compañeros',cp.length,`<ul class="mi-list mi-props">${cp.map(p=>`<li><a href="/companeros/${encodeURIComponent(p.companion)}/">${esc(p.label)}</a> · ${esc(companionLabels[p.kind]||p.kind)} ${tag(p.status)} <small>${date(p.date)}</small></li>`).join('')}</ul>`,'No has propuesto cambios en compañeros.')}
    ${section('descensos','Mis descensos aportados',ds.length,`<ul class="mi-list">${ds.map(x=>card(x.sid,`<div>${tag(x.status)} <small>Descenso: ${date(x.day) || 'sin fecha'}</small></div>${why(x)}`)).join('')}</ul>`,'Todavía no has aportado descensos. <a href="/proponer/?descenso">Añadir un descenso</a>')}
    ${section('peligros', '⚠️ Mis avisos de peligro', hz.length, `<ul class="mi-list">${hz.map((x) => card(x.sid, `<div>${hzTag(x.status)} <small>${date(x.day)}</small></div><p class="mi-text"><b>${HAZARD[x.kind] || HAZARD.other}</b> · <span>${esc(x.place)}</span></p>${why(x)}`)).join('')}</ul>`, 'No has avisado de ningún peligro.')}
    ${section('portadas','Mis fotos de eventos y expediciones',covers.length,`<ul class="mi-list mi-props">${covers.map(x=>`<li>${esc(x.label)} ${tag(x.status)} <small>${date(x.date)}</small></li>`).join('')}</ul>`,'Todavía no has propuesto portadas.')}
    ${section('aportaciones', '🛶 Mis rutas y mejoras de fichas', props.length, `<ul class="mi-list mi-props">${props.map((p) => `<li><a href="${p.kind === 'edit' ? `/?t=${encodeURIComponent(p.sid || '')}` : editUrl(p)}">${esc(p.name || `Propuesta ${p.id}`)}</a> <span class="mi-tag ${PST[p.status]?.[1] || ''}">${esc(PST[p.status]?.[0] || p.status)}</span> <small>${date(p.date)}</small>${p.kind !== 'edit' && p.status !== 'rejected' ? ` <a class="btn-link" href="${editUrl(p)}">Editar la ruta</a>` : ''}</li>`).join('')}</ul>`, 'Todavía no has aportado ninguna ruta. <a href="/proponer/">Aporta una ruta con tu GPX</a> o pulsa «✏️ Editar la ficha» en cualquier tramo.')}
    ${mine.gotas ? '<p class="muted mi-note">Tus aportaciones, favoritos, listas, tramos que sigues y ajustes están en tu cuenta: los tendrás en cualquier dispositivo en el que entres.</p>' : `<p class="muted mi-note">Esta página muestra lo que has hecho desde este navegador (y quién has dicho que eres). Para verlo en otro dispositivo, copia tu código en <a href="/ajustes/">Ajustes → Tus datos</a> y pégalo allí.</p>`}`;
  bindMe();
  mountCommunityNotices($('#mi-notices'), cid());
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  const parts = [mountAsks($('#preguntas'))];
  if ($('#actividad')) parts.push(mountActivity($('#actividad')));
  if ($('#conozco')) parts.push(mountPermission($('#conozco'), { index }));
  parts.push(mountMyPhotos($('#mis-fotos'), !!account?.google));
  const patos = $('#patos');
  parts.push(mountDucks(patos, { index, account, note: duckNote, reload: (t) => render('', t).then(() => $('#patos')?.scrollIntoView({ block: 'start' })) }).then(() => { patos.hidden = false; }));
  const rio = $('#rio-comun'); parts.push(mountRiver(rio).then(() => { rio.hidden = false; }));
  if ($('#regalos')) parts.push(mountGifts($('#regalos'), (t) => render(t).then(() => $('#regalos')?.scrollIntoView({ block: 'start' })), giftNote));
  parts.push(mountAccount($('#cuenta'), { unlinked: mine.unlinked || 0, own: own.map((x) => x.id), reload: () => render() }));
  const replay = goTo === 'gracias'; if (replay) goTo = '';
  const thanks = () => thank(own.map((x) => ({ ...x, name: [x.river || index.get(x.sid)?.r, x.section || index.get(x.sid)?.s].filter(Boolean).join(' · ') })), { again: replay, who: account?.name, index, asks: !$('#preguntas').hidden });
  parts[0].then(thanks);
  // Los avisos llevan a un apartado (/mi/#regalos): se salta cuando ya está todo pintado, y solo la primera vez.
  if (goTo) { const id = goTo; goTo = ''; Promise.allSettled(parts).then(() => document.getElementById(id)?.scrollIntoView({ block: 'start' })); }
  $('#mi').querySelectorAll('[data-unfav]').forEach((b) => { b.onclick = () => { toggleFav(b.dataset.unfav); render(); }; });
  $('#mi').querySelectorAll('[data-ungo]').forEach((b) => { b.onclick = () => { toggleGo(b.dataset.ungo); render(); }; });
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


