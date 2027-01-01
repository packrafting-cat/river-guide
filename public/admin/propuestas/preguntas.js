// «Preguntar al autor» y la invitación a «Juega en casa», dentro de una propuesta. API: functions/api/preguntas/.
import { suggest } from './preguntas-modelo.js?v=1';
import { authorHtml, mountAuthor } from './autor.js?v=2';
import { api } from '/admin/session.js?v=1';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (s) => String(s || '').slice(0, 10).split('-').reverse().join('/');
const TO = { duration: 'Duración', highlights: 'Rápidos y peligros', wikilocUrl: 'Wikiloc', gauge: 'Medidor', description: 'Descripción', privateNotes: 'Notas privadas' };
/** Se añaden al final de lo que haya; los demás apartados se sustituyen. */
const APPEND = ['highlights', 'description', 'privateNotes'];
const CHOICE = { yes: '🏡 Sí, es su patio de juegos', little: 'Lo conoce poco', no: 'Prefiere no salir' };
const call = async (path, method, body) => {
  const r = await api(`/api/preguntas/admin${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
  return r?.ok ? { ok: true, ...await r.json().catch(() => ({})) } : { error: (await r?.json().catch(() => null))?.error || 'No se ha podido completar.' };
};
export const WAIT = { sent: ['⏳ Esperando respuesta', 't-pending'], answered: ['💬 Ha respondido', 't-approved'], held: ['✉️ Le llegará al aceptar', 't-pending'] };
export const askRefs = async () => (await call('', 'GET')).refs || {};
export const inviteHome = (ref) => call(`/${ref}`, 'POST', { home: true });

/** p: propuesta; ficha: { get, set }; say(texto, error?); changed: al enviar, retirar o revisar algo; assigned(cambios): al cambiar de autor. */
export async function mountAsk(el, { p, ficha, say, changed, assigned }) {
  const d = await call(`/${p.id}`, 'GET');
  if (!el.isConnected) return;
  const asks = d.asks || [], waiting = (k) => asks.some((a) => a.kind === k && a.status === 'sent');
  const reload = async (t) => { await mountAsk(el, { p, ficha, say, changed, assigned }); changed(); if (t) say(t); };
  const one = (a) => {
    const [label, cls] = WAIT[a.held && a.status === 'sent' ? 'held' : a.status] || ['✓ Revisada', ''];
    const head = `<p class="aq-head"><b>${a.kind === 'home' ? 'Invitación a «Juega en casa»' : 'Preguntas'}</b> <span class="tag ${cls}">${label}</span> <small>${day(a.answered || a.created)}</small></p>`;
    const acts = a.status === 'sent' ? '<button type="button" data-drop>Retirar</button>'
      : a.status === 'answered' ? (a.kind === 'home' && a.answer.choice === 'yes' ? '<button type="button" class="ok" data-publish>Publicar en la ficha</button> <button type="button" data-done>Ahora no</button>' : '<button type="button" data-done>✓ Revisada</button>') : '';
    const inner = a.kind === 'home'
      ? (a.answer ? `<p>${CHOICE[a.answer.choice] || ''}${a.answer.choice === 'yes' ? ` · ${[...[a.answer.contact, ...(a.answer.more || [])].filter(Boolean).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a>`), a.answer.phone && 'WhatsApp o teléfono'].filter(Boolean).join(' · ') || 'A través de Packrafting.cat'}` : ''}</p>` : '')
      : `<dl class="aq-list">${a.items.map((x, i) => `<dt>${esc(x.q)}</dt>${a.answer ? `<dd>${a.answer[i] ? `<span>${esc(a.answer[i])}</span>${a.status === 'answered' ? ` <button type="button" data-use="${i}">→ ${TO[x.field] || TO.privateNotes}</button>` : ''}` : '<i>Sin respuesta</i>'}</dd>` : ''}`).join('')}</dl>`;
    return `<article class="aq" data-id="${a.id}">${head}${inner}${acts ? `<p class="aq-acts">${acts}</p>` : ''}</article>`;
  };
  const later = !p.from && p.by?.state === 'invited'; // las preguntas esperan a que acepte
  const canHome = p.kind !== 'edit' && p.from === 'account', homes = asks.filter((a) => a.kind === 'home');
  el.innerHTML = `<section class="aq-box"><h3>💬 Preguntar al autor</h3>
    ${d.error ? `<p class="msg err">${esc(d.error)}</p>` : ''}
    ${authorHtml(p)}
    ${asks.map(one).join('')}
    ${!p.from && !later ? '' : waiting('ask') ? '' : `<details${asks.length || p.status !== 'pending' ? '' : ' open'}><summary>Escribir preguntas</summary>
      <div data-rows></div><p class="aq-acts"><button type="button" data-add>+ Otra pregunta</button><button type="button" class="ok" data-send>${later ? 'Dejar preparadas' : 'Enviar al autor'}</button></p>
      <small>${later ? 'Le llegarán en cuanto acepte la invitación, y responderá' : 'Le llega a la campana y responde'} en «Mi guía»${p.from === 'browser' ? ', solo en el navegador desde el que la envió, porque no tiene cuenta' : ''}. Quita las que no hagan falta.</small></details>`}
    ${canHome && !homes.length ? (p.status === 'imported' ? '<p class="aq-acts"><button type="button" data-home>🏡 Preguntarle si juega en casa</button></p>' : '<label class="aq-check"><input type="checkbox" id="ask-home"> <span>🏡 Al marcarla como ya añadida, preguntarle si juega en casa</span></label>') : ''}
  </section>`;
  mountAuthor(el, { p, say, done: async (d, t) => { assigned(d); await reload(t); } });
  const rows = el.querySelector('[data-rows]');
  if (rows) {
    const add = (x = {}) => { rows.insertAdjacentHTML('beforeend', `<div class="aq-row"><textarea rows="2" maxlength="400" data-field="${esc(x.field || '')}" aria-label="Pregunta">${esc(x.q || '')}</textarea><button type="button" data-del aria-label="Quitar esta pregunta">×</button></div>`); };
    const first = suggest(ficha.get(), p.stats); (first.length ? first : [{}]).forEach(add);
    rows.onclick = (e) => { if (e.target.closest('[data-del]')) e.target.closest('.aq-row').remove(); };
    el.querySelector('[data-add]').onclick = () => { if (rows.children.length < 8) { add(); rows.lastElementChild.querySelector('textarea').focus(); } };
    el.querySelector('[data-send]').onclick = async (e) => {
      e.target.disabled = true;
      const items = [...rows.querySelectorAll('textarea')].map((t) => ({ q: t.value.trim(), field: t.dataset.field })).filter((x) => x.q);
      const r = await call(`/${p.id}`, 'POST', { items });
      if (r.error) { say(r.error, true); e.target.disabled = false; return; }
      await reload(r.held ? 'Preguntas preparadas: le llegarán cuando acepte la invitación.' : `Preguntas enviadas.${r.notification?.sent ? ' Le ha llegado también por push.' : ' Las verá en su campana cuando entre.'}`);
    };
  }
  const home = el.querySelector('[data-home]');
  if (home) home.onclick = async () => { home.disabled = true; const r = await inviteHome(p.id); if (r.error) { say(r.error, true); home.disabled = false; } else await reload('Invitación enviada.'); };
  el.querySelectorAll('.aq').forEach((box) => {
    const a = asks.find((x) => x.id === Number(box.dataset.id));
    box.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.use) {
        const i = Number(b.dataset.use), k = a.items[i].field || 'privateNotes', old = ficha.get()[k] || '';
        ficha.set({ [k]: APPEND.includes(k) && old ? `${old}\n${a.answer[i]}` : a.answer[i] });
        b.disabled = true; b.textContent = `✓ ${TO[k]}`; say(`Pasado a «${TO[k]}». Revísalo y guarda.`); return;
      }
      b.disabled = true;
      const r = 'drop' in b.dataset ? await call(`/${a.id}`, 'DELETE') : await call(`/${a.id}`, 'PUT', { publish: 'publish' in b.dataset });
      if (r.error) { say(r.error, true); b.disabled = false; return; }
      await reload('publish' in b.dataset ? 'Ya sale en la ficha, en «Juega en casa».' : '');
    };
  });
}
