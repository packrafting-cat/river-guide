/** Prueba integral de las Functions reales, con SQLite en memoria (D1 adapter) y transporte Web Push simulado.
 * No modifica D1 de producción ni envía notificaciones reales. Node >=22.13.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { onRequest as companions } from '../functions/api/companions/[[path]].js';
import { onRequest as push } from '../functions/api/push/[[path]].js';
import { readFile } from 'node:fs/promises';

function d1() {
  const sql = new DatabaseSync(':memory:');
  const db = {
    prepare(query) {
      function make(args = []) {
        const execute = () => sql.prepare(query);
        return {
          bind: (...values) => make(values),
          async first() { return execute().get(...args) ?? null; },
          async all() { return { results: execute().all(...args) }; },
          async run() { const r = execute().run(...args); return { meta: { changes: Number(r.changes) } }; },
        };
      }
      return make();
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try { const r=[]; for (const st of statements) r.push(await st.run()); sql.exec('COMMIT'); return r; }
      catch(e) { sql.exec('ROLLBACK'); throw e; }
    },
  };
  return db;
}

test('moderación: envío, cola privada, aplicación, perfil público, Mi guía y push dirigido', async t => {
  const DB = d1(), ADMIN_TOKEN = 'fixture-admin-secret';
  const published = [{ id:'test-rider', name:'Persona de prueba' }];
  const files = { '/data/companeros.json':published, '/data/index.json':[{id:'test-river',r:'Río de prueba',s:'Tramo'}], '/data/eventos.json':[{id:'test-event',name:'Evento de prueba'}], '/data/eventos-historico.json':[], '/data/expediciones.json':[] };
  const env = { DB, ADMIN_TOKEN, ASSETS:{ fetch: async u => Response.json(files[u.pathname] ?? [], {status:Object.hasOwn(files,u.pathname)?200:404}) } };
  const ep = 'https://push.example.test/device-a', other = 'https://push.example.test/device-b';
  const cid = 'fixture-author-123456789', cidOther = 'fixture-other-123456789';
  const sent=[];
  const realFetch=globalThis.fetch;
  globalThis.fetch=async (url, opts) => {
    assert.ok([ep,other].includes(String(url)), 'no se permite tráfico real');
    assert.equal(opts.method,'POST'); assert.match(opts.headers.Authorization,/^vapid t=/);
    sent.push(String(url)); return new Response(null,{status:201});
  };
  t.after(()=>{globalThis.fetch=realFetch});
  async function req(handler,path,body,admin=false,query='') {
    const response=await handler({request:new Request('https://test.example/api/'+path+query, {
      method:body===undefined?'GET':'POST',
      headers:{...(body===undefined?{}:{'content-type':'application/json'}),...(admin?{authorization:'Bearer '+ADMIN_TOKEN}:{})},
      ...(body===undefined?{}:{body:JSON.stringify(body)}),
    }),env,params:{path:path.split('/')}});
    const j=await response.json();return {status:response.status,j};
  }
  const cr=(path,body,admin=false,query='')=>req(community,path,body,admin,query);
  const pu=(path,body,admin=false,query='')=>req(push,path,body,admin,query);
  const co=(path,body,admin=false)=>req(companions,path,body,admin);
  assert.equal((await co('data',{companions:[{...published[0],publish:true}],rows:[]},true)).status,200);
  assert.equal((await pu('subscribe',{subscription:{endpoint:ep,keys:{}},general:false})).status,200);
  assert.equal((await pu('subscribe',{subscription:{endpoint:other,keys:{}},general:true})).status,200);
  assert.equal((await cr('notice-preference',{cid,endpoint:'https://unknown.example.test/device',on:true})).status,400);
  assert.equal((await cr('notice-preference',{cid,endpoint:ep,on:true})).j.subscribed,true);
  assert.equal((await cr('notice-preference',{cid:cidOther,endpoint:other,on:true})).j.subscribed,true);
  assert.equal((await pu('state',{endpoint:ep})).j.communityNoticeCount,1);
  assert.equal((await pu('unsubscribe',{endpoint:ep,generalOnly:true})).status,200);
  assert.equal((await pu('state',{endpoint:ep})).j.subscribed,true);
  const submit=(kind,extra={})=>cr('companion-proposal',{id:'test-rider',kind,cid,permission:true,...extra});
  const image='https://images.example.test/avatar.jpg';
  assert.equal((await submit('avatar',{url:image,permission:false})).status,400);
  assert.equal((await submit('avatar',{url:image,source:'https://example.test/album'})).status,200);
  assert.equal((await cr('admin')).status,401);
  assert.deepEqual((await co('public-photos')).j,{});
  let q=(await cr('admin',undefined,true)).j;
  assert.equal(q.companionProposals.length,1);const id=q.companionProposals[0].id;
  assert.equal((await cr('admin/companion/'+id,{status:'done'})).status,401);
  assert.equal((await cr('mine',undefined,false,'?cid='+cid)).j.companionProposals[0].status,'open');
  assert.equal((await cr('mine',undefined,false,'?cid='+cidOther)).j.companionProposals.length,0);
  let result=await cr('admin/companion/'+id,{status:'done'},true);
  assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.j.notification.sent,1);
  assert.deepEqual(sent,[ep]);
  assert.equal((await co('photos',undefined,true)).j['test-rider'].avatar.url,image);
  const photos=(await co('public-photos')).j;
  assert.equal(photos['test-rider'].avatar.url,image);assert.equal(photos['test-rider'].avatar.source,undefined);
  assert.equal((await cr('mine',undefined,false,'?cid='+cid)).j.companionProposals[0].status,'done');
  assert.equal((await cr('admin/companion/'+id,{status:'done'},true)).status,409);
  assert.deepEqual(sent,[ep]);
  const notice=(await pu('latest',undefined,false,'?endpoint='+encodeURIComponent(ep))).j;
  assert.equal(notice.url,'/mi/#companeros'); assert.match(notice.title,/aceptada/);
  assert.notEqual((await pu('latest',undefined,false,'?endpoint='+encodeURIComponent(other))).j.title,notice.title);
  // Galería aprobada, avatar preservado; privacidad/rechazo sin publicación ni aviso.
  await submit('add-photo',{url:'https://images.example.test/gallery.jpg'});
  q=(await cr('admin',undefined,true)).j;
  assert.equal((await cr('admin/companion/'+q.companionProposals[0].id,{status:'done'},true)).status,200);
  assert.equal((await co('public-photos')).j['test-rider'].gallery.length,1);
  await submit('remove-avatar');
  q=(await cr('admin',undefined,true)).j;
  assert.equal((await cr('admin/companion/'+q.companionProposals[0].id,{status:'rejected'},true)).status,200);
  assert.equal((await co('public-photos')).j['test-rider'].avatar.url,image);
  assert.deepEqual(sent,[ep,ep]);
  // Aprobación manual: aviso solo al marcar como hecha.
  await submit('name',{text:'Corregir alias de prueba'});
  q=(await cr('admin',undefined,true)).j;
  assert.equal((await cr('admin/companion/'+q.companionProposals[0].id,{status:'done'},true)).j.notification.sent,1);
  // Corrección, descenso y portada también usan el mismo canal.
  await cr('correction',{sid:'test-river',text:'Corrección ficticia de prueba',cid});
  await cr('descent',{sid:'test-river',date:'2025-01-01',cid});
  await cr('cover-proposal',{key:'event:test-event',credit:'Prueba',url:image,permission:true,cid});
  q=(await cr('admin',undefined,true)).j;
  for (const [kind,row,status] of [['correction',q.corrections[0],'done'],['descent',q.descents[0],'ok'],['cover',q.coverProposals[0],'ok']]) {
    const result=await cr('admin/'+kind+'/'+row.id,{status},true);
    assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.j.notification.sent,1);
  }
  assert.deepEqual(sent,Array(6).fill(ep));
  assert.equal((await cr('admin/correction/'+q.corrections[0].id,{status:'done'},true)).status,200);
  assert.deepEqual(sent,Array(6).fill(ep));
  const mine=(await cr('mine',undefined,false,'?cid='+cid)).j;
  assert.equal(mine.corrections[0].status,'done');assert.equal(mine.descents[0].status,'ok');assert.equal(mine.coverProposals[0].status,'ok');
  assert.equal((await cr('descents/test-river')).j.descents.length,1);
  assert.deepEqual((await cr('descents')).j.descents,[{sid:'test-river',d:'2025-01-01',p:[],po:0}]);
  assert.equal((await cr('covers')).j.covers['event:test-event'].url,image);
  // Desactivar avisos no desactiva la moderación.
  assert.equal((await cr('notice-preference',{cid,endpoint:ep,on:false})).j.subscribed,false);
  await submit('remove-avatar');
  q=(await cr('admin',undefined,true)).j;
  assert.equal((await cr('admin/companion/'+q.companionProposals[0].id,{status:'done'},true)).j.notification.sent,0);
  assert.equal((await co('public-photos')).j['test-rider'].avatar,null);
  assert.deepEqual(sent,Array(6).fill(ep));
  // Una aprobación no puede publicar una foto si la ficha tiene retirada pendiente.
  await co('decisions',undefined,true);
  await DB.prepare('INSERT INTO companions_admin (key,body,updated) VALUES (?,?,?)').bind('decisions',JSON.stringify({comp:{'test-rider':{publish:false}}}),'2026-01-01').run();
  await submit('avatar',{url:image});
  q=(await cr('admin',undefined,true)).j;
  assert.equal((await cr('admin/companion/'+q.companionProposals[0].id,{status:'done'},true)).status,409);
  assert.deepEqual((await co('public-photos')).j,{});
  await DB.prepare("DELETE FROM companions_admin WHERE key='decisions'").run();
  // El proveedor de push puede fallar: la propuesta queda aceptada igualmente.
  await cr('notice-preference',{cid,endpoint:ep,on:true});
  globalThis.fetch=async()=>new Response(null,{status:410});
  const failed=await cr('admin/companion/'+q.companionProposals[0].id,{status:'done'},true);
  assert.equal(failed.status,200);assert.equal(failed.j.notification.gone,1);
  assert.equal((await co('public-photos')).j['test-rider'].avatar.url,image);
  assert.equal((await pu('state',{endpoint:ep})).j.communityNoticeCount,0);
});

test('la caché no sirve listados públicos de compañeros y fechas sin revalidar', async () => {
  const headers=await readFile(new URL('../public/_headers',import.meta.url),'utf8');
  assert.match(headers,/\/data\/\*\s+Cache-Control: public, max-age=0, must-revalidate/);
  for (const file of ['companeros','mi','calendario','estadisticas']) {
    const js=await readFile(new URL('../public/js/'+file+'.js',import.meta.url),'utf8');
    assert.match(js,/fetch\('\/data\/calendar\.json', \{ cache: 'no-store' \}\)/);
    if (['companeros','mi'].includes(file)) assert.match(js,/fetch\('\/data\/companeros\.json', \{ cache: 'no-store' \}\)/);
  }
});
