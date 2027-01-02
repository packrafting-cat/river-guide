// «Yo también estuve» (Remanso): sumarse a una salida casi sin escribir. Con sesión, un toque; sin ella, «¿Quién eres?» con las caras de los compis o,
// si no está, su nombre. Con eso ya va a revisión: el email, la cuenta, los avisos, la app y la entrevista del final son opcionales y vienen después.
// Servidor: functions/_lib/estuve.js. En las ramas de prueba (demo) no se guarda nada y la hoja lo dice.
import { enviar } from '/js/humano.js?v=1';
import { SCENE, DROPS } from '/js/gracias.js';
import { cid } from '/js/comunidad.js?v=7';
import { autoTell, tellMe } from '/js/community-notices.js?v=3';
import { pushSupport } from '/js/push.js?v=3';
import { canInstall, install } from '/js/instalar.js';
import { rank, questions, answersOf, KEY } from '/js/el-rio-estuve-modelo.js';
import { AND, T, ready } from '/js/idioma.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };
const post = (url, b, keepalive = false) => enviar(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b), keepalive }).then(async (r) => ({ ok: r.ok, status: r.status, ...(await r.json().catch(() => ({}))) })).catch(() => ({ ok: false, status: 0, error: 'Sin conexión. Vuelve a intentarlo.' }));
const passkey = () => import('/js/passkey.js?v=4');
const PRIVACY = '<a href="/privacidad/" target="_blank" rel="noopener">Privacidad</a>';
/** Subir fotos de la salida, con el componente de siempre (fotos.js): las de socios salen ya y las demás, cuando el equipo las revisa. */
async function upload(el, o, { demo, name = '', onDone = () => {} }) {
  const m = await import('/js/fotos.js?v=11'); if (!el.isConnected) return;
  m.montarSubida(el, { ctx: `descenso:${o.id}`, firma: name || null, alAcabar: onDone });
  if (!demo) return;
  el.classList.add('es-fake'); el.addEventListener('click', (e) => { if (e.target.closest('[data-go]')) { e.stopPropagation(); onDone([]); } }, true);
}
let styles;
const css = () => (styles ||= Promise.all(['/css/escena.css?v=1', '/css/el-rio-estuve.css?v=1', '/css/fotos.css?v=6'].map((href) => new Promise((done) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.onload = l.onerror = done; document.head.append(l); }))));

/** Petición de sumarse. Va aparte para que el toque la mande ya, mientras se carga lo demás. */
export const ask = (o, who, demo) => (demo ? Promise.resolve(demo === 'sesion' ? { ok: true, name: 'Ana', how: 'cuenta' } : who.person || who.name ? { ok: true, name: who.label, how: who.person ? 'lista' : 'nombre', mail: true } : { ok: false, code: 'quien' }) : post('/api/rio/estuve', { id: o.id, cid: cid(), ...(who.person ? { person: who.person } : who.name ? { name: who.name } : {}) }));

function sheet(demo) {
  document.querySelector('.es')?.close();
  const d = document.createElement('dialog'); d.className = 'es'; d.setAttribute('aria-labelledby', 'es-t');
  d.innerHTML = `<button type="button" class="es-x" data-x aria-label="Cerrar">×</button><div class="es-in"></div>${demo ? '<p class="es-demo">Vista previa: aquí no se guarda ni se envía nada.</p>' : ''}`;
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-x]')) d.close(); });
  document.body.append(d); d.showModal(); return d;
}
/** Cambia de pantalla y lleva el foco al título, para quien usa lector de pantalla o teclado. */
function show(d, html, cls = '') { const el = d.querySelector('.es-in'); el.className = `es-in ${cls}`; el.innerHTML = html; el.scrollTop = 0; const h = el.querySelector('h2'); if (h) { h.id = 'es-t'; h.tabIndex = -1; h.focus({ preventScroll: true }); } return el; }
const busy = (b, on) => { b.disabled = on; b.classList.toggle('is-busy', on); };

/**
 * x: { o, where: «Lor, 27 dic», people, posts, face, me, demo, first: respuesta del primer toque (o null), start: '' | 'fin' | 'entrevista' | 'fotos', name, onJoin(nombre) }
 */
