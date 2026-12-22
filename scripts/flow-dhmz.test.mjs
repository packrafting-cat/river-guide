import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDhmz, dhmz } from '../functions/_lib/flow-dhmz.js';
import { gaugeStations } from './gauges.mjs';

// Mismo marcado que la tabla del DHMZ el 22/12/2026.
const row = (n, id, r, t, v) => `<tr height="20"><td align="left" style="padding-left:5px;" onclick="window.open('hidrobazahtml.py?graf=grafbilten&kdpost=3&imepost=${n}&jezik=en','grafpost','width=800')">${n}</td><td align="center" onclick="window.open('hidrobazahtml.py?funkc=puninfopost&kpost=3&jezik=en','podacipostaje')">${id}</td><td align="left">${r}</td><td align="left">Adriatic</td><td align="center">${t}</td><td align="right" style="padding-left:5px;">${v}</td></tr>`;
const html = `<table><tr height="30" bgcolor=#f7fafd ><td align="center"><b>Station</b></td></tr>${row('MUŠKOVCI', 7401, 'ZRMANJA', '22/12/2026 05:00', 387)}${row('X', 7001, 'X', '01/01/2027 00:30', -12)}${row('Y', 7002, 'Y', '22/12/2026 05:00', '')}</table>`;

test('DHMZ: nivel en metros y hora CET', () => {
  assert.deepEqual(parseDhmz(html, '7401'), { t: Date.UTC(2026, 11, 22, 4), q: null, h: 3.87 });
  assert.deepEqual(parseDhmz(html, '7001'), { t: Date.UTC(2026, 11, 31, 23, 30), q: null, h: -0.12 });
});

test('DHMZ: sin lectura o sin estación', () => {
  assert.equal(parseDhmz(html, '7002'), null);
  assert.equal(parseDhmz(html, '9999'), null);
});

test('DHMZ: el enlace de la hoja da estación con API', () => {
  const [a, b] = gaugeStations(`${dhmz.page('7401')}\n${dhmz.page('7237')}\nhttps://www.riverapp.net/en/station/59e4cd7f5782af5bfb6ead3e`, 'Zrmanja - Muškovci');
  assert.deepEqual([a.src, a.id, a.api, a.label], ['dhmz', '7401', true, 'Zrmanja - Muškovci']);
  assert.deepEqual([b.id, b.api, b.label], ['7237', true, 'Zrmanja - Žegar']);
});
