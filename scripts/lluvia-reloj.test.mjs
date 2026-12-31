import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
function load({ token = 'x', code = 204, triggers = [] } = {}) {
  const calls = [], list = triggers.map((name) => ({ getHandlerFunction: () => name }));
  const ScriptApp = {
    getProjectTriggers: () => [...list],
    deleteTrigger: (t) => list.splice(list.indexOf(t), 1),
    newTrigger: (name) => ({ timeBased: () => ({ everyHours: (h) => ({ create: () => { assert.equal(h, 1); list.push({ getHandlerFunction: () => name }); } }) }) }),
  };
  const gs = new Function('ScriptApp', 'PropertiesService', 'UrlFetchApp', 'console', `${read('scripts/apps-script/lluvia-cada-hora.gs')}; return { riverGuideInstalarLluvia, riverGuideLluvia };`)(
    ScriptApp, { getScriptProperties: () => ({ getProperty: (k) => (k === 'GITHUB_TOKEN' ? token : null) }) },
    { fetch: (url, o) => { calls.push({ url, ...o }); return { getResponseCode: () => code }; } }, { log() {} });
  return { gs, calls, names: () => list.map((t) => t.getHandlerFunction()) };
}

test('Lluvia: instalar avisa una vez y deja un solo activador, sin tocar los demás', () => {
  const x = load({ triggers: ['riverGuideOnEdit', 'riverGuideLluvia'] });
  x.gs.riverGuideInstalarLluvia();
  assert.deepEqual(x.names(), ['riverGuideOnEdit', 'riverGuideLluvia']);
  assert.equal(x.calls.length, 1);
  assert.equal(x.calls[0].headers.Authorization, 'Bearer x');
});

test('Radar: el script de la hoja avisa con lo que escucha su workflow, cada 10 minutos', () => {
  const calls = [], made = [], gs = new Function('ScriptApp', 'PropertiesService', 'UrlFetchApp', 'console', `${read('scripts/apps-script/radar-cada-10-min.gs')}; return riverGuideInstalarRadar;`)(
    { getProjectTriggers: () => [], newTrigger: (name) => ({ timeBased: () => ({ everyMinutes: (m) => ({ create: () => made.push([name, m]) }) }) }) },
    { getScriptProperties: () => ({ getProperty: () => 'x' }) }, { fetch: (u, o) => { calls.push(o); return { getResponseCode: () => 204 }; } }, { log() {} });
  gs(); assert.deepEqual(made, [['riverGuideRadar', 10]]);
  assert.match(read('.github/workflows/radar.yml'), new RegExp(`types: \\[${JSON.parse(calls[0].payload).event_type}\\]`));
});

test('Lluvia: sin clave o con un error de GitHub, falla a la vista y no instala nada', () => {
  for (const o of [{ token: null }, { code: 401 }]) {
    const x = load(o);
    assert.throws(() => x.gs.riverGuideInstalarLluvia());
    assert.deepEqual(x.names(), []);
  }
});

test('Lluvia: el aviso del script es el que escucha el workflow, y el horario de GitHub sigue de respaldo', () => {
  const x = load(), yml = read('.github/workflows/lluvia.yml');
  x.gs.riverGuideLluvia();
  const type = JSON.parse(x.calls[0].payload).event_type;
  assert.match(yml, new RegExp(`repository_dispatch:\\s+types: \\[${type}\\]`));
  assert.match(yml, /cron: '23 \* \* \* \*'/);
  assert.doesNotMatch(read('.github/workflows/sync-data.yml'), new RegExp(`types: \\[.*\\b${type}\\b`));
});
