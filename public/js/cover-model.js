// Identity shared by the public pages and moderation API. Only explicit links are used.
export function expeditionIdFor(e, events, exps) {
  const valid = id => id && exps.some(x=>x.id===id);
  if(valid(e.expeditionId))return e.expeditionId;
  // A sub-event is part of the same expedition if its parent is explicitly linked.
  const parent=events.find(x=>x.id===e.parentId);
  return valid(parent?.expeditionId)?parent.expeditionId:null;
}
export function eventCoverKey(e, events, exps) {
  const id=expeditionIdFor(e,events,exps);
  return id?'expedition:'+id:'event:'+e.id;
}
export const expeditionCoverKey = e => 'expedition:'+e.id;
export function coverTarget(key,events,exps) {
  if(typeof key!=='string'||! /^(event|expedition):[A-Za-z0-9][A-Za-z0-9-]{0,139}$/.test(key))return null;
  if(key.startsWith('expedition:')){
    const e=exps.find(x=>expeditionCoverKey(x)===key);
    return e?{key,label:e.name}:null;
  }
  const e=events.find(x=>'event:'+x.id===key);
  return e&&eventCoverKey(e,events,exps)===key?{key,label:e.name}:null;
}
export function expeditionCoverEvent(exp,events,exps) {
  const linked=events.filter(e=>eventCoverKey(e,events,exps)===expeditionCoverKey(exp));
  const primary=linked.find(e=>e.expeditionId===exp.id&&!e.parentId)||linked[0];
  return { ...exp, type:'expedicion', discipline:'packraft', expeditionId:exp.id,
    ...(primary||{}), image:linked.find(e=>e.expeditionId===exp.id&&e.image)?.image || exp.image || linked.find(e=>e.image)?.image || null };
}
export function eventCoverEvent(e,events,exps){
  const id=expeditionIdFor(e,events,exps), exp=exps.find(x=>x.id===id);
  return exp?expeditionCoverEvent(exp,events,exps):e;
}
