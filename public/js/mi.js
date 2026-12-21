// /mi/: favoritos, tramos seguidos y aportaciones de este navegador a la comunidad.
import { realImage, PLACEHOLDER_LOGO } from './config.js?v=2';
import { labels as companionLabels } from './companion-proposals.js';
import { cid, favorites, toggleFav } from './comunidad.js?v=6';
import { pushState, setFollow } from './push.js?v=3';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const date = (s) => (s || '').slice(0, 10).split('-').reverse().join('/');
const ST = { ok: ['publicado', 'ok'], pending: ['pendiente de revisar', 'pend'], rejected: ['no publicado', 'rej'], open: ['abierta', 'pend'], done: ['hecha ✓', 'ok'] };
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
  await Promise.all(ids.filter((id) => !imgs.has(id)).map((id) => fetch(`/data/sections/${encodeURIComponent(id)}.json`).then((r) => (r.ok ? r.json() : null)).then((d) => { imgs.set(id, d?.image || null); }).catch(() => imgs.set(id, null))));
  for (const [id, im] of imgs) { const s = index.get(id); if (s) s.im = im; }
}

async function render() {
  const favs = [...favorites()];
  const [mine, st] = await Promise.all([
    fetch(`/api/community/mine?cid=${encodeURIComponent(cid())}`).then((r) => r.json()).catch(() => ({ ratings: [], votes: [], corrections: [] })),
    pushState().catch(() => ({ follows: [] })),
  ]);
  const follows = st.follows || [];
  // Rutas y mejoras enviadas desde /proponer/ y /editar/ (con su clave, guardada en este navegador).
  const props = await Promise.all((() => { try { return JSON.parse(localStorage.getItem('rg-propuestas')) || []; } catch { return []; } })().slice(0, 30)
    .map((p) => fetch(`/api/propuestas/${p.id}?key=${encodeURIComponent(p.key)}`).then((x) => (x.ok ? x.json() : null)).then((d) => ({ ...p, status: d?.status || 'desconocido' })).catch(() => ({ ...p, status: 'desconocido' }))));
  const PST = { pending: ['en revisión', ''], approved: ['aprobada', 'ok'], imported: ['publicada', 'ok'], rejected: ['descartada', 'no'], desconocido: ['—', ''] };
  const r = mine.ratings || [], v = mine.votes || [], c = mine.corrections || [];
  const cp=mine.companionProposals||[];
  const comments = r.filter((x) => x.text);
  await loadImages([...new Set([...favs, ...follows, ...r.map((x) => x.sid), ...v.map((x) => x.sid), ...c.map((x) => x.sid)])].slice(0, 120));
  $('#mi').innerHTML = `
    <div class="mi-stats">
      <a href="#favoritos"><b>${favs.length}</b>favoritos</a><a href="#sigo"><b>${follows.length}</b>tramos que sigo</a>
      <a href="#valoraciones"><b>${r.length}</b>valoraciones${comments.length ? ` · ${comments.length} con comentario` : ''}</a>
      <a href="#votos"><b>${v.length}</b>votos a artículos</a><a href="#correcciones"><b>${c.length}</b>correcciones propuestas</a><a href="#aportaciones"><b>${props.length}</b>rutas y mejoras</a><a href="#companeros"><b>${cp.length}</b>propuestas de compañeros</a>
    </div>
    ${section('favoritos', '★ Favoritos', favs.length, `<ul class="mi-list">${favs.map((id) => card(id, `<button type="button" class="btn-link" data-unfav="${esc(id)}">Quitar de favoritos</button>`)).join('')}</ul>`, 'Todavía no tienes favoritos. Pulsa «☆ Favorito» en la ficha de un tramo.')}
    ${section('sigo', '🔔 Tramos que sigo', follows.length, `<ul class="mi-list">${follows.map((id) => card(id, `${(st.flowFollows || []).includes(id) ? '<span class="mi-flow" title="Aviso cuando el caudal está en su punto">🌊 aviso de caudal</span> · ' : ''}<button type="button" class="btn-link" data-unfollow="${esc(id)}">Dejar de seguir</button>`)).join('')}</ul>`, 'No sigues ningún tramo. Con «🔔 Seguir» te avisamos cuando un tramo cambia, y con «🌊 Aviso de caudal», cuando está en su punto.')}
    ${section('valoraciones', '⭐ Mis valoraciones y comentarios', r.length, `<ul class="mi-list">${r.map((x) => card(x.sid, `<div class="mi-rate"><span class="stars">${stars(x.stars)}</span> ${x.text ? tag(x.status) : ''} <small>${date(x.date)}</small></div>${x.text ? `<p class="mi-text">${esc(x.text)}</p>` : ''}<a class="btn-link" href="/?t=${encodeURIComponent(x.sid)}">Editar en la ficha</a>`)).join('')}</ul>`, 'Aún no has valorado ningún tramo.')}
    ${section('votos', '♥ Mis votos a próximos artículos', v.length, `<ul class="mi-list">${v.map((x) => card(x.sid, `<small>${x.total} voto${x.total === 1 ? '' : 's'} en total · votado el ${date(x.date)}</small>`)).join('')}</ul>`, 'No has votado ningún artículo. <a href="/borradores/">Vota los próximos artículos</a>.')}
    ${section('correcciones', '✎ Mis correcciones propuestas', c.length, `<ul class="mi-list">${c.map((x) => card(x.sid, `<div>${tag(x.status)} <small>${date(x.date)}</small></div><p class="mi-text">${esc(x.text)}</p>`)).join('')}</ul>`, 'No has propuesto ninguna corrección.')}
    ${section('companeros','Propuestas de compañeros',cp.length,`<ul class="mi-list mi-props">${cp.map(p=>`<li><a href="/companeros/${encodeURIComponent(p.companion)}/">${esc(p.label)}</a> · ${esc(companionLabels[p.kind]||p.kind)} ${tag(p.status)} <small>${date(p.date)}</small></li>`).join('')}</ul>`,'No has propuesto cambios en compañeros.')}
    ${section('aportaciones', '🛶 Mis rutas y mejoras de fichas', props.length, `<ul class="mi-list mi-props">${props.map((p) => `<li><a href="${p.kind === 'edit' ? `/?t=${encodeURIComponent(p.sid || '')}` : `/proponer/?id=${p.id}&key=${encodeURIComponent(p.key)}`}">${esc(p.name || `Propuesta ${p.id}`)}</a> <span class="mi-tag ${PST[p.status]?.[1] || ''}">${esc(PST[p.status]?.[0] || p.status)}</span> <small>${date(p.date)}</small></li>`).join('')}</ul>`, 'Todavía no has aportado ninguna ruta. <a href="/proponer/">Aporta una ruta con tu GPX</a> o pulsa «✏️ Editar la ficha» en cualquier tramo.')}
    <p class="muted mi-note">Esta página muestra lo que has hecho desde este navegador. Para verlo en otro dispositivo, copia tu código en <a href="/ajustes/">Ajustes → Tus datos</a> y pégalo allí.</p>`;
  $('#mi').querySelectorAll('[data-unfav]').forEach((b) => { b.onclick = () => { toggleFav(b.dataset.unfav); render(); }; });
  $('#mi').querySelectorAll('[data-unfollow]').forEach((b) => { b.onclick = async () => { b.disabled = true; await setFollow(b.dataset.unfollow, false).catch(() => {}); render(); }; });
}

fetch('/data/index.json').then((r) => r.json()).then((list) => {
  index = new Map(list.map((s) => [s.id, s]));
}).catch(() => {}).finally(render);

