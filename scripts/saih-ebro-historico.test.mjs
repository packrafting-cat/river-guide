import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAll, parseCsv } from './saih-ebro-historico.mjs';

const H = (u) => `FECHA_GRUPO;MINIMO (${u});MEDIA (${u});MAXIMO (${u});FECHA_MINIMO;FECHA_MAXIMO\n`;
test('une caudal y nivel por día y prefiere la señal 1', () => {
  const st = parseAll(`### DatosHistoricos_20261224_A064Y65QRIO1.csv\n${H('m3/s')}27/01/1997;11.748;13.22;14.84;27/01/1997 21:00;27/01/1997 00:15\n### DatosHistoricos_20261224_A064Y66QRIO2.csv\n${H('m3/s')}27/01/1997;1;2;3;;\n28/01/1997;1;2;3;;\n### DatosHistoricos_20261224_A064Y17NRIO1.csv\n${H('m')}27/01/1997;0.5;0.6;0.7;;\n`);
  assert.deepEqual(st.get('A064').get(19970127), [19970127, 13.22, 11.748, 14.84, 0.6, 0.5, 0.7]);
  assert.deepEqual(st.get('A064').get(19970128), [19970128, 2, 1, 3, null, null, null]);
});
test('un día sin media no se guarda (no es un cero) y se rechaza otra unidad', () => {
  assert.deepEqual(parseCsv(`${H('m3/s')}27/01/1997;;;;;\n`, 'QRIO'), []);
  assert.throws(() => parseCsv(`${H('l/s')}27/01/1997;1;2;3;;\n`, 'QRIO'), /unidad/);
});
test('un mínimo de caudal negativo queda sin dato y no arrastra la media', () => {
  assert.deepEqual(parseCsv(`${H('m3/s')}27/01/1997;-3;2;4;;\n`, 'QRIO'), [{ d: 19970127, v: 2, min: null, max: 4 }]);
});
test('si la media no cuadra con los extremos, se queda solo la media; el redondeo no cuenta', () => {
  const r = parseCsv(`${H('m3/s')}05/10/2000;16.2;101.4;16.4;;\n06/10/2000;2.01;2;2.1;;\n`, 'QRIO');
  assert.deepEqual([...r], [{ d: 20001005, v: 101.4, min: null, max: null }, { d: 20001006, v: 2, min: 2.01, max: 2.1 }]);
});
