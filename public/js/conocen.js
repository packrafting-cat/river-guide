// «Juega en casa»: a quién preguntar en la ficha, y el permiso en /mi/ (_lib/references.js).
import { bindContact, contactFields, readContact } from './preguntas.js?v=2';
import { initials, photoOf } from './cabecera-modelo.js';
import { showPhone } from './telefono.js';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const label = (u) => { const m = u.match(/^https:\/\/www\.instagram\.com\/([\w.]+)\/$/); return m ? `@${m[1]}` : u.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, ''); };
/** Sin contacto propio, el email va a la asociación, que hace de puente. */
const mailTo = (name, sid) => `mailto:info@packrafting.cat?subject=${encodeURIComponent(`The River Guide · pregunta para ${name} (juega en casa, ${sid})`)}`;

export async function mountKnow(block, sid, experts = []) {
  const r = await fetch(`/api/referencias/tramo/${encodeURIComponent(sid)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  // Quien ya sale en los datos de la ficha (los que se ponen a mano, por río) no se repite.
  if (r?.people) r.people = r.people.filter((p) => !experts.some((x) => x.name === p.name));
  if (!r?.people?.length || !block.isConnected || block.querySelector('.kn-box')) return;
  const ways = (p) => [p.contact, ...(p.more || [])].filter(Boolean).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener nofollow ugc" translate="no">${esc(label(u))}</a>`).join(' · ');
  const face = await faces();
  if (!block.isConnected || block.querySelector('.kn-box')) return;
  const line = (p, i) => `<li>${face(p.name)}<span><b translate="no">${esc(p.name)}</b><br>${[ways(p), p.phone && `<button type="button" class="btn-link" data-tel="${i}">WhatsApp o teléfono</button>`].filter(Boolean).join(' · ') || `<a href="${esc(mailTo(p.name, sid))}">Preguntar a través de Packrafting.cat</a>`}</span></li>`;
  block.insertAdjacentHTML('beforeend', `<div class="cr-thanks kn-box"><h3>🏡 Juega en casa</h3><ul>${r.people.map(line).join('')}</ul><small>Conoce bien este tramo y puedes preguntarle. Es orientación entre compañeros, no un servicio de guía: decide siempre con lo que veas en el río.</small></div>`);
  block.querySelectorAll('[data-tel]').forEach((b) => { b.onclick = () => showTel(b, sid, r.people[b.dataset.tel].name); });
}
/** Su avatar, si tiene ficha pública con ese nombre; si no, sus iniciales. */
async function faces() {
  const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null), [roster, photos] = await Promise.all([get('/data/companeros.json'), get('/api/companions/public-photos')]);
  return (name) => {
    const hits = (roster || []).filter((c) => c.name === name), src = hits.length === 1 ? photoOf(hits[0].id, roster, photos || {}) : '';
    return src ? `<img class="ex-av" src="${esc(src)}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer">` : `<span class="ex-av ex-ini" aria-hidden="true" translate="no">${esc(initials(name))}</span>`;
  };
}
/** El teléfono no viaja con la ficha: se pide al pulsar y solo se da a quien ha entrado en su cuenta. */
async function showTel(b, sid, name) {
  b.disabled = true;
  const r = await fetch(`/api/referencias/telefono/${encodeURIComponent(sid)}`, { cache: 'no-store' }).catch(() => null), p = r?.ok && (await r.json()).people.find((x) => x.name === name);
  if (p) b.outerHTML = [p.wa && `<a href="https://wa.me/${esc(p.wa)}" target="_blank" rel="noopener">WhatsApp</a>`, p.tel && `<a href="tel:+${esc(p.tel)}" translate="no">${esc(showPhone(p.tel))}</a>`].filter(Boolean).join(' · ');
  else if (r?.status === 401) b.outerHTML = '<a href="/mi/">Entra en tu cuenta para verlo</a>';
  else { b.textContent = 'No se ha podido completar. Inténtalo más tarde.'; b.disabled = false; }
}

