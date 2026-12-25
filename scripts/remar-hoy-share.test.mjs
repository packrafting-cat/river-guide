import test from 'node:test';
import assert from 'node:assert/strict';
import {sharedSearch,searchLink,shareMessage} from '../public/js/remar-hoy-share.js';
import {onRequest} from '../functions/remar-hoy.js';
test('URL redondea coordenadas, restaura filtros y no exporta historial',()=>{
 const url=searchLink('https://example.test',{point:[40.812345,.512345],radius:200,grade:4,mode:'familiar',history:['secret'],user:'Ana'});
 assert.equal(new URL(url).pathname,'/donde-remar-hoy/');
 assert.deepEqual(sharedSearch(new URL(url).search),{point:[40.81,.51],radius:200,grade:4,mode:'familiar'});
 assert.doesNotMatch(url,/secret|Ana|12345/);
 assert.equal(sharedSearch('?lat=91&lon=2'),null);
 assert.equal(sharedSearch('?lat=&lon=2'),null);
 assert.equal(sharedSearch('?lat=0&lon=0&radio=73').radius,73);
 assert.equal(sharedSearch('?lat=0&lon=0&radio=420').radius,420);
 assert.equal(sharedSearch('?lat=0&lon=0&radio=5001').radius,100);
 assert.deepEqual(sharedSearch('?lat=0&lon=0&radio=0&grado=20&modo=bogus'),{point:[0,0],radius:100,grade:2,mode:'explore'});
});
test('mensaje recoge hasta cinco opciones, consulta y enlace, sin datos personales',()=>{
 const rows=Array.from({length:6},(_,i)=>({s:{r:'Río '+i,s:'Tramo',g:'II'},km:10,flow:{v:20,on:'q'},visited:false}));
 const url='https://example.test/donde-remar-hoy/?lat=1&lon=2';
 const msg=shareMessage(url,{radius:100,grade:3},rows,{now:Date.UTC(2026,11,25,12),label:'Dirección privada'});
 assert.match(msg,/6 tramos/);assert.match(msg,/Río 4/);assert.doesNotMatch(msg,/Río 5|Dirección privada/);
 assert.match(msg,/y 1 más/);assert.match(msg,/seguridad/);assert.ok(msg.endsWith(url));
});

test('la URL antigua redirige permanentemente conservando todos los parámetros',()=>{
 for(const path of ['/remar-hoy','/remar-hoy/']){
  const query='?lat=42.88&lon=-8.54&radio=73&grado=3&modo=familiar';
  const r=onRequest({request:new Request('https://example.test'+path+query)});
  assert.equal(r.status,301);assert.equal(r.headers.get('location'),'https://example.test/donde-remar-hoy/'+query);
 }
});
