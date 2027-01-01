/** Polaco: plurales, fechas, textos completos y límites de Cloudflare que tocan los idiomas. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { LANGS, makeTranslator, pluralForm, prefixPath } from '../public/js/i18n-core.js';
import { compose } from '../functions/_lib/mail.js';
import { isHazard } from '../public/js/review-checks.js';

const at = (f) => new URL(`../${f}`, import.meta.url), json = (f) => JSON.parse(readFileSync(at(f), 'utf8'));
const dict = json('public/i18n/pl.json'), pl = makeTranslator(dict);

test('plural polaco: 1 odcinek, 2 odcinki, 5 odcinków', () => {
  for (const [n, f] of [['1', 0], ['2', 1], ['4', 1], ['5', 2], ['12', 2], ['14', 2], ['22', 1], ['0', 2], ['21', 2], ['1.112', 2], ['1.124', 1], ['3,5', 2]]) assert.equal(pluralForm(n), f, n);
  for (const [es, want] of [['1 tramo', '1 odcinek'], ['3 tramos', '3 odcinki'], ['12 tramos', '12 odcinków'], ['1.122 tramos', '1.122 odcinki']]) assert.equal(pl.text(es), want);
});
test('los meses van en genitivo dentro de una fecha', () => {
  assert.equal(pl.text('24 de diciembre de 2026'), '24 grudnia 2026');
  assert.equal(pl.text('Descensos del 3 de mayo de 2025'), 'Spływy z 3 maja 2025');
  assert.equal(pl.text('diciembre de 2026'), 'grudzień 2026');
});
test('cada patrón en polaco usa los mismos huecos que en castellano', () => {
  const holes = (s) => [...new Set([...s.matchAll(/\{([nmxyz])(?=[:}])/g)].map((m) => m[1]))].sort().join('');
  for (const [k, v] of Object.entries(dict)) if (k.startsWith('~')) assert.equal(holes(v), holes(k), k);
});
test('un texto nuevo de la interfaz necesita también el polaco', async () => {
  const known = { ...json('i18n/pl/interfaz.json'), ...json('i18n/pl/hoja.json') };
  for (const f of ['ui', 'ui2', 'ui3', 'proponer', 'privacidad', 'places', 'wrapped', 'remanso', 'caracter', 'material']) for (const row of (await import(`../i18n/${f}.mjs`)).default) assert.ok(row[5] || known[row[0]], `falta en i18n/pl/interfaz.json: ${row[0]}`);
});
test('cada idioma tiene su carpeta de rutas y los enlaces llevan prefijo', () => {
  for (const l of LANGS.filter((x) => x !== 'es')) assert.ok(existsSync(at(`functions/${l}/[[path]].js`)), l);
  assert.equal(prefixPath('/rios/', 'pl'), '/pl/rios/');
  assert.equal(prefixPath('/pl/rios/', 'pl'), '/pl/rios/');
  assert.equal(prefixPath('/sitemap-pl.xml', 'pl'), '/sitemap-pl.xml');
});
test('emails y avisos de peligro en polaco', () => {
  assert.match(compose('verify', 'pl', 'https://x/').TextPart, /odzyskać/);
  for (const t of ['Drzewo w poprzek', 'Kłoda za mostem', 'silny odwój', 'jaz bez przejścia', 'Syfon po lewej']) assert.ok(isHazard(t), t);
  for (const t of ['jazda próbna', 'ładny krajobraz']) assert.ok(!isHazard(t), t);
});
test('ningún archivo del sitemap pasa del límite de Cloudflare Pages (25 MiB) ni el _redirects de 2.000 líneas', () => {
  const files = readdirSync(at('public/')).filter((f) => /^sitemap.*\.xml$/.test(f));
  assert.equal(files.length, LANGS.length + 1);
  for (const f of files) assert.ok(statSync(at(`public/${f}`)).size < 20 * 1024 * 1024, f);
  for (const l of LANGS) assert.ok(readFileSync(at('public/sitemap.xml'), 'utf8').includes(`/sitemap-${l}.xml`), l);
  assert.ok(readFileSync(at('public/_redirects'), 'utf8').split('\n').length < 2000);
});
