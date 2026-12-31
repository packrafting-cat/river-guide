import { enviar } from './humano.js?v=1';
import { dataNote } from './aviso-datos.js?v=1';
import { reportButton, reportDialog } from './denuncia.js?v=1';
import { creditHtml, mountCredit, readCredit, mountCredits } from './credits.js?v=2';
import { lineaWait } from './silueta.js?v=1';
import { mountKnow } from './conocen.js?v=3';
import { mountHazards, hazardDialog } from './hazards.js?v=1';
import { mountCommunityNotices } from './community-notices.js?v=2';
// Comunidad: favoritos y «Quiero ir» (en el navegador y, con cuenta, en ella: guardado.js), valoraciones con comentario moderado, seguir un tramo
// (avisos), proponer una corrección, votar artículos pendientes y apoyar a Packrafting.cat.
import { setFollow, pushState, pushSupport } from './push.js?v=3';
import { getSettings } from './settings.js?v=3';

const API = '/api/community';
export const SUPPORT = {
  coffee: 'https://buymeacoffee.com/packrafting',
  member: 'https://www.packrafting.cat/hazte-socio/',
  instagram: 'https://www.instagram.com/packrafting_cat/',
  // Comunidad de WhatsApp (64): el mismo enlace que en /eventos/, /colaboradores/ y el pie.
  whatsapp: 'https://chat.whatsapp.com/FMzUjIZKoBX3cNWxTMSUNy',
  whatsappInfo: 'https://blog.packrafting.cat/comunidad-whatsapp-sobre-packraft',
};
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ls = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
};

/** Identificador aleatorio de este navegador (para votar una sola vez; no identifica a nadie). */
export function cid() {
  let id = ls.get('rg-cid', '');
  if (!/^[\w-]{16,64}$/.test(id)) {
    id = (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
    ls.set('rg-cid', id);
  }
  return id;
}

// ------------------------------------------------------------- favoritos y «Quiero ir»
export const favorites = () => new Set(ls.get('rg-favs', []));
export const wishlist = () => new Set(ls.get('rg-go', []));
function toggleIn(key, event, id) {
  const f = new Set(ls.get(key, []));
  if (f.has(id)) f.delete(id); else f.add(id);
  ls.set(key, [...f]);
  document.dispatchEvent(new CustomEvent(event));
  return f.has(id);
}
export const toggleFav = (id) => toggleIn('rg-favs', 'rg:favs', id);
export const toggleGo = (id) => toggleIn('rg-go', 'rg:go', id);
const goLabel = (on) => `📌 <span>${on ? 'Quiero ir ✓' : 'Quiero ir'}</span>`;

// --------------------------------------------------------------- estadísticas
let statsPromise = null;
export function communityStats() {
  if (!statsPromise) statsPromise = fetch(`${API}/stats`).then((r) => r.json()).catch(() => ({ r: {}, v: {} }));
  return statsPromise;
}

/** 54 · ¿Se puede vigilar el caudal de este tramo? (estación con datos en tiempo real y rango de navegación) */
export const flowWatchable = (d) => (!d.kind || d.kind === 'river') && !!d.flow?.ranges?.length && !!d.flow?.stations?.some((st) => st.api && st.src !== 'rivermap') /* los avisos no leen los medidores de RiverMap */;

const starsTxt = (n) => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));
const published = (d) => d.blogState === 'published';

