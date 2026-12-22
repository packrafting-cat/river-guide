import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gaugeStations, gaugeSummary, hasApiGauge, flowStationList } from './gauges.mjs';
import { suggestGauges } from './gauge-suggest.mjs';
import { suggestAcaGauges } from './gauge-suggest-aca.mjs';
import { suggestArsoGauges } from './gauge-suggest-arso.mjs';

const riverapp = 'https://www.riverapp.net/en/station/52a0c9ffe4b03f58295e7342';
const hub = 'https://www.hydro.eaufrance.fr/stationhydro/K224082001/fiche';
const hub2 = 'https://www.hydro.eaufrance.fr/stationhydro/K230081001/fiche';
const acaViewer = 'https://aplicacions.aca.gencat.cat/aetr/vishid/';
const aca = 'https://aplicacions.aca.gencat.cat/sdim2/apirest/data/AFORAMENT-EST/CALC001218';
const arso = 'https://www.arso.gov.si/vode/podatki/amp/H3014_g_1.html';
const section = (id, urls, fields = {}) => ({
  id, river: 'Allier', section: id, verified: true, kind: 'river', country: 'Francia',
  start: [45, 3], flow: { gaugeUrl: urls.split('\n')[0], stations: gaugeStations(urls) }, ...fields,
});

test('la auditoría cuenta todas las fuentes y estaciones, con un único tramo por fuente y en el KPI de API', () => {
  const s = [
    section('allier', [riverapp, hub, hub2, hub].join('\n')),
    section('ter', [acaViewer, aca].join('\n')),
    section('mixto', [hub, aca].join('\n')),
    section('solo-visor', acaViewer),
    section('desconocido', 'https://example.com/map'),
    section('cubierto', ['https://example.com/map', hub].join('\n')),
    section('sin-medidor', ''),
  ];
  const g = gaugeSummary(s);
  assert.equal(g.withGauge, 6);
  assert.equal(g.withApi, 4);
  assert.equal(g.missing, 1);
  assert.deepEqual(g.missingList.map(x => x.id), ['sin-medidor']);
  assert.equal(g.bySource.hubeau.tramos, 3);
  assert.equal(g.bySource.hubeau.estaciones, 2);
  assert.equal(g.bySource.aca.tramos, 3);
  assert.equal(g.bySource.aca.estaciones, 1);
  assert.equal(g.bySource.aca.api, true);
  assert.equal(g.bySource.riverapp.tramos, 1);
  assert.equal(g.bySource.riverapp.api, false);
  assert.deepEqual(g.generic.map(x => x.id), ['solo-visor']);
  assert.deepEqual(g.unknown.map(x => x.id), ['desconocido']);
  assert.equal(flowStationList(s).length, 3);
});

test('compatible con fichas antiguas; un enlace genérico no es una estación con API', () => {
  assert.equal(hasApiGauge({ gaugeUrl: hub }), true);
  assert.equal(hasApiGauge({ gaugeUrl: acaViewer, station: {src:'aca', id:null, api:true} }), false);
  assert.equal(hasApiGauge({ gaugeUrl: hub, station: {src:'hubeau', id:'K224082001', api:true} }), true);
  assert.equal(gaugeSummary([section('legacy', '', {flow:{gaugeUrl:hub}})]).withApi, 1);
  assert.equal(hasApiGauge({ stations: [{src:'hubeau',id:null,api:true}] }), false);
});

test('las tres auditorías proponen solo a tramos que aún no tienen una estación con API', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'gauge-audit-'));
  try {
    const frCache = path.join(dir,'fr.json'), acaCache = path.join(dir,'aca.json'), arsoCache = path.join(dir,'arso.json');
    await writeFile(frCache, JSON.stringify({'45.00,3.00':{t:Date.now(),st:[['K224082001','Prades','Allier',45,3]]}}));
    await writeFile(acaCache, JSON.stringify({t:Date.now(),sensors:[['AFORAMENT-EST','CALC001218','Ter','m3/s',41.98,2.82,'']]}));
    await writeFile(arsoCache, JSON.stringify({t:Date.now(),st:[['3014','Kranjska Gora I','Sava',46.48,13.78,1]]}));
    const fr = [section('fr-aprobado', [riverapp,hub].join('\n')), section('fr-falta',riverapp)];
    assert.deepEqual((await suggestGauges(fr,frCache,{max:0})).map(x=>x.id), ['fr-falta']);
    const cat = {river:'Ter',country:'España',basin:'Cuencas Internas de Cataluña',start:[41.98,2.82]};
    assert.deepEqual((await suggestAcaGauges([section('aca-aprobado',[acaViewer,aca].join('\n'),cat),section('aca-falta',acaViewer,cat)],acaCache)).map(x=>x.id), ['aca-falta']);
    const si = {river:'Sava',country:'Eslovenia',start:[46.48,13.78]};
    assert.deepEqual((await suggestArsoGauges([section('arso-aprobado',[riverapp,arso].join('\n'),si),section('arso-falta',riverapp,si)],arsoCache)).map(x=>x.id), ['arso-falta']);
  } finally { await rm(dir,{recursive:true,force:true}); }
});
