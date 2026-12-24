import { approvedCovers,coverMarkup,bindCoverUI } from './cover-proposals.js?v=2';
import { recorta } from './recorte.js?v=1';
import { expeditionCoverKey,expeditionCoverEvent } from './cover-model.js?v=1';
const list=async url=>{try{const r=await fetch(url);return r.ok?await r.json():[]}catch{return []}};
const main=document.querySelector('main.exp');
if(main){
  // Descripción y compañeros, recortados: la tarjeta enseña primero fecha, nombre y cifras.
  main.querySelectorAll('.exp-body > p:not([class])').forEach(p=>recorta(p,3));
  main.querySelectorAll('.exp-crew').forEach(p=>recorta(p,2));
  bindCoverUI(main);
  const [expeditions,events,approved]=await Promise.all([list('/data/expediciones.json'),list('/data/eventos.json'),approvedCovers()]);
  for(const card of main.querySelectorAll('.exp-card')){
    const exp=expeditions.find(e=>e.id===card.id)||{id:card.id,name:card.querySelector('h3')?.textContent,image:card.querySelector(':scope > img.exp-img')?.getAttribute('src')};
    const event=expeditionCoverEvent(exp,events,expeditions.length?expeditions:[exp]);
    const key=expeditionCoverKey(exp);
    const existing=card.querySelector(':scope > .event-media, :scope > .exp-img');const html=coverMarkup({key,label:exp.name,event,approved:approved[key],original:event.image,expedition:true});
    if(existing)existing.outerHTML=html;else card.insertAdjacentHTML('afterbegin',html);
  }
}
