import { validPoint } from './remar-hoy-modelo.js';
export const MAX_RADIUS=5000;
export const validRadius=n=>Number.isInteger(n)&&n>=1&&n<=MAX_RADIUS;
const MODES=['explore','familiar','neutral'];
export function sharedSearch(query){
  const q=new URLSearchParams(query), lat=q.get('lat'), lon=q.get('lon');
  if(lat===null||lon===null||!lat.trim()||!lon.trim())return null;
  const point=[Number(lat),Number(lon)];
  if(!validPoint(point))return null;
  const radius=Number(q.get('radio')),grade=Number(q.get('grado')),mode=q.get('modo');
  return {point,radius:validRadius(radius)?radius:100,grade:Number.isInteger(grade)&&grade>=1&&grade<=5?grade:2,mode:MODES.includes(mode)?mode:'explore'};
}
// Redondea el origen de forma explícita; no incluye identidad, historial ni favoritos en la URL.
export function searchLink(origin,{point,radius,grade,mode}){
  if(!validPoint(point))return '';
  const u=new URL('/donde-remar-hoy/',origin);
  u.search=new URLSearchParams({lat:point[0].toFixed(2),lon:point[1].toFixed(2),radio:String(radius),grado:String(grade),modo:mode});
  return u.href;
}
export function shareMessage(url,{radius,grade},rows,{hasLevels=true,now=Date.now()}={}){
  const date=new Date(now).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'});
  const header='🚣 ¿Dónde podemos remar hoy? · The River Guide';
  const summary=hasLevels?rows.length+' tramos con lectura reciente en rango ideal':'Caudales actuales no disponibles';
  const items=rows.slice(0,5).map(({s,flow,km},i)=>(
    (i+1)+'. '+s.r+' · '+s.s+' — '+Math.round(km)+' km al embarque · grado '+(s.g||'?')+
    (Number.isFinite(flow?.v)?' · '+Number(flow.v).toLocaleString('es-ES',{maximumFractionDigits:2})+(flow.on==='h'?' m':' m³/s'):'')
  ));
  return [header,'Zona de búsqueda aproximada',radius+' km de radio · hasta grado '+grade,
    summary+' (consulta '+date+')',...items,...(rows.length>5?['… y '+(rows.length-5)+' más']:[]),
    'Consulta las fichas y actualiza las condiciones antes de salir. El caudal no garantiza la seguridad. Los resultados del enlace pueden variar.',
    url].join('\n');
}
