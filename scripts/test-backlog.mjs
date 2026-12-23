/** API del backlog con SQLite en memoria (adaptador D1). Node >=22.13. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/backlog/[[path]].js';
import { parseBacklog } from '../functions/_lib/backlog-import.js';
import { toHtml } from '../public/admin/backlog/markdown.js';

function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v),
    first: async () => sql.prepare(q).get(...args) ?? null,
    all: async () => ({ results: sql.prepare(q).all(...args) }),
    run: async () => sql.prepare(q).run(...args),
  });
  return { prepare: (q) => make(q), batch: async (l) => { for (const s of l) await s.run(); } };
}
const env = () => ({ DB: d1(), ADMIN_TOKEN: 'secreto-de-prueba' });
async function call(e, method, path = '', body, tok = 'secreto-de-prueba') {
  const r = await onRequest({ env: e, params: { path: path.split('?')[0].split('/').filter(Boolean) }, request: new Request(`https://t.example/api/backlog/${path}`, { method, headers: tok ? { authorization: `Bearer ${tok}` } : {}, body: body && JSON.stringify(body) }) });
  return { s: r.status, j: await r.json() };
}

test('sin la clave no se lee ni se escribe nada', async () => {
  const e = env();
  for (const tok of ['', 'otra', 'secreto-de-pruebX']) for (const [m, p] of [['GET', ''], ['POST', ''], ['POST', 'import'], ['PUT', '1'], ['DELETE', '1?rev=1']]) {
    const r = await call(e, m, p, m === 'POST' || m === 'PUT' ? { title: 'x' } : undefined, tok);
    assert.equal(r.s, 401); assert.deepEqual(Object.keys(r.j), ['error']);
  }
  assert.equal((await call({ DB: d1() }, 'GET')).s, 503);
});

test('crear, cambiar, conflicto y borrar', async () => {
  const e = env();
  const { s, j } = await call(e, 'POST', '', { title: ' Tarea ', by: 'Ana' });
  assert.equal(s, 201); assert.equal(j.task.title, 'Tarea'); assert.equal(j.task.status, 'todo');
  const up = await call(e, 'PUT', '1', { status: 'doing', owner: 'Ana', rev: 1 });
  assert.equal(up.j.task.rev, 2); assert.equal(up.j.task.title, 'Tarea');
  const c = await call(e, 'PUT', '1', { title: 'Pisada', rev: 1 });
  assert.equal(c.s, 409); assert.equal(c.j.task.title, 'Tarea');
  assert.equal((await call(e, 'DELETE', '1?rev=1')).s, 409);
  assert.equal((await call(e, 'PUT', '1', { status: 'raro', rev: 2 })).s, 400);
  assert.equal((await call(e, 'POST', '', { title: '  ' })).s, 400);
  assert.equal((await call(e, 'DELETE', '1?rev=2')).s, 200);
  assert.deepEqual((await call(e, 'GET')).j.tasks, []);
});

test('importar Markdown sin repetir', async () => {
  const e = env();
  const text = '# B\n\n## Bloqueado\n\n- [ ] **Uno**: falta `CLAVE\\_X`\n\n## Pendiente de hacer\n\n- [ ] **Dos**: a\n  - punto\n- [x] **Tres**\n\nTexto suelto\n- [ ] Cuatro\n';
  assert.deepEqual(parseBacklog(text).map((t) => [t.title, t.body, t.status]), [['Uno', 'falta `CLAVE_X`', 'blocked'], ['Dos', 'a\n- punto', 'todo'], ['Tres', '', 'done'], ['Cuatro', '', 'todo']]);
  assert.deepEqual((await call(e, 'POST', 'import', { text })).j, { added: 4, skipped: 0 });
  assert.deepEqual((await call(e, 'POST', 'import', { text })).j, { added: 0, skipped: 4 });
  assert.equal((await call(e, 'POST', 'import', { text: 'nada' })).s, 400);
});

test('documento Markdown: se lee con acceso, se puede reimportar igual y no deja pasar HTML', async () => {
  const e = env();
  const tasks = [['Uno', 'falta `CLAVE_X`', 'blocked'], ['Dos', '- a\n- b\n**Luego**\n1. c', 'todo'], ['Tres', '', 'doing'], ['Cuatro <img src=x onerror=1>', 'ver https://a.es/x, y [b](https://b.es)', 'done']];
  for (const [title, body, status] of tasks) await call(e, 'POST', '', { title, body, status });
  const get = (tok) => onRequest({ env: e, params: { path: ['md'] }, request: new Request('https://t.example/api/backlog/md', { headers: tok ? { authorization: `Bearer ${tok}` } : {} }) });
  assert.equal((await get('')).status, 401);
  const r = await get('secreto-de-prueba'), md = await r.text();
  assert.match(r.headers.get('content-type'), /^text\/plain/); assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(parseBacklog(md).map((t) => [t.title, t.body, t.status]), [tasks[0], tasks[2], tasks[1], tasks[3]]);
  const html = toHtml(md);
  assert.ok(!html.includes('<img')); assert.match(html, /<ul><li>a<\/li><li>b<\/li><\/ul><p><b>Luego<\/b><\/p><ol><li>c<\/li><\/ol>/);
  assert.match(html, /<a href="https:\/\/a\.es\/x"[^>]*>https:\/\/a\.es\/x<\/a>,/);
});
