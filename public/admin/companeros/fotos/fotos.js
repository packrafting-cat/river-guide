import {editorial,portraitGuidance} from './editorial.js';
import { api, gate } from '/admin/session.js?v=1';
import { frame } from './encuadre.js?v=1';
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]), norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const url=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
const preview=(u,size=480)=> /^https:\/\/lh3\.googleusercontent\.com\//.test(u)?u.replace(/=[^/=]*$/,'')+'=w'+size:u;
let data,decisions={},photos={},people=[],person,imported={},candidates=[],busy=false,albumGeneration=0;
function message(s,err=false){$('#status').textContent=s;$('#status').hidden=!s;$('#status').classList.toggle('error',err)}
const read=async path=>{const r=await api('/api/companions/'+path);if(!r.ok)throw Error(r.status===401?'La sesión ha terminado.':'Error HTTP '+r.status);return r.json()};
const effective=p=>({...p,...(decisions[p.id]||{})});
const selected=p=>{const s=photos[p.id]||{},c=effective(p);return {avatar:Object.hasOwn(s,'avatar')?s.avatar:(url(c.avatar)?{url:c.avatar,source:url(c.album)}:null),gallery:s.gallery||[]}};
async function load(){
  try{
    [data,decisions,photos]=await Promise.all([read('data'),read('decisions'),read('photos')]); rowsDec=decisions.rows||{}; decisions=decisions.comp||{};
    people=data.companions.filter(p=>!effective(p).mergeInto&&!effective(p).deleted).sort((a,b)=>(b.descents||0)-(a.descents||0)||a.name.localeCompare(b.name,'es'));
    if(!people.length){message('No hay compañeros sincronizados.');return}
    const id=new URL(location.href).searchParams.get('c');person=people.find(p=>p.id===id)||people[0];$('#workspace').hidden=false;
    // Alguien recién añadido en el panel no está aquí hasta la siguiente sincronización: se avisa, para no poner su foto a otra persona.
    if(id&&person.id!==id)message('Esa persona todavía no está en la lista sincronizada. Se muestra '+effective(person).name+'.',true);else message('');render();
  }catch(e){message(e.message,true)}
}
function sidebar(){
 const q=norm($('#q').value),f=$('#filter').value;
 const list=people.filter(p=>{const c=effective(p),s=selected(p);return norm([c.name,p.id,...c.variants||[]].join(' ')).includes(q)&&(f==='all'||f==='noavatar'&&!s.avatar||f==='nogallery'&&!s.gallery.length||f==='published'&&c.publish||f==='unpublished'&&!c.publish)});
 $('#count').textContent=list.length+' de '+people.length;
 $('#people').innerHTML=list.map(p=>{const c=effective(p),s=selected(p);return '<button data-id="'+esc(p.id)+'" aria-current="'+(person.id===p.id)+'">'+(s.avatar?'<img loading="lazy" src="'+esc(preview(s.avatar.url,96))+'" alt="" referrerpolicy="no-referrer">':'<span class="initial">'+esc(c.name[0])+'</span>')+'<span>'+esc(c.name)+'<small>'+(p.descents||0)+' descensos · '+s.gallery.length+' fotos</small></span></button>'}).join('');
}
function choiceCard(p,actions){return '<article class="photo"><a href="'+esc(preview(p.url,1400))+'" target="_blank" rel="noopener"><img src="'+esc(preview(p.url))+'" alt="'+esc(p.title||'Foto candidata')+'" loading="lazy" referrerpolicy="no-referrer"></a>'+(p.title?'<p>'+esc(p.title)+'</p>':'')+(p.credit&&p.credit!==p.title?'<p>'+esc(p.credit)+'</p>':'')+(p.source?'<a href="'+esc(p.source)+'" target="_blank" rel="noopener">Fuente ↗</a>':'')+actions+'</article>'}
function candidateCard(p){const i=candidates.push(p)-1;return choiceCard(p,'<button data-photo="'+i+'" data-use="avatar">Usar de avatar</button><button data-photo="'+i+'" data-use="gallery">Añadir a galería</button>')}
function renderCurrent(){const s=selected(person);
 $('#current').innerHTML='<div class="selection"><div><h3>Avatar</h3>'+(s.avatar?'<img class="avatar-preview" src="'+esc(preview(s.avatar.url,240))+'" alt="" referrerpolicy="no-referrer"><div class="av-acts"><button data-frame>Ajustar encuadre</button><button data-remove-avatar>Quitar</button></div>':'<div class="avatar-preview">Sin foto</div>')+'</div><div><h3>Galería · '+s.gallery.length+'/30</h3><div class="gallery">'+s.gallery.map((p,i)=>choiceCard(p,'<button data-gallery-avatar="'+i+'">Usar de avatar</button><button data-remove="'+i+'">Quitar</button>')).join('')+'</div>'+(s.gallery.length?'':'<p class="muted">Todavía no hay fotos destacadas.</p>')+'</div></div>';
}
const nameKey=s=>norm(s).replace(/[^a-z ]/g,'').replace(/([a-km-z])\1+/g,'$1').replace(/\s+/g,' ').trim();
function albumsFor(p){
 const names=new Set([p.name,...p.variants||[],effective(p).name,...effective(p).variants||[]].map(nameKey)),ids=new Set([p.id,...data.companions.filter(c=>decisions[c.id]?.mergeInto===p.id).map(c=>c.id)]);
 const result=new Map();
 for(const r of data.rows){const edited=rowsDec[r.row];const has=edited?edited.some(n=>names.has(nameKey(n))):r.ids?.some(id=>ids.has(id));if(!has)continue;
 for(const a of r.albums||[])if(url(a)&&!result.has(a))result.set(a,[r.r,r.s,r.d].filter(Boolean).join(' · '));}
 return result;
}
let rowsDec={};
function render(){
 albumGeneration++; candidates=[];const c=effective(person);sidebar();$('#name').textContent=c.name;$('#meta').textContent=(person.descents||0)+' descensos · '+(c.publish?'Publicado':'No publicado');$('#profile').hidden=!person.publish;$('#profile').href='/companeros/'+encodeURIComponent(person.id)+'/';$('#back').href='/admin/companeros/?c='+encodeURIComponent(person.id);
 renderCurrent();
 const a=albumsFor(person);$('#albums').innerHTML=a.size?[...a].map(([u,label])=>'<option value="'+esc(u)+'">'+esc(label)+'</option>').join(''):'<option value="">Sin álbumes vinculados</option>';
 $('#load').disabled=!a.size;$('#album-status').textContent=a.size+' álbumes distintos de sus descensos';$('#candidates').innerHTML='';setAlbumLink();
 const p=editorial[person.id];if(a.size)$('#load').click();$('#editorial').innerHTML=p?'<h3>Del artículo de Packrafting.cat</h3><p class="muted">'+esc(portraitGuidance[person.id]?.reason||'Candidata editorial. Confirma la identidad y los derechos.')+'</p><div class="photos">'+candidateCard(p)+'</div>':'';
 $('#imported').innerHTML=(imported[person.id]||[]).map(candidateCard).join('');
}
function setAlbumLink(){const a=$('#albums').value;$('#open-album').hidden=!a;$('#open-album').href=a||'#'}
$('#albums').onchange=()=>{albumGeneration++;setAlbumLink();$('#candidates').innerHTML='';$('#album-status').textContent='Selecciona «Ver fotos del álbum».';$('#load').disabled=!$('#albums').value};
$('#load').onclick=async()=>{const a=$('#albums').value;if(!a)return;const gen=++albumGeneration;$('#load').disabled=true;$('#album-status').textContent='Cargando fotos…';
 try{const r=await fetch('/api/album?u='+encodeURIComponent(a));const j=await r.json();if(!r.ok||j.error)throw Error(j.error||'No se pudo abrir');if(gen!==albumGeneration)return;const list=(j.photos||[]).filter(p=>!p.v&&url(p.u));$('#album-status').textContent=list.length?list.length+' fotos. Revisa las caras y el encuadre.':'No se han encontrado fotos; abre el álbum original.';$('#candidates').innerHTML=list.map(p=>candidateCard({url:p.u,source:a,title:$('#albums').selectedOptions[0].textContent,credit:''})).join('')}
 catch(e){if(gen===albumGeneration)$('#album-status').textContent=e.message}
 finally{if(gen===albumGeneration)$('#load').disabled=false}
};
async function store(id,patch){
 const r=await api('/api/companions/photos',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({id,selection:patch})}),j=await r.json().catch(()=>({}));
 if(!r.ok||!j.ok)throw Error(j.error||'Error '+r.status);
 photos[id]=j.selection;sidebar();if(person.id===id)renderCurrent();
}
/** Abre el encuadre y guarda el recorte. La foto original y su encuadre quedan en la selección, para poder cambiarlo. */
function setAvatar(p){
 const id=person.id,name=effective(person).name,original=p.original||p.url,g=editorial[id]?.url===original?portraitGuidance[id]:null;
 frame({name,url:original,crop:p.crop||(g?{x:g.x/100,y:g.y/100,z:g.zoom/100}:null),save:async(jpeg,crop)=>{
  const r=await api('/api/companions/avatar/'+encodeURIComponent(id),{method:'POST',headers:{'content-type':'image/jpeg'},body:jpeg}),j=await r.json().catch(()=>({}));
  if(!r.ok||!j.url)throw Error(j.error||'Error '+r.status);
  await store(id,{avatar:{url:j.url,original,crop,source:p.source,title:p.title,credit:p.credit}});message('Avatar de '+name+' guardado.');
 }});
}
async function save(patch){
 if(busy)return;const id=person.id;busy=true;message('Guardando selección…');
 try{await store(id,patch);message('Guardado.')}
 catch(e){message('No se guardó: '+e.message,true)}finally{busy=false}
}
$('#q').oninput=sidebar;$('#filter').onchange=sidebar;
$('#people').onclick=e=>{const b=e.target.closest('[data-id]');if(!b)return;person=people.find(p=>p.id===b.dataset.id);const u=new URL(location.href);u.searchParams.set('c',person.id);history.replaceState(null,'',u);render();};
$('#detail').onclick=e=>{const b=e.target.closest('button');if(!b||busy)return;const s=selected(person);
 if(b.hasAttribute('data-photo')){const p=candidates[Number(b.dataset.photo)];if(!p)return;if(b.dataset.use==='avatar')setAvatar(p);
 else{if(s.gallery.some(x=>x.url===p.url)){message('La foto ya está en la galería.');return}if(s.gallery.length>=30){message('La galería admite hasta 30 fotos.',true);return}if(confirm('¿Añadir esta foto a la galería? Confirma identidad y permiso de publicación.'))save({gallery:[...s.gallery,p]})}}
 if(b.hasAttribute('data-frame'))setAvatar(s.avatar);
 if(b.hasAttribute('data-gallery-avatar'))setAvatar(s.gallery[Number(b.dataset.galleryAvatar)]);
 if(b.hasAttribute('data-remove-avatar')){if(confirm('¿Quitar el avatar?'))save({avatar:null})}
 if(b.hasAttribute('data-remove'))save({gallery:s.gallery.filter((_,i)=>i!==Number(b.dataset.remove))});
};
$('#manual').onsubmit=e=>{e.preventDefault();const p=Object.fromEntries(new FormData(e.target));p.url=url(p.url);p.source=url(p.source);if(!p.url){message('Introduce una URL HTTPS válida.',true);return}$('#candidates').insertAdjacentHTML('afterbegin',candidateCard(p));e.target.reset();message('Candidata añadida. Elige si quieres usarla como avatar o galería.')};
$('#import').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;const j=JSON.parse(await f.text());if(j.version!==1||!j.selections)throw Error('Formato no reconocido');let n=0;for(const p of people){const s=j.selections[p.id];if(!s)continue;const list=[s.avatar,s.feature,...(Array.isArray(s.custom)?s.custom:[])].filter(x=>url(x?.url)).map(x=>({url:url(x.url),source:url(x.source),title:String(x.title||'Foto importada').slice(0,200),credit:String(x.credit||'').slice(0,200)}));if(list.length){imported[p.id]=list;n+=list.length}}$('#imported').innerHTML=(imported[person.id]||[]).map(candidateCard).join('');message(n+' candidatas recuperadas. Selecciónalas para guardarlas.')}catch(err){message('No se pudo importar: '+err.message,true)}};
gate('companeros',load);
