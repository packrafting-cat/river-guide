import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {aggregate, eventFilter, catalogFilter, ranking, quality, descents, competitors} from '../public/js/dashboard-model.js';
import {buildDashboardQuality} from './dashboard-quality.mjs';
const read=n=>JSON.parse(readFileSync(new URL('../public/data/'+n+'.json',import.meta.url)));
const profiles=[{id:'owner',owner:1,socio:true},{id:'a',socio:true},{id:'b',role:'destacado'}];
const index=[{id:'x',r:'Río X',c:'España',cs:['España','Catalunya'],rg:'Girona',cu:'Ter',ok:1,t:'river',k:5,tr:1},{id:'y',c:'Francia',r:'Río Y',t:'river',ok:1,k:3}];
const events=[{id:'x',d:'2026-01-02',n:2,kp:10,p:['a']},{id:'x',d:'2026-01-03',n:1,kp:5,cm:1,p:['a','b']},{id:'y',d:'2026-01-03',v:1,n:0,kp:0},{id:'x',d:'2026-01-04',n:0,kp:2},{id:'x',d:'2027-01-04',n:1}];
test('descensos repetidos, visitas, cero explícito, km y horas ausentes',()=>{
 const sel=eventFilter(events,index,profiles,{year:'2026',group:'members'});
 const a=aggregate(index,sel,profiles);
 assert.equal(a.descents,3);assert.equal(a.km,17);assert.equal(a.visits,1);assert.equal(a.hours,null);assert.equal(a.participations,6);assert.equal(a.done,1);
 assert.equal(descents({n:0}),0);
});
test('un registro colectivo cuenta una vez y no se atribuye al titular',()=>{
 assert.equal(eventFilter(events,index,profiles,{person:'owner'}).filter(x=>x.cm).length,0);
 assert.equal(eventFilter(events,index,profiles,{group:'contributors'}).length,1);
 assert.equal(eventFilter(events,index,profiles,{person:'a'}).length,2);
});
test('quien administra la guía no sale en los rankings de personas, pero suma en los totales',()=>{
 const active=events.filter(e=>!e.v);
 assert.deepEqual(ranking(active,e=>competitors(e,profiles),descents),[['a',3],['b',1]]);
 assert.equal(aggregate(index,events,profiles).descents,4);
});
test('territorios solapados no duplican el total y filtros combinados',()=>{
 assert.equal(catalogFilter(index,{country:'Catalunya',basin:'Ter'}).length,1);
 assert.equal(catalogFilter(index,{country:'España'}).length,1);
 assert.equal(aggregate(index,[],profiles).countries,3);
 assert.deepEqual(ranking(events.filter(e=>!e.v),e=>[e.id],descents),[['x',4]]);
});
test('medidor directo, rango y lectura reciente son conceptos distintos',()=>{
 const a=quality(index,{issues:[],review:[],missing:[],counts:{gps:1}},[{tramos:['x'],referenceTramos:['y']}],[{id:'x',ranges:[{min:2}]}],null,{tramos:{x:{l:'stale',v:2,t:1},y:{l:'reference',v:3,t:1}}},true);
 const get=l=>a.rows.find(r=>r.label===l).count;
 assert.equal(get('Estación directa con API configurada'),1);
 assert.equal(get('Rangos con estación y alertas'),1);
 assert.equal(get('Lectura directa reciente'),0);
 assert.equal(get('GPX identificado'),null);
 assert.equal(quality(index,null,null,null,null,null,true).rows.find(r=>r.label==='Lectura directa reciente').count,null);
});
test('índice de calidad sin datos originales ni referencias privadas',()=>{
 const snapshot=buildDashboardQuality([{id:'x',track:{source:'GPX'},flow:{ranges:[{min:0}],gaugeUrl:'https://example.com'},description:'texto privado no devuelto',source:{row:42},gpxId:'no copiar'},{id:'y',track:{source:'osm'},wikilocId:'solo ficha'}]);
 assert.equal(snapshot.sections.x.gps,true);assert.equal(snapshot.sections.x.gpx,true);assert.equal(snapshot.sections.y.gpx,false);assert.equal(snapshot.sections.y.gps,false);assert.equal(snapshot.sections.x.ranges,true);assert.ok(!JSON.stringify(snapshot).includes('no copiar'));assert.ok(!JSON.stringify(snapshot).includes('texto privado'));
});
test('consistencia con las instantáneas reales de GitHub',()=>{
 const i=read('index'),e=read('calendar'),p=read('companeros'),meta=read('meta'),audit=read('auditoria');
 const a=aggregate(i,e,p);
 assert.equal(a.sections,meta.counts.sections);assert.equal(Math.round(a.catalogKm),meta.counts.km);
 assert.equal(a.descents,e.reduce((n,x)=>n+(x.v?0:x.n??1),0));
 const q=quality(i,audit,read('flow-stations'),read('flow-alerts'),null,null,true);
 assert.equal(q.rows.find(x=>x.label==='Trazado disponible').count,audit.counts.track);
 assert.equal(q.issues.length,audit.issues.length);
 console.log('Snapshot:',{sections:a.sections,descents:a.descents,km:a.km,visits:a.visits,people:a.people,issues:q.issues.length});
});
