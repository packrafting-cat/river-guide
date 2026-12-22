import { photoURL } from './companion-photos.js';
const clean=(v,n)=>String(v||'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n);
export function normalizeCoverProposal(b){
  if(!b||typeof b!=='object')return {error:'Propuesta no válida.'};
  if(b.permission!==true)return {error:'Confirma que tienes permiso para publicar la fotografía.'};
  const credit=clean(b.credit,160), title=clean(b.title,200), email=clean(b.email,120), source=photoURL(b.source);
  if(!credit)return {error:'Indica el autor o crédito público.'};
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return {error:'Email no válido.'};
  if(b.source&&!source)return {error:'La fuente debe ser un enlace HTTPS.'};
  const jpeg=typeof b.jpeg==='string'?b.jpeg:'',url=photoURL(b.url);
  if(b.url&&!url)return {error:'Introduce un enlace HTTPS directo a la fotografía.'};
  if((!jpeg&&!url)||(jpeg&&url))return {error:'Envía una foto o un enlace, no ambos.'};
  if(jpeg){
    if(jpeg.length>700000||jpeg.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(jpeg))return {error:'La foto es demasiado grande o no es válida.'};
    try{const bytes=atob(jpeg);if(bytes.length<100||bytes.charCodeAt(0)!==255||bytes.charCodeAt(1)!==216||bytes.charCodeAt(2)!==255||bytes.charCodeAt(bytes.length-2)!==255||bytes.charCodeAt(bytes.length-1)!==217)return {error:'La imagen debe ser JPEG.'};}catch{return {error:'JPEG no válido.'};}
  }
  if(!/^[\w-]{16,64}$/.test(String(b.cid||'')))return {error:'Identificador no válido.'};
  return {key:b.key,credit,title,email,source,url,jpeg,cid:b.cid};
}
export function publicCoverRow(row){
  return {url:row.url||'/api/community/cover-photo/'+row.id,credit:row.credit,title:row.title,source:row.source};
}
