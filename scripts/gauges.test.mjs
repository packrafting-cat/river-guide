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

test('referencia del Lima: conserva Casabasciana, recoge Lucchio y nunca genera alertas para T5', async () => {
  const { applyGaugeReferences, flowAlertList } = await import('./gauges.mjs');
  const { readFile } = await import('node:fs/promises');
  const config = JSON.parse(await readFile(new URL('./gauge-references.json', import.meta.url), 'utf8'));
  const t5 = section('lima-t5-bassa-ponte-militare-di-cevoli-ponte-delle-catene', 'https://io.adafruit.com/sebi1967/dashboards/idrometro-lima');
  t5.flow.gauge = 'Casabasciana';
  t5.flow.ranges = [{ src: 'Rivermap', on: 'h', min: .45, gmin: .65, gmax: 1.3 }];
  const t4 = section('lima-t4-media-ponte-nero-ponte-militare-di-cevoli', config[t5.id][0].url);
  t4.flow.ranges = [{ src: 'Rivermap', on: 'h', min: 1.25, gmin: 1.4, gmax: 1.8 }];
  applyGaugeReferences([t4, t5], config);
  assert.equal(t5.flow.stations[0].src, 'adafruit');
  assert.equal(t5.flow.references[0].id, 'TOS02004231');
  assert.equal(hasApiGauge(t5.flow), false);
  assert.deepEqual(flowAlertList([t4,t5]).map(x => x.id), [t4.id]);
  assert.deepEqual(flowStationList([t4,t5]).map(s=>[s.id,s.tramos,s.referenceTramos]), [['TOS02004231',[t4.id],[t5.id]]]);
  const a = gaugeSummary([t4,t5]);
  assert.equal(a.withApi, 1);
  assert.equal(a.withReference, 1);
  assert.equal(a.referenceOnlyApi, 1);
  assert.equal(a.bySource['cfr-toscana'].estaciones, 1);
  assert.equal(a.bySource['cfr-toscana'].orientativos, 1);
  assert.equal(a.references[0].id, t5.id);
  applyGaugeReferences([t4,t5], config);
  assert.equal(t5.flow.references.length, 1);
  applyGaugeReferences([t4,t5], {});
  assert.equal(t5.flow.references, undefined);
});

test('referencia sin medidor propio y con medidor propio posterior', async () => {
  const { applyGaugeReferences, flowAlertList } = await import('./gauges.mjs');
  const s = section('new','');
  s.flow.ranges = [{src:'Rivermap',on:'h',min:1,max:2}];
  const config = { new: [{ url: hub, label: 'Ref', note: 'No representa el tramo.' }] };
  applyGaugeReferences([s],config);
  assert.deepEqual(flowAlertList([s]),[]);
  assert.deepEqual(flowStationList([s])[0].tramos,[]);
  assert.equal(gaugeSummary([s]).missing,1);
  s.flow.stations = gaugeStations(hub);
  applyGaugeReferences([s],config);
  assert.equal(s.flow.references,undefined);
  assert.equal(flowAlertList([s]).length,1);
  assert.throws(()=>applyGaugeReferences([s],{new:[{url:riverapp,label:'No API',note:'No API'}]}));
});
