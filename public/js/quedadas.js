// /quedadas/: «Hoy vamos a remar el río…». Convocar (exprés: tramo y día), apuntarse, coches y material, quién fue y «Tengo ganas de remar».
// Reglas y textos: quedadas-modelo.js · servidor: functions/api/quedadas/ · nombres y textos de la gente: translate="no".
import { ANYWHERE, GOTAS, GRADES, LIMITS, RULES, STATUS, calendarUrl, carsOf, daysTo, firstDay, leadOf, longDay, plusDays, shortDay, todayIn, whenOf } from './quedadas-modelo.js?v=3';
import { demoCall, demoOn, role, setRole } from './quedadas-demo.js?v=4';
import { reportButton, reportDialog } from './denuncia.js?v=1';
import { openShare } from './quedadas-compartir.js?v=6';
import { call } from './passkey.js?v=4';
import { loadIndex, riverKey, sectionHref } from './tramo-existente.js?v=5';
import { ensureLevels, flowInfo, flowOf } from './flow-levels.js';

const $ = (s, r = document) => r.querySelector(s), root = $('#quedadas');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const own = (v, tag = 'span') => `<${tag} translate="no">${esc(v)}</${tag}>`; // no se traduce
const lang = window.RG_LANG === 'en' ? 'en-GB' : window.RG_LANG || 'es'; // las fechas salen ya en el idioma de la página
const demo = demoOn(), today = todayIn(), q = new URLSearchParams(location.search);
let data = null, index = [], picked = null, open = Number(q.get('q')) || 0, answering = 0, editing = 0, adding = 0, wantOpen = false, newOpen = false; // newOpen: el formulario, abierto en el móvil