// ------------------------------------------------------------------- HTML
/** Botonera de comunidad para una ficha. */
/** `compact` (ficha del mapa): a la vista, guardar, seguir y avisar de un peligro; lo demás, en «Más». */
export function communityBar(d, { compact = false } = {}) {
  const fav = favorites().has(d.id), go = wishlist().has(d.id);
  return `<div class="cm-bar" data-cm="${esc(d.id)}">
    <button type="button" class="cm-btn${fav ? ' is-on' : ''}" data-fav aria-pressed="${fav}" title="Guardar en tus favoritos">${fav ? '★' : '☆'} <span>${fav ? 'En favoritos' : 'Favorito'}</span></button>
    <button type="button" class="cm-btn${go ? ' is-on' : ''}" data-go aria-pressed="${go}" title="Guardar en tu lista de ríos donde quieres ir">${goLabel(go)}</button>
    <button type="button" class="cm-btn" data-follow aria-pressed="false" title="Recibir un aviso cuando este tramo cambie">🔔 <span>Seguir</span></button>
    ${compact ? '<details class="cm-more"><summary class="cm-btn">Más</summary><div>' : ''}${flowWatchable(d) ? `<button type="button" class="cm-btn" data-flowalert aria-pressed="false" title="Recibir un aviso cuando el caudal entre en su punto (nivel ideal según la fuente del rango)">🌊 <span>Aviso de caudal</span></button>` : ''}
    ${/^rm-/.test(d.id) ? '' : `<a class="cm-btn" href="/editar/?t=${encodeURIComponent(d.id)}" title="Corrige o completa la ficha directamente sobre ella">✏️ <span>Editar la ficha</span></a>`}
    <button type="button" class="cm-btn" data-fix title="¿Algo no cuadra? Propón una corrección">✎ <span>Proponer corrección</span></button>
    ${published(d) || /^rm-/.test(d.id) ? '' : `<button type="button" class="cm-btn" data-want aria-pressed="false" title="Vota para que escribamos antes el artículo de este tramo">♥ <span>Quiero el artículo</span> <b class="cm-n"></b></button>`}${compact ? '</div></details>' : ''}
    <button type="button" class="cm-btn" data-danger title="¿Has visto un árbol cruzado u otro peligro? Avisa a los demás">⚠️ <span>Avisar de un peligro</span></button>
  </div>`;
}

