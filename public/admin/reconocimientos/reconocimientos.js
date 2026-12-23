// Pionero y Socio de honor los concede la asociación. Socio no es una insignia: baja un 20 % el precio de los regalos.
import { api, gate } from '/admin/session.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const say = (t) => { $('#msg').textContent = t; };
const day = (s) => s.slice(0, 10).split('-').reverse().join('/');
let people = [];

async function load() {
  const r = await api('/api/referencias/admin').catch(() => null);
  if (!r?.ok) { say('No se han podido cargar las cuentas. Inténtalo más tarde.'); return; }
  const d = await r.json(); people = d.people;
  $('#sum').textContent = `Pioneros: ${people.filter((p) => p.pionero).length} de ${d.max}. Socios: ${people.filter((p) => p.socio).length}, pagan un 20 % menos en regalos. La lista va por orden de la primera aportación aprobada.`;
  $('#list').innerHTML = people.map((p, i) => `<article class="item${p.pionero || p.honor || p.socio ? ' live' : ''}"><b>${esc(p.name)}</b>
    <p class="meta">${p.n ? `${p.n} ${p.n === 1 ? 'aportación aprobada' : 'aportaciones aprobadas'} · la primera, el ${day(p.first)}` : 'Sin aportaciones aprobadas'}</p>
    <div class="acts">${[['socio', 'Socio'], ['pionero', 'Pionero'], ['honor', 'Socio de honor']].map(([k, t]) => `<button type="button" class="${p[k] ? 'ok' : ''}" data-i="${i}" data-k="${k}" aria-pressed="${p[k]}">${p[k] ? '✓ ' : ''}${t}</button>`).join('')}</div></article>`).join('') || '<p class="empty">Todavía no hay cuentas.</p>';
}
$('#list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-k]');
  if (!b) return;
  const p = people[Number(b.dataset.i)], k = b.dataset.k, name = { socio: 'Socio', pionero: 'Pionero', honor: 'Socio de honor' }[k];
  if (!confirm(p[k] ? `¿Quitar «${name}» a ${p.name}?` : `¿Marcar a ${p.name} como «${name}»?`)) return;
  b.disabled = true;
  const r = await api('/api/referencias/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uid: p.uid, kind: k, on: !p[k] }) }).catch(() => null);
  say(r?.ok ? 'Guardado.' : (await r?.json().catch(() => null))?.error || 'No se ha podido guardar.');
  await load();
});
gate('regalos', load);
