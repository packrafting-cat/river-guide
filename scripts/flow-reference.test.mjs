import test from 'node:test';
import assert from 'node:assert/strict';
import { mountFlow, mountFlowStatus, hasLiveFlow } from '../public/js/flow-live.js';
import { gaugeStations, applyGaugeReferences } from './gauges.mjs';

const url = 'https://www.cfr.toscana.it/monitoraggio/dettaglio.php?id=TOS02004231&type=idro';
const t = Date.now();
const readings = { last: { t, h: 1.1, q: null }, series: [[t-3600000,null,1],[t,null,1.1]], station: {name:'Ponte di Lucchio',url}, source: {staleHours:6}, trend:{h:{dir:'up',on:'h',delta:.1,hours:1}} };
const setup = (id) => {
  const d = { id, kind: 'river', flow: { gauge:'Casabasciana', gaugeUrl:'https://io.adafruit.com/sebi1967/dashboards/idrometro-lima', stations: gaugeStations('https://io.adafruit.com/sebi1967/dashboards/idrometro-lima','Casabasciana'), min:'45', good:'65-130', units:'cm', ranges:[{src:'Rivermap',on:'h',min:.45,gmin:.65,gmax:1.3}]} };
  applyGaugeReferences([d],{[id]:[{url,label:'Ponte di Lucchio',note:'Aporte hidroeléctrico.'}]});
  return d;
};
const fakeEl = () => {
  const body = { innerHTML:'', clientWidth:600, querySelectorAll:()=>[], querySelector:()=>null };
  const badge = {};
  const root = { innerHTML:'', classList:{add(){}}, querySelector:(s)=>s==='.fl-body'?body:s==='.fl-live'?badge:null };
  return {root,body};
};
test('ficha y resumen: lectura, tendencia, aviso y fuente propia; nunca zonas de rango para referencia',async()=>{
  const old = globalThis.fetch;
  globalThis.fetch=async()=>({json:async()=>readings});
  try {
    const d=setup('lima-test');
    assert.equal(hasLiveFlow(d),true);
    const {root,body}=fakeEl();
    mountFlow(root,d);
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(root.innerHTML,/Casabasciana/);
    assert.match(root.innerHTML,/Referencia orientativa/);
    assert.match(body.innerHTML,/Medidor orientativo: no mide el tramo/);
    assert.match(body.innerHTML,/Aporte hidroeléctrico/);
    assert.match(body.innerHTML,/subiendo/);
    assert.doesNotMatch(body.innerHTML,/fl-status|z-good|z-low|z-high/);
    await mountFlowStatus(root,d);
    assert.match(root.innerHTML,/Referencia orientativa/);
    assert.match(root.innerHTML,/Casabasciana/);
    assert.doesNotMatch(root.innerHTML,/fs-row good|fs-dot good|fs-range|fs-pick/);
  } finally { globalThis.fetch=old; }
});