/** Bloque de valoraciones de la comunidad (se rellena al cargar). */
export function communityBlock(d, { heading = 'h3' } = {}) {
  const H = heading;
  return `<section class="block cm-block" id="comunidad" data-cm-block="${esc(d.id)}">
    <${H}>Valoraciones y comentarios</${H}>
    <p class="cm-summary">${lineaWait()}</p>
    <div class="cm-comments"></div>
    <form class="cm-form" novalidate>
      <p class="cm-label">¿Has bajado este tramo? Valóralo:</p>
      <div class="cm-stars" role="radiogroup" aria-label="Tu valoración">${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" aria-checked="false" data-star="${n}" title="${n} de 5">☆</button>`).join('')}</div>
      <textarea name="text" rows="3" maxlength="1000" placeholder="Comentario opcional: nivel de agua, fecha, consejos… (se publica cuando lo revisemos)"></textarea>
      <input name="name" maxlength="60" placeholder="Tu nombre o alias (opcional)">
      <input name="web" class="cm-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      ${dataNote()}
      <button type="submit" class="btn primary">Enviar valoración</button>
      <p class="cm-msg" role="status"></p>
    </form>
    <details class="cm-free"><summary>💬 Dejar un comentario</summary><form class="cm-fix" novalidate>
      <label>Tu comentario<textarea name="text" rows="4" maxlength="1500" placeholder="Una duda, un consejo, cómo está el río, dónde comer…"></textarea></label>
      <label>Tu nombre o alias (opcional)<input name="name" maxlength="60" autocomplete="nickname"></label>
      <input name="web" class="cm-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="cm-sub">No hace falta haber bajado el tramo ni poner estrellas. Se publica cuando lo revisemos.</p>
      ${dataNote()}
      <button type="submit" class="btn">Enviar comentario</button>
      <p class="cm-msg" role="status"></p>
    </form></details>
  </section>`;
}

/** Bloque «Apoya The River Guide». */
export function supportBlock({ heading = 'h3' } = {}) {
  const H = heading;
  return `<section class="block cm-support">
    <${H}>¿Te ha sido útil?</${H}>
    <p>The River Guide es un proyecto sin ánimo de lucro de la Asociación Packrafting.cat. Si te ayuda a planificar tus descensos, puedes apoyarlo:</p>
    <div class="cm-support-row">
      <a class="btn coffee" href="${SUPPORT.coffee}" target="_blank" rel="noopener">☕ Invítanos a un café</a>
      <a class="btn" href="${SUPPORT.member}" target="_blank" rel="noopener">🛶 Hazte socio</a>
      <a class="btn wa-btn" href="${SUPPORT.whatsapp}" target="_blank" rel="noopener">💬 Unirme al WhatsApp</a>
      <a class="btn" href="${SUPPORT.whatsappInfo}" target="_blank" rel="noopener">Comunidad de WhatsApp: qué es</a>
      <a class="btn" href="/participa/#pa-articulos">♥ Vota los próximos artículos</a>
      <a class="btn" href="${SUPPORT.instagram}" target="_blank" rel="noopener">✉️ Contacto</a>
    </div>
  </section>`;
}

// ------------------------------------------------------------------- diálogo
function dialog(title, inner) {
  const d = document.createElement('dialog');
  d.className = 'cm-dialog';
  d.innerHTML = `<form method="dialog" class="cm-close"><button aria-label="Cerrar">×</button></form><h2>${esc(title)}</h2>${inner}`;
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}

function correctionDialog(d, onHazard) {
  const dlg = dialog(`Proponer una corrección · ${d.river}`, `
    <p class="cm-sub">${esc(d.section)}</p>
    <p class="hz-note">¿Es un peligro, como un árbol cruzado o un sifón? <button type="button" class="btn-link" data-hazard>Avisa aquí</button> y lo miraremos lo primero.</p>
    <form class="cm-fix" novalidate>
      <label>¿Qué hay que corregir o añadir?<textarea name="text" rows="6" maxlength="3000" required placeholder="Por ejemplo: el desembarque está 300 m más abajo, junto al puente; se puede aparcar en el merendero…"></textarea></label>
      <label>Tu email (opcional, solo para preguntarte detalles; no se publica)<input name="email" type="email" maxlength="120" autocomplete="email"></label>
      <p class="cm-sub">Si sirve a los demás, podemos publicar también tu texto como comentario en la ficha.</p>
      ${creditHtml()}
      <input name="web" class="cm-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      ${dataNote()}
      <div class="cm-actions"><button type="submit" class="btn primary">Enviar</button></div>
      <p class="cm-msg" role="status"></p>
    </form>`);
  const f = dlg.querySelector('form.cm-fix');
  mountCredit(f);
  dlg.querySelector('[data-hazard]').onclick = () => { const t = f.text?.value || ''; dlg.close(); onHazard(t); };
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = f.querySelector('.cm-msg');
    const btn = f.querySelector('button[type=submit]');
    btn.disabled = true; msg.textContent = 'Enviando…';
    const r = await enviar(`${API}/correction`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sid: d.id, text: f.text.value, email: f.email.value, credit: readCredit(f), cid: cid(), web: f.web.value }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r && r.ok) {
      f.innerHTML = '<p class="cm-ok">¡Gracias! Hemos recibido tu propuesta y la revisaremos pronto.</p><div class="cm-actions"><button type="button" class="btn" data-close>Cerrar</button></div>';
      mountCommunityNotices(f, cid());
      f.querySelector('[data-close]').onclick = () => dlg.close();
    } else { msg.textContent = j.error || 'No se ha podido enviar. Inténtalo más tarde.'; btn.disabled = false; }
  });
}

// ------------------------------------------------------------------ enlazar
async function loadBlock(block, d) {
  const info = await fetch(`${API}/tramo/${encodeURIComponent(d.id)}`).then((r) => r.json()).catch(() => null);
  const sum = block.querySelector('.cm-summary');
  if (!info || info.error) { sum.textContent = 'No se han podido cargar las valoraciones.'; return info; }
  sum.innerHTML = info.n
    ? `<span class="stars">${starsTxt(info.avg)}</span> <b>${String(info.avg).replace('.', ',')}</b> de 5 · ${info.n} valoración${info.n > 1 ? 'es' : ''}`
    : 'Todavía nadie lo ha valorado. ¡Sé el primero!';
  block.querySelector('.cm-comments').innerHTML = info.comments.map((c, i) => `<blockquote class="cm-comment"><p>${esc(c.text).replace(/\n/g, '<br>')}</p><footer>${c.stars ? `<span class="stars">${starsTxt(c.stars)}</span> ` : ''}${esc(c.name || 'Anónimo')} · ${esc(c.date.split('-').reverse().join('/'))} · ${reportButton(`data-report="${i}"`)}</footer></blockquote>`).join('');
  block.querySelectorAll('.cm-comments [data-report]').forEach((b) => { const c = info.comments[b.dataset.report]; b.onclick = () => reportDialog({ what: `Comentario de ${c.name || 'Anónimo'} · ${d.river} · ${d.section}`, quote: c.text, sid: d.id }); });
  return info;
}

/** Comentario libre, sin estrellas. Se pueden dejar varios. */
function bindFree(block, d) {
  const f = block.querySelector('.cm-free form'), msg = f.querySelector('.cm-msg'), btn = f.querySelector('[type=submit]');
  f.elements.name.value = getSettings().alias || '';
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = f.elements.text.value.trim();
    if (text.length < 3) { msg.textContent = 'Escribe tu comentario.'; f.elements.text.focus(); return; }
    btn.disabled = true; msg.textContent = 'Enviando…';
    const r = await enviar(`${API}/comment`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sid: d.id, cid: cid(), text, name: f.elements.name.value, web: f.elements.web.value }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    btn.disabled = false;
    if (r?.ok) { f.elements.text.value = ''; msg.textContent = j.pending === false ? '¡Gracias! Ya está publicado.' : '¡Gracias! Tu comentario se publicará cuando lo revisemos.'; }
    else msg.textContent = j.error || 'No se ha podido enviar. Inténtalo más tarde.';
  });
}

function bindForm(block, d) {
  const f = block.querySelector('.cm-form');
  const mine = ls.get('rg-ratings', {})[d.id];
  let stars = mine?.stars || 0;
  const paint = () => f.querySelectorAll('[data-star]').forEach((b) => { const on = Number(b.dataset.star) <= stars; b.textContent = on ? '★' : '☆'; b.setAttribute('aria-checked', String(Number(b.dataset.star) === stars)); });
  if (mine) { f.text.value = mine.text || ''; f.name.value = mine.name || ''; f.querySelector('.cm-label').textContent = 'Tu valoración (puedes cambiarla):'; }
  else if (getSettings().alias) f.name.value = getSettings().alias;
  paint();
  f.querySelectorAll('[data-star]').forEach((b) => b.addEventListener('click', () => { stars = Number(b.dataset.star); paint(); }));
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = f.querySelector('.cm-msg');
    if (!stars) { msg.textContent = 'Elige de 1 a 5 estrellas.'; return; }
    const btn = f.querySelector('button[type=submit]');
    btn.disabled = true; msg.textContent = 'Enviando…';
    const data = { sid: d.id, cid: cid(), stars, text: f.text.value, name: f.name.value, web: f.web.value };
    const r = await enviar(`${API}/rate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    btn.disabled = false;
    if (r && r.ok) {
      const all = ls.get('rg-ratings', {}); all[d.id] = { stars, text: data.text.trim(), name: data.name.trim() }; ls.set('rg-ratings', all);
      msg.textContent = j.stars === 'pending' ? '¡Gracias! Tu valoración contará cuando la revisemos.' : j.pending ? '¡Gracias! Tu valoración ya cuenta; el comentario se publicará cuando lo revisemos.' : '¡Gracias por tu valoración!';
      statsPromise = null;
      loadBlock(block, d);
    } else msg.textContent = j.error || 'No se ha podido enviar. Inténtalo más tarde.';
  });
}

