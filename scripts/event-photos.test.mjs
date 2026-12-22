import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { stockPhoto } from '../public/js/event-photos.js';
test('imágenes específicas según destino y actividad', () => {
  for (const [e,k] of [
    [{name:'Packrafting.cat Tour México 2027',id:'EV174'},'mexico'],
    [{name:'Expedición Packraft río La Venta'},'mexico'],
    [{name:'EWWS Zambezi Trip'},'zambezi'],
    [{name:'PRANZ National Meetup'},'pranz'],
    [{name:'Packraft Film Fest',type:'cine',discipline:'packraft'},'cine'],
    [{name:'Campeonato mundial de eslalon'},'slalom'],
    [{name:'Open Canoe Festival'},'canoa'],
    [{name:'Cursos de kayak Galicia'},'kayak'],
    [{name:'Packraft Rescue3',type:'curso',discipline:'packraft'},'packraft2'],
    [{name:'Patagonia Packrafting Roundup',country:'CL'},'chile'],
    [{name:'Tour en packraft',type:'expedicion',discipline:'packraft'},'expedicion'],
    [{name:'Evento por confirmar'},'grupo']
  ]) assert.match(stockPhoto(e).src,new RegExp('/'+k+'\\.(jpg|png)$'));
});
test('todos los eventos publicados tienen alternativa local y créditos', () => {
  const events=JSON.parse(readFileSync(new URL('../public/data/eventos.json',import.meta.url)));
  for (const event of events) {
    const photo=stockPhoto(event);
    assert.ok(existsSync(new URL('../public'+photo.src,import.meta.url)), event.name);
    for(const key of ['alt','author','source','license','licenseUrl']) assert.ok(photo[key],event.name+' '+key);
  }
});
