import {normalizeEvents} from '../scripts/events-model.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {eventCoverKey,expeditionCoverKey,coverTarget,eventCoverEvent,expeditionCoverEvent} from '../public/js/cover-model.js';
import {stockPhoto} from '../public/js/event-photos.js';
import {normalizeCoverProposal,publicCoverRow} from '../functions/_lib/cover-proposals.js';
const exp={id:'mexico-2027',name:'México 2027: La Venta',image:null};
const events=[{id:'EV174',name:'Packrafting.cat Tour México 2027',expeditionId:exp.id},{id:'EV013',name:'Expedición La Venta',parentId:'EV174'},{id:'EV001',name:'PRANZ National Meetup'}];
test('identidad común y misma imagen para viaje, evento y subevento',()=>{
  const key=expeditionCoverKey(exp);
  assert.equal(eventCoverKey(events[0],events,[exp]),key);
  assert.equal(eventCoverKey(events[1],events,[exp]),key);
  assert.equal(eventCoverKey(events[2],events,[exp]),'event:EV001');
  assert.equal(coverTarget('event:EV174',events,[exp]),null);
  assert.equal(coverTarget(key,events,[exp]).label,exp.name);
  assert.equal(stockPhoto(expeditionCoverEvent(exp,events,[exp])).src,stockPhoto(eventCoverEvent(events[1],events,[exp])).src);
  assert.equal(stockPhoto(expeditionCoverEvent(exp,events,[exp])).src,'/img/event-stock/mexico.jpg');
});
test('destinos sin foto tienen portadas específicas',()=>{
  for(const [id,k] of [['nueva-zelanda-2028','pranz'],['finlandia-2025','oulanka'],['usumacinta','usumacinta']]){
    assert.equal(stockPhoto(expeditionCoverEvent({id,name:id},[],[])).src,'/img/event-stock/'+k+'.jpg');
  }
});
test('propuesta exige consentimiento, crédito, enlace seguro y exactamente una imagen',()=>{
 const p={key:'expedition:mexico-2027',url:'https://example.com/photo.jpg',credit:'Autor',permission:true,cid:'abcdefghijklmnop'};
 assert.equal(normalizeCoverProposal(p).url,p.url);
 for(const q of [{permission:false},{credit:''},{url:'http://example.com/photo.jpg'},{url:'javascript:alert(1)'},{jpeg:'abc'},{url:'',jpeg:'x'.repeat(700001)},{email:'bad'}])assert.ok(normalizeCoverProposal({...p,...q}).error);
 assert.deepEqual(publicCoverRow({id:42,url:'',credit:'A',title:'B',source:'',jpeg:'private',email:'private'}),{url:'/api/community/cover-photo/42',credit:'A',title:'B',source:''});
});

test('foto del organizador puesta en la hoja: se ve con su crédito y el enlace del evento',()=>{
  const [e]=normalizeEvents([{ID:'EV037',Evento:'Río Ara Extreme Race',Estado:'Confirmado por organizador','Publicar Calendar':'Sí','Inicio ISO':'2027-05-14','Fin inclusivo ISO':'2027-05-16',Fuente:'https://www.instagram.com/p/DhiYq-xqSog/','Imagen URL':'https://example.com/a.jpg','Crédito imagen':'Río Ara Extreme Race'}]);
  assert.deepEqual([e.status,e.type,e.image,e.imageCredit],['confirmed','competicion','https://example.com/a.jpg','Río Ara Extreme Race']);
});
