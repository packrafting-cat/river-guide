import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gpxWithAlternatives } from '../public/admin/trazados/gpx-alternatives.js';
import { applyPoints, distKm } from './points.mjs';
import { onRequest } from '../functions/api/coords/[[path]].js';

const x = { id: 'test-river', row: 3, start: [41, 1.03], end: [41, 1.07], gps: { a: [41, 1], b: [41, 1.1] }, fixes: [] };
const normal = { action: 'both', start: x.gps.a, end: x.gps.b, loop: false };
const choose = (route = x, proposal = normal) => gpxWithAlternatives(route, proposal, distKm);
test('preserves both old endpoints with exact coordinates and existing action', () => {
  const d = choose();
  assert.equal(d.action, 'both');
  assert.deepEqual(d.alts.map(a => [a.type, a.p]), [['putin', x.start], ['takeout', x.end]]);
  assert.deepEqual(d.start, normal.start);
  assert.deepEqual(d.end, normal.end);
  assert.equal(d.alts[0].pk, undefined);
});
test('preserves only endpoints being changed; missing and duplicate locations are not saved', () => {
  assert.deepEqual(choose(x, { ...normal, end: null }).alts.map(a => a.type), ['putin']);
  assert.deepEqual(choose({ ...x, end: null }).alts.map(a => a.type), ['putin']);
  assert.equal(choose({ ...x, start: x.gps.b, end: x.gps.a }), null);
  assert.equal(choose({ ...x, start: [41, 1.00001], end: null }), null);
  assert.equal(choose(x, { ...normal, start: null, end: null }), null);
});
test('reuses smaller audited discrepancies and names/PK of exact matching points', () => {
  const route = { ...x, start: [41,1.005], places: { in: { p: [41,1.005], name: 'Puente' } }, fixes: [{ k:'altGpx', start: x.gps.a, alts: [{ type:'putin', p:[41,1.005], from:'hoja', pk:0.42, off:8, name:'Puente' }] }] };
  const d = choose(route, {action:'keep', start:null, end:null, loop:false});
  assert.equal(d.action,'start'); assert.deepEqual(d.alts,[{type:'putin',name:'Puente',p:route.start,from:'hoja',pk:0.42,off:8}]);
});
test('never suggests GPX-first alternatives for shared, circular, inverted, swapped or detected land-transfer tracks', () => {
  for (const patch of [{shared:2},{loop:true},{kind:'invertido'},{fixes:[{k:'swapStart'}]},{split:{src:'perfil',before:1}}]) assert.equal(choose({...x,...patch}),null);
  assert.equal(choose(x,{...normal,loop:true}),null);
  assert.ok(choose({...x,split:{src:'hoja',before:1}}));
});
test('existing API keeps both coordinates and selected alternative points and exports the Puntos form', async () => {
  const dbRows = {};
  const DB = { prepare(sql) { let args; return {
    bind(...a) { args = a; return this; },
    async run() {
      if (sql.startsWith('INSERT')) {
        const keys = ['id','row','action','start','end','loop','before','note','status','updated','alts'];
        dbRows[args[0]] = Object.fromEntries(keys.map((k,i) => [k,args[i]]));
      }
    },
    async all() { return { results: sql.startsWith('PRAGMA') ? [{name:'alts'}] : Object.values(dbRows) }; }
  }; } };
  const request = async (method, key, body) => onRequest({
    request: new Request('https://example.test/api/coords/'+key, {method,headers:{authorization:'Bearer test','content-type':'application/json'},...(body ? {body:JSON.stringify(body)} : {})}),
    env:{DB,ADMIN_TOKEN:'test'},params:{path:[key]}
  });
  const d = choose();
  const result = await request('PUT', x.id, {...d,row:x.row,before:{start:x.start,end:x.end},alts:[d.alts[0]]});
  assert.equal(result.status,200);
  const exp = await (await request('GET','export')).json();
  assert.equal(exp.cells.filter(c => c.column !== 'Circular').length,4);
  assert.deepEqual(exp.points,[{id:x.id,tipo:'Embarque alternativo',nombre:'',lat:41,lon:1.03,publicar:'s'}]);
  await request('PUT', x.id, {...d,row:x.row,alts:[]});
  assert.deepEqual((await (await request('GET','export')).json()).points,[]);
});
test('exported rows become existing waypoint types with PK calculated on the corrected track', async () => {
  const dir = await mkdtemp(path.join(tmpdir(),'river-alts-'));
  try {
    const tracksDir = path.join(dir,'tracks');
    await mkdir(tracksDir);
    await writeFile(path.join(tracksDir,x.id+'.json'),JSON.stringify({coords:[x.gps.a,x.gps.b]}));
    const sections = [{id:x.id,start:x.gps.a,end:x.gps.b,km:8.4}];
    const sheetRows = choose().alts.map(a => ({'Tramo (id)':x.id,Tipo:a.type==='putin'?'Embarque alternativo':'Desembarque alternativo',Nombre:a.name||'',Lat:a.p[0],Lon:a.p[1],Publicar:'s'}));
    await applyPoints(sections,{tracksDir,trackKm:s=>s.km,cacheFile:path.join(dir,'cache.json'),sheetRows,log:()=>{}});
    assert.deepEqual(sections[0].points.map(p=>[p.type,p.pk,p.src]),[['putin',2.52,'hoja'],['takeout',5.88,'hoja']]);
  } finally {await rm(dir,{recursive:true,force:true});}
});
