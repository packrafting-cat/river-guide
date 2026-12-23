// Regalos, canjes y río común en /mi/. Los datos salen de /api/regalos.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nf = (n) => n.toLocaleString('es-ES');
const day = (s) => s.slice(0, 10).split('-').reverse().join('/');
const ST = { open: 'Pedido', ready: 'Preparado', done: 'Entregado', cancelled: 'Cancelado' };
const get = async (path) => { const r = await fetch(`/api/regalos${path}`, { cache: 'no-store' }).catch(() => null); return r?.ok ? r.json() : null; };
const post = async (path, body = {}) => {
  const r = await fetch(`/api/regalos/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await r?.json().catch(() => ({})) || {};
  if (!r?.ok) throw new Error(j.error || 'No se ha podido completar. Inténtalo más tarde.');
  return j;
};

/** Barra de progreso con su texto al lado, para que no dependa del color. */
const bar = (n, max, label) => `<progress max="${max}" value="${Math.min(n, max)}" aria-label="${label}"></progress>`;

export async function mountRiver(el) {
  const r = await get('/rio');
  if (!r) { el.remove(); return; }
  const next = r.goals.find((g) => r.total < g);
  el.innerHTML = `<h2>🏞️ El río común</h2><p>Las gotas de todos llenan el mismo río. Nadie pierde las suyas.</p>
    <p class="gt-total"><b>${nf(r.total)}</b> <span>${r.total === 1 ? 'gota' : 'gotas'}</span></p>
    ${next ? `${bar(r.total, next, 'El río común')}<p class="muted">Faltan ${nf(next - r.total)} para la próxima meta: ${nf(next)}.</p>` : '<p><b>¡Hemos llegado a todas las metas!</b></p>'}
    <p><a href="/reto/">Reto en marcha: pon nivel a tu río →</a></p>`;
}

export async function mountGifts(el, reload, note = '') {
  const d = await get('');
  if (!d) { el.remove(); return; }
  const next = d.gifts.find((g) => g.price > d.gotas && g.left !== 0);
  const wait = d.physicalFrom;
  const button = (g) => {
    if (g.left === 0) return '<span class="muted">Agotado</span>';
    if (g.price > d.gotas) return `<span class="muted">Te faltan ${nf(g.price - d.gotas)}</span>`;
    if (g.physical && wait) return `<span class="muted">Desde el ${day(wait)}</span>`;
    return `<button type="button" class="btn primary" data-gift="${g.id}">Canjear</button>`;
  };
  el.innerHTML = `<h2>🎁 Regalos</h2>
    ${next ? `${bar(d.gotas, next.price, 'Próximo regalo')}<p class="muted"><span>Próximo regalo:</span> <b>${esc(next.name)}</b></p>` : ''}
    <p class="ac-msg" role="status" data-gmsg>${esc(note)}</p>
    ${d.gifts.length ? `<ul class="gt-list gf-list">${d.gifts.map((g) => `<li><span><b>${esc(g.name)}</b><br>${g.about ? `<small>${esc(g.about)}</small><br>` : ''}${g.full ? `<small><s>${nf(g.full)}</s></small> ` : ''}<small>${nf(g.price)} gotas</small>${g.full ? ' <small>· Precio de socio</small>' : ''}${g.left ? ` <small>· Quedan ${g.left}</small>` : ''}</span>${button(g)}</li>`).join('')}</ul>` : '<p class="muted">Todavía no hay regalos. Tus gotas te esperan.</p>'}
    ${d.orders.length ? `<h3>Tus canjes</h3><ul class="gt-list gf-list">${d.orders.map((o) => `<li><span><b>${esc(o.name)}</b> <span class="mi-tag ${o.status === 'cancelled' ? '' : o.status === 'open' ? 'pend' : 'ok'}">${ST[o.status]}</span><br><small>${day(o.created)}</small> <small>· ${esc(o.code)}</small>${o.note ? `<br><span>${esc(o.note)}</span>` : ''}</span>${o.status === 'open' ? `<button type="button" class="btn-link" data-cancel="${o.id}">Cancelar</button>` : ''}</li>`).join('')}</ul>` : ''}
    <details><summary>Cómo se recogen</summary><p>Los regalos se recogen en los encuentros, diciendo tu código. Si prefieres que te lo enviemos, escribe con tu código a info@packrafting.cat: el envío lo pagas tú.</p><p>Se puede pedir un regalo físico cada tres meses.</p></details>`;
  const run = (b, fn) => async () => {
    b.disabled = true;
    try { const t = await fn(); if (t) await reload(t); } catch (e) { el.querySelector('[data-gmsg]').textContent = e.message; }
    if (b.isConnected) b.disabled = false;
  };
  el.querySelectorAll('[data-gift]').forEach((b) => { b.onclick = run(b, async () => {
    const g = d.gifts.find((x) => x.id === Number(b.dataset.gift));
    if (!confirm(`¿Canjear ${nf(g.price)} gotas por «${g.name}»?`)) return '';
    const { order } = await post('canjear', { gift: g.id });
    return `Hecho. Tu código es ${order.code}.`;
  }); });
  el.querySelectorAll('[data-cancel]').forEach((b) => { b.onclick = run(b, async () => {
    if (!confirm('¿Cancelar este canje? Tus gotas volverán.')) return '';
    await post(`cancelar/${b.dataset.cancel}`);
    return 'Canje cancelado: tus gotas han vuelto.';
  }); });
}
