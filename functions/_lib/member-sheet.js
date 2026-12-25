/** Bandeja de revisión: cifrada, separada de socios y sin crear cuentas ni enviar invitaciones. */
import { indexes, normalizeEmail, open, seal } from './emails.js';

const KEY = 'member-sheet-v1', TTL = 7 * 86400_000;
async function ensure(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS member_sheet_review (id TEXT PRIMARY KEY, enc TEXT NOT NULL, updated INTEGER NOT NULL)').run();
}
export function normalizeMemberSheet(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 500) return null;
  const seen = new Set(), people = [];
  for (const row of rows) {
    const name = typeof row?.name === 'string' ? row.name.trim() : '', email = normalizeEmail(row?.email);
    if (!name || name.length > 60 || !email || seen.has(email)) return null;
    seen.add(email);
    const n = row.number;
    people.push({ name, email, number: Number.isInteger(n) && n > 0 && n < 100000 ? n : null, paid: row.paid === true });
  }
  return people;
}
export async function saveMemberSheet(db, env, people, now = Date.now()) {
  await ensure(db);
  const enc = await seal(env, JSON.stringify(people), KEY);
  await db.prepare('INSERT INTO member_sheet_review (id, enc, updated) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET enc = excluded.enc, updated = excluded.updated').bind(KEY, enc, now).run();
  const saved = await db.prepare('SELECT enc, updated FROM member_sheet_review WHERE id = ?').bind(KEY).first();
  if (saved?.enc !== enc) throw Error('No se confirmó la escritura');
}
export async function memberSheetReview(db, env, now = Date.now()) {
  await ensure(db);
  const saved = await db.prepare('SELECT enc, updated FROM member_sheet_review WHERE id = ?').bind(KEY).first();
  if (!saved) return { people: [], updated: null };
  if (now - saved.updated > TTL) return { people: [], updated: new Date(saved.updated).toISOString(), stale: true };
  const people = JSON.parse(await open(env, saved.enc, KEY));
  // La consulta se hace solo desde members(), después de autenticar al responsable y crear la tabla socios.
  const { results } = await db.prepare('SELECT idx FROM socios').all();
  const existing = new Set(results.map(r => r.idx));
  const pending = [];
  for (const p of people) {
    if (!(await indexes(env, p.email)).some(idx => existing.has(idx))) pending.push(p);
  }
  return { people: pending, updated: new Date(saved.updated).toISOString() };
}
