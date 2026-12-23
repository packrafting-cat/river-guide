// «Conoce este tramo»: a quién preguntar en la ficha, y el permiso en /mi/.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const label = (u) => { const m = u.match(/^https:\/\/www\.instagram\.com\/([\w.]+)\/$/); return m ? `@${m[1]}` : u.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, ''); };

export async function mountKnow(block, sid) {
  const r = await fetch(`/api/referencias/tramo/${encodeURIComponent(sid)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (!r?.people?.length || !block.isConnected || block.querySelector('.kn-box')) return;
  block.insertAdjacentHTML('beforeend', `<div class="cr-thanks kn-box"><h3>Conocen este tramo</h3><ul>${r.people.map((p) => `<li><b>${esc(p.name)}</b> <a href="${esc(p.contact)}" target="_blank" rel="noopener nofollow ugc">${esc(label(p.contact))}</a></li>`).join('')}</ul><small>Lo han bajado hace poco y puedes preguntarles. Es orientación entre compañeros, no un servicio de guía: decide siempre con lo que veas en el río.</small></div>`);
}

export async function mountPermission(el, { index, note = '', reload }) {
  const d = await fetch('/api/referencias', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!d) { el.remove(); return; }
  const name = (id) => { const s = index.get(id); return s ? `${s.r} · ${s.s}` : id; };
  el.innerHTML = `<h2>🧭 Tramos que conoces</h2><p>Si has bajado un tramo 3 días distintos en los últimos 24 meses, otras personas pueden preguntarte por él. Solo sales si quieres, y nunca decimos cuántas veces lo has bajado.</p>
    ${d.sids.length ? `<ul class="gt-list">${d.sids.map((s) => `<li><a href="/?t=${encodeURIComponent(s)}">${esc(name(s))}</a></li>`).join('')}</ul>` : '<p class="muted">Todavía no hay ninguno. Cuentan los descensos con fecha que te hemos aprobado.</p>'}
    <p class="ac-msg" role="status" data-kmsg>${esc(note)}</p>
    ${d.on ? `<p><span>Pueden preguntarte en</span> <a href="${esc(d.contact)}" target="_blank" rel="noopener">${esc(label(d.contact))}</a></p><button type="button" class="btn" data-off>Dejar de aparecer</button>`
    : '<form class="ac-new" novalidate><label>Instagram o web que se publicará<input name="contact" maxlength="200" autocapitalize="off" spellcheck="false" placeholder="@usuario"></label><button class="btn primary">Pueden preguntarme</button></form>'}`;
  const put = async (b, body, ok) => {
    b.disabled = true;
    const r = await fetch('/api/referencias', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null), j = await r?.json().catch(() => ({})) || {};
    if (r?.ok) { await mountPermission(el, { index, note: ok, reload }); return; }
    el.querySelector('[data-kmsg]').textContent = j.error || 'No se ha podido completar. Inténtalo más tarde.'; b.disabled = false;
  };
  const f = el.querySelector('form'), off = el.querySelector('[data-off]');
  if (f) f.onsubmit = (e) => { e.preventDefault(); put(f.querySelector('button'), { on: true, contact: f.elements.contact.value }, 'Hecho: ya pueden preguntarte.'); };
  if (off) off.onclick = () => put(off, { on: false }, 'Hecho: ya no apareces.');
}
