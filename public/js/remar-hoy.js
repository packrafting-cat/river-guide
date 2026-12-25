import { sharedSearch, searchLink, shareMessage, validRadius, MAX_RADIUS } from './remar-hoy-share.js';
import { CONFIG, realImage, heroPlaceholder } from './config.js';
import { recommend, validPoint } from './remar-hoy-modelo.js';
import { getSettings, fmtFlow, fmtDist } from './settings.js';
import { esc, norm } from './data.js';
import { parsePoint } from './point-picker.js';
import { getMe, meFromAccount, descentsOf } from './me.js';
import { cid, favorites, wishlist } from './comunidad.js';
import { pickFor } from './rango-segun.js';
import { viewBy } from './rango-modelo.js';

const $=id=>document.getElementById(id);
const read=async(url)=>{const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return r.json();};
let point=null, sections=null, levels=null, history=null, catalogError=false, sequence=0, flowSeq=0, flowNow=null, candidates=[],other=[];
const labels={good:'Dentro del rango · ideal',low:'En mínimos · consultar',high:'Caudal alto · consultar',vlow:'Bajo mínimos',vhigh:'Por encima del máximo',norange:'Sin rango de navegación',stale:'Lectura antigua',reference:'Medidor orientativo',conflict:'Rangos discrepantes',none:'Sin datos actuales'};
let map, marker, resultMap, resultOrigin, resultDots, resultRange, resultPins=new Map(), boundsKey='';
const photoCache=new Map();let photoObserver;
const choices={grade:['1','2','3','4','5'],mode:['explore','familiar','neutral']};
const defaultChoice={grade:'2',mode:'explore'};
function setChoice(group,value){const selected=choices[group].includes(String(value))?String(value):defaultChoice[group];for(const v of choices[group])$(group+'-'+v).checked=v===selected;}
function getChoice(group){return choices[group].find(v=>$(group+'-'+v).checked)||defaultChoice[group];}
const settings=getSettings();setChoice('grade',settings.maxGrade);setChoice('mode','explore');
if(window.L){
  map=L.map('map-hoy',{scrollWheelZoom:false}).setView([41.3,-1],5);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);
  map.on('click',e=>{sequence++;setPoint([e.latlng.lat,e.latlng.wrap().lng],'Punto del mapa',false);});
}
function setPoint(p,name,zoom=true){
  if(!validPoint(p)) return;
  point=p;$('location').textContent=name+' · '+p.map(n=>n.toFixed(3)).join(', ');
  if(map){if(marker)marker.setLatLng(p);else marker=L.marker(p,{title:'Punto de partida'}).addTo(map);if(zoom)map.setView(p,9);}
  render();if(!$('share-panel').hidden&&sections)prepareShare();
}
$('gps').addEventListener('click',()=>{
  const token=++sequence;$('location').textContent='Solicitando ubicación…';
  if(!navigator.geolocation){$('location').textContent='Geolocalización no disponible. Busca una población o toca el mapa.';return;}
  navigator.geolocation.getCurrentPosition(({coords})=>{if(token===sequence)setPoint([coords.latitude,coords.longitude],'Mi ubicación',true,'gps');},()=>{if(token===sequence)$('location').textContent='No se pudo obtener la ubicación. Busca una población o toca el mapa.';},{timeout:12000,maximumAge:60000});
});
$('search').addEventListener('submit',async e=>{
  e.preventDefault();const token=++sequence,q=$('place').value.trim(),p=parsePoint(q);
  if(p){setPoint(p,'Coordenadas');return;}
  if(!q)return;$('location').textContent='Buscando población…';
  try{
    const list=await read('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=es&q='+encodeURIComponent(q));
    if(token!==sequence)return;
    const r=list[0], coords=r&&[Number(r.lat),Number(r.lon)];if(!validPoint(coords))throw Error();
    setPoint(coords,r.display_name,true,'place');
  }catch{if(token===sequence){const match=sections?.find(s=>[s.a,s.pi,s.r].some(n=>n&&norm(n)===norm(q))&&validPoint(s.p));if(match)setPoint(match.p,q+' (embarque de referencia de la guía)',true,'place');else $('location').textContent='No se encontró la ubicación. Prueba otra población, coordenadas o el mapa.';}}
});
let radiusKm=100,radiusTimer;
function updateSearch(){render();if(!$('share-panel').hidden)prepareShare();}
function setRadius(n){if(!validRadius(n))return false;radiusKm=n;$('radius').value=String(n);$('radius-slider').max=String(Math.min(MAX_RADIUS,Math.max(500,Math.ceil(n/100)*100)));$('radius-slider').value=String(n);return true;}
function radiusChanged(id,commit){const n=Number($(id).value);clearTimeout(radiusTimer);if(!setRadius(n)){if(commit)setRadius(radiusKm);return;}if(commit)updateSearch();else radiusTimer=setTimeout(updateSearch,130);}
for(const id of ['radius','radius-slider']){
  $(id).addEventListener('input',()=>radiusChanged(id,false));
  $(id).addEventListener('change',()=>radiusChanged(id,true));
}
for(const [group,values] of Object.entries(choices))for(const value of values)$(group+'-'+value).addEventListener('change',()=>{if($(group+'-'+value).checked){setChoice(group,value);updateSearch();}});
$('refresh').addEventListener('click',refresh);
const opts=()=>({point,radius:radiusKm,grade:Number(getChoice('grade')),mode:getChoice('mode')});
const tile=()=>L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'});
function card(x,rank=0){
  const {s,km,flow,state,candidate,visited,wished,favorite}=x,href='/?t='+encodeURIComponent(s.id);
  const number=Number.isFinite(flow?.v)&&Number.isFinite(flow?.t);
  const value=number?(flow.on==='h'?(settings.units.flow==='cfs'?(flow.v*3.28084).toFixed(2)+' ft':flow.v.toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2})+' m'):fmtFlow(flow.v)):'';
  const when=number?new Date(flow.t).toLocaleString('es-ES',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
  const color=['good','low','high','vlow','vhigh'].includes(state)?state:'none';
  const tags=[candidate&&visited===false?'Por descubrir':visited===true?'Ya remado':'',wished?'Quiero ir':favorite?'Favorito':''].filter(Boolean).map(t=>'<span class="rh-tag">'+esc(t)+'</span>').join('');
  return '<article id="rh-'+esc(s.id)+'" class="rh-card '+(candidate?'eligible':'')+'"><div class="rh-cover" data-photo="'+esc(s.id)+'">'+heroPlaceholder('rh-cover-placeholder')+(rank?'<span class="rh-rank'+(candidate?'':' rh-rank-other')+'">'+rank+'</span>':'')+'</div><div class="rh-card-body"><h3><a href="'+href+'" target="_blank" rel="noopener"><span class="rh-river">'+esc(s.r)+'</span> <span class="rh-section">· '+esc(s.s)+'</span></a></h3><p class="rh-place">'+esc([s.rg,s.c].filter(Boolean).join(', '))+'</p><div class="rh-meta"><span><b>'+esc(fmtDist(km,0))+'</b> al embarque</span><span>Grado <b>'+esc(s.g||'sin confirmar')+'</b></span>'+(s.k?'<span><b>'+esc(fmtDist(s.k))+'</b> de río</span>':'')+'</div><div class="fs-row rh-state '+color+'"><span class="fs-dot '+color+'" aria-hidden="true"></span><div class="rh-flow-body"><span class="rh-state-label">'+esc(labels[state])+'</span>'+(number?'<span class="rh-flow">'+esc(value)+'</span> <span class="rh-time">'+esc(when)+'</span>':'')+'</div></div>'+(tags?'<div class="rh-tags">'+tags+'</div>':'')+(s.ok===0?'<p class="rh-warning">Ficha pendiente de revisar.</p>':'')+(s.hz?'<p class="rh-warning">⚠️ Consulta los peligros de la ficha.</p>':'')+'</div><div class="rh-actions"><a class="btn" href="'+href+'" target="_blank" rel="noopener">Ver ficha ↗</a>'+(rank?'<button type="button" class="rh-map-link" data-map-id="'+esc(s.id)+'">Ver en mapa</button>':'')+'</div></article>';
}
function imageOf(id){
  if(!photoCache.has(id))photoCache.set(id,fetch(CONFIG.sectionUrl(id)).then(r=>r.ok?r.json():null).then(d=>{
    const url=d?.image;if(!realImage(url))return null;
    return /googleusercontent\.com/.test(url)?url.replace(/=[^/=]*$/,'')+'=w360-h270-c':url;
  }).catch(()=>null));
  return photoCache.get(id);
}
function photos(){
  photoObserver?.disconnect();
  if(!document.querySelectorAll)return;
  const load=async el=>{
    const url=await imageOf(el.dataset.photo);
    if(!url||!el.isConnected)return;
    const img=document.createElement('img');img.className='rh-photo';img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
    img.addEventListener('load',()=>{if(el.isConnected){img.classList.add('loaded');el.querySelector('.rh-cover-placeholder')?.setAttribute('hidden','');}});
    img.addEventListener('error',()=>img.remove());img.src=url;el.append(img);
  };
  if(typeof IntersectionObserver!=='undefined'){
    photoObserver=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){photoObserver.unobserve(e.target);load(e.target);}},{rootMargin:'160px'});
    for(const el of document.querySelectorAll('[data-photo]'))photoObserver.observe(el);
  }else for(const el of document.querySelectorAll('#results [data-photo], #others [data-photo]'))load(el);
}
function fitResults(){
  if(!resultMap||!point)return;
  // Encuadra siempre el radio completo, también si ningún tramo tiene rango ideal.
  const bounds=resultRange.getBounds();
  for(const x of [...candidates.slice(0,40),...(!$('map-ideal-only').checked?other.slice(0,40):[])])bounds.extend(x.s.p);
  resultMap.fitBounds(bounds,{padding:[22,22],maxZoom:12});
}
function mapResults(radius){
  if(!window.L)return;
  $('result-map-panel').hidden=false;
  if(!resultMap){
    resultMap=L.map('result-map',{scrollWheelZoom:false}).setView(point,9);
    tile().addTo(resultMap);
    resultDots=L.layerGroup().addTo(resultMap);
    resultRange=L.circle(point,{radius:radius*1000,color:'#1671b4',weight:1,dashArray:'5 8',fillOpacity:.035,interactive:false}).addTo(resultMap);
    resultOrigin=L.circleMarker(point,{radius:7,color:'#fff',weight:2,fillColor:'#1671b4',fillOpacity:1}).bindTooltip('Punto de partida').addTo(resultMap);
  }
  resultOrigin.setLatLng(point);resultRange.setLatLng(point).setRadius(radius*1000);
  resultDots.clearLayers();resultPins.clear();
  const includeOther=!$('map-ideal-only').checked;
  const visible=[...candidates.slice(0,40).map((x,i)=>({x,rank:String(i+1)})),...(includeOther?other.slice(0,40).map((x,i)=>({x,rank:'O'+(i+1)})):[])];
  $('map-ideal-count').textContent='('+Math.min(candidates.length,40)+')';
  $('map-visible-count').textContent=visible.length+(visible.length===1?' tramo en el mapa':' tramos en el mapa')+(!candidates.length&&!includeOther&&other.length?' · desmarca «Mostrar solo los ideales» para ver otros tramos':'');
  visible.forEach(({x,rank})=>{
    const s=x.s;
    const pin=L.marker(s.p,{icon:L.divIcon({className:'rh-map-marker',html:'<span class="rh-map-number'+(x.candidate?'':' rh-map-other')+'">'+rank+'</span>',iconSize:[28,28],iconAnchor:[14,14]}),title:rank+'. '+s.r+' · '+s.s,alt:rank+'. '+s.r,bubblingMouseEvents:false})
      .bindPopup('<b>'+rank+'. '+esc(s.r)+' · '+esc(s.s)+'</b><br>'+esc(fmtDist(x.km,0))+' al embarque · '+esc(s.g||'')+'<br>'+esc(labels[x.state])+'<br><a href="/?t='+encodeURIComponent(s.id)+'" target="_blank" rel="noopener">Ver ficha ↗</a> <a href="#rh-'+esc(s.id)+'">Ver propuesta</a>').addTo(resultDots);
    resultPins.set(s.id,pin);
  });
  const key=point.join(',')+'|'+radius+'|'+visible.map(({x,rank})=>rank+':'+x.s.id).join(',');
  resultMap.invalidateSize({pan:false});if(key!==boundsKey){boundsKey=key;fitResults();}
  $('map-reset').disabled=false;
}
$('map-reset').addEventListener('click',fitResults);
$('map-ideal-only').addEventListener('change',()=>{if(point&&sections)mapResults(opts().radius);});
function revealPin(e){
  const id=e.target?.closest?.('[data-map-id]')?.dataset.mapId;
  if(id&&!resultPins.has(id)&&other.some(x=>x.s.id===id)){ $('map-ideal-only').checked=false;mapResults(opts().radius); }
  const pin=resultPins.get(id);if(!pin)return;
  $('result-map-panel').scrollIntoView({block:'start',behavior:'smooth'});resultMap.setView(pin.getLatLng(),Math.max(resultMap.getZoom(),10));pin.openPopup();
}
$('results').addEventListener('click',revealPin);
$('others').addEventListener('click',revealPin);
$('result-map').addEventListener('click',e=>{if(e.target?.closest?.('a[href^="#rh-"]'))$('other').open=true;});
function render(){
  if(!sections||!point){$('status').textContent=!sections?(catalogError?'No se pudo cargar el catálogo completo. Recarga la página.':'Cargando tramos…'):'Elige tu ubicación para ver los tramos cercanos.';return;}
  const options=opts(), rows=recommend(sections,levels,{...options,history,saved:wishlist(),favorites:favorites()});
  candidates=rows.filter(x=>x.candidate);other=rows.filter(x=>!x.candidate);
  $('status').textContent=(levels?candidates.length+' opciones con lectura reciente en rango ideal.':'No se han podido consultar los caudales actuales.')+(candidates.length>40?' Mostrando las primeras 40.':'')+' Distancias en línea recta; no son tiempos de conducción.';
  $('results').innerHTML=candidates.length?candidates.slice(0,40).map((x,i)=>card(x,i+1)).join(''):'<p class="rh-muted">No hay opciones con datos suficientes en rango ideal para estos filtros. Amplía el radio o consulta otros tramos.</p>';
  $('other').hidden=!other.length;$('other-title').textContent=other.length+' otros tramos cercanos · consultar condiciones'+(other.length>40?' (primeros 40)':'');$('others').innerHTML=other.slice(0,40).map((x,i)=>card(x,'O'+(i+1))).join('');
  photos();mapResults(options.radius);
  $('share-toggle').disabled=false;
}
function shareLinks(){
  const url=$('share-url').value,msg=$('share-message').value;
  $('share-wa').href='https://wa.me/?text='+encodeURIComponent(msg);
  $('share-wa-web').href='https://web.whatsapp.com/send?text='+encodeURIComponent(msg);
  $('share-tg').href='https://t.me/share/url?url='+encodeURIComponent(url)+'&text='+encodeURIComponent(msg.endsWith(url)?msg.slice(0,-url.length).trim():msg);
  $('share-fb').href='https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(url);
}
function prepareShare(){
  const url=searchLink(location.origin,opts());$('share-url').value=url;
  $('share-message').value=shareMessage(url,opts(),candidates,{hasLevels:!!levels,now:levels?(flowNow||Date.now()):Date.now()});
  shareLinks();
}
function showShare(open){
  $('share-panel').hidden=!open;$('share-toggle').setAttribute?.('aria-expanded',String(open));
  if(open){prepareShare();$('share-panel').scrollIntoView?.({block:'nearest'});}
}
$('share-toggle').addEventListener('click',()=>showShare($('share-panel').hidden));
$('share-close').addEventListener('click',()=>showShare(false));
$('share-message').addEventListener('input',shareLinks);
async function copyField(id){
  try{await navigator.clipboard.writeText($(id).value);$('share-status').textContent='Copiado al portapapeles.';}
  catch{$(id).focus?.();$(id).select?.();$('share-status').textContent='Texto seleccionado. Cópialo desde tu navegador.';}
}
$('copy-url').addEventListener('click',()=>copyField('share-url'));
$('copy-message').addEventListener('click',()=>copyField('share-message'));
$('native-share').hidden=typeof navigator.share!=='function';
$('native-share').addEventListener('click',async()=>{
  try{await navigator.share({title:'¿Dónde puedo remar hoy? · The River Guide',text:$('share-message').value});}
  catch(e){if(e.name!=='AbortError')$('share-status').textContent='No se pudo abrir el menú. Puedes copiar el mensaje.';}
});
async function refresh(){
  const token=++flowSeq;$('refresh').disabled=true;
  try{const x=await read('/api/flow/levels');if(token===flowSeq){if(!x.tramos||!Number.isFinite(x.now)||Math.abs(Date.now()-x.now)>5*60000)throw Error();flowNow=x.now;levels=Object.fromEntries(Object.entries(x.tramos).map(([id,f])=>[id,viewBy(f,pickFor(id))]));}}
  catch{if(token===flowSeq)levels=null;}
  finally{if(token===flowSeq){$('refresh').disabled=false;render();}}
}
async function personalize(){
  try{
    const auth=await read('/api/auth/me');meFromAccount(auth.account?.ficha||null);
  }catch{/* mantener elección local si la sesión no se puede comprobar */}
  const who=getMe();
  const [roster,cal,mine]=await Promise.all([read('/data/companeros.json').catch(()=>null),read('/data/calendar.json').catch(()=>null),read('/api/community/mine?cid='+encodeURIComponent(cid())).catch(()=>null)]);
  const person=roster?.find(x=>x.id===who);
  if(person&&cal&&mine?.descents){
    history=new Set([...descentsOf(cal,person).map(x=>x.id),...mine.descents.filter(x=>x.status!=='rejected').map(x=>x.sid)].filter(Boolean));
    $('personal').textContent='Historial de '+person.name+' · '+history.size+' tramos registrados.';
  }else if(mine?.descents?.length){
    // Sin ficha vinculada no se presupone que todo lo que falta sea nuevo.
    $('personal').textContent='Vincula tu ficha en Mi guía para descubrir tramos pendientes de tu historial.';
  }
  render();
}
Promise.all([read('/data/index.json'),read('/data/rivermap.json')]).then(([a,b])=>{sections=[...a,...b.sections];render();}).catch(()=>{catalogError=true;render();});
const shared=sharedSearch(location.search||'');if(shared){
  setRadius(shared.radius);setChoice('grade',shared.grade);setChoice('mode',shared.mode);
  setPoint(shared.point,'Ubicación compartida (aproximada)');
}
refresh();personalize();
setInterval(()=>{if(!document.hidden){render();refresh();}},5*60000);
