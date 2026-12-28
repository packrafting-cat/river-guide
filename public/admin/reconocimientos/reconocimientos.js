// De confianza: lo que envía con su cuenta se publica sin revisión, salvo conflicto. Solo lo cambia quien es responsable.
// Pionero y Socio de honor los concede la asociación. Socio no es una insignia: baja un 20 % el precio de los regalos.
import { api, gate } from '/admin/session.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const say = (t) => { $('#msg').textContent = t; };
const day = (s) => s.slice(0, 10).split('-').reverse().join('/');
const NAMES = { socio: 'Socio', pionero: 'Pionero', honor: 'Socio de honor', confianza: 'De confianza' };
let people = [];

async function load() {
  const r = await api('/api/referencias/admin').catch(() => null);
  if (!r?.ok) { say('No se han podido cargar las cuentas. Inténtalo más tarde.'); return; }
  const d = await r.json(); people = d.people;
  $('#sum').textContent = `Pioneros: ${people.filter((p) => p.pionero).length} de ${d.max}. Socios: ${people.filter((p) => p.socio).length}, pagan un 20 % menos en regalos. De confianza: ${people.filter((p) => p.confianza).length}, lo que envían con su cuenta se publica al momento, salvo que las comprobaciones vean un conflicto. La lista va por orden de la primera aportación aprobada.`;
  $('#list').innerHTML = people.map((p, i) => `<article class="item${p.pionero || p.honor || p.socio || p.confianza ? ' live' : ''}"><b>${esc(p.name)}</b>
    <p class="meta">${p.n ? `${p.n} ${p.n === 1 ? 'aportación aprobada' : 'aportaciones aprobadas'} · la primera, el ${day(p.first)}` : 'Sin aportaciones aprobadas'}</p>
    <div class="acts">${Object.entries(NAMES).map(([k, t]) => `<button type="button" class="${p[k] ? 'ok' : ''}" data-i="${i}" data-k="${k}" aria-pressed="${p[k]}"${k === 'confianza' && !d.trust ? ' disabled title="Solo lo cambia quien es responsable"' : ''}>${p[k] ? '✓ ' : ''}${t}</button>`).join('')}</div></article>`).join('') || '<p class="empty">Todavía no hay cuentas.</p>';
}
$('#list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-k]');
  if (!b) return;
  const p = people[Number(b.dataset.i)], k = b.dataset.k, name = NAMES[k];
  if (!confirm(p[k] ? `¿Quitar «${name}» a ${p.name}?` : `¿Marcar a ${p.name} como «${name}»?${k === 'confianza' ? ' Lo que envíe a partir de ahora se publicará sin que nadie lo revise antes.' : ''}`)) return;
  b.disabled = true;
  const r = await api('/api/referencias/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uid: p.uid, kind: k, on: !p[k] }) }).catch(() => null);
  say(r?.ok ? 'Guardado.' : (await r?.json().catch(() => null))?.error || 'No se ha podido guardar.');
  await load();
});
gate('regalos', load);
