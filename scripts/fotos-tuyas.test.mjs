/** «Hay fotos nuevas tuyas»: una vez al día, a quien el equipo ha puesto en una foto. Functions reales, SQLite en memoria y sin red. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureTuyas, fotosDe, noSoyYo, setTuyasPref, textoTuyas, tuyasPref, tuyasTick, tuyasVisit } from '../functions/_lib/fotos-tuyas.js';
import { elegirFotos } from '../functions/_lib/foton.js';
import { setMailPref } from '../functions/_lib/companeros-avisos.js';
import { ensureLinks } from '../functions/_lib/links.js';
import { ensureAuth } from '../functions/_lib/auth.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { schema } from '../functions/_lib/push.js';
import { compose } from '../functions/_lib/mail.js';
import { EMAIL_TABLES, indexes, seal } from '../functions/_lib/emails.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', at = (d, h) => new Date(Date.UTC(2027, 0, d, h - 1)); // hora de Madrid
const foto = (n, x = {}) => ({ src: `https://lh3.googleusercontent.com/pw/${String(n).padStart(24, 'a')}`, w: 4000, h: 3000, t: Date.UTC(2026, 11, 20, 11, n), donde: 'Mijares', ...x });
const people = [{ id: 'f-sergi', name: 'Sergi Tur', publish: true }, { id: 'f-angel', name: 'Ángel Benedito', variants: ['Angel'], publish: true }, { id: 'f-eva', name: 'Eva Ros', variants: ['Eva'] }, { id: 'f-eva2', name: 'Eva Pi', variants: ['Eva'] }];
async function world(t) {
  const sql = new DatabaseSync(':memory:'), mails = [], pushes = [];
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) });
  const db = { prepare: (q) => make(q), batch: async (l) => { const r = []; for (const s of l) r.push(await s.run()); return r; } };
  const env = { DB: db, MAILJET_API_KEY: 'k', MAILJET_SECRET_KEY: 's', MAIL_FROM: 'info@packrafting.cat', EMAIL_SECRET: `1:${'x'.repeat(40)}` };
  await ensureAuth(db); await schema(db); await ensureLinks(db); await ensureTuyas(db); for (const q of EMAIL_TABLES) sql.exec(q);
  sql.prepare("INSERT INTO companions_admin (key, body) VALUES ('data', ?)").run(JSON.stringify({ companions: people }));
  for (const [id, role] of [['angel', 'user'], ['eva', 'user'], ['sergi', 'owner']]) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, ?, 'active', 1, NULL)").run(id, id, role); sql.prepare("INSERT INTO account_fichas VALUES (?, ?, 'team', '')").run(id, `f-${id}`);
    sql.prepare('INSERT INTO auth_emails (user_id, enc, idx, created) VALUES (?, ?, ?, 1)').run(id, await seal(env, `${id}@example.org`, id), (await indexes(env, `${id}@example.org`))[0]);
  }
  sql.exec("INSERT INTO subs (endpoint, uid, kinds) VALUES ('https://push.example/si', 'angel', 'companeros'), ('https://push.example/no', 'eva', 'tramos')");
  t.mock.method(globalThis, 'fetch', async (u, o) => { if (String(u).includes('mailjet')) { mails.push(JSON.parse(o.body).Messages[0]); return Response.json({ Messages: [{ Status: 'success' }] }); } pushes.push(String(u)); return new Response('', { status: 201 }); });
  t.mock.timers.enable({ apis: ['Date'], now: +at(4, 12) });
  const tick = async (d, h = 19) => { t.mock.timers.setTime(+at(d, h)); while (await tuyasTick(db, env, SITE, at(d, h))); };
  return { sql, db, env, mails, pushes, tick, pon: (n, quien, x = {}) => elegirFotos(db, { fotos: [foto(n)], quien, ...x }), to: () => mails.splice(0).map((m) => m.To[0].Email), bell: (u) => sql.prepare('SELECT m.title, m.body, m.url FROM avisos a JOIN messages m ON m.id = a.mid WHERE a.cid = ? ORDER BY a.mid').all(`u:${u}`).map((x) => ({ ...x })) };
}

test('una vez al día, todas juntas, por campana, push y email; sin nuevas, nada', async (t) => {
  const w = await world(t); await w.pon(1, ['Angel', 'Sergi Tur']); await w.pon(2, ['Ángel Benedito', 'Eva Ros']);
  await w.tick(4, 12); await w.tick(4, 22); assert.equal(w.bell('angel').length, 0, 'solo por la tarde');
  await w.tick(4); assert.deepEqual(w.bell('angel'), [{ title: '📸 Hay 2 fotos nuevas tuyas', body: 'Mijares, 20 de diciembre de 2026.', url: '/mi/#fotos-tuyas' }]);
  assert.equal(w.bell('eva')[0].title, '📸 Hay una foto nueva tuya'); assert.equal(w.bell('sergi').length, 0, 'al responsable, no'); assert.deepEqual(w.pushes, ['https://push.example/si']);
  assert.match(w.mails[0].Subject, /^Hay 2 fotos nuevas tuyas/); assert.match(w.mails[0].TextPart, /solo para recuperar la cuenta/, 'el primero explica el cambio'); assert.deepEqual(w.to(), ['angel@example.org', 'eva@example.org']);
  await w.pon(3, ['Angel']); await w.tick(4, 21); assert.equal(w.bell('angel').length, 1, 'la de después, mañana'); await w.tick(5); await w.tick(6);
  assert.deepEqual(w.bell('angel').map((x) => x.title), ['📸 Hay 2 fotos nuevas tuyas', '📸 Hay una foto nueva tuya']); assert.doesNotMatch(w.mails[0].TextPart, /solo para recuperar/);
});
test('no avisa de las descartadas, de las escondidas de la app, de las que se corrigen antes ni de un nombre de dos personas', async (t) => {
  const w = await world(t); await w.pon(1, ['Angel'], { nivel: -1 }); await w.pon(2, ['Angel']); await w.pon(2, []); await w.pon(3, ['Eva']); await w.pon(4, ['Angel'], { oculta: true });
  await elegirFotos(w.db, { fotos: [{ ...foto(5), t: foto(4).t }], quien: ['Angel'] }); // la escondida, en otro álbum
  await w.tick(4);
  assert.deepEqual([w.bell('angel').length, w.bell('eva').length, w.mails.length], [0, 0, 0]);
});
test('ve las suyas y «No soy yo» quita su nombre, y solo el suyo', async (t) => {
  const w = await world(t); await w.pon(1, ['Angel', 'Eva Ros']); await w.pon(2, ['Eva Ros']);
  assert.deepEqual((await fotosDe(w.db, 'angel')).fotos.map((f) => f.src), [foto(1).src]); assert.deepEqual(Object.keys((await fotosDe(w.db, 'angel')).fotos[0]), ['src', 'w', 'h', 't', 'donde'], 'sin decir quién más sale');
  assert.equal((await noSoyYo(w.db, 'angel', foto(2).src)).status, 404); assert.deepEqual(await noSoyYo(w.db, 'angel', foto(1).src), { ok: true });
  assert.equal((await fotosDe(w.db, 'angel')).fotos.length, 0); assert.equal((await fotosDe(w.db, 'eva')).fotos.length, 2);
  await w.pon(1, ['Angel', 'Eva Ros']); await w.tick(4); assert.equal(w.bell('angel').length, 0, 'aunque la vuelvan a poner'); assert.equal((await fotosDe(w.db, 'nadie')).fotos.length, 0);
});
test('el email se quita aparte, y borrar la cuenta lo borra todo', async (t) => {
  const w = await world(t); await w.pon(1, ['Angel', 'Eva Ros']); await setMailPref(w.db, 'angel', false, 'es'); assert.equal(await tuyasPref(w.db, 'angel'), false); await setTuyasPref(w.db, 'eva', false);
  await tuyasVisit(w.db, w.env, SITE, at(4, 20)); assert.equal(w.mails.length, 0); assert.equal(w.bell('angel').length + w.bell('eva').length, 2);
  await deleteAccount(w.db, 'eva'); for (const x of ['foto_tuya', 'foto_dia', 'mail_tuyas']) assert.equal(w.sql.prepare(`SELECT COUNT(*) AS n FROM ${x} WHERE uid = 'eva'`).get().n, 0, x);
});
test('textos: sitios resumidos, sin fecha, y el email en los seis idiomas', () => {
  const l = [1, 2, 3, 4, 5].map((n) => foto(n, { donde: `Río ${n}` })); assert.match(textoTuyas(l).body, /^Río 1, .* \/ Río 3, .* y 2 más\.$/); assert.equal(textoTuyas([foto(1, { t: null, donde: '' })]).body, 'Míralas en «Mi guía».');
  for (const x of ['es', 'en', 'ca', 'fr', 'it', 'pl']) { const m = compose('yourphotos', x, `${SITE}/mi/#fotos-tuyas`, { name: 'Ana <b>', trips: [{ place: 'Río <i>', day: '2026-05-03', n: 2 }], prefs: `${SITE}/mi/#cuenta`, first: true }); assert.ok(m.HTMLPart.includes('Ana &lt;b&gt;') && m.HTMLPart.includes('Río &lt;i&gt;'), x); assert.match(m.Subject, /2/); assert.doesNotMatch(m.TextPart + m.HTMLPart + m.Subject, /undefined|\{n\}/); }
});