/** 54 · Primera línea del mensaje al activar el aviso: cómo está el caudal ahora mismo. */
export function flowNowText(n) {
  if (!n) return '';
  const v = `${n.on === 'q' ? 'caudal' : 'nivel'} ${Number(n.value).toLocaleString('es-ES', { maximumFractionDigits: n.value < 10 ? 2 : 1 })} ${n.unit}`;
  const ref = n.range ? ` (${n.range}, según ${n.src})` : '';
  if (n.stale) return `La última lectura de la estación es de hace más de 3 horas (${v}${ref}).\n\n`;
  if (n.inRange) return `🌊 Ahora mismo ya está en su punto: ${v}${ref}. Como ya está dentro, el primer aviso llegará la próxima vez que salga del rango y vuelva a entrar.\n\n`;
  const lv = { vlow: 'por debajo del mínimo', low: 'bajo', high: 'alto', vhigh: 'por encima del máximo' }[n.level] || 'fuera del rango';
  return `Ahora mismo está ${lv}: ${v}${ref}.\n\n`;
}

const pushBlocked = (support) => {
  if (support === 'ios') { alert('En iPhone y iPad, para recibir avisos añade The River Guide a la pantalla de inicio (Compartir → «Añadir a pantalla de inicio») y ábrela desde el icono.'); return true; }
  if (support === 'no') { alert('Este navegador no permite avisos. Prueba con Chrome, Edge, Firefox o Safari actualizados.'); return true; }
  return false;
};
const pushError = (e) => alert(e.message === 'denied' ? 'El navegador ha bloqueado las notificaciones de esta web.' : e.message === 'dismissed' ? 'Hace falta dar permiso para las notificaciones.' : 'No se ha podido cambiar ahora mismo. Inténtalo más tarde.');

