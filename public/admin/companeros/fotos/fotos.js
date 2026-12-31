import {editorial,portraitGuidance} from './editorial.js';
import { api, gate } from '/admin/session.js?v=1';
import { frame } from './encuadre.js?v=3';
import { FULL, MAX_CANDIDATES, daysOf, googleDay, isDay, lacking, marcadasDe, pendingAlbums, photoDay, photosOn, sortDays, toggle, tripKey } from './albumes.js?v=5';
import { view } from './visor.js?v=3';
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]), norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const url=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
const preview=(u,size=480)=> /^https:\/\/lh3\.googleusercontent\.com\//.test(u)?u.replace(/=[^/=]*$/,'')+'=w'+size:u;
// «?ver=sin-fotos»: la misma lista de días, pero con todos los descensos que no tienen fotos de su día.
const ALL=new URL(location.href).searchParams.get('ver')==='sin-fotos';
let data,none={},fixes={},albumLog={},decisions={},photos={},people=[],person,imported={},candidates=[],busy=false,albumGeneration=0,days=[],taken=new Map(),showAll=false,elegidas=[],suyas=new Map(),marcadas=[],todasMarcadas=false;
function message(s,err=false){$('#status').textContent=s;$('#status').hidden=!s;$('#status').classList.toggle('error',err)}
const read=async path=>{const r=await api('/api/companions/'+path);if(!r.ok)throw Error(r.status===401?'La sesión ha terminado.':'Error HTTP '+r.status);return r.json()};
const effective=p=>({...p,...(decisions[p.id]||{})});
const selected=p=>{const s=photos[p.id]||{},c=effective(p);return {avatar:Object.hasOwn(s,'avatar')?s.avatar:(url(c.avatar)?{url:c.avatar,source:url(c.album)}:null),gallery:s.gallery||[],marked:s.candidates||[]}};
async function load(){
  try{
    // Las de «Fotos favoritas» son una ayuda: si no llegan, el selector funciona igual.
    [data,decisions,photos,fixes,albumLog,none,elegidas]=await Promise.all([read('data'),read('decisions'),read('photos'),read('albumes'),read('albumes-log'),read('sin-fotos'),ALL?[]:api('/api/calfotos/seleccion').then(r=>r.ok?r.json():{}).then(j=>j.fotos||[]).catch(()=>[])]); rowsDec=decisions.rows||{}; decisions=decisions.comp||{};
    taken=new Map();for(const r of data.rows)if(isDay(r.d))for(const u of r.albums||[])taken.set(u,[...taken.get(u)||[],r.d]);
    people=data.companions.filter(p=>!effective(p).mergeInto&&!effective(p).deleted).sort((a,b)=>(b.descents||0)-(a.descents||0)||a.name.localeCompare(b.name,'es'));
    if(!people.length){message('No hay compañeros sincronizados.');return}
    if(ALL){setupAll();return}
    suyas=new Map(people.map(p=>{const {names}=quienEs(p);return [p.id,marcadasDe(elegidas,n=>names.has(nameKey(n)))]}));
    const id=new URL(location.href).searchParams.get('c');person=people.find(p=>p.id===id)||people[0];$('#workspace').hidden=false;
    // Alguien recién añadido en el panel no está aquí hasta la siguiente sincronización: se avisa, para no poner su foto a otra persona.
    if(id&&person.id!==id)message('Esa persona todavía no está en la lista sincronizada. Se muestra '+effective(person).name+'.',true);else message('');render();
  }catch(e){message(e.message,true)}
}
function sidebar(){
 const q=norm($('#q').value),f=$('#filter').value;
 const list=people.filter(p=>{const c=effective(p),s=selected(p);return norm([c.name,p.id,...c.variants||[]].join(' ')).includes(q)&&(f==='all'||f==='noavatar'&&!s.avatar||f==='marcadas-noavatar'&&!s.avatar&&suyas.get(p.id)?.length||f==='socios-noavatar'&&c.socio&&!s.avatar||f==='nogallery'&&!s.gallery.length||f==='published'&&c.publish||f==='unpublished'&&!c.publish)});
 $('#count').textContent=list.length+' de '+people.length;
 $('#people').innerHTML=list.map(p=>{const c=effective(p),s=selected(p);return '<button data-id="'+esc(p.id)+'" aria-current="'+(person.id===p.id)+'">'+(s.avatar?'<img loading="lazy" src="'+esc(preview(s.avatar.url,96))+'" alt="" referrerpolicy="no-referrer">':'<span class="initial">'+esc(c.name[0])+'</span>')+'<span>'+esc(c.name)+'<small>'+(p.descents||0)+' descensos'+(suyas.get(p.id)?.length?' · sale en '+plural(suyas.get(p.id).length,'foto','fotos'):'')+(s.gallery.length?' · galería '+s.gallery.length:'')+'</small></span></button>'}).join('');
}
function choiceCard(p,actions){return '<article class="photo"><a href="'+esc(preview(p.url,1400))+'" target="_blank" rel="noopener"><img src="'+esc(preview(p.url))+'" alt="'+esc(p.title||'Foto candidata')+'" loading="lazy" referrerpolicy="no-referrer"></a>'+(p.title?'<p>'+esc(p.title)+'</p>':'')+(p.credit&&p.credit!==p.title?'<p>'+esc(p.credit)+'</p>':'')+(p.source?'<a href="'+esc(p.source)+'" target="_blank" rel="noopener">Fuente ↗</a>':'')+actions+'</article>'}
function candidateCard(p){const i=candidates.push(p)-1;return choiceCard(p,'<button data-photo="'+i+'" data-use="avatar">Usar de avatar</button><button data-photo="'+i+'" data-use="gallery">Añadir a galería</button>')}
function renderCurrent(){const s=selected(person);
 $('#current').innerHTML='<div class="selection"><div><h3>Avatar</h3>'+'<button class="av-pic" '+(s.avatar?'data-frame aria-label="Ajustar el encuadre del avatar"><img class="avatar-preview" src="'+esc(preview(s.avatar.url,240))+'" alt="" referrerpolicy="no-referrer">':'data-upload aria-label="Subir una foto para el avatar"><span class="avatar-preview">Sin foto</span>')+'</button><div class="av-acts"><button class="go" data-upload>Subir foto</button>'+(s.avatar?'<button data-frame>Ajustar encuadre</button><button data-remove-avatar>Quitar</button>':'')+'</div>'+'</div><div><h3>Galería · '+s.gallery.length+'/30</h3><div class="gallery">'+s.gallery.map((p,i)=>choiceCard(p,'<button data-gallery-avatar="'+i+'">Usar de avatar</button><button data-remove="'+i+'">Quitar</button>')).join('')+'</div>'+(s.gallery.length?'':'<p class="muted">Todavía no hay fotos destacadas.</p>')+'</div></div>';
}
const nameKey=s=>norm(s).replace(/[^a-z ]/g,'').replace(/([a-km-z])\1+/g,'$1').replace(/\s+/g,' ').trim();
/** Sus nombres y sus fichas, contando las unidas a la suya. */
function quienEs(p){
 const juntas=data.companions.filter(c=>decisions[c.id]?.mergeInto===p.id);
 const names=new Set([p.name,...p.variants||[],effective(p).name,...effective(p).variants||[],...juntas.flatMap(c=>[c.name,...c.variants||[]])].map(nameKey));
 return {names,ids:new Set([p.id,...juntas.map(c=>c.id)])};
}
function daysFor(p){
 const {names,ids}=quienEs(p);
 const rows=[];
 for(const r of data.rows){const edited=rowsDec[r.row];const has=edited?edited.some(n=>names.has(nameKey(n))):r.ids?.some(id=>ids.has(id));if(has)rows.push({...r,people:(edited||r.ids||[]).length,albums:[...new Set([fixes[tripKey(r)],...r.albums||[]])].filter(url)});}
 return daysOf(rows);
}
let rowsDec={};
function render(){
 albumGeneration++; candidates=[];const c=effective(person);sidebar();$('#name').textContent=c.name;$('#meta').textContent=(person.descents||0)+' descensos · '+(c.publish?'Ficha pública':'Ficha sin publicar');renderNotice();$('#profile').hidden=!person.publish;$('#profile').href='/companeros/'+encodeURIComponent(person.id)+'/';$('#back').href='/admin/companeros/?c='+encodeURIComponent(person.id);
 renderCurrent();
 const p=editorial[person.id];$('#editorial').innerHTML=p?'<h3>Del artículo de Packrafting.cat</h3><p class="muted">'+esc(portraitGuidance[person.id]?.reason||'Candidata editorial. Confirma la identidad y los derechos.')+'</p><div class="photos">'+candidateCard(p)+'</div>':'';
 $('#imported').innerHTML=(imported[person.id]||[]).map(candidateCard).join('');$('#manuals').innerHTML='';
 renderMarked();days=sortDays(daysFor(person),$('#order').value);showAll=false;todasMarcadas=false;renderMarcadas();renderDays();loadDays(!marcadas.length);
}
const muro=list=>'<div class="wall">'+list.map((p,k)=>'<div class="shot" style="--r:'+((p.w/p.h)||1.33).toFixed(3)+'" data-u="'+esc(p.url)+'"><button class="shot-i" data-view="'+k+'" aria-label="Ver la foto '+(k+1)+' en grande"><img loading="lazy" src="'+esc(preview(p.url,400))+'" alt="" referrerpolicy="no-referrer"></button><button class="star" data-star="'+k+'"></button></div>').join('')+'</div>';
const PRIMERAS=12;
/** Fotos donde se ha dicho que sale, en «Fotos favoritas». Las primeras, donde no sale nadie más. */
function renderMarcadas(){
 marcadas=(suyas.get(person.id)||[]).map(f=>({url:f.src,w:f.w,h:f.h,t:f.t,source:url(f.album),title:[f.donde,photoDay(f.t)&&day(photoDay(f.t))].filter(Boolean).join(' · '),credit:'',con:f.con}));
 const solo=marcadas.filter(p=>!p.con.length).length,n=marcadas.length,rest=n-PRIMERAS;
 $('#tagged').innerHTML=n?'<h3>Fotos donde sale · '+n+'</h3><p class="muted">'+(solo===n?'En todas sale sin nadie más':solo?'Primero, '+(solo===1?'la única':'las '+solo)+' donde sale sin nadie más':'En todas sale con más gente: comprueba quién es')+'. Marcadas en <a href="/admin/favoritas/">Fotos favoritas</a>.</p>'+muro(todasMarcadas?marcadas:marcadas.slice(0,PRIMERAS))+(rest>0&&!todasMarcadas?'<button type="button" data-mas>Ver '+plural(rest,'foto más','fotos más')+'</button>':''):'';
 paintStars();
}
const conQuien=p=>[p.title,p.con.length?'Con '+p.con.join(', '):'Sin nadie más'].filter(Boolean).join(' · ');
$('#tagged').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-mas')){todasMarcadas=true;renderMarcadas();$('#tagged [data-view="'+PRIMERAS+'"]')?.focus();return}
 if(b.dataset.star)mark(marcadas[Number(b.dataset.star)]);
 if(b.dataset.view)view({list:marcadas,at:Number(b.dataset.view),src:p=>preview(p.url,1600),thumb:p=>preview(p.url,400),note:conQuien,marked:isMarked,mark,use:setAvatar});
};
const FIRST=8, day=d=>isDay(d)?new Date(d+'T12:00:00Z').toLocaleDateString('es-ES',{day:'numeric',month:'short',year:'numeric'}):d||'sin fecha';
const plural=(n,one,many)=>n+' '+(n===1?one:many);
const tripNames=x=>{let last='';return [...new Set(x.trips.map(t=>{const same=t.r&&t.r===last;last=t.r;return [same?'':t.r,t.s].filter(Boolean).join(' · ')}))].filter(Boolean).join(' + ')||'Descenso'};
const who=x=>x.people===1?'Solo esta persona':x.people+' personas'+(x.group?' · puede haber menores':'');
const section=(x,i,hide)=>'<section class="alb"'+(hide?' hidden':'')+' data-i="'+i+'"><button class="alb-h" data-day="'+i+'" aria-expanded="false"><span><b>'+esc(tripNames(x))+'</b><small>'+esc(day(x.d))+' · '+(x.names??who(x))+(x.trips.every(t=>t.v)?' · visita, sin remar':'')+'</small></span><span class="alb-n">'+(x.albums.length?'…':'sin álbum')+'</span></button><div class="alb-b" hidden></div></section>';
/** La lista completa de sus días en el río, con fotos o sin ellas. */
function renderDays(){
 const trips=days.reduce((n,x)=>n+x.trips.length,0);
 $('#album-status').textContent=days.length?plural(trips,'descenso','descensos')+' en '+plural(days.length,'día','días')+'. En cada uno, solo las fotos hechas ese día. Toca una para verla en grande y la ☆ para guardarla como candidata.':'No tiene ningún descenso apuntado. Puedes añadir una foto por URL o pedírsela.';
 $('#order-box').hidden=days.length<3;
 $('#albums').innerHTML=days.map((x,i)=>section(x,i,i>=FIRST&&!showAll)).join('');
 const rest=days.length-FIRST;$('#more').hidden=rest<=0||showAll;$('#more').textContent=rest===1?'Ver 1 día más':'Ver '+rest+' días más';
}
$('#more').onclick=()=>{showAll=true;document.querySelectorAll('#albums .alb').forEach(x=>{x.hidden=false});$('#more').hidden=true;loadDays()};
$('#order').onchange=()=>{albumGeneration++;days=sortDays(days,$('#order').value);renderDays();loadDays()};
const albumCache=new Map();
function album(u,fresh){
 if(!albumCache.has(u))albumCache.set(u,fetch('/api/album?todas=1&u='+encodeURIComponent(u),fresh?{cache:'reload'}:{}).then(async r=>{const j=await r.json().catch(()=>({}));if(!r.ok||j.error)throw Error(j.error||'no se pudo abrir');return {url:u,cut:(j.photos||[]).length>=FULL,photos:(j.photos||[]).filter(p=>!p.v&&url(p.u))}}).catch(e=>{albumCache.delete(u);return {url:u,error:e.message,photos:[]}}));
 return albumCache.get(u);
}
/** Lee los álbumes de un día y se queda con sus fotos. */
async function loadDay(x){
 if(x.parts&&!x.parts.some(p=>p.error))return;
 const title=[tripNames(x),x.d].filter(Boolean).join(' · ');
 x.parts=(await Promise.all(x.albums.map(album))).map(a=>({...a,...photosOn(a.photos,x.d,taken.get(a.url))}));
 x.photos=x.parts.flatMap(a=>a.list.map(p=>({url:p.u,w:p.w,h:p.h,source:a.url,title,credit:''})));
}
const boxOf=x=>document.querySelector('#albums [data-i="'+days.indexOf(x)+'"]');
const countText=x=>x.none?'descartado':!x.albums.length?'sin álbum':x.photos.length?plural(x.photos.length,'foto','fotos'):x.parts.some(p=>p.error)?'álbum sin abrir':'sin fotos de ese día';
/** Cuenta las fotos de los días a la vista, de cuatro en cuatro; con «open», abre el primero que tenga. */
async function loadDays(open){
 const gen=albumGeneration,queue=days.filter((x,i)=>(showAll||i<FIRST)&&x.albums.length),all=[...queue];
 await Promise.all([0,1,2,3].map(async()=>{while(queue.length&&gen===albumGeneration){const x=queue.shift();await loadDay(x);if(gen===albumGeneration)boxOf(x).querySelector('.alb-n').textContent=countText(x)}}));
 if(open&&gen===albumGeneration&&!document.querySelector('.alb-h[aria-expanded=true]')){const x=all.find(y=>y.photos.length);if(x)openDay(days.indexOf(x),true)}
}
const link=(u,t)=>'<a href="'+esc(u)+'" target="_blank" rel="noopener">'+t+' ↗</a>';
const rowsOf=x=>data.rows.filter(r=>r.d===x.d&&x.trips.some(t=>t.r===(r.r||'')&&t.s===(r.s||'')));
/** Un día sin fotos: buscarlas en Google Fotos y poner su álbum. */
const fixForm=x=>isDay(x.d)?'<a class="btn-go" href="'+esc(googleDay(x.d))+'" target="_blank" rel="noopener">Tus Google Fotos de ese día ↗</a><form class="fix" novalidate><label>Álbum de ese día<input name="u" type="url" inputmode="url" autocomplete="off" placeholder="https://photos.app.goo.gl/…"></label><button>Guardar álbum</button><p class="muted" role="status">En Google Fotos, crea el álbum, compártelo con un enlace y pégalo aquí.</p></form>'+(ALL?(x.use||[]).map(u=>'<p>Otro descenso de ese día ya tiene álbum. <button type="button" data-same="'+esc(u)+'">Usar el mismo</button> '+link(u,'Verlo')+'</p>').join('')+'<p><button type="button" data-none>No hay fotos de ese día</button></p>':''):'';
async function saveFix(x,link){
 for(const r of rowsOf(x)){
  const q=await api('/api/companions/albumes',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({key:tripKey(r),url:link})}),j=await q.json().catch(()=>({}));
  if(!q.ok||!j.ok)throw Error(j.error||'Error '+q.status);
  delete albumLog[tripKey(r)];if(link)fixes[tripKey(r)]=link;else delete fixes[tripKey(r)];
 }
 x.albums=[...new Set(rowsOf(x).flatMap(r=>[fixes[tripKey(r)],...r.albums||[]]))].filter(url);x.parts=null;
 const i=days.indexOf(x);if(i<0)return;
 delete boxOf(x).querySelector('.alb-b').dataset.ready;await openDay(i,true);
}
$('#albums').onsubmit=async e=>{
 e.preventDefault();
 const f=e.target,x=days[Number(f.closest('.alb').dataset.i)],say=(t,err)=>{const p=f.querySelector('[role=status]');p.textContent=t;p.classList.toggle('bad',!!err)},b=f.querySelector('button'),u=f.elements.u.value.trim();
 if(!/^https:\/\/(photos\.app\.goo\.gl|photos\.google\.com)\/./.test(u)){say('Pega un enlace de Google Fotos, de los que empiezan por https://photos.app.goo.gl/',true);return}
 b.disabled=true;say('Mirando las fotos del álbum…');
 try{
  if(f.dataset.sure!==u){
   albumCache.delete(u);const a=await album(u,true);
   if(a.error||!a.photos.length){albumCache.delete(u);say('No se ven fotos en ese enlace. En Google Fotos, abre el álbum, pulsa «Compartir» y crea un enlace.',true);return}
   const on=photosOn(a.photos,x.d,taken.get(u));
   if(!on.list.length||on.undated){f.dataset.sure=u;b.textContent='Guardar igualmente';say((on.undated?'Sus fotos no llevan fecha':'No tiene fotos del '+day(x.d)+': son del '+on.others.slice(0,3).map(o=>day(o.d)).join(', ')+(on.others.length>3?'…':''))+(a.cut?'. Google solo da las '+FULL+' primeras, así que puede haberlas más adelante':'')+'.',true);return}
  }
  await saveFix(x,u);if(ALL)tally();message('Álbum guardado. Pasará a la hoja con la próxima sincronización, en una hora como mucho.');
 }catch(err){say('No se ha guardado: '+err.message,true)}finally{b.disabled=false}
};
const WHY={permiso:'la sincronización no tiene permiso para escribir en ella',perder:'la fila tiene dos álbumes que no están en ninguna otra y se perdería uno. Hay que cambiarla a mano',fila:'no se encuentra la fila con ese río, tramo y fecha',formula:'la celda tiene una fórmula. Hay que cambiarla a mano',comprobar:'al comprobarlo, la fila no coincidía. Mírala en la hoja'};
function notes(x){
 const own=new Set(days.map(y=>y.d)),out=[];
 const logs=rowsOf(x).map(r=>albumLog[tripKey(r)]).filter(Boolean),l=logs.find(y=>!y.ok)||logs[0],when=l&&esc(new Date(l.at).toLocaleString('es-ES',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}));
 if(l?.ok)out.push('Álbum pasado a la hoja el '+when+(l.row?', fila '+l.row:'')+'.'+((l.before||[]).some(url)?' Antes: '+l.before.filter(url).map((u,i)=>link(u,'álbum '+(i+1))).join(' · '):''));
 else if(pendingAlbums(rowsOf(x),fixes).length)out.push((l?'<span class="bad">Álbum guardado aquí, pero sin pasar a la hoja ('+when+'): '+esc(WHY[l.problem]||'ha fallado')+'.</span>':'Álbum puesto desde el panel: pasará a la hoja en una hora como mucho.')+' <button type="button" data-unfix>Deshacer</button>');
 for(const a of x.parts){
  if(a.error){out.push('No se ha podido leer un álbum: '+esc(a.error)+'. '+link(a.url,'Abrir el enlace'));continue}
  if(a.undated)out.push('Las fotos de un álbum no llevan fecha: pueden ser de otro día. '+link(a.url,'Abrir en Google Fotos'));
  if(a.near)out.push('Fotos con fecha del '+esc(day(a.near))+', no del '+esc(day(x.d))+'.');
  if(a.list.length&&!a.undated)out.push(link(a.url,'Abrir el álbum en Google Fotos'));
  const o=a.others.filter(y=>!own.has(y.d)),n=o.reduce((t,y)=>t+y.n,0);
  if(n)out.push('Este tramo tiene también '+plural(n,'foto','fotos')+' de otros días ('+o.slice(0,3).map(y=>esc(day(y.d))).join(', ')+(o.length>3?'…':'')+'). '+link(a.url,'Ver álbum'));
  if(a.cut)out.push('Google solo da las '+FULL+' primeras fotos de este álbum: puede haber más de ese día.');
 }
 const pages=[...new Map(x.trips.filter(t=>/^\/[^/]/.test(t.page)).map(t=>[t.page,t])).values()];
 for(const t of pages)out.push(link(t.page,'Ficha: '+esc(t.s||t.r)));
 return out.map(t=>'<p class="muted">'+t+'</p>').join('');
}
async function openDay(i,open){
 const x=days[i],box=boxOf(x),head=box.querySelector('.alb-h'),body=box.querySelector('.alb-b'),gen=albumGeneration;
 open??=body.hidden;body.hidden=!open;head.setAttribute('aria-expanded',String(open));
 if(!open||body.dataset.ready)return;
 body.innerHTML='<p class="muted">Cargando fotos…</p>';
 await loadDay(x);if(gen!==albumGeneration)return;
 if(!x.parts.some(p=>p.error))body.dataset.ready='1';
 head.querySelector('.alb-n').textContent=countText(x);
 if(ALL&&(x.none||x.photos.length)){box.classList.add('done');body.innerHTML=x.none?'<p class="muted">Descartado: no volverá a salir en esta lista. <button type="button" data-back>Deshacer</button></p>':'<div class="mini">'+x.photos.slice(0,12).map(p=>'<img loading="lazy" src="'+esc(preview(p.url,200))+'" alt="" referrerpolicy="no-referrer">').join('')+'</div>'+notes(x);return}
 box.classList.remove('done');
 body.innerHTML=(x.photos.length?muro(x.photos):'<p>'+(x.albums.length?'No hay fotos de ese día en los álbumes de la hoja.':'Este descenso no tiene álbum en la hoja.')+'</p>'+fixForm(x))+notes(x);
 paintStars();
}
/** Descarta un día sin fotos, o lo devuelve a la lista. */
async function setNone(x,on){
 for(const r of rowsOf(x)){
  const q=await api('/api/companions/sin-fotos',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({key:tripKey(r),on})}),j=await q.json().catch(()=>({}));
  if(!q.ok||!j.ok)throw Error(j.error||'Error '+q.status);
  if(on)none[tripKey(r)]=true;else delete none[tripKey(r)];
 }
 x.none=on;delete boxOf(x).querySelector('.alb-b').dataset.ready;await openDay(days.indexOf(x),true);if(ALL)tally();
}
let seen={n:0,all:0,out:0},year='',backMode=false;
const left=()=>days.filter(x=>!x.none&&!(x.parts&&x.photos.length)).length;
function tally(){
 const l=left(),more=seen.n<seen.all;
 if(backMode){$('#album-status').textContent=(more?'Mirando los álbumes: '+seen.n+' de '+seen.all+' días. ':'')+plural(days.length,'día descartado','días descartados')+' en '+year+'.';$('#more').hidden=more;$('#more').textContent='Volver a los que faltan';return}
 $('#album-status').textContent=(more?'Mirando los álbumes: '+seen.n+' de '+seen.all+' días. ':'')+(l?plural(l,'día','días')+' sin fotos'+(more?' de momento':' de '+seen.all+' en '+year)+'.':more?'':'No queda ninguno pendiente en '+year+'.');
 $('#more').hidden=!seen.out||more;$('#more').textContent='Ver '+plural(seen.out,'día descartado','días descartados');
}
function setupAll(){
 document.body.classList.add('all');$('#workspace').hidden=false;message('');
 $('h1').textContent='Descensos sin fotos de su día';document.title='Descensos sin fotos · Compañeros · Packrafting.cat';$('.source-area h3').hidden=true;
 const years=[...new Set(allRows().map(r=>r.d.slice(0,4)))].sort().reverse();
 $('#order-box').hidden=false;$('#order-box').innerHTML='Año <select id="year">'+years.map(y=>'<option>'+y+'</option>').join('')+'</select>';
 $('#year').onchange=()=>scan($('#year').value);$('#more').onclick=()=>scan(year,!backMode);
 scan(years[0]);
}
const allRows=()=>data.rows.filter(r=>isDay(r.d)&&!r.v);
/** Repasa un año, del último día al primero, y va enseñando los que no tienen fotos. Los álbumes se leen de cuatro en cuatro. */
async function scan(y,back){
 const gen=++albumGeneration,by=new Map();year=y;backMode=!!back;days=[];$('#albums').innerHTML='';
 for(const r of allRows())if(r.d.startsWith(y))by.set(r.d,[...by.get(r.d)||[],{...r,albums:[...new Set([fixes[tripKey(r)],...r.albums||[]])].filter(url)}]);
 const dates=[...by.keys()].sort().reverse(),queue=[...new Set(dates.flatMap(d=>by.get(d).flatMap(r=>r.albums)))],names=new Map(data.companions.map(c=>[c.id,effective(c).name]));
 seen={n:0,all:dates.length,out:0};tally();
 for(let i=0;i<4;i++)(async()=>{while(queue.length&&gen===albumGeneration)await album(queue.shift())})();
 for(const d of dates){
  const rows=by.get(d),got=new Map(await Promise.all([...new Set(rows.flatMap(r=>r.albums))].map(async u=>[u,(await album(u)).photos])));
  if(gen!==albumGeneration)return;
  const {rows:bad,use}=lacking(rows,d,u=>got.get(u),{taken,settled:r=>!!fixes[tripKey(r)]||(albumLog[tripKey(r)]?.ok&&r.albums.includes(albumLog[tripKey(r)].url))}),out=bad.filter(r=>none[tripKey(r)]),show=back?out:bad.filter(r=>!none[tripKey(r)]);
  seen.n++;if(out.length)seen.out++;
  if(show.length){
   const [x]=daysOf(show),n=[...new Set(show.flatMap(r=>rowsDec[r.row]||(r.ids||[]).map(id=>names.get(id))))].filter(Boolean);
   x.use=use;x.none=!!back;x.names=n.length?esc(n.slice(0,3).join(', '))+(n.length>3?' y '+(n.length-3)+' más':''):'sin compañeros apuntados';
   $('#albums').insertAdjacentHTML('beforeend',section(x,days.push(x)-1,false));
   await loadDay(x);if(gen!==albumGeneration)return;
   boxOf(x).querySelector('.alb-n').textContent=countText(x);
  }
  tally();
 }
}
const isMarked=p=>selected(person).marked.some(x=>x.url===p.url);
function paintStars(){if(ALL)return;const on=new Set(selected(person).marked.map(p=>p.url));document.querySelectorAll('.shot').forEach(s=>{const y=on.has(s.dataset.u),b=s.querySelector('.star');s.classList.toggle('on',y);b.textContent=y?'★':'☆';b.setAttribute('aria-pressed',String(y));b.setAttribute('aria-label',y?'Quitar de candidatas':'Guardar como candidata')})}
function renderMarked(){
 const m=selected(person).marked;
 $('#cands').innerHTML=m.length?'<h3>Candidatas · '+m.length+'</h3><p class="muted">Guardadas solo para administración. No se publican.</p><div class="photos">'+m.map((p,i)=>choiceCard(p,'<button class="go" data-marked-avatar="'+i+'">Usar de avatar</button><button data-marked-gallery="'+i+'">Añadir a galería</button><button data-unmark="'+i+'">Quitar</button>')).join('')+'</div>':'';
}
// Se pinta al momento y se guarda en orden: marcar varias seguidas no pierde ninguna.
let saving=Promise.resolve();
function mark(p){
 const id=person.id,before=selected(person).marked,next=toggle(before,{url:p.url,source:p.source,title:p.title,credit:p.credit});
 if(next.length>MAX_CANDIDATES){message('Caben hasta '+MAX_CANDIDATES+' candidatas. Quita alguna antes.',true);return}
 photos[id]={...photos[id],candidates:next};renderMarked();paintStars();
 saving=saving.then(async()=>{
  try{const r=await api('/api/companions/photos',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({id,selection:{candidates:photos[id].candidates}})}),j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw Error(j.error||'Error '+r.status);message('Candidatas guardadas.')}
  catch(e){message('No se han guardado las candidatas: '+e.message,true)}
 });
}
$('#albums').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.day){openDay(Number(b.dataset.day));return}
 if(b.closest('.fix'))return;
 const x=days[Number(b.closest('.alb').dataset.i)],act=b.dataset.same?()=>saveFix(x,b.dataset.same):b.hasAttribute('data-none')?()=>setNone(x,true):b.hasAttribute('data-back')?()=>setNone(x,false):null;
 if(act){b.disabled=true;act().then(()=>{if(ALL)tally()}).catch(e=>{b.disabled=false;message('No se ha guardado: '+e.message,true)});return}
 if(b.hasAttribute('data-unfix')){b.disabled=true;saveFix(x,null).then(()=>{if(ALL)tally()}).catch(e=>{b.disabled=false;message('No se ha deshecho: '+e.message,true)});return}
 const a=days[Number(b.closest('.alb').dataset.i)];
 if(b.dataset.star)mark(a.photos[Number(b.dataset.star)]);
 if(b.dataset.view)view({list:a.photos,at:Number(b.dataset.view),src:p=>preview(p.url,1600),thumb:p=>preview(p.url,400),marked:isMarked,mark,use:setAvatar});
};
function renderNotice(){$('#notice').innerHTML=effective(person).publish?'Al guardar el avatar, sale en la web. Comprueba que es la persona correcta.':'<b>Al guardar el avatar se publica su ficha</b>, con su nombre y sus descensos. No hay que hacer nada más. Comprueba que es la persona correcta.'}
async function store(id,patch){
 const r=await api('/api/companions/photos',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({id,selection:patch})}),j=await r.json().catch(()=>({}));
 if(!r.ok||!j.ok)throw Error(j.error||'Error '+r.status);
 photos[id]={...j.selection,candidates:photos[id]?.candidates||j.selection.candidates||[]};
 if(j.published)decisions[id]={...decisions[id],publish:true};
 sidebar();if(person.id===id){renderCurrent();if(j.published){$('#meta').textContent=(person.descents||0)+' descensos · Ficha pública';renderNotice()}}
 return j;
}
const savedText=(name,j)=>'Avatar de '+name+' guardado.'+(j.published?' Su ficha saldrá en la web en la próxima actualización, en una hora como mucho.':'');
/** Abre el encuadre y guarda el recorte. La foto original y su encuadre quedan en la selección, para poder cambiarlo. */
function setAvatar(p){
 const id=person.id,name=effective(person).name,original=p.original||p.url,g=editorial[id]?.url===original?portraitGuidance[id]:null;
 frame({name,url:original,publishes:!effective(person).publish,other:()=>pickFile(id),crop:p.crop||(g?{x:g.x/100,y:g.y/100,z:g.zoom/100}:null),save:async(jpeg,crop)=>{
  const r=await api('/api/companions/avatar/'+encodeURIComponent(id),{method:'POST',headers:{'content-type':'image/jpeg'},body:jpeg}),j=await r.json().catch(()=>({}));
  if(!r.ok||!j.url)throw Error(j.error||'Error '+r.status);
  message(savedText(name,await store(id,{avatar:{url:j.url,original,crop,source:p.source,title:p.title,credit:p.credit}})));
 }});
}
async function save(patch){
 if(busy)return;const id=person.id;busy=true;message('Guardando selección…');
 try{await store(id,patch);message('Guardado.')}
 catch(e){message('No se guardó: '+e.message,true)}finally{busy=false}
}
// Foto subida desde el ordenador o el móvil: se encuadra igual que las demás. Se guarda el recorte y, aparte y privada, la foto entera (reducida y sin ubicación) para poder cambiar el encuadre.
const file=document.createElement('input');file.type='file';file.accept='image/*';file.hidden=true;document.body.append(file);
let uploadFor='';
function pickFile(id){uploadFor=id;file.value='';file.click()}
file.onchange=()=>{if(file.files[0])uploadAvatar(uploadFor,file.files[0])};
async function shrink(f){
 const u=URL.createObjectURL(f);
 try{
  const i=new Image();i.src=u;await i.decode();
  for(const side of [2400,1800,1200]){
   const k=Math.min(1,side/Math.max(i.naturalWidth,i.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(i.naturalWidth*k));c.height=Math.max(1,Math.round(i.naturalHeight*k));
   const g=c.getContext('2d');g.imageSmoothingQuality='high';g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(i,0,0,c.width,c.height);
   const b=await new Promise(ok=>c.toBlob(ok,'image/jpeg',.88));if(b&&b.size<1.5e6)return b;
  }
  throw Error();
 }catch{throw Error('No se puede abrir esta foto. Prueba con un JPG o PNG (las HEIC del iPhone no se abren en todos los navegadores).')}
 finally{URL.revokeObjectURL(u)}
}
async function uploadAvatar(id,f){
 const p=people.find(x=>x.id===id);if(!p)return;
 let whole;message('Preparando la foto…');
 try{whole=await shrink(f);message('')}catch(e){document.querySelector('dialog.enc')?.close();message(e.message,true);return}
 const name=effective(p).name,local=URL.createObjectURL(whole),send=async(path,body)=>{const r=await api('/api/companions/avatar/'+encodeURIComponent(id)+path,{method:'POST',headers:{'content-type':'image/jpeg'},body}),j=await r.json().catch(()=>({}));if(!r.ok||!j.url)throw Error(j.error||'Error '+r.status);return j.url};
 frame({name,url:local,publishes:!effective(p).publish,other:()=>pickFile(id),save:async(jpeg,crop)=>{
  const original=await send('?entera=1',whole),u=await send('',jpeg);
  message(savedText(name,await store(id,{avatar:{url:u,original,crop,source:'',title:'',credit:''}})));
 }});
}
// En ordenador también se puede arrastrar la foto encima del avatar.
const drop=$('#current');
drop.ondragover=e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();drop.classList.add('drop')}};
drop.ondragleave=e=>{if(!drop.contains(e.relatedTarget))drop.classList.remove('drop')};
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drop');const f=e.dataTransfer.files[0];if(f)uploadAvatar(person.id,f)};
function addGallery(p){
 const s=selected(person);
 if(s.gallery.some(x=>x.url===p.url)){message('La foto ya está en la galería.');return}
 if(s.gallery.length>=30){message('La galería admite hasta 30 fotos.',true);return}
 if(confirm('¿Añadir esta foto a la galería? Confirma identidad y permiso de publicación.'))save({gallery:[...s.gallery,p]});
}
$('#q').oninput=sidebar;$('#filter').onchange=sidebar;
$('#people').onclick=e=>{const b=e.target.closest('[data-id]');if(!b)return;person=people.find(p=>p.id===b.dataset.id);const u=new URL(location.href);u.searchParams.set('c',person.id);history.replaceState(null,'',u);render();};
$('#detail').onclick=e=>{if(ALL)return;const b=e.target.closest('button');if(!b||busy)return;const s=selected(person);
 if(b.hasAttribute('data-photo')){const p=candidates[Number(b.dataset.photo)];if(!p)return;if(b.dataset.use==='avatar')setAvatar(p);
 else addGallery(p)}
 if(b.dataset.markedAvatar)setAvatar(s.marked[Number(b.dataset.markedAvatar)]);
 if(b.dataset.markedGallery)addGallery(s.marked[Number(b.dataset.markedGallery)]);
 if(b.dataset.unmark)mark(s.marked[Number(b.dataset.unmark)]);
 if(b.hasAttribute('data-upload'))pickFile(person.id);
 if(b.hasAttribute('data-frame'))setAvatar(s.avatar);
 if(b.hasAttribute('data-gallery-avatar'))setAvatar(s.gallery[Number(b.dataset.galleryAvatar)]);
 if(b.hasAttribute('data-remove-avatar')){if(confirm('¿Quitar el avatar?'))save({avatar:null})}
 if(b.hasAttribute('data-remove'))save({gallery:s.gallery.filter((_,i)=>i!==Number(b.dataset.remove))});
};
$('#manual').onsubmit=e=>{e.preventDefault();const p=Object.fromEntries(new FormData(e.target));p.url=url(p.url);p.source=url(p.source);if(!p.url){message('Introduce una URL HTTPS válida.',true);return}$('#manuals').insertAdjacentHTML('afterbegin',candidateCard(p));e.target.reset();message('Candidata añadida. Elige si quieres usarla como avatar o galería.')};
$('#import').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;const j=JSON.parse(await f.text());if(j.version!==1||!j.selections)throw Error('Formato no reconocido');let n=0;for(const p of people){const s=j.selections[p.id];if(!s)continue;const list=[s.avatar,s.feature,...(Array.isArray(s.custom)?s.custom:[])].filter(x=>url(x?.url)).map(x=>({url:url(x.url),source:url(x.source),title:String(x.title||'Foto importada').slice(0,200),credit:String(x.credit||'').slice(0,200)}));if(list.length){imported[p.id]=list;n+=list.length}}$('#imported').innerHTML=(imported[person.id]||[]).map(candidateCard).join('');message(n+' candidatas recuperadas. Selecciónalas para guardarlas.')}catch(err){message('No se pudo importar: '+err.message,true)}};
gate('companeros',load);
