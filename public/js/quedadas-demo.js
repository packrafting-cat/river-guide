// Demostración de /quedadas/ sin servidor: solo en localhost y en las vistas previas (*.pages.dev), con ?demo=1.
// Personas y quedadas inventadas. Nada sale del navegador; lo que se cambia se pierde al recargar.
import { coincide, plusDays, readAnswer, readMeet, readWant, todayIn } from './quedadas-modelo.js?v=3';

const HERE = /^(localhost|127\.0\.0\.1)$|\.pages\.dev$/.test(location.hostname), KEY = 'rg-quedadas-demo';
/** Se queda puesta en la pestaña, para verla también en el mapa y en las fichas. */
export function demoOn() {
  if (!HERE) return false;
  try { const q = new URLSearchParams(location.search).get('demo'); if (q) sessionStorage.setItem(KEY, q); return sessionStorage.getItem(KEY) === '1'; } catch { return false; }
}
const today = todayIn(), sat = plusDays(today, ((6 - new Date(`${today}T12:00:00Z`).getUTCDay() + 7) % 7) || 7);
const who = (k, name, more = {}) => ({ k, name, answer: 'yes', lead: false, me: false, car: 0, seats: 0, ride: 0, lend: '', need: '', came: null, ...more });
const base = { map: '', note: '', who: 'todos', gear: '', cars: 0, lending: 0, level: 0, confirmed: false, status: 'open', mine: false };
let next = 10;
const meets = [
  { ...base, id: 1, sid: 'esera-campo-silla', river: 'Ésera', section: 'Campo-Silla', region: 'Aragón', grade: 'II-III', day: sat, time: '10:00', place: 'Playa de Campo', map: 'https://www.google.com/maps/search/?api=1&query=42.4117,0.3934', note: 'Bajada tranquila y comida después en el pueblo.', level: 2, gear: 'casco y chaleco', cars: 1, lending: 1, lead: 'Marta',
    people: [who(1, 'Marta', { lead: true, car: 1, seats: 2 }), who(2, 'Pol', { ride: 1 }), who(3, 'Iris', { lend: 'un neopreno M' }), who(4, 'Nil', { answer: 'maybe' })] },
  { ...base, id: 2, sid: 'esera-despues-piramides-perrarua', river: 'Ésera', section: 'Despues Piramides - Perrarua', region: 'Aragón', grade: 'III-IV', day: plusDays(sat, 7), time: '', place: '', who: 'socios', status: 'sure', lead: 'Pol', people: [who(5, 'Pol', { lead: true }), who(6, 'Marta')] },
  { ...base, id: 3, sid: 'esera-campo-silla', river: 'Ésera', section: 'Campo-Silla', region: 'Aragón', grade: 'II-III', day: plusDays(today, -1), time: '10:00', place: 'Playa de Campo', mine: true, lead: 'Tú', people: [who(7, 'Tú', { lead: true, me: true }), who(8, 'Iris'), who(9, 'Nil')] },
];
/** Cuentas que se pueden añadir. */
const accounts = [[101, 'Aina'], [102, 'Biel', 'Biel Serra'], [103, 'Marina'], [104, 'rius87', 'Marc Oliva']];
let blocked = [];
let wants = [{ id: 1, name: 'Iris', start: sat, end: plusDays(sat, 1), zone: 'Cataluña', note: 'Algo de grado II', mine: false }];
export let role = 'socio';
export const setRole = (r) => { role = r; };

const meOf = (m) => m.people.find((p) => p.me);
const view = (m) => { const p = meOf(m); return { ...m, ...(p ? {} : { place: '', map: '', hidden: !!(m.place || m.map) }), mod: role === 'equipo' && !m.mine, out: false, me: p ? { ...p } : null }; };
const bare = ({ id, sid, river, section, region, kind, grade, day, level, status }) => ({ id, sid, river, section, region, kind, grade, day, level, status });
const fail = (error) => { throw new Error(error); };
export const demoNext = () => meets.filter((m) => m.day >= today && ['open', 'sure'].includes(m.status)).sort((a, b) => a.day.localeCompare(b.day)).map(bare);

