// «Yo estuve» en una expedición: uno o varios días de una vez. Usa el «Yo también estuve» del Remanso (el-rio-estuve.js): cada día es
// un descenso que revisa el equipo y, al aprobarlo, la persona sale en ese día y suma en su perfil.
import { ask, openJoin } from './el-rio-estuve.js?v=1';
import { listOf, outings, shortDay } from './el-rio-modelo.js';
import { joinRest, tripPosts } from './expedicion-modelo.js?v=3';
import { getMe } from './me.js?v=2';
import { photoOf } from './cabecera-modelo.js';
import { T, ready } from './idioma.js';

const KEY = 'rg-estuve';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const joined = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const keep = (id, name) => { try { localStorage.setItem(KEY, JSON.stringify({ ...joined(), [id]: name })); } catch { /* sin almacenamiento */ } };
const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
let data;
const load = () => (data ||= Promise.all([get('/data/calendar.json'), get('/data/companeros.json'), get('/api/companions/public-photos'), ready]).then(([cal, people, photos]) => {
  if (!cal || !people) { data = null; throw new Error('sin datos'); }
  const list = people.map((p) => ({ ...p, avatar: photoOf(p.id, people, photos || {}) }));
  return { people: list, posts: outings(cal, list) };
}));
const face = (p, cls = '') => `<span class="exp-av ${cls}" aria-hidden="true">${p.avatar ? `<img src="${esc(p.avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc(p.name.trim()[0].toUpperCase())}</span>`;

/** one: { d, id } de un solo día, o null para elegirlos. onJoin(ids de salida) */
export async function start({ log, name: trip, one = null, onJoin = () => {} }) {
  const { people, posts } = await load(), me = getMe(), all = tripPosts(posts, log), was = joined();
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }), label = (o) => `${listOf(o.rivers)}, ${shortDay(o.d, today)}`;
  const go = async (chosen) => {
    const [o, ...rest] = chosen, first = await ask(o, {}, '');
    await openJoin({ o: { ...o, rivers: [...new Set(chosen.flatMap((c) => c.rivers))] }, where: chosen.length > 1 ? `${trip} · ${T('{n} días', { n: chosen.length })}` : label(o), people, posts, face, me, demo: '', first, start: '', name: '', volver: 'Volver a la expedición', onJoin: async (name) => {
      onJoin([o.id]);
      if (!rest.length) return;
      const p = people.find((x) => x.name === name), who = first.ok ? {} : p ? { person: p.id } : { name };
      const { failed } = await joinRest(rest, who, (x, w) => ask(x, w, ''), (x) => { keep(x.id, name); onJoin([x.id]); });
      if (failed.length) alert(`${T('No se han podido enviar estos días:')} ${failed.map(label).join('; ')}. ${T('Prueba otra vez dentro de un rato.')}`);
    } });
  };
  if (one) { const o = tripPosts(posts, [one])[0]; if (!o) return false; await go([o]); return true; }
  if (!all.length) return false;
  if (all.length === 1) { await go(all); return true; }
  const d = document.createElement('dialog');
  d.className = 'cm-dialog exp-was';
  d.innerHTML = `<form method="dialog" class="cm-close"><button aria-label="Cerrar">×</button></form><h2>¿Qué días estuviste?</h2><form class="exp-was-f">${all.map((o) => { const y = o.who.includes(me), s = was[o.id]; return `<label><input type="checkbox" value="${esc(o.id)}"${y || s ? ' disabled' : ' checked'}><span><b>${esc(shortDay(o.d, today))}</b> · ${esc(listOf(o.rivers))}${y ? ` <small>${T('Ya sales')}</small>` : s ? ` <small>${T('✓ Enviado')}</small>` : ''}</span></label>`; }).join('')}<p class="cm-msg" role="alert"></p><button type="submit" class="btn primary">Seguir</button></form>`;
  document.body.append(d); d.onclose = () => d.remove(); d.showModal();
  d.querySelector('.exp-was-f').onsubmit = (e) => {
    e.preventDefault();
    const ids = [...d.querySelectorAll('input:checked:not(:disabled)')].map((x) => x.value);
    if (!ids.length) { d.querySelector('.cm-msg').textContent = T('Marca al menos un día.'); return; }
    d.close(); go(all.filter((o) => ids.includes(o.id)));
  };
  return true;
}
