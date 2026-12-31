// «Juega en casa»: a quién preguntar en la ficha, y el permiso en /mi/ (_lib/references.js).
import { bindContact, contactFields, readContact } from './preguntas.js?v=1';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const label = (u) => { const m = u.match(/^https:\/\/www\.instagram\.com\/([\w.]+)\/$/); return m ? `@${m[1]}` : u.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, ''); };
/** Sin contacto propio, el email va a la asociación, que hace de puente. */
const mailTo = (name, sid) => `mailto:info@packrafting.cat?subject=${encodeURIComponent(`The River Guide · pregunta para ${name} (juega en casa, ${sid})`)}`;

export async function mountKnow(block, sid, experts = []) {
  const r = await fetch(`/api/referencias/tramo/${encodeURIComponent(sid)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  // Quien ya sale en los datos de la ficha (los que se ponen a mano, por río) no se repite.
  if (r?.people) r.people = r.people.filter((p) => !experts.some((x) => x.name === p.name));
  if (!r?.people?.length || !block.isConnected || block.querySelector('.kn-box')) return;
  block.insertAdjacentHTML('beforeend', `<div class="cr-thanks kn-box"><h3>🏡 Juega en casa</h3><ul>${r.people.map((p) => `<li><b>${esc(p.name)}</b> ${p.contact ? `<a href="${esc(p.contact)}" target="_blank" rel="noopener nofollow ugc">${esc(label(p.contact))}</a>` : `<a href="${esc(mailTo(p.name, sid))}">Preguntar a través de Packrafting.cat</a>`}</li>`).join('')}</ul><small>Conoce bien este tramo y puedes preguntarle. Es orientación entre compañeros, no un servicio de guía: decide siempre con lo que veas en el río.</small></div>`);
}

export async function mountPermission(el, { index, note = '' }) {
  const d = await fetch('/api/referencias', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!d) { el.remove(); return; }
  const name = (id) => { const s = index.get(id); return s ? `${s.r} · ${s.s}` : id; };
  const link = (id) => `<a href="/?t=${encodeURIComponent(id)}">${esc(name(id))}</a>`;
  const home = d.home || [], often = d.sids.filter((s) => !home.some((h) => h.sid === s));
  const how = (c) => (c ? `<a href="${esc(c)}" target="_blank" rel="noopener">${esc(label(c))}</a>` : '<span>A través de Packrafting.cat</span>');
  el.innerHTML = `<h2>🏡 Mi patio de juegos</h2><p>Los tramos que bajas a menudo. Si quieres, ponemos tu nombre en su ficha, en «Juega en casa», para que otras personas puedan preguntarte. Nunca decimos cuántas veces los has bajado.</p>
    ${home.length ? `<ul class="gt-list">${home.map((h) => `<li><span>${link(h.sid)}<br><small>${how(h.contact)}</small></span><button type="button" class="btn-link" data-leave="${esc(h.sid)}">Dejar de aparecer</button></li>`).join('')}</ul>` : ''}
    ${often.length ? `<h3 class="gt-h">Los has bajado 3 días o más en dos años</h3><ul class="gt-list">${often.map((s) => `<li>${link(s)}</li>`).join('')}</ul>` : home.length ? '' : '<p class="muted">Todavía no hay ninguno. Cuentan los que has bajado 3 días distintos en los últimos 24 meses, con los descensos aprobados.</p>'}
    <p class="ac-msg" role="status" data-kmsg>${esc(note)}</p>
    ${d.on ? `<p><span>Pueden preguntarte en</span> ${how(d.contact)}</p><button type="button" class="btn" data-off>Dejar de aparecer</button>`
    : often.length ? `<form novalidate>${contactFields('kn')}<div class="pq-acts"><button class="btn primary">Pueden preguntarme</button></div></form>` : ''}`;
  const put = async (b, body, ok) => {
    b.disabled = true;
    const r = await fetch('/api/referencias', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null), j = await r?.json().catch(() => ({})) || {};
    if (r?.ok) { await mountPermission(el, { index, note: ok }); return; }
    el.querySelector('[data-kmsg]').textContent = j.error || 'No se ha podido completar. Inténtalo más tarde.'; b.disabled = false;
  };
  const f = el.querySelector('form'), off = el.querySelector('[data-off]');
  if (f) { bindContact(f); f.onsubmit = (e) => { e.preventDefault(); put(f.querySelector('button'), { on: true, ...readContact(f) }, 'Hecho: ya pueden preguntarte.'); }; }
  if (off) off.onclick = () => put(off, { on: false }, 'Hecho: ya no apareces.');
  el.querySelectorAll('[data-leave]').forEach((b) => { b.onclick = () => put(b, { home: b.dataset.leave }, 'Hecho: ya no apareces.'); });
}