/** Como /api/quedadas, con las mismas comprobaciones (js/quedadas-modelo.js). */
export async function demoCall(path, method, body, index) {
  const [a = '', b = ''] = path.split('/'), m = meets.find((x) => x.id === Number(a)), member = role === 'socio', mod = role === 'equipo', direct = member || mod;
  if (b.startsWith('gente')) {
    const key = (v) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (method === 'GET') { const t = key(new URLSearchParams(b.split('?')[1]).get('q')); return { list: accounts.filter(([, n, f = '']) => key(`${n} ${f}`).includes(t) && !m.people.some((p) => p.name === n)).map(([k, name, ficha = '']) => ({ k, name, ficha })) }; }
    m.people.push(who(next++, body.name)); return {};
  }
  if (method === 'GET') {
    const off = (n) => blocked.some((x) => x.name === n), leadName = (x) => x.people.find((p) => p.lead)?.name;
    const wait = meets.filter((x) => x.status === 'pending' && x.day >= today && (mod || x.mine));
    const list = meets.filter((x) => x.day >= today && !['done', 'pending', 'rejected'].includes(x.status) && !off(leadName(x))).sort((x, y) => x.day.localeCompare(y.day));
    return role === 'fuera' ? { me: null, list: list.map(bare), recent: [], wants: [] } : { me: { member, direct, group: 'https://chat.whatsapp.com/' }, pending: wait.map((x) => (mod ? { ...view({ ...x, mine: false }), place: x.place, map: x.map, hidden: false, mod: true } : view(x))), list: list.map(view).map((x) => ({ ...x, people: x.people.filter((p) => !off(p.name)) })), recent: meets.filter((x) => !list.includes(x) && !['pending', 'rejected'].includes(x.status) && meOf(x)).map(view), wants: member ? wants.filter((x) => !off(x.name)) : [], blocked };
  }
  if (a === 'bloqueos') {
    if (method === 'DELETE') { blocked = blocked.filter((x) => x.id !== Number(b)); return {}; }
    const name = body.want ? wants.find((x) => x.id === body.want).name : meets.find((x) => x.id === body.meet).people.find((p) => p.k === body.who).name;
    blocked.push({ id: next++, name }); return {};
  }
  if (a === 'ganas') {
    if (method === 'DELETE') { wants = wants.filter((x) => x.id !== Number(b)); return {}; }
    const { w, error } = readWant(body, today); if (error) fail(error);
    const match = wants.filter((x) => !x.mine && coincide(x, w)).length; wants.push({ ...w, id: next++, name: 'Tú', mine: true }); return { match };
  }
  if (!a || (m && method === 'PUT')) {
    const { m: x, error } = readMeet(body, today); if (error) fail(error);
    if (m) { Object.assign(m, x); return {}; }
    const s = index.find((i) => i.id === body.sid); if (!s) fail('Elige un tramo de la lista.');
    const id = next++; meets.push({ ...base, ...x, status: direct ? 'open' : 'pending', id, sid: s.id, river: s.r, section: s.s, region: s.rg || '', kind: s.t, grade: s.g || '', mine: true, lead: 'Tú', people: [who(next++, 'Tú', { lead: true, me: true })] }); return { id, pending: !direct };
  }
  if (b === 'revision') m.status = body.ok ? 'open' : 'rejected';
  if (b === 'estado') m.status = m.status === 'pending' ? 'rejected' : body.status;
  if (b === 'fuera') m.people = m.people.filter((p) => p.k !== body.who);
  if (b === 'asistencia') { m.people.forEach((p) => { p.came = body.who.includes(p.k) ? 1 : 0; }); m.confirmed = true; m.status = 'done'; }
  if (b === 'ir' && method === 'DELETE') m.people = m.people.filter((p) => !p.me);
  else if (b === 'ir') {
    if (m.who === 'socios' && !member) fail('Esta quedada es solo para socios.');
    const { a: x, error } = readAnswer(m.mine ? { ...body, answer: 'yes', ready: true } : body, m); if (error) fail(error);
    const p = meOf(m); if (p) Object.assign(p, x); else m.people.push(who(next++, 'Tú', { ...x, me: true }));
  }
  return {};
}
