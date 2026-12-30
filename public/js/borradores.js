// /borradores/: votar qué artículos pendientes queremos antes. Ordena por votos (y luego por río).
import { enviar } from './humano.js?v=1';
import { cid } from './comunidad.js?v=7';

const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const coll = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const mine = () => { try { return new Set(JSON.parse(localStorage.getItem('rg-votes')) || []); } catch { return new Set(); } };
const saveMine = (set) => { try { localStorage.setItem('rg-votes', JSON.stringify([...set])); } catch { /* nada */ } };

function sortLists() {
  for (const ol of $$('[data-vote-list]')) {
    const items = $$('li', ol).sort((a, b) => (Number(b.dataset.vt || 0) - Number(a.dataset.vt || 0)) || coll.compare(a.dataset.r, b.dataset.r));
    ol.append(...items);
  }
}
function paint(li, on, n) {
  const b = li.querySelector('[data-vote]');
  b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on));
  if (n != null) { li.dataset.vt = n; b.querySelector('.cm-n').textContent = n; }
}

const my = mine();
for (const li of $$('li[data-id]')) paint(li, my.has(li.dataset.id));
fetch('/api/community/stats').then((r) => r.json()).then((st) => {
  for (const li of $$('li[data-id]')) paint(li, my.has(li.dataset.id), Math.max(st.v?.[li.dataset.id] || 0, my.has(li.dataset.id) ? 1 : 0)); // el suyo, aunque aún esté por revisar
  sortLists();
}).catch(() => {});

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-vote]');
  if (!b) return;
  const li = b.closest('li');
  const on = !b.classList.contains('is-on');
  b.disabled = true;
  const r = await enviar('/api/community/vote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sid: li.dataset.id, cid: cid(), on }) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  b.disabled = false;
  if (!r || !r.ok) { alert(j.error || 'No se ha podido votar ahora mismo.'); return; }
  const set = mine(); if (on) set.add(li.dataset.id); else set.delete(li.dataset.id); saveMine(set);
  paint(li, on, j.votes);
});

// Filtro de texto.
const input = document.getElementById('idx-q');
const out = document.getElementById('idx-n');
const total = out?.textContent;
input?.addEventListener('input', () => {
  const words = norm(input.value).split(/\s+/).filter(Boolean);
  let n = 0;
  for (const li of $$('li[data-q]')) { const ok = words.every((w) => li.dataset.q.includes(w)); li.hidden = !ok; if (ok) n++; }
  for (const g of $$('[data-group]')) g.hidden = !g.querySelector('li:not([hidden])');
  document.querySelector('.idx-empty').hidden = n > 0;
  out.textContent = words.length ? `${n} de ${total}` : total;
});
