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
let point=null, sections=null, levels=null, history=null, catalogError=false, sequence=0, flowSeq=0;
const labels={good:'Dentro del rango · ideal',low:'En mínimos · consultar',high:'Caudal alto · consultar',vlow:'Bajo mínimos',vhigh:'Por encima del máximo',norange:'Sin rango de navegación',stale:'Lectura antigua',reference:'Medidor orientativo',conflict:'Rangos discrepantes',none:'Sin datos actuales'};
let map, marker, dots;
const settings=getSettings();if(Number.isInteger(settings.maxGrade)&&settings.maxGrade>=1&&settings.maxGrade<=5)$('grade').value=String(settings.maxGrade);
if(window.L){
  map=L.map('map-hoy',{scrollWheelZoom:false}).setView([41.3,-1],5);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);
  dots=L.layerGroup().addTo(map);
  map.on('click',e=>{sequence++;setPoint([e.latlng.lat,e.latlng.wrap().lng],'Punto del mapa',false);});
}
function setPoint(p,name,zoom=true){
  if(!validPoint(p)) return;
  point=p;$('location').textContent=name+' · '+p.map(n=>n.toFixed(3)).join(', ');
  if(map){if(marker)marker.setLatLng(p);else marker=L.marker(p,{title:'Punto de partida'}).addTo(map);if(zoom)map.setView(p,9);}
  render();
}
$('gps').addEventListener('click',()=>{
  const token=++sequence;$('location').textContent='Solicitando ubicación…';
  if(!navigator.geolocation){$('location').textContent='Geolocalización no disponible. Busca una población o toca el mapa.';return;}
  navigator.geolocation.getCurrentPosition(({coords})=>{if(token===sequence)setPoint([coords.latitude,coords.longitude],'Mi ubicación');},()=>{if(token===sequence)$('location').textContent='No se pudo obtener la ubicación. Busca una población o toca el mapa.';},{timeout:12000,maximumAge:60000});
});
$('search').addEventListener('submit',async e=>{
  e.preventDefault();const token=++sequence,q=$('place').value.trim(),p=parsePoint(q);
  if(p){setPoint(p,'Coordenadas');return;}
  if(!q)return;$('location').textContent='Buscando población…';
  try{
    const list=await read('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=es&q='+encodeURIComponent(q));
    if(token!==sequence)return;
    const r=list[0], coords=r&&[Number(r.lat),Number(r.lon)];if(!validPoint(coords))throw Error();
    setPoint(coords,r.display_name);
  }catch{if(token===sequence){const match=sections?.find(s=>[s.a,s.pi,s.r].some(n=>n&&norm(n)===norm(q))&&validPoint(s.p));if(match)setPoint(match.p,q+' (embarque de referencia de la guía)');else $('location').textContent='No se encontró la ubicación. Prueba otra población, coordenadas o el mapa.';}}
});
for(const k of ['radius','grade','mode'])$(k).addEventListener('change',render);
$('refresh').addEventListener('click',refresh);
function card(x){
  const {s,km,flow,state,candidate,visited,wished,favorite}=x;
  const reading=flow&&Number.isFinite(flow.v)&&Number.isFinite(flow.t)?' · '+(flow.on==='h'?(settings.units.flow==='cfs'?(flow.v*3.28084).toFixed(2)+' ft':flow.v.toFixed(2)+' m'):fmtFlow(flow.v))+' · '+new Date(flow.t).toLocaleString('es-ES',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
  return '<article class="rh-card '+(candidate?'eligible':'')+'"><div><h3>'+esc(s.r)+' · '+esc(s.s)+'</h3><p>'+esc([s.rg,s.c].filter(Boolean).join(', '))+' · '+fmtDist(km,0)+' al embarque · Grado '+esc(s.g||'sin confirmar')+(s.k?' · '+esc(fmtDist(s.k))+' de río':'')+'</p><p class="rh-state">'+esc(labels[state]+reading)+'</p>'+(candidate&&visited===false?'<span class="rh-tag">Por descubrir · sin descenso registrado</span>':visited===true?'<span class="rh-tag">Ya remado</span>':'')+(wished?' <span class="rh-tag">Quiero ir</span>':favorite?' <span class="rh-tag">Favorito</span>':'')+(s.ok===0?'<p>Ficha pendiente de revisar.</p>':'')+(s.hz?'<p>⚠️ Consulta los peligros de la ficha.</p>':'')+'</div><a class="btn" href="/?t='+encodeURIComponent(s.id)+'">Ver ficha</a></article>';
}
function render(){
  if(!sections||!point){$('status').textContent=!sections?(catalogError?'No se pudo cargar el catálogo completo. Recarga la página.':'Cargando tramos…'):'Elige tu ubicación para ver los tramos cercanos.';return;}
  const rows=recommend(sections,levels,{point,radius:Number($('radius').value),grade:Number($('grade').value),mode:$('mode').value,history,saved:wishlist(),favorites:favorites()});
  const candidates=rows.filter(x=>x.candidate), other=rows.filter(x=>!x.candidate);
  $('status').textContent=(levels?candidates.length+' opciones con lectura reciente en rango ideal.':'No se han podido consultar los caudales actuales.')+' Distancias en línea recta; no son tiempos de conducción.';
  $('results').innerHTML=candidates.length?candidates.slice(0,40).map(card).join(''):'<p>No hay opciones con datos suficientes en rango ideal para estos filtros. Amplía el radio o consulta otros tramos.</p>';
  $('other').hidden=!other.length;$('other-title').textContent=other.length+' otros tramos cercanos · consultar condiciones';$('others').innerHTML=other.slice(0,40).map(card).join('');
  if(dots){dots.clearLayers();for(const x of candidates.slice(0,40))L.circleMarker(x.s.p,{radius:6,color:'#23784e',fillOpacity:.8,bubblingMouseEvents:false}).bindPopup('<b>'+esc(x.s.r)+' · '+esc(x.s.s)+'</b><br><a href="/?t='+encodeURIComponent(x.s.id)+'">Ver ficha</a>').addTo(dots);}
}
async function refresh(){
  const token=++flowSeq;$('refresh').disabled=true;
  try{const x=await read('/api/flow/levels');if(token===flowSeq){if(!x.tramos||!Number.isFinite(x.now)||Math.abs(Date.now()-x.now)>5*60000)throw Error();levels=Object.fromEntries(Object.entries(x.tramos).map(([id,f])=>[id,viewBy(f,pickFor(id))]));}}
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
refresh();personalize();
setInterval(()=>{if(!document.hidden){render();refresh();}},5*60000);