export async function openJoin(x) {
  const { o, where, people, posts, face, me, demo } = x;
  await Promise.all([css(), ready]);
  const d = sheet(demo), river = o.rivers.length > 1 ? `${o.rivers.slice(0, -1).join(', ')} ${AND} ${o.rivers.at(-1)}` : o.rivers[0];
  let name = x.name || '', session = false, reload = false, leave = null;
  d.addEventListener('close', () => { leave?.(); d.remove(); if (reload) location.reload(); });

  // ------------------------------------------------------------- 1 · quién eres
  async function send(who, b, say) {
    busy(b, true); const r = await ask(o, who, demo === 'sesion' ? 'si' : demo); busy(b, false);
    if (!done(r)) { if (r.code === 'quien') pick(); else say(r.error || 'No se ha podido enviar. Prueba otra vez.'); }
  }
  function done(r) {
    if (!r.ok) return false;
    name = r.name; session = r.how === 'cuenta'; const all = read(KEY, {}); all[o.id] = name; if (!demo) keep(KEY, all); x.onJoin(name); thanks(r); return true;
  }
  function pick() {
    const list = rank(people, posts, o, me); let who = null;
    const el = show(d, `<h2>¡Perfecto! ¿Quién eres?</h2><p class="es-sub">${esc(where)}</p>
      <div class="es-find"><input type="search" placeholder="Busca tu nombre" aria-label="Busca tu nombre" autocomplete="off" enterkeyhint="search"></div>
      <div class="es-grid">${list.map((p) => `<button type="button" data-who="${esc(p.id)}" aria-pressed="false">${face(p, 'es-face')}<span translate="no">${esc(p.name)}</span></button>`).join('')}</div>
      <p class="es-none" hidden>No sale nadie con ese nombre.</p>
      <div class="es-foot"><p class="es-msg" role="alert"></p><button type="button" class="btn primary" data-me hidden></button><div class="es-two"><button type="button" class="btn" data-new>No estoy en la lista</button><button type="button" class="btn" data-login>Ya tengo cuenta</button></div></div>`, 'es-pick');
    const say = (t) => { el.querySelector('.es-msg').textContent = t; }, go = el.querySelector('[data-me]'), find = el.querySelector('input'), tiles = [...el.querySelectorAll('[data-who]')];
    const choose = (id) => { who = list.find((p) => p.id === id); tiles.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.who === id))); go.hidden = false; go.textContent = T('Soy {a}', { a: who.name }); say(''); };
    el.querySelector('.es-grid').onclick = (e) => { const b = e.target.closest('[data-who]'); if (b) choose(b.dataset.who); };
    if (list.some((p) => p.id === me)) choose(me);
    find.oninput = () => { const q = plain(find.value); let n = 0; list.forEach((p, i) => { const yes = [p.name, ...(p.alias || [])].some((v) => plain(v).includes(q)); tiles[i].hidden = !yes; n += yes; }); el.querySelector('.es-none').hidden = n > 0; };
    go.onclick = () => send({ person: who.id, label: who.name }, go, say);
    el.querySelector('[data-new]').onclick = () => type(find.value);
    el.querySelector('[data-login]').onclick = async (e) => {
      const b = e.target; if (demo) { say('En la vista previa no se puede entrar.'); return; }
      busy(b, true); try { await (await passkey()).login(); reload = true; } catch (err) { say(err.message); busy(b, false); return; } await send({}, b, say);
    };
  }
  function type(was = '') {
    const el = show(d, `<h2>¿Cómo te llamas?</h2><p class="es-sub">${T('Con tu nombre basta para sumarte a la salida de {a}.', { a: esc(river) })}</p>
      <form novalidate><label>Tu nombre<input name="name" maxlength="60" autocomplete="name" enterkeyhint="send" value="${esc(was)}"></label><p class="es-msg" role="alert"></p>
      <button class="btn primary">Sumarme</button><button type="button" class="es-link" data-back>Volver a la lista</button><p class="es-note">Lo ve quien lo revisa. En la guía se cuenta una persona más, sin tu nombre, hasta que tengas ficha. ${PRIVACY}</p></form>`);
    const f = el.querySelector('form'), say = (t) => { el.querySelector('.es-msg').textContent = t; }; f.elements.name.focus();
    f.onsubmit = (e) => { e.preventDefault(); const v = f.elements.name.value.trim(); if (v.length < 2) { say('Escribe tu nombre.'); f.elements.name.focus(); return; } send({ name: v, label: v }, f.querySelector('.primary'), say); };
    el.querySelector('[data-back]').onclick = pick;
  }

  // ------------------------------------------------------------- 2 · gracias, y lo opcional de uno en uno
  const top = `<div class="es-scene">${SCENE}${DROPS}</div>`, first = () => esc(name.trim().split(/\s+/)[0]);
  function thanks(r) {
    if (session || !r.mail) { end(true); return; }
    const el = show(d, `${top}<div class="es-body"><h2>${T('¡Gracias, {a}!', { a: first() })}</h2><p>${T('Ya está enviado. Lo revisamos y te sumamos a la salida de {a}.', { a: `<b>${esc(river)}</b>` })}</p>
      <form class="es-box" novalidate><label><b>¿Te guardamos tus salidas?</b><span>Deja tu email y crea tu cuenta</span><input name="email" type="email" maxlength="120" autocomplete="email" inputmode="email" enterkeyhint="next" placeholder="tu@email.com"></label><p class="es-msg" role="alert"></p>
      <button class="btn primary">Seguir</button><button type="button" class="es-link" data-no>Ahora no</button><p class="es-note">Solo para tu cuenta, y se guarda cifrado. Si no la acabas, te lo recordamos una vez y después lo borramos. ${PRIVACY}</p></form></div>`, 'es-top');
    const f = el.querySelector('form'), say = (t) => { el.querySelector('.es-msg').textContent = t; }, b = f.querySelector('.primary');
    el.querySelector('[data-no]').onclick = () => end();
    f.onsubmit = async (e) => {
      e.preventDefault(); const email = f.elements.email.value.trim(); if (!email || !f.elements.email.checkValidity()) { say('Revisa el email: parece que no está bien escrito.'); f.elements.email.focus(); return; }
      busy(b, true); const s = demo ? { ok: true } : await post('/api/rio/estuve/email', { cid: cid(), email, lang: document.documentElement.lang }); busy(b, false);
      if (s.ok) account(email); else say(s.error || 'No se ha podido guardar. Prueba otra vez.');
    };
  }
  async function account(email) {
    const k = await passkey().catch(() => null); if (!k?.supported()) { end(); return; }
    const el = show(d, `<h2>Solo falta crear tu cuenta</h2><p class="es-sub">No hay contraseña: entrarás con tu huella, tu cara o el PIN del móvil.</p><p class="es-msg" role="alert"></p>
      <div class="es-acts"><button type="button" class="btn primary" data-go>Crear mi cuenta</button><button type="button" class="es-link" data-later>Más tarde</button></div><p class="es-note">Si lo dejas para luego, mañana te mandamos un email para acabarla.</p>`);
    const b = el.querySelector('[data-go]'); el.querySelector('[data-later]').onclick = () => end();
    b.onclick = async () => {
      if (demo) { end(); return; }
      busy(b, true); try { await k.signup(undefined, k.deviceName(), name); } catch (e) { el.querySelector('.es-msg').textContent = e.message; busy(b, false); return; }
      reload = session = true; // la cuenta ya existe: si falla algo de lo demás, se arregla desde «Mi guía»
      await k.call('link', 'POST', { cid: cid() }).catch(() => {}); const m = await k.call('email', 'PUT', { email, lang: document.documentElement.lang }).then(() => 'Te hemos enviado un email: abre el enlace para confirmarlo.', (e) => e.message);
      await post('/api/rio/estuve/acabar', { cid: cid() }); end(false, `${T('¡Cuenta creada!')} ${T(m)}`);
    };
  }
  /** La última pantalla: avisos, app y la entrevista. scene: con la animación, si no se ha visto ya. */
  function end(scene = false, note = '') {
    const push = pushSupport(), way = canInstall(), el = show(d, `${scene ? top : ''}<div class="${scene ? 'es-body' : ''}"><h2>${scene ? T('¡Gracias, {a}!', { a: first() }) : '¡Listo!'}</h2><p>${note ? esc(note) : scene ? `${T('Ya está enviado. Lo revisamos y te sumamos a la salida de {a}.', { a: `<b>${esc(river)}</b>` })}${session ? ` ${T('Te avisaremos en la campana.')}` : ''}` : 'Lo revisamos y te sumamos a la salida.'}</p>
      <div class="es-rows">${push === 'ok' ? '<button type="button" class="es-row" data-push><i aria-hidden="true">🔔</i><span><b>Avísame cuando esté</b><small>Una notificación en este dispositivo</small></span></button>' : ''}<button type="button" class="es-row" data-pics><i aria-hidden="true">📷</i><span><b>Subir mis fotos</b><small>Las de ese día, en la salida</small></span></button>${way ? `<button type="button" class="es-row" data-app><i aria-hidden="true">📲</i><span><b>Instalar la app</b><small>${push === 'ios' ? 'En iPhone hace falta para recibir avisos' : 'La guía, con su icono en tu móvil'}</small></span></button>` : ''}</div><p class="es-msg" role="status"></p>
      <div class="es-acts"><button type="button" class="btn primary" data-talk>¿Cómo fue? Cuéntalo en un minuto</button><button type="button" class="es-link" data-x>Cerrar</button></div></div>`, scene ? 'es-top' : '');
    const say = (t) => { el.querySelector('.es-msg').textContent = t; }, bell = el.querySelector('[data-push]');
    if (bell && !demo) autoTell(cid(), true).then((on) => { if (on) bell.remove(); }).catch(() => {});
    if (bell) bell.onclick = async () => {
      if (demo) { ok(bell, 'Te avisaremos'); return; }
      busy(bell, true); try { await tellMe(cid()); ok(bell, 'Te avisaremos'); say(''); } catch (e) { busy(bell, false); say(e.message === 'denied' ? 'El navegador ha bloqueado los avisos. Puedes permitirlos en sus ajustes.' : e.message === 'dismissed' ? 'No has dado permiso para los avisos.' : 'No se ha podido activar. Prueba otra vez.'); }
    };
    const app = el.querySelector('[data-app]'); if (app) app.onclick = install;
    el.querySelector('[data-talk]').onclick = talk; el.querySelector('[data-pics]').onclick = pics;
  }
  const ok = (b, t) => { b.disabled = true; b.classList.remove('is-busy'); b.classList.add('is-ok'); b.querySelector('i').textContent = '✓'; b.querySelector('b').textContent = t; };

  function pics() {
    const el = show(d, `<h2>Sube tus fotos</h2><p class="es-sub">${esc(where)}</p><div class="es-up"></div><p class="es-msg es-good" role="status"></p><div class="es-acts"><button type="button" class="es-link" ${x.start === 'fotos' ? 'data-x>Cerrar' : 'data-back>Volver'}</button></div>`), back = el.querySelector('[data-back]'); if (back) back.onclick = () => end();
    upload(el.querySelector('.es-up'), o, { demo, name: signed(), onDone: () => { el.querySelector('.es-good').textContent = '📷 ¡Gracias por las fotos!'; } }).catch(() => { el.querySelector('.es-msg').textContent = 'No se ha podido cargar. Prueba otra vez.'; });
  }
  /** Con sesión, la firma la pone su cuenta. */
  const signed = () => (session || !read(KEY, {})[o.id] ? '' : name);

  // ------------------------------------------------------------- 3 · la entrevista: mejora ese descenso, no crea otro
  function talk() {
    const mine = read('rg-ratings', {}), got = {}, qs = questions(o); let i = 0, sent = false;
    const sid = () => got.tramo?.v || o.sections[0].id;
    /** Se manda una vez, al acabar o al cerrar a medias: lo contestado no se pierde. */
    const flush = async (closing = false) => {
      if (sent) return true; const a = answersOf(got, o, { before: mine[sid()] }); if (!a.rate && !a.tell && !a.fix) return true; sent = true; if (demo) return true;
      const base = { cid: cid() }, jobs = [];
      if (a.rate) jobs.push(post('/api/community/rate', { ...base, sid: sid(), day: o.d, ...a.rate, name: a.rate.text ? mine[sid()]?.name || name : '' }, closing).then((r) => { if (r.ok) { const all = read('rg-ratings', {}); all[sid()] = { stars: a.rate.stars, text: a.rate.text, name: a.rate.text ? name : '' }; keep('rg-ratings', all); } return r; }));
      const fix = (text) => post('/api/community/correction', { ...base, sid: sid(), text }, closing);
      // Quien ya salía en la salida, o ya está aprobado, no tiene un descenso por revisar que completar: lo que cuente llega como corrección.
      if (a.tell) jobs.push((x.start === 'entrevista' ? Promise.resolve({ code: 'cerrado' }) : post('/api/rio/estuve/contar', { ...base, id: o.id, sid: sid(), ...a.tell }, closing)).then((r) => (r.code === 'cerrado' ? fix(a.told) : r)));
      if (a.fix) jobs.push(fix(a.fix));
      const bad = (await Promise.all(jobs)).find((r) => !r.ok); if (bad) sent = false; return bad ? bad.error || 'No se ha podido enviar. Prueba otra vez.' : true;
    };
    leave = () => { flush(true); };
    async function next() { i++; if (i < qs.length) { step(); return; }
      const el = show(d, '<h2>Enviando…</h2>'), r = await flush(); if (!d.open) return;
      if (r === true) { leave = null; show(d, `<h2>${name ? T('¡Buenísimo, {a}!', { a: first() }) : '¡Buenísimo!'}</h2><p class="es-sub">${sent ? 'Lo revisamos y lo añadimos al descenso. A quien baje después le vendrá muy bien.' : 'Otra vez será. ¡Nos vemos en el río!'}</p><div class="es-acts"><button type="button" class="btn primary" data-x>${x.volver || 'Volver al Remanso'}</button></div>`); return; }
      show(d, `<h2>No se ha podido enviar</h2><p class="es-sub">${esc(r)}</p><div class="es-acts"><button type="button" class="btn primary" data-again>Reintentar</button></div>`).querySelector('[data-again]').onclick = () => { i = qs.length - 1; next(); }; el.blur?.(); }
    function step() {
      const s = qs[i], old = got[s.id] || {}, stars = { ...(s.stars ? { stars: mine[sid()]?.stars || 0 } : {}), ...old.stars };
      if (s.photos) { photoStep(s); return; }
      const el = show(d, `<div class="es-bar"><button type="button" class="es-link" data-prev ${i ? '' : 'hidden'} aria-label="Pregunta anterior">‹</button><span>${T('{n} de {m}', { n: i + 1, m: qs.length })}</span><button type="button" class="es-link" data-skip>Saltar</button></div><progress max="${qs.length}" value="${i + 1}" aria-hidden="true"></progress>
        <h2>${esc(s.q)}</h2><p class="es-sub">${esc(where)}</p>
        ${s.stars ? `<div class="es-stars">${s.stars.map(([k, t]) => `<div><span id="es-${k}">${t}</span><div role="group" aria-labelledby="es-${k}" data-k="${k}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}" aria-label="${T('{n} de {m}', { n, m: 5 })}">★</button>`).join('')}</div></div>`).join('')}</div>` : `<div class="es-opts">${s.options.map(([v, t], n) => `<button type="button" data-v="${n}" aria-pressed="${old.v === v && !old.own}">${esc(t)}</button>`).join('')}${s.open ? `<button type="button" data-own aria-pressed="${!!old.own}">✏️ Otra respuesta</button>` : ''}</div>`}
        ${s.open ? `<label class="es-open" ${s.stars || old.text ? '' : 'hidden'}><span>${esc(s.open)}</span><textarea rows="3" maxlength="${s.max || 500}">${esc(old.text ?? (s.stars ? mine[sid()]?.text || '' : ''))}</textarea></label>` : ''}
        <div class="es-acts"><button type="button" class="btn primary" data-next ${s.stars || old.text ? '' : 'hidden'}>Seguir</button></div>`, 'es-talk');
      const area = el.querySelector('textarea'), box = el.querySelector('.es-open'), go = el.querySelector('[data-next]'); let pickd = old.v, own = !!old.own;
      const paint = () => el.querySelectorAll('[data-k]').forEach((g) => g.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', Number(b.dataset.n) <= (stars[g.dataset.k] || 0)); b.setAttribute('aria-pressed', String(Number(b.dataset.n) === stars[g.dataset.k])); })); paint();
      const save = () => { got[s.id] = { v: pickd, own, text: area?.value.trim() || '', ...(s.stars ? { stars } : {}) }; };
      const open = (label) => { box.hidden = go.hidden = false; box.firstElementChild.textContent = label; area.focus(); box.scrollIntoView({ block: 'nearest' }); };
      const mark = (b) => el.querySelectorAll('.es-opts button').forEach((y) => y.setAttribute('aria-pressed', String(y === b)));
      el.onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if ('prev' in b.dataset) { save(); i--; step(); } else if ('skip' in b.dataset) { delete got[s.id]; next(); } else if ('next' in b.dataset) { save(); next(); } else if ('own' in b.dataset) { own = true; pickd = undefined; mark(b); open(s.open); } else if (b.dataset.n) { const k = b.parentElement.dataset.k, n = Number(b.dataset.n); stars[k] = stars[k] === n ? 0 : n; paint(); save(); } else if (b.dataset.v) { const [v, , more] = s.options[b.dataset.v]; own = false; pickd = v; mark(b); if (more) { open(more); save(); } else { area && (area.value = ''); save(); setTimeout(next, 180); } }
      };
      if (area) area.oninput = save;
    }
    function photoStep(s) {
      const el = show(d, `<div class="es-bar"><button type="button" class="es-link" data-prev aria-label="Pregunta anterior">‹</button><span>${T('{n} de {m}', { n: i + 1, m: qs.length })}</span><span></span></div><progress max="${qs.length}" value="${i + 1}" aria-hidden="true"></progress>
        <h2>${esc(s.q)}</h2><p class="es-sub">Saldrán en la salida, con las de los demás.</p><div class="es-up"></div><p class="es-msg es-good" role="status"></p><div class="es-acts"><button type="button" class="btn primary" data-next>Acabar</button></div>`, 'es-talk');
      el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if ('prev' in b.dataset) { i--; step(); } else if ('next' in b.dataset) next(); };
      upload(el.querySelector('.es-up'), o, { demo, name: signed(), onDone: () => { el.querySelector('.es-good').textContent = '📷 ¡Gracias por las fotos!'; } }).catch(() => {});
    }
    step();
  }

  if (x.start === 'entrevista') talk(); else if (x.start === 'fotos') pics(); else if (x.start === 'fin') end(); else if (!done(x.first)) { if (x.first.code === 'quien') pick(); else show(d, `<h2>${x.first.code === 'ya' ? '¡Ya sales en esta!' : 'No se ha podido enviar'}</h2><p class="es-sub">${esc(x.first.error || 'Prueba otra vez dentro de un rato.')}</p><div class="es-acts"><button type="button" class="btn primary" data-x>Cerrar</button></div>`); }
}

/** Enlaces del email de recordatorio: #alta=<clave> acaba la cuenta y #baja=<clave> borra la dirección. */
export async function fromMail(what, token) {
  await Promise.all([css(), ready]); const d = sheet(false); let reload = false; d.addEventListener('close', () => { d.remove(); if (reload) location.reload(); });
  const fin = (h, p) => show(d, `<h2>${esc(h)}</h2><p class="es-sub">${esc(p)}</p><div class="es-acts"><button type="button" class="btn primary" data-x>Seguir en el Remanso</button></div>`);
  if (what === 'baja') {
    show(d, '<h2>¿Borramos tu email?</h2><p class="es-sub">No te volveremos a escribir. La salida que nos contaste se queda.</p><p class="es-msg" role="alert"></p><div class="es-acts"><button type="button" class="btn primary" data-del>Borrar mi email</button><button type="button" class="es-link" data-x>No</button></div>').querySelector('[data-del]').onclick = async (e) => {
      busy(e.target, true); const r = await post('/api/rio/estuve/borrar', { token }); if (r.ok) fin('Email borrado', 'Ya no lo tenemos.'); else { busy(e.target, false); d.querySelector('.es-msg').textContent = r.error || 'No se ha podido borrar. Prueba otra vez.'; } };
    return;
  }
  show(d, '<h2>Un momento…</h2>'); const [r, k] = await Promise.all([post('/api/rio/estuve/enlace', { token }), passkey().catch(() => null)]);
  if (!r.ok) { fin('No se puede usar este enlace', r.error || 'Prueba otra vez dentro de un rato.'); return; }
  if (!k?.supported()) { fin('Este navegador no puede crear cuentas', 'Abre el enlace del email en Chrome o en Safari.'); return; }
  const el = show(d, `<h2>${T('Hola, {a}', { a: esc(r.name) })}</h2><p class="es-sub">Acaba tu cuenta y guardamos en ella tu salida. No hay contraseña: entrarás con tu huella, tu cara o el PIN del móvil.</p><p class="es-msg" role="alert"></p><div class="es-acts"><button type="button" class="btn primary" data-go>Crear mi cuenta</button><button type="button" class="es-link" data-in>Ya tengo cuenta</button></div>`);
  const run = (enter) => async (e) => {
    busy(e.target, true); try { await enter(); } catch (x) { el.querySelector('.es-msg').textContent = x.message; busy(e.target, false); return; }
    reload = true; const s = await post('/api/rio/estuve/acabar', { token }); fin(s.ok ? '¡Ya está!' : 'Has entrado en tu cuenta', s.ok ? 'Tu cuenta está lista, con tu salida dentro.' : s.error || 'No se ha podido unir la salida.');
  };
  el.querySelector('[data-go]').onclick = run(() => k.signup(undefined, k.deviceName(), r.name)); el.querySelector('[data-in]').onclick = run(() => k.login());
}