/** «🔔 Seguir» y, si el tramo tiene caudal en tiempo real, «🌊 Aviso de caudal» (54), que se suma a seguir. */
async function bindFollow(btn, d, fbtn) {
  const support = pushSupport();
  const paint = (on) => { btn.classList.toggle('is-on', on); btn.setAttribute('aria-pressed', String(on)); btn.querySelector('span').textContent = on ? 'Siguiendo' : 'Seguir'; };
  const paintFlow = (on) => { if (!fbtn) return; fbtn.classList.toggle('is-on', on); fbtn.setAttribute('aria-pressed', String(on)); fbtn.querySelector('span').textContent = on ? 'Aviso de caudal activo' : 'Aviso de caudal'; };
  pushState().then((st) => { paint((st.follows || []).includes(d.id)); paintFlow((st.flowFollows || []).includes(d.id)); }).catch(() => {});
  btn.addEventListener('click', async () => {
    const on = !btn.classList.contains('is-on');
    if (on && pushBlocked(support)) return; // con cuenta se puede dejar de seguir desde cualquier sitio
    btn.disabled = true;
    // Dejar de seguir quita también el aviso por caudal.
    try { await setFollow(d.id, on); paint(on); if (!on) paintFlow(false); } catch (e) { pushError(e); }
    btn.disabled = false;
  });
  fbtn?.addEventListener('click', async () => {
    if (pushBlocked(support)) return;
    const on = !fbtn.classList.contains('is-on');
    fbtn.disabled = true;
    // Activar el aviso por caudal sigue el tramo; quitarlo deja el tramo seguido.
    try {
      const res = await setFollow(d.id, true, on); paintFlow(on); paint(true);
      if (on) alert(`${flowNowText(res?.now)}Te avisaremos cuando el caudal de este tramo entre en su punto (lo miramos cada hora). Seguirás recibiendo también los avisos de cambios de la ficha.\n\nEl aviso es orientativo: comprueba siempre el caudal, la previsión y el estado del río antes de salir.`);
    } catch (e) { pushError(e); }
    fbtn.disabled = false;
  });
}

async function bindWant(btn, d) {
  const mine = new Set(ls.get('rg-votes', []));
  const paint = (on, n) => { btn.classList.toggle('is-on', on); btn.setAttribute('aria-pressed', String(on)); if (n != null) btn.querySelector('.cm-n').textContent = n ? n : ''; };
  paint(mine.has(d.id));
  communityStats().then((s) => paint(mine.has(d.id), Math.max(s.v?.[d.id] || 0, mine.has(d.id) ? 1 : 0)));
  btn.addEventListener('click', async () => {
    const on = !btn.classList.contains('is-on');
    btn.disabled = true;
    const r = await enviar(`${API}/vote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sid: d.id, cid: cid(), on }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    btn.disabled = false;
    if (!r || !r.ok) { alert(j.error || 'No se ha podido votar ahora mismo.'); return; }
    const set = new Set(ls.get('rg-votes', [])); if (on) set.add(d.id); else set.delete(d.id); ls.set('rg-votes', [...set]);
    statsPromise = null;
    paint(on, j.votes);
  });
}

/** Activa la botonera y el bloque de valoraciones dentro de root para la ficha d. */
export function bindCommunity(root, d) {
  const bar = root.querySelector(`.cm-bar[data-cm="${CSS.escape(d.id)}"]`);
  if (bar) {
    const fav = bar.querySelector('[data-fav]');
    fav?.addEventListener('click', () => {
      const on = toggleFav(d.id);
      fav.classList.toggle('is-on', on); fav.setAttribute('aria-pressed', String(on));
      fav.innerHTML = `${on ? '★' : '☆'} <span>${on ? 'En favoritos' : 'Favorito'}</span>`;
    });
    const go = bar.querySelector('[data-go]');
    go?.addEventListener('click', () => {
      const on = toggleGo(d.id);
      go.classList.toggle('is-on', on); go.setAttribute('aria-pressed', String(on));
      go.innerHTML = goLabel(on);
    });
    const fl = bar.querySelector('[data-follow]'); if (fl) bindFollow(fl, d, bar.querySelector('[data-flowalert]'));
    const danger = (text) => hazardDialog(d, cid(), () => mountHazards(bar, d.id), text);
    bar.querySelector('[data-fix]')?.addEventListener('click', () => correctionDialog(d, danger));
    mountHazards(bar, d.id);
    bar.querySelector('[data-danger]')?.addEventListener('click', () => danger());
    const w = bar.querySelector('[data-want]'); if (w) bindWant(w, d);
  }
  // Si se edita desde «Mi River Guide» (#comunidad), se lleva la vista al formulario.
  const block = root.querySelector(`[data-cm-block="${CSS.escape(d.id)}"]`);
  if (block) mountCredits(block, d.id).then(() => mountKnow(block, d.id, d.experts || []));
  if (block) { bindForm(block, d); bindFree(block, d); loadBlock(block, d); }
}