async function api(path = '', method = 'GET', body) {
  if (demo) return demoCall(path, method, body, index);
  const r = await fetch(`/api/quedadas${path && `/${path}`}`, { method, cache: 'no-store', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (!r?.ok) throw new Error(j?.error || 'No hay conexión. Inténtalo otra vez.');
  return j;
}
const urlOf = (m) => `${location.origin}/quedadas/?q=${m.id}${demo ? '&demo=1' : ''}`;
const all = () => [...data.list, ...data.recent, ...(data.pending || [])];
const byId = (id) => all().find((m) => m.id === Number(id));
const secOf = (sid) => index.find((s) => s.id === sid);
const say = (text, bad = false) => { const el = $('#qd-say'); el.textContent = text; el.className = `qd-say${bad ? ' bad' : ''}`; el.hidden = !text; clearTimeout(say.t); if (text) say.t = setTimeout(() => { el.hidden = true; }, 6000); };

// ------------------------------------------------------------------ convocar
const seg = (name, list, value) => `<span class="qd-seg">${list.map(([v, t]) => `<label><input type="radio" name="${name}" value="${esc(v)}"${String(v) === String(value) ? ' checked' : ''}><span>${t}</span></label>`).join('')}</span>`;
const chosen = (s) => `<div class="qd-sel"><span>${own(s.r, 'b')}<small translate="no">${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}</small></span><button type="button" class="btn-link" data-act="unpick">Cambiar</button></div>`;
const pick = () => (picked ? chosen(picked) : '<label class="qd-find"><span class="sr">Río o tramo</span><input type="search" id="qd-q" autocomplete="off" spellcheck="false" placeholder="¿Qué río? Ésera, Sort, Noguera…"></label><div id="qd-res" aria-live="polite"></div>');
/** m: la quedada que se cambia; sin m, una nueva. */
function form(m = null) {
  const d = m?.day || firstDay(), tomorrow = plusDays(today, 1), other = d !== today && d !== tomorrow;
  return `<form class="qd-form${m ? ' is-edit' : ''}" data-form="${m ? 'edit' : 'new'}" novalidate>
    ${m ? '' : `<h2 id="qd-h">${d === today ? 'Hoy vamos a remar…' : 'Mañana vamos a remar…'}</h2><div id="qd-pick">${pick()}</div>`}
    <div class="qd-when">${seg('day', [[today, 'Hoy'], [tomorrow, 'Mañana'], ['other', 'Otro día']], other ? 'other' : d)}<input type="date" name="date" aria-label="Día" min="${today}" max="${plusDays(today, RULES.ahead)}" value="${d}"${other ? '' : ' hidden'}></div>
    <details class="qd-more"${m ? ' open' : ''}><summary>Hora, punto de encuentro y más <small>opcional</small></summary><div>
      <label class="qd-half"><span>Hora</span><input type="time" name="time" value="${esc(m?.time)}"></label>
      <label><span>Punto de encuentro</span><input name="place" maxlength="${LIMITS.place}" autocomplete="off" placeholder="Solo lo ve quien se apunta" value="${esc(m?.place)}"></label>
      <label><span>Enlace del mapa</span><input name="map" type="url" inputmode="url" maxlength="${LIMITS.map}" placeholder="https://maps.app.goo.gl/…" value="${esc(m?.map)}"></label>
      ${data.me.direct ? `<fieldset><legend>¿Quién puede apuntarse?</legend>${seg('who', [['todos', 'Cualquiera con cuenta'], ['socios', 'Solo socios']], m?.who || 'todos')}</fieldset>` : ''}
      <label class="qd-half"><span>Nivel mínimo</span><select name="level">${GRADES.map((g, i) => `<option value="${i}"${(m?.level || 0) === i ? ' selected' : ''}>${i ? `Grado ${g}` : 'Sin mínimo'}</option>`).join('')}</select></label>
      <label><span>Material obligatorio</span><input name="gear" maxlength="${LIMITS.gear}" placeholder="Casco, chaleco, traje seco…" value="${esc(m?.gear)}"></label>
      <a class="qd-gear" href="/material/#equipo" target="_blank" rel="noopener">¿Qué llevar? Nuestra lista de material</a>
      <label class="qd-check"><input type="checkbox" name="cars"${m?.cars ? ' checked' : ''}><span>🚗 Organizar coches y plazas</span></label>
      <label class="qd-check"><input type="checkbox" name="lending"${m?.lending ? ' checked' : ''}><span>🎒 Prestarnos material</span></label>
      <label><span>Notas</span><textarea name="note" rows="2" maxlength="${LIMITS.note}">${esc(m?.note)}</textarea></label></div></details>
    <p class="qd-err" role="alert" hidden></p>
    <div class="qd-acts"><button class="btn primary">${m ? 'Guardar los cambios' : data.me.direct ? '🛶 Convocar y compartir' : '🛶 Proponer la quedada'}</button>${m ? '<button type="button" class="btn" data-act="noedit">Dejarlo como está</button>' : ''}</div>
    ${m ? '' : `<p class="qd-small">${data.me.direct ? 'Avisa a todos los que tienen cuenta en la guía.' : 'La revisamos antes de publicarla y te avisamos.'}</p><p class="qd-small">Es una salida entre compañeros, no una actividad guiada: cada persona es responsable de sí misma.</p><p class="qd-small qd-rules"><a href="/aviso-legal/#normas" target="_blank" rel="noopener">Al enviarlo aceptas las normas para participar</a></p>`}</form>`;
}
const readForm = (f) => {
  const v = Object.fromEntries(new FormData(f));
  return { ...v, day: v.day === 'other' ? v.date : v.day, level: Number(v.level), cars: !!v.cars, lending: !!v.lending };
};
function search() {
  const k = riverKey($('#qd-q').value), box = $('#qd-res');
  if (k.length < 2) { box.innerHTML = ''; return; }
  const words = k.split(' '), at = (s) => { const r = riverKey(s.r); return r === k ? 0 : r.startsWith(k) ? 1 : 2; };
  const list = index.filter((s) => { const x = ` ${riverKey([s.r, s.s, s.pi, s.to].join(' '))}`; return words.every((w) => x.includes(` ${w}`)); }).map((s, i) => [at(s), i, s]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 7);
  box.innerHTML = list.length ? list.map(([, , s]) => `<button type="button" data-act="pick" data-sid="${esc(s.id)}">${own(s.r, 'b')}<small translate="no">${esc([s.s, s.g, s.rg || s.c].filter(Boolean).join(' · '))}</small></button>`).join('') : '<p class="qd-small">No encontramos ese río en la guía.</p>';
}

/** Añadir gente: busca entre las cuentas, por alias o por el nombre de su ficha. */
let asked = 0;
function searchPeople(el) {
  const text = el.value.trim(), id = el.closest('[data-id]').dataset.id, n = ++asked, box = el.closest('.qd-add').querySelector('.qd-hits');
  clearTimeout(searchPeople.t);
  if (text.length < 2) { box.innerHTML = ''; return; }
  searchPeople.t = setTimeout(async () => {
    const put = (html) => { if (n === asked && box.isConnected) box.innerHTML = html; };
    try {
      const { list } = await api(`${id}/gente?q=${encodeURIComponent(text)}`);
      put(list.length ? list.map((p) => `<button type="button" data-act="addone" data-k="${p.k}" data-name="${esc(p.name)}"><span>${own(p.name, 'b')}${p.ficha ? `<small translate="no">${esc(p.ficha)}</small>` : ''}</span><span class="qd-plus">Añadir</span></button>`).join('') : '<p class="qd-small">No encontramos a nadie más con ese nombre. Necesita una cuenta en la guía: pásale el enlace con «Compartir».</p>');
    } catch (e) { put(`<p class="qd-small">${esc(e.message)}</p>`); }
  }, 250);
}
const addBox = (m) => (!live(m) || !(m.mine || m.mod) ? '' : adding !== m.id ? '<p class="qd-addline"><button type="button" class="btn-link" data-act="add">+ Añadir a alguien</button></p>'
  : `<div class="qd-add qd-form"><label><span>Añadir a alguien</span><input type="search" class="qd-who" autocomplete="off" spellcheck="false" maxlength="60" placeholder="Nombre o alias"></label><div class="qd-hits" aria-live="polite"></div>
    <div class="qd-acts"><span class="qd-small">Le avisamos en la guía y por email.</span><button type="button" class="btn qd-quiet" data-act="noadd">Cerrar</button></div></div>`);

// ------------------------------------------------------------------ quedadas
/** Caudal de ahora: solo dice algo de una salida de hoy, mañana o pasado. */
function flow(m) {
  const s = secOf(m.sid), l = s && daysTo(m.day, today) <= 2 && flowOf(s)?.l;
  if (!['vlow', 'low', 'good', 'high', 'vhigh'].includes(l)) return '';
  const i = flowInfo(l); return `<span class="qd-tag"><i style="background:${i.color}"></i><span>Caudal ahora:</span> <span>${esc(i.label)}</span></span>`;
}
const count = (m) => {
  const yes = m.people.filter((p) => p.answer === 'yes').length, maybe = m.people.length - yes;
  return [`<span class="qd-n"><b>${yes}</b> <span>${yes === 1 ? 'va' : 'van'}</span></span>`, maybe && `<span class="qd-n"><b>${maybe}</b> <span>quizás</span></span>`];
};
/** Lo que no dice ya la casilla del día: «Mañana · 10:00 · 3 van · 1 quizás». */
const facts = (m) => [daysTo(m.day, today) < 7 && `<b>${whenOf(m.day, today)}</b>`, data.me && (m.time ? `<b translate="no">${esc(m.time)}</b>` : '<span>hora por decidir</span>'), ...(data.me && !m.out ? count(m) : [])].filter(Boolean).join(' · ');
const part = (day, o) => esc(new Date(`${day}T12:00:00Z`).toLocaleDateString(lang, { timeZone: 'UTC', ...o }));
const person = (p, m) => `<li>${own(p.name)}${p.lead ? ' <small>convoca</small>' : p.answer === 'maybe' ? ' <small>quizás</small>' : ''}
  ${m.cars && p.car ? `<small>🚗 <b>${p.seats}</b> <span>${p.seats === 1 ? 'plaza libre' : 'plazas libres'}</span></small>` : ''}${m.cars && p.ride ? '<small>🙋 <span>busca sitio en un coche</span></small>' : ''}
  ${p.lend ? `<small>🎒 <span>presta:</span> ${own(p.lend)}</small>` : ''}${p.need ? `<small>🔎 <span>necesita:</span> ${own(p.need)}</small>` : ''}
  ${m.mine && !p.lead && live(m) ? `<button type="button" class="btn-link" data-act="out" data-k="${p.k}">No puede venir</button>` : ''}</li>`;
const live = (m) => m.day >= today && ['open', 'sure'].includes(m.status);

function answerForm(m) {
  const me = m.me || {};
  return `<form class="qd-form qd-answer" data-form="answer" novalidate>
    ${m.mine ? '' : seg('answer', [['yes', 'Voy'], ['maybe', 'Quizás']], me.answer || 'yes')}
    ${m.cars ? `<label class="qd-check"><input type="checkbox" name="car"${me.car ? ' checked' : ''}><span>🚗 Llevo coche</span></label><label class="qd-half" data-if="car"><span>Plazas libres</span><input type="number" name="seats" inputmode="numeric" min="0" max="${RULES.seats}" value="${me.seats || 0}"></label>
      <label class="qd-check" data-if="!car"><input type="checkbox" name="ride"${me.ride ? ' checked' : ''}><span>🙋 Busco sitio en un coche</span></label>` : ''}
    ${m.lending ? `<label><span>Puedo prestar</span><input name="lend" maxlength="${LIMITS.lend}" autocomplete="off" value="${esc(me.lend)}"></label><label><span>Necesito</span><input name="need" maxlength="${LIMITS.need}" autocomplete="off" value="${esc(me.need)}"></label>` : ''}
    ${!m.mine && (m.level || m.gear) ? `<label class="qd-check"><input type="checkbox" name="ready"${me.answer === 'yes' ? ' checked' : ''}><span>Cumplo lo que pide esta quedada</span></label>` : ''}
    <p class="qd-err" role="alert" hidden></p>
    <div class="qd-acts"><button class="btn primary">Guardar</button><button type="button" class="btn" data-act="noanswer">Cancelar</button></div></form>`;
}
/** Botones de quien mira: apuntarse, cambiar lo suyo o entrar en la cuenta. */
function actions(m) {
  const share = '<button type="button" class="btn qd-quiet" data-act="share">Compartir</button>';
  if (!live(m)) return '';
  if (!data.me) return `<div class="qd-acts"><button type="button" class="btn" data-act="login">Entrar para apuntarme</button>${share}</div>`;
  if (m.out) return '<p class="qd-small">Quien convoca ha dicho que esta vez no puedes ir.</p>';
  if (answering === m.id) return answerForm(m);
  if (m.mine) return `<div class="qd-acts"><button type="button" class="btn primary" data-act="share">Compartir</button>${m.cars || m.lending ? '<button type="button" class="btn" data-act="answer">Mi coche y material</button>' : ''}</div>`;
  if (m.who === 'socios' && !data.me.member && !m.me) return `<div class="qd-acts"><span class="qd-small">Esta quedada es solo para socios.</span>${share}</div>`;
  if (m.me) return `<div class="qd-acts"><span class="qd-going">${m.me.answer === 'yes' ? '✓ Vas' : 'Quizás vas'}</span><button type="button" class="btn" data-act="answer">Cambiar</button><button type="button" class="btn qd-quiet" data-act="leave">No voy</button>${share}</div>`;
  return `<div class="qd-acts"><button type="button" class="btn primary" data-act="go">Me apunto</button><button type="button" class="btn" data-act="maybe">Quizás</button>${share}</div>`;
}
function details(m) {
  const s = secOf(m.sid), cars = m.cars ? carsOf(m.people) : null;
  return `<dl>
      <div><dt>Punto de encuentro</dt><dd>${m.place ? own(m.place) : `<span>${m.hidden ? 'Lo verás al apuntarte' : 'Por decidir'}</span>`}${m.map ? ` · <a href="${esc(m.map)}" target="_blank" rel="noopener">Ver en el mapa</a>` : ''}</dd></div>
      ${m.gear ? `<div><dt>Material obligatorio</dt><dd>${own(m.gear)} · <a href="/material/#equipo" target="_blank" rel="noopener">Ver material</a></dd></div>` : ''}
      ${m.note ? `<div><dt>Notas</dt><dd class="qd-note">${own(m.note)}</dd></div>` : ''}
      ${cars ? `<div><dt>Coches</dt><dd><b>${cars.cars}</b> <span>${cars.cars === 1 ? 'coche' : 'coches'}</span> · <b>${cars.seats}</b> <span>${cars.seats === 1 ? 'plaza libre' : 'plazas libres'}</span>${cars.riders ? ` · <b>${cars.riders}</b> <span>${cars.riders === 1 ? 'persona busca sitio' : 'personas buscan sitio'}</span>` : ''}</dd></div>` : ''}</dl>
    ${m.people.length ? `<ul class="qd-people">${m.people.map((p) => person(p, m)).join('')}</ul>` : ''}${addBox(m)}
    <p class="qd-links">${s ? `<a href="${esc(sectionHref(s))}">Ficha del tramo</a>` : ''}<a href="${esc(calendarUrl(m, urlOf(m)))}" target="_blank" rel="noopener">Añadir a mi calendario</a>${m.people.some((p) => !p.me) || !m.mine ? '<button type="button" class="btn-link qd-soft" data-act="report">Denunciar o bloquear</button>' : ''}</p>
    ${live(m) && (m.mine || m.mod) ? `<div class="qd-acts qd-lead">${m.mine ? `<button type="button" class="btn" data-act="${m.status === 'sure' ? 'unsure' : 'sure'}">${m.status === 'sure' ? 'Vuelve a buscar gente' : '✅ Sale seguro'}</button><button type="button" class="btn" data-act="edit">Cambiar datos</button>` : ''}<button type="button" class="btn qd-quiet" data-act="cancel">Cancelar la quedada</button></div>` : ''}`;
}
/** En revisión: el equipo la publica o la descarta; quien la propuso puede cambiarla o retirarla. */
const review = (m) => `${m.mod ? `<div class="qd-acts"><button type="button" class="btn primary" data-act="approve">Publicar</button><button type="button" class="btn" data-act="reject">Descartar</button></div>` : '<div class="qd-acts"><button type="button" class="btn" data-act="edit">Cambiar datos</button><button type="button" class="btn qd-quiet" data-act="withdraw">Retirar</button></div>'}<div class="qd-det">${details(m)}</div>`;
function card(m) {
  const [label, kind] = STATUS[m.status];
  return `<article class="qd-card is-${kind}${m.id === open ? ' is-open' : ''}" data-id="${m.id}" id="q-${m.id}">
    <div class="qd-top"><time datetime="${m.day}" translate="no"><small>${part(m.day, { weekday: 'short' })}</small><b>${part(m.day, { day: 'numeric' }).match(/\d+/)[0]}</b><small>${part(m.day, { month: 'short' })}</small></time>
      <div><h3>${own(m.river)}</h3><p>${own(m.section)}</p><p class="qd-meta">${facts(m)}</p></div></div>
    <p class="qd-tags"><span class="qd-tag qd-st">${label}</span>${m.grade ? `<span class="qd-tag"><span>Grado</span> ${esc(m.grade)}</span>` : ''}${m.level ? `<span class="qd-tag"><span>Nivel mínimo:</span> ${GRADES[m.level]}</span>` : ''}${m.who === 'socios' && data.me?.member ? '<span class="qd-tag">Solo socios</span>' : ''}${flow(m)}</p>
    ${editing === m.id ? form(m) : m.status === 'pending' ? review(m) : `${actions(m)}${data.me && !m.out ? `<details class="qd-det"${m.id === open ? ' open' : ''}><summary>Punto de encuentro y quién va</summary>${details(m)}</details>` : ''}`}</article>`;
}
/** Después de remar: quien convoca dice quién fue; a los demás, apuntar el descenso. */
function after(m) {
  const log = `/proponer/?descenso=${encodeURIComponent(m.sid)}&dia=${m.day}`, head = `<h3>${own(m.river)} · ${own(m.section)}</h3><p class="qd-meta"><span translate="no">${esc(longDay(m.day, lang))}</span></p>`;
  if (m.mine && !m.confirmed) return `<article class="qd-card qd-after" data-id="${m.id}" id="q-${m.id}">${head}<form class="qd-form" data-form="came"><fieldset><legend>¿Quién fue al río?</legend><div class="qd-came">${m.people.map((p) => `<label class="qd-check"><input type="checkbox" name="k" value="${p.k}"${p.answer === 'yes' ? ' checked' : ''}><span translate="no">${esc(p.name)}</span></label>`).join('')}</div></fieldset>
    <p class="qd-err" role="alert" hidden></p><div class="qd-acts"><button class="btn primary">Confirmar quién fue</button></div><p class="qd-small"><b>+${GOTAS.lead}</b> <span>gotas por convocar y</span> <b>+${GOTAS.go}</b> <span>para cada persona que fue, si fuisteis dos o más.</span></p></form></article>`;
  if (m.confirmed && m.me?.came !== 1) return '';
  return `<article class="qd-card qd-after" data-id="${m.id}" id="q-${m.id}">${head}<div class="qd-acts"><a class="btn primary" href="${esc(log)}">Apuntar el descenso y las fotos</a></div></article>`;
}

// ------------------------------------------------------------------ «Tengo ganas de remar»
const span = (w) => (w.start === w.end ? shortDay(w.start, lang) : `${shortDay(w.start, lang)} – ${shortDay(w.end, lang)}`);
function wants() {
  if (!data.me?.member) return '';
  const sat = plusDays(today, (6 - new Date(`${today}T12:00:00Z`).getUTCDay()) % 7), zones = [...new Set(index.filter((s) => s.c === 'España' && s.rg).map((s) => s.rg))].sort((a, b) => a.localeCompare(b, 'es'));
  return `<section class="sect" id="ganas"><div class="qd-row"><h2>🙋 Tengo ganas de remar</h2>${wantOpen ? '' : '<button type="button" class="btn" data-act="want">Yo también</button>'}</div>
    ${wantOpen ? `<form class="qd-form" data-form="want" novalidate><div class="qd-two"><label><span>Desde</span><input type="date" name="start" min="${today}" max="${plusDays(today, RULES.wantDays)}" value="${sat < today ? today : sat}"></label><label><span>Hasta</span><input type="date" name="end" min="${today}" max="${plusDays(today, RULES.wantDays)}" value="${plusDays(sat < today ? today : sat, 1)}"></label></div>
      <label><span>Zona</span><select name="zone"><option value="${ANYWHERE}">${ANYWHERE}</option>${zones.map((z) => `<option>${esc(z)}</option>`).join('')}</select></label>
      <label><span>Notas</span><input name="note" maxlength="${LIMITS.want}" autocomplete="off" placeholder="Qué te apetece, si tienes coche…"></label><p class="qd-err" role="alert" hidden></p>
      <div class="qd-acts"><button class="btn primary">Decirlo</button><button type="button" class="btn" data-act="nowant">Cancelar</button></div></form>` : ''}
    ${data.wants.length ? `<ul class="qd-wants">${data.wants.map((w) => `<li><span>${own(w.name, 'b')} · <span translate="no">${esc(span(w))}</span> · <span>${esc(w.zone)}</span>${w.note ? `<small translate="no">${esc(w.note)}</small>` : ''}</span>${w.mine ? `<button type="button" class="btn-link" data-act="unwant" data-w="${w.id}">Quitar</button>` : `<button type="button" class="btn-link qd-soft" data-act="reportwant" data-w="${w.id}">Denunciar o bloquear</button>`}</li>`).join('')}</ul>` : '<p class="qd-small">Di qué días puedes y dónde. Si coincides con otro socio, os avisamos.</p>'}</section>`;
}

// ------------------------------------------------------------------ página
function door() {
  if (!data.me) return `<div class="qd-door"><p>Entra para ver quién va y apuntarte.</p><button type="button" class="btn primary" data-act="login">Entrar o crear cuenta</button></div>`;
  return '';
}
/** El formulario exprés se conserva al repintar, con lo que ya esté escrito. */
function render({ fresh = false } = {}) {
  const old = !fresh && $('[data-form=new]'), list = data.list, todo = data.recent.map(after).join('');
  root.innerHTML = `${demo ? `<div class="qd-demo"><b>Demostración: nada se guarda ni se avisa a nadie.</b> <span>Ver como</span> ${seg('role', [['socio', 'Socio'], ['cuenta', 'Con cuenta'], ['equipo', 'Equipo'], ['fuera', 'Sin cuenta']], role)}</div>` : ''}
    <div class="qd-cols${newOpen ? ' is-new' : ''}"><div>${data.me ? `<button type="button" class="btn primary qd-open" data-act="new"><span aria-hidden="true">🛶</span> <span>${data.me.direct ? 'Convocar una quedada' : 'Proponer una quedada'}</span></button>${form()}` : door()}</div>
    <div>${data.pending?.length ? `<section class="sect" id="revisar"><h2>${data.pending.some((m) => m.mod) ? 'Por revisar' : 'En revisión'}</h2>${data.pending.map(card).join('')}</section>` : ''}<section class="sect"><h2>Próximas quedadas</h2>${list.length ? list.map(card).join('') : `<p class="qd-none">${data.me?.direct ? 'No hay ninguna todavía. ¿Convocas la primera?' : 'No hay ninguna todavía.'}</p>`}</section>
    ${todo ? `<section class="sect"><h2>¿Qué tal fue?</h2>${todo}</section>` : ''}
    ${wants()}
    ${data.blocked?.length ? `<section class="sect"><h2>Personas bloqueadas</h2><ul class="qd-wants">${data.blocked.map((x) => `<li>${own(x.name, 'b')}<button type="button" class="btn-link" data-act="unblock" data-b="${x.id}">Desbloquear</button></li>`).join('')}</ul></section>` : ''}</div></div>`;
  if (old) $('[data-form=new]')?.replaceWith(old);
  document.querySelectorAll('[data-form=answer]').forEach(conditions);
}
const conditions = (f) => f.querySelectorAll('[data-if]').forEach((el) => { const no = el.dataset.if.startsWith('!'); el.hidden = f.elements.car.checked === no; });
async function load() { data = await api(); render(); }
const reload = async (text) => { await load(); if (text) say(text); };
async function enter() {
  if (demo) { say('En la demostración no se entra: cambia «Ver como».'); return; }
  try { const { entrar } = await import('./entrar.js?v=3'); if (!await entrar()) return; const { account } = await call('me'); document.dispatchEvent(new CustomEvent('rg:cuenta', { detail: account })); await load(); }
  catch (e) { say(`${e.message}`, true); }
}
const share = (m, fresh = false) => { const s = secOf(m.sid); openShare(m, { today, url: urlOf(m), section: s ? location.origin + sectionHref(s) : '', group: data.me?.group || '', fresh }); };

const ACTS = {
  new: () => { newOpen = true; $('.qd-cols').classList.add('is-new'); ($('#qd-q') || $('[data-form=new] .primary')).focus(); },
  pick: (b) => { picked = secOf(b.dataset.sid); $('#qd-pick').innerHTML = pick(); },
  unpick: () => { picked = null; $('#qd-pick').innerHTML = pick(); $('#qd-q').focus(); },
  login: enter,
  async approve(b, m) { await api(`${m.id}/revision`, 'POST', { ok: true }); open = m.id; await reload('Publicada. Avisamos a todos.'); },
  async reject(b, m) { const note = prompt('¿Por qué no se publica? Lo verá quien la propuso. Es opcional.'); if (note === null) return; await api(`${m.id}/revision`, 'POST', { ok: false, note }); await reload('Descartada.'); },
  async withdraw(b, m) { if (!confirm('¿Retirar la propuesta?')) return; await api(`${m.id}/estado`, 'POST', { status: 'cancelled' }); await reload('Propuesta retirada.'); },
  share: (b, m) => share(m),
  answer: (b, m) => { answering = m.id; render(); },
  noanswer: () => { answering = 0; render(); },
  edit: (b, m) => { editing = m.id; render(); $(`#q-${m.id}`).scrollIntoView({ block: 'start' }); },
  noedit: () => { editing = 0; render(); },
  want: () => { wantOpen = true; render(); }, nowant: () => { wantOpen = false; render(); },
  async go(b, m) { if (m.level || m.gear || m.cars || m.lending) { answering = m.id; render(); return; } await api(`${m.id}/ir`, 'POST', { answer: 'yes' }); open = m.id; await reload('Te has apuntado. ¡Nos vemos en el río!'); },
  async maybe(b, m) { await api(`${m.id}/ir`, 'POST', { answer: 'maybe' }); open = m.id; await reload('Apuntado como «quizás».'); },
  async leave(b, m) { await api(`${m.id}/ir`, 'DELETE'); await reload('Ya no estás en la quedada.'); },
  async sure(b, m) { await api(`${m.id}/estado`, 'POST', { status: 'sure' }); open = m.id; await reload('Hecho. Avisamos a quien va.'); },
  async unsure(b, m) { await api(`${m.id}/estado`, 'POST', { status: 'open' }); open = m.id; await reload('Hecho. Avisamos a quien va.'); },
  async cancel(b, m) { if (!confirm('¿Cancelar la quedada? Avisaremos a quien va. No se puede deshacer.')) return; await api(`${m.id}/estado`, 'POST', { status: 'cancelled' }); await reload('Quedada cancelada.'); },
  async out(b, m) { if (!confirm('¿Decirle que esta vez no puede venir? No podrá volver a apuntarse.')) return; await api(`${m.id}/fuera`, 'POST', { who: Number(b.dataset.k) }); open = m.id; await reload('Hecho.'); },
  add: (b, m) => { adding = open = m.id; render(); $(`#q-${m.id} .qd-who`)?.focus(); },
  noadd: (b, m) => { adding = 0; open = m.id; render(); },
  async addone(b, m) { await api(`${m.id}/gente`, 'POST', { k: Number(b.dataset.k), name: b.dataset.name }); open = m.id; await reload('Añadido a la quedada. Le avisamos.'); $(`#q-${m.id} .qd-who`)?.focus(); },
  report: (b, m) => reportDialog({ what: `Quedada ${m.id} · ${m.river} · ${m.day}`, quote: [m.place, m.gear, m.note].filter(Boolean).join(' · '), sid: m.sid, url: `/quedadas/?q=${m.id}`, send: demo && (() => {}),
    people: m.people.filter((p) => !p.me).map((p) => ({ id: p.k, name: p.name })), block: async (k) => { await api('bloqueos', 'POST', { meet: m.id, who: Number(k) }); await load(); } }),
  reportwant: (b) => { const w = data.wants.find((x) => x.id === Number(b.dataset.w)); reportDialog({ what: `«Tengo ganas de remar» ${w.id}`, quote: w.note, url: '/quedadas/#ganas', send: demo && (() => {}), people: [{ id: w.id, name: w.name }], block: async (id) => { await api('bloqueos', 'POST', { want: Number(id) }); await load(); } }); },
  async unblock(b) { await api(`bloqueos/${b.dataset.b}`, 'DELETE'); await reload('Hecho.'); },
  async unwant(b) { await api(`ganas/${b.dataset.w}`, 'DELETE'); await reload(); },
};
const SEND = {
  async new(f) {
    if (!picked) { $('#qd-q')?.focus(); throw new Error('Elige un tramo de la lista.'); }
    const { id, pending } = await api('', 'POST', { ...readForm(f), sid: picked.id });
    picked = null; newOpen = false; open = id; data = await api(); render({ fresh: true });
    if (pending) { $(`#q-${id}`)?.scrollIntoView({ block: 'start' }); say('Enviada. Te avisamos cuando la revisemos.'); } else share(byId(id), true);
  },
  async edit(f, m) { await api(`${m.id}`, 'PUT', readForm(f)); editing = 0; open = m.id; await reload('Cambios guardados.'); },
  async answer(f, m) { const v = Object.fromEntries(new FormData(f)); await api(`${m.id}/ir`, 'POST', { ...v, answer: v.answer || 'yes', ready: !!v.ready, car: !!v.car, ride: !!v.ride, seats: Number(v.seats) || 0 }); answering = 0; open = m.id; await reload('Guardado.'); },
  async came(f, m) { await api(`${m.id}/asistencia`, 'POST', { who: new FormData(f).getAll('k').map(Number) }); await reload('Confirmado. Gracias por convocar.'); },
  async want(f) { const { match } = await api('ganas', 'POST', Object.fromEntries(new FormData(f))); wantOpen = false; await reload(match ? 'Coincides con más gente: mira la lista y convoca.' : 'Apuntado. Si alguien coincide, os avisamos.'); },
};
root.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  b.disabled = true;
  try { await ACTS[b.dataset.act](b, byId(b.closest('[data-id]')?.dataset.id)); } catch (x) { say(x.message, true); } finally { b.disabled = false; }
});
root.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, b = $('button.primary', f), err = $('.qd-err', f);
  b.disabled = true; err.hidden = true;
  try { await SEND[f.dataset.form](f, byId(f.closest('[data-id]')?.dataset.id)); } catch (x) { err.textContent = x.message; err.hidden = false; } finally { b.disabled = false; }
});
root.addEventListener('input', (e) => { if (e.target.id === 'qd-q') search(); else if (e.target.matches('.qd-who')) searchPeople(e.target); });
root.addEventListener('change', (e) => {
  const t = e.target;
  if (t.name === 'role') { setRole(t.value); answering = editing = adding = 0; load().then(() => render({ fresh: true })); }
  else if (t.name === 'day') { const d = t.form.elements.date, h = $('#qd-h', t.form); if (h) h.textContent = { [today]: 'Hoy vamos a remar…', other: 'Vamos a remar…' }[t.value] || 'Mañana vamos a remar…'; d.hidden = t.value !== 'other'; if (!d.hidden) { d.focus(); try { d.showPicker?.(); } catch { /* sin selector */ } } }
  else if (t.name === 'car') conditions(t.form);
});

try {
  const wait = loadIndex().then((l) => { index = l; });
  if (demo) await wait;
  await load();
  await wait;
  picked = secOf(q.get('nueva')) || null; newOpen = !!picked;
  if (picked && $('#qd-pick')) $('#qd-pick').innerHTML = pick();
  render();
  if (open) $(`#q-${open}`)?.scrollIntoView({ block: 'start' });
  else if (location.hash === '#revisar') $('#revisar')?.scrollIntoView({ block: 'start' });
  else if (location.hash === '#ganas') $('#ganas')?.scrollIntoView({ block: 'start' });
  const paint = () => { if (!$('.qd-card form, .qd-det[open], dialog[open]', document) && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) render(); };
  if (data.list.some((m) => daysTo(m.day, today) <= 2)) ensureLevels(paint).then((ok) => ok && paint());
} catch (e) { root.innerHTML = `<p class="qd-none">${esc(e.message)}</p>`; }
