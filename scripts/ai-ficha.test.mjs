// Respuesta de la IA que rellena la ficha. node --test scripts/ai-ficha.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AI_KEYS, AI_SCHEMA, askFicha, asWritten, checkRiver, findFields } from '../functions/_lib/ai-ficha.js';

test('findFields: ficha directa, envuelta, en lista y vacía', () => {
  assert.equal(findFields({ river: 'Ter', km: 11 }).km, 11);
  assert.equal(findFields({ ficha: { river: 'Ter' } }).river, 'Ter');
  assert.equal(findFields([{ river: 'Ter' }]).river, 'Ter');
  assert.equal(findFields({ river: 'Ter', highlights: ['Presa', 'Sifón'] }).highlights, 'Presa; Sifón');
  assert.deepEqual(Object.keys(findFields({ river: 'Ter', otra: 'x', km: null })), ['river']);
  for (const x of [{}, null, { river: ' ' }, { a: { b: { c: { river: 'Ter' } } } }]) assert.equal(findFields(x), null);
});

test('askFicha: si el esquema falla o viene vacío, lo intenta en modo libre; si no hay nada, lo dice', async () => {
  const runs = (list) => { const seen = []; return [seen, async (f) => { seen.push(f.type); const x = list.shift(); if (x instanceof Error) throw x; return { response: x }; }]; };
  let [seen, run] = runs([{ river: 'Ter' }]);
  assert.equal((await askFicha(run)).river, 'Ter'); assert.deepEqual(seen, ['json_schema']);
  [seen, run] = runs([new Error('JSON Mode'), 'Aquí va: {"river":"Ter"}']);
  assert.equal((await askFicha(run)).river, 'Ter'); assert.deepEqual(seen, ['json_schema', 'json_object']);
  [seen, run] = runs([{}, {}]);
  assert.equal(await askFicha(run), null);
  [seen, run] = runs([new Error('uno'), new Error('sin cuota')]);
  await assert.rejects(askFicha(run), /sin cuota/);
});

test('las claves del esquema son las que piden las instrucciones', async () => {
  const src = await readFile(new URL('../functions/api/propuestas/[[path]].js', import.meta.url), 'utf8');
  const asked = src.match(/no inventes\):\n\s*([\w, ]+)\./)[1].split(',').map((x) => x.trim());
  assert.deepEqual(asked, AI_KEYS);
  assert.deepEqual(AI_SCHEMA.json_schema.required, AI_KEYS);
});

test('checkRiver: el río tiene que estar en lo que ha escrito la persona', () => {
  const river = (r, t) => checkRiver({ river: r, km: '9' }, t).river;
  assert.equal(river('Galligants', 'Bajamos el río Ter de Sant Joan a Ripoll'), 'Ter');
  assert.equal(river('Andre', 'Baixada del Ter de Sant Joan a Ripoll'), undefined);
  assert.equal(river('Esera', 'Tramo del Ésera de Campo a Santaliestra'), 'Ésera');
  assert.equal(river('Río Cinca', 'Río Cinca de Aínsa a Ligüerre'), 'Cinca');
  assert.equal(river('noguera pallaresa', 'Vam baixar la Noguera Pallaresa'), 'Noguera Pallaresa');
  assert.equal(river('X', 'bajamos el río Noguera Ribagorzana en mayo'), 'Noguera Ribagorzana');
  assert.equal(river('X', 'bajamos el río en mayo'), undefined);
  assert.equal(asWritten('Ter', 'terreno y el Terreno'), '');
  assert.equal(checkRiver({ river: 'Andre', km: '9' }, 'nada').km, '9');
  assert.deepEqual(checkRiver({ km: '9' }, 'río Ter'), { km: '9' });
});
