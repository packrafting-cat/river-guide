import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/flow/[[path]].js';

const IDs = ['30441','30544','30546','30552','30554'];
const path = '/data/caudal-historico/augas-galicia/';
const read = f => JSON.parse(readFileSync(new URL('../public' + f, import.meta.url)));
const sections = ['deza-t5-bajo-deza','deza-t4-canon-del-deza-clasico-clase-iv'];
const d8 = t => +new Date(t).toISOString().slice(0,10).replaceAll('-','');
function env() {
  const sql = new DatabaseSync(':memory:');
  const st = (q, a = []) => ({ bind: (...b) => st(q,b), run: async () => ({meta:{rows_written:Number(sql.prepare(q).run(...a).changes)}}), all: async () => ({results:sql.prepare(q).all(...a)}), first:async () => sql.prepare(q).get(...a)||null });
  const station = {src:'augas-galicia',id:'30552',name:'Deza',url:'https://example.test/old',tramos:[sections[0]],referenceTramos:[sections[1]]};
  const files = {'/data/flow-stations.json':[station],
    [path+'30552.json']:read(path+'30552.json'),[path+'30552-observations.json']:read(path+'30552-observations.json'),
    ['/data/sections/'+sections[0]+'.json']:{id:sections[0],country:'España',flow:{stations:[station]}},
    ['/data/sections/'+sections[1]+'.json']:{id:sections[1],country:'España',flow:{references:[station]}}};
  return { DB:{prepare:q=>st(q),batch:async l=>{const out=[];for(const x of l)out.push(await x.run());return out;}}, ASSETS:{fetch:async u=>files[new URL(u).pathname]?Response.json(files[new URL(u).pathname]):new Response('',{status:404})} };
}
const call = async (p,e=env()) => (await onRequest({request:new Request('https://x/api/flow/'+p),env:e,params:{path:p.split('?')[0].split('/')},waitUntil(){}})).json();

test('archivos duraderos, días sin duplicados y unidades oficiales', () => {
  for (const id of IDs) {
    const j=read(path+id+'.json');
    assert.equal(j.station,id);assert.equal(j.license,'CC BY-SA 4.0');
    assert.ok(j.days.length>6000);
    assert.ok(j.days[0][0]<20100101);
    for(let i=0;i<j.days.length;i++) {
      const [d,q,min,max,h,hmin,hmax]=j.days[i];
      if(i)assert.ok(d>j.days[i-1][0]);
      assert.ok(q==null||q>=0);
      assert.ok(q==null||min==null||min<=q);
      assert.ok(q==null||max==null||max>=q);
      assert.ok(h==null||Number.isFinite(h));
      assert.equal(hmin,null);assert.equal(hmax,null);
    }
  }
});
test('la API recupera el histórico sin inventar lectura actual ni extremos de nivel',async()=>{
  const x=await call('augas-galicia/30552?days=all');
  assert.equal(x.last,null);
  assert.equal(d8(x.daily.from),20050720);
  assert.equal(x.daily.extremesBy.q,true);
  assert.equal(x.daily.extremesBy.h,false);
  assert.ok(x.series.length>200);
  assert.match(x.station.url,/idEst=140530$/);
});
test('Deza propio y Cañón como referencia: media y extremos diarios oficiales',async()=>{
  for(const [i,t] of sections.entries()) {
    const x=await call('day?t='+t+'&d=2024-03-06');
    assert.equal(x.readings.length,1);
    assert.equal(x.readings[0].reference,i===1);
    assert.deepEqual(x.readings[0].q,{v:50.867,min:47.386,max:54.586,mean:true});
    assert.equal(x.readings[0].h.v,2.552);
  }
  const x=await call('day?t='+sections[1]+'&d=2025-02-28');
  assert.equal(x.readings[0].q.v,20.367);
});
test('con hora explícita, usa las lecturas detalladas guardadas del Deza',async()=>{
  const x=await call('day?t='+sections[0]+'&d=2024-03-06&h=15:00');
  const q=x.readings[0].q;
  assert.equal(q.at,Date.parse('2024-03-06T14:00:00Z'));
  assert.ok(q.v>40&&q.v<55);
  assert.equal(q.mean,undefined);
});
