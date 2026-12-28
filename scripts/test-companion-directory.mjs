import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { directoryResults, companionPath, companionRoute, surnameKey, monthGrid, shiftMonth } from '../public/js/companion-directory.js';
import { filterCompanions } from '../public/admin/companeros/filters.js';
import { buildCompanionPages } from './companion-pages.mjs';
const people = [{id:'vanessa-boldu',name:'Vanessa Boldú',descents:67,km:100,last:'2026-03-01'}, {id:'angel-benedito',name:'Ángel Benedito',descents:56,km:210,last:'2026-04-01'}, {id:'fredy',name:'Fredy',descents:5,km:50,last:null}];
test('directorio: búsqueda sin acentos y orden estable',()=>{
 assert.equal(directoryResults(people,'BOLDU')[0].id,'vanessa-boldu');
 assert.equal(directoryResults(people,'boldu vanessa').length,1);
 assert.equal(directoryResults(people,'desconocido').length,0);
 assert.equal(directoryResults(people,'','surname')[0].id,'angel-benedito');
 assert.equal(directoryResults(people,'','descents')[0].id,'vanessa-boldu');
 assert.equal(directoryResults(people,'','recent')[0].id,'angel-benedito');
 assert.equal(directoryResults(people,'','km')[0].id,'angel-benedito');
 assert.equal(surnameKey('Antonio José Osuna'),'Osuna');
 assert.equal(surnameKey('El holandes errante'),'El holandes errante');
 assert.equal(surnameKey('Valentina de Rockonda'),'de Rockonda');
});
test('rutas: slug estable también en versiones traducidas',()=>{
 assert.equal(companionPath('vanessa-boldu'),'/companeros/vanessa-boldu/');
 assert.equal(companionPath('vanessa-boldu','ca'),'/ca/companeros/vanessa-boldu/');
 assert.deepEqual(companionRoute('/ca/companeros/vanessa-boldu/'),{lang:'ca',id:'vanessa-boldu',matches:true});
 assert.equal(companionRoute('/companeros/').id,null);
});
test('calendario: lunes primero, bisiestos y cambio de año',()=>{
 assert.equal(monthGrid('2024-02').filter(Boolean).length,29);
 assert.equal(monthGrid('2026-12').indexOf('2026-12-01'),1);
 assert.equal(shiftMonth('2026-12',1),'2027-01');
 assert.equal(shiftMonth('2027-01',-1),'2026-12');
});
test('administrador: no publicados por defecto, filtros combinados y variantes',()=>{
 const p=[{id:'a',name:'Ángel',publish:true,socio:true,avatar:'https://example.com/a.jpg',first:'2026-01-01',last:'2026-01-01',descents:1},{id:'b',name:'Berta',publish:false,socio:false,avatar:null,variants:['Berti'],descents:0,notes:'Revisar'},{id:'c',name:'Carlos',publish:false,socio:true,avatar:'https://example.com/c.jpg',first:'2026-01-01',last:'2026-01-01',descents:2}];
 assert.deepEqual(filterCompanions(p).map(x=>x.id),['b','c']);
 assert.equal(filterCompanions(p,{publication:'all'}).length,3);
 assert.equal(filterCompanions(p,{publication:'published'})[0].id,'a');
 assert.equal(filterCompanions(p,{avatar:'missing',data:'incomplete',notes:true,query:'berti'})[0].id,'b');
 assert.equal(filterCompanions(p,{socio:'yes'})[0].id,'c');
 // Buscar «max» con el filtro inicial («No publicados»): sale Max, que está publicado, y antes que Maxim.
 const m=[{id:'maxim',name:'Maxim',publish:false},{id:'el-holandes-errante',name:'Max',publish:true}];
 assert.deepEqual(filterCompanions(m,{query:'Max'}).map(x=>x.name),['Max','Maxim']);
 assert.deepEqual(filterCompanions(m).map(x=>x.name),['Maxim']);
 assert.equal(filterCompanions(p,{notes:true,decisions:{b:{reviewed:true}}}).length,0);
});
test('generador: canónica, robots existentes, perfiles retirados y directorios ajenos',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'rg-companions-'));
 try {
  await mkdir(path.join(root,'data')); await mkdir(path.join(root,'companeros','manual'),{recursive:true});
  await writeFile(path.join(root,'companeros','manual','index.html'),'manual');
  await writeFile(path.join(root,'companeros','index.html'),'<!DOCTYPE html><title>Compañeros</title><meta name="robots" content="noindex"><link rel="canonical" href="https://example.com/companeros/"><meta property="og:title" content="Compañeros"><h1>Compañeros de ruta</h1><div id="cp"><p class="loading">Cargando…</p></div>');
  await writeFile(path.join(root,'data','companeros.json'),JSON.stringify(people));
  assert.equal(await buildCompanionPages({publicDir:root,site:'https://example.com'}),3);
  const html=await readFile(path.join(root,'companeros','vanessa-boldu','index.html'),'utf8');
  assert.match(html,/https:\/\/example.com\/companeros\/vanessa-boldu\//); assert.match(html,/<h1>Vanessa Boldú<\/h1>/); assert.match(html,/noindex/);
  await writeFile(path.join(root,'data','companeros.json'),JSON.stringify(people.slice(1)));
  await buildCompanionPages({publicDir:root,site:'https://example.com'});
  await assert.rejects(readFile(path.join(root,'companeros','vanessa-boldu','index.html'),'utf8'),{code:'ENOENT'});
  assert.equal(await readFile(path.join(root,'companeros','manual','index.html'),'utf8'),'manual');
 } finally { await rm(root,{recursive:true,force:true}); }
});
