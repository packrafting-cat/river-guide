import test from 'node:test';
import assert from 'node:assert/strict';
import {recommend,condition,distance,validPoint} from '../public/js/remar-hoy-modelo.js';
import {parsePoint} from '../public/js/point-picker.js';
const now=Date.now(), point=[41,1], section=(id,extra={})=>({id,t:'river',p:point,g1:3,...extra}), flow=(l='good',extra={})=>({l,on:'q',v:15,t:now,...extra});
const options={point,now,grade:3,history:new Set(['own'])};
test('catalog unified, discovery boosts, familiar mode reverses',()=>{
 const s=[section('own'),section('rm-1')], f={own:flow(),'rm-1':flow()};
 assert.deepEqual(recommend(s,f,options).map(x=>x.s.id),['rm-1','own']);
 assert.deepEqual(recommend(s,f,{...options,mode:'familiar'}).map(x=>x.s.id),['own','rm-1']);
 assert.equal(recommend(s,f,{...options,history:null})[0].visited,null);
});
test('fresh readings only and conservative eligibility',()=>{
 const states=['good','low','high','vlow','vhigh','reference','norange','stale'];
 const s=states.map(l=>section(l));const f=Object.fromEntries(states.map(l=>[l,flow(l)]));
 assert.deepEqual(recommend(s,f,options).filter(x=>x.candidate).map(x=>x.state),['good']);
 assert.equal(condition(flow('good',{t:now-7*3600000}),now),'stale');
 assert.equal(condition(flow('good',{d:true}),now),'conflict');
 assert.equal(condition(flow('good',{reference:true}),now),'reference');
 assert.equal(condition(flow('good',{v:null}),now),'none');
});
test('radius, bans, excessive grade, missing grade, duplicated IDs',()=>{
 const s=[section('a'),section('a'),section('ban',{ban:1}),section('far',{p:[50,1]}),section('hard',{g1:4}),section('unknown',{g1:null}),section('pending',{ok:0})];
 const f=Object.fromEntries(s.map(x=>[x.id,flow()]));
 assert.deepEqual(recommend(s,f,options).map(x=>[x.s.id,x.candidate]),[['a',true],['pending',false],['unknown',false]]);
});
test('manual coordinates and GPS-shaped point validation',()=>{
 assert.deepEqual(parsePoint('40.812, 0.521'),[40.812,0.521]);assert(validPoint([40.812,0.521]));assert(!validPoint([91,0]));assert(distance(point,point)===0);
});
