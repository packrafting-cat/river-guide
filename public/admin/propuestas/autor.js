// Quién envió una propuesta sin cuenta: lista de cuentas, socios y compañeros para asignársela. API: /api/propuestas/personas y /<id>/autor.
import { api, can } from '/admin/session.js?v=1';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const TAG = { account: ['Con cuenta', 't-approved'], invited: ['Sin aceptar la invitación', 't-pending'], none: ['Sin cuenta', ''] };
const ORDER = ['account', 'invited', 'none'];
const AFTER = {
  account: 'La verá en su «Mi guía», con las gotas si se añade a la guía, y podrás escribirle.',
  invited: 'Todavía no ha aceptado la invitación. En cuanto la acepte, la ruta pasará a su cuenta. Mientras tanto puedes dejarle preguntas preparadas.',
  none: 'No tiene cuenta: quedará apuntado quién es, pero no se le podrá escribir desde aquí.',
};
const tag = (s) => `<span class="tag ${TAG[s][1]}">${TAG[s][0]}</span>`;

/** Con lo escrito, por principio de palabra; sin nada escrito, primero quien se parece al nombre que puso. Después, quien tiene cuenta. */
export function find(people, q, typed = '') {
  const want = plain(q).split(/\s+/).filter(Boolean), like = plain(typed).split(/\s+/).filter((w) => w.length > 2);
  const hit = (p, list) => { const n = ` ${plain([p.name, ...(p.also || [])].join(' '))}`; return list.filter((w) => n.includes(` ${w}`)).length; };
  return people.filter((p) => hit(p, want) === want.length)
    .map((p) => ({ p, n: want.length ? 0 : hit(p, like) }))
    .sort((a, b) => b.n - a.n || ORDER.indexOf(a.p.state) - ORDER.indexOf(b.p.state) || a.p.name.localeCompare(b.p.name, 'es')).map((x) => x.p);
}

/** Lo que va encima de las preguntas: por qué no se le puede escribir, quién es y el selector. */
export function authorHtml(p) {
  const boss = can('accesos'), pick = (label, open) => (boss ? `<details class="au-pick"${open ? ' open' : ''}><summary>${label}</summary>
    <input type="search" data-q placeholder="Buscar por nombre" aria-label="Buscar por nombre" autocomplete="off"><div class="au-list" data-people><p class="empty">Cargando…</p></div></details>` : '');
  if (p.by) return `<p class="au-who">Autor asignado: <b>${esc(p.by.name)}</b> ${tag(p.by.state)}${boss ? ' <button type="button" data-unassign>Quitar</button>' : ''}</p>
    ${p.by.state === 'account' ? '' : `<small>${p.by.state === 'invited' ? 'Cuando acepte la invitación, la ruta pasará a su cuenta, con las preguntas que le dejes.' : 'No tiene cuenta: no se le puede escribir desde aquí.'}</small>`}${pick('Cambiar de persona', false)}`;
  if (!p.canAssign) return '';
  if (p.from) return pick('¿Sabes quién es? Asignar a una persona', false);
  return `<p class="empty">La envió sin cuenta y sin identificador: aquí no se le puede escribir.${boss ? '' : ' Si sabes quién es, una persona responsable puede asignársela.'}</p>${pick('¿Sabes quién es? Asígnasela', true)}`;
}

let loaded = null;
/** done(cambios, texto): tras asignar o quitar. */
export function mountAuthor(el, { p, say, done }) {
  const send = async (key, text) => {
    const r = await api(`/api/propuestas/${p.id}/autor`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) { loaded = null; say(d?.error || 'No se ha podido asignar.', true); return false; }
    await done(d, text); return true;
  };
  const off = el.querySelector('[data-unassign]');
  if (off) off.onclick = async () => {
    if (!confirm(`¿Quitar a ${p.by.name} como autor?${p.by.state === 'account' ? '\n\nDejará de ver la propuesta en su «Mi guía» y se retiran las preguntas sin responder.' : p.by.state === 'invited' ? '\n\nSe retiran las preguntas que le hayas dejado preparadas.' : ''}`)) return;
    off.disabled = true; if (!await send(null, 'Autor quitado.')) off.disabled = false;
  };
  const box = el.querySelector('.au-pick'); if (!box) return;
  const list = box.querySelector('[data-people]'), q = box.querySelector('[data-q]'); let people = [];
  const draw = () => {
    const out = find(people, q.value, p.name);
    list.innerHTML = out.map((x) => `<button type="button" data-key="${esc(x.key)}"><span><b>${esc(x.name)}</b>${x.also ? ` <small>${esc(x.also.join(' · '))}</small>` : ''}</span><span>${x.socio ? '<span class="tag">Socio</span>' : ''}${tag(x.state)}</span></button>`).join('') || '<p class="empty">Nadie con ese nombre.</p>';
  };
  const load = async () => {
    loaded ||= api('/api/propuestas/personas').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const d = await loaded;
    if (!d) { loaded = null; list.innerHTML = '<p class="empty">No se ha podido leer la lista. Cierra este apartado y vuelve a abrirlo.</p>'; return; }
    people = d.people; draw();
  };
  if (box.open) load(); else box.ontoggle = () => { if (box.open && !people.length) load(); };
  q.oninput = draw;
  list.onclick = async (e) => {
    const b = e.target.closest('[data-key]'), x = b && people.find((y) => y.key === b.dataset.key);
    if (!x || !confirm(`¿Asignar esta propuesta a ${x.name}?\n\n${AFTER[x.state]}`)) return;
    b.disabled = true; if (!await send(x.key, `Asignada a ${x.name}.`)) b.disabled = false;
  };
}