export async function mountPermission(el, { index, note = '' }) {
  const d = await fetch('/api/referencias', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!d) { el.remove(); return; }
  const name = (id) => { const s = index.get(id); return s ? `${s.r} · ${s.s}` : id; };
  const link = (id) => `<a href="/?t=${encodeURIComponent(id)}">${esc(name(id))}</a>`;
  // Dónde sale: por haber aportado la ruta (home) o porque se lo pidieron, por río.
  const home = [...(d.home || []).map((h) => ({ sids: [h.sid], how: h.how, body: { home: h.sid } })), ...(d.river || []).map((h) => ({ sids: h.sids, how: h.how, body: { river: h.id } }))], often = d.sids.filter((s) => !home.some((h) => h.sids.includes(s)));
  const how = (c) => [...[c.instagram, c.web].filter(Boolean).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener" translate="no">${esc(label(u))}</a>`), c.wa && `<span translate="no">WhatsApp ${esc(showPhone(c.wa))}</span>`, c.tel && `<span translate="no">${esc(showPhone(c.tel))}</span>`].filter(Boolean).join(' · ') || '<span>A través de Packrafting.cat</span>';
  const edit = (id, c) => `<details class="kn-edit"><summary>Cambiar cómo te preguntan</summary><form novalidate data-edit="${id}">${contactFields(`kn${id}`, c)}<div class="pq-acts"><button class="btn primary">Guardar cambios</button></div></form></details>`;
  el.innerHTML = `<h2>🏡 Mi patio de juegos</h2><p>Los tramos que bajas a menudo. Si quieres, ponemos tu nombre en su ficha, en «Juega en casa», para que otras personas puedan preguntarte. Nunca decimos cuántas veces los has bajado.</p>
    ${home.length ? `<ul class="gt-list">${home.map((h, i) => `<li><span>${h.sids.map(link).join('<br>')}<br><small>${how(h.how)}</small>${edit(i, h.how)}</span><button type="button" class="btn-link" data-leave="${i}">Dejar de aparecer</button></li>`).join('')}</ul>` : ''}
    ${often.length ? `<h3 class="gt-h">Los has bajado 3 días o más en dos años</h3><ul class="gt-list">${often.map((s) => `<li>${link(s)}</li>`).join('')}</ul>` : home.length ? '' : '<p class="muted">Todavía no hay ninguno. Cuentan los que has bajado 3 días distintos en los últimos 24 meses, con los descensos aprobados.</p>'}
    <p class="ac-msg" role="status" data-kmsg>${esc(note)}</p>
    ${d.on ? `<p><span>Pueden preguntarte en</span> ${how(d.how)}</p>${edit('on', d.how)}<button type="button" class="btn" data-off>Dejar de aparecer</button>`
    : often.length ? `<form novalidate data-first>${contactFields('kn')}<div class="pq-acts"><button class="btn primary">Pueden preguntarme</button></div></form>` : ''}`;
  const put = async (b, body, ok) => {
    b.disabled = true;
    const r = await fetch('/api/referencias', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null), j = await r?.json().catch(() => ({})) || {};
    if (r?.ok) { await mountPermission(el, { index, note: ok }); return; }
    el.querySelector('[data-kmsg]').textContent = j.error || 'No se ha podido completar. Inténtalo más tarde.'; b.disabled = false;
  };
  const f = el.querySelector('[data-first]'), off = el.querySelector('[data-off]');
  if (f) { bindContact(f); f.onsubmit = (e) => { e.preventDefault(); put(f.querySelector('button'), { on: true, ...readContact(f) }, 'Hecho: ya pueden preguntarte.'); }; }
  if (off) off.onclick = () => put(off, { on: false }, 'Hecho: ya no apareces.');
  el.querySelectorAll('[data-leave]').forEach((b) => { b.onclick = () => put(b, home[b.dataset.leave].body, 'Hecho: ya no apareces.'); });
  el.querySelectorAll('[data-edit]').forEach((x) => { bindContact(x); x.onsubmit = (e) => { e.preventDefault(); put(x.querySelector('button'), { ...(home[x.dataset.edit]?.body || { on: true }), ...readContact(x) }, 'Cambios guardados.'); }; });
}
