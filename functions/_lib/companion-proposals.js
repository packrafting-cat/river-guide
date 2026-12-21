import { photoId, photoURL, normalizePhoto } from './companion-photos.js';
export const proposalKinds = {
  avatar: 'Cambiar avatar', 'remove-avatar':'Quitar avatar', 'add-photo':'Añadir foto a la galería',
  'remove-photo':'Quitar foto de la galería', noindex:'Excluir de buscadores',
  unpublish:'Retirar el perfil público', name:'Corregir nombre o alias', descent:'Corregir descensos o fechas', other:'Otros ajustes',
};
export const photoKinds = new Set(['avatar','remove-avatar','add-photo','remove-photo']);
const clean = (s,max) => String(s||'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max);
export function normalizeProposal(b) {
  if (!photoId(b?.id) || !Object.hasOwn(proposalKinds,b?.kind)) return {error:'Perfil o tipo de propuesta no válido.'};
  const kind=b.kind, text=clean(b.text,2000), email=clean(b.email,120), name=clean(b.name,80);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return {error:'El email no parece válido.'};
  const data={};
  if (kind==='avatar'||kind==='add-photo') {
    const photo=normalizePhoto({url:b.url,source:b.source,title:b.title,credit:b.credit});
    if(!photo) return {error:'Introduce una URL HTTPS directa de la imagen.'};
    if(b.source&&!photo.source)return {error:'El enlace a la fuente debe ser HTTPS.'};
    if(b.permission!==true)return {error:'Confirma que dispones del permiso necesario para compartir la foto.'};
    data.photo=photo;
  } else if (kind==='remove-photo') {
    data.url=photoURL(b.url);
    if(!data.url)return {error:'Selecciona la foto que quieres retirar.'};
  } else if (!photoKinds.has(kind)&&text.length<5) return {error:'Explica brevemente qué quieres cambiar.'};
  return {id:b.id,kind,text,email,name,data};
}
export function photoProposalPatch(kind, data, current={}) {
  if(kind==='avatar') {const p=normalizePhoto(data?.photo); if(!p)throw Error('Foto no válida'); return {avatar:p};}
  if(kind==='remove-avatar') return {avatar:null};
  const gallery=Array.isArray(current.gallery)?current.gallery:[];
  if(kind==='remove-photo') return {gallery:gallery.filter(p=>p.url!==data.url)};
  if(kind==='add-photo'){
    const p=normalizePhoto(data?.photo);if(!p)throw Error('Foto no válida');
    if(gallery.some(x=>x.url===p.url))return {gallery};
    if(gallery.length>=30)throw Error('La galería admite hasta 30 fotos. Retira una primero.');
    return {gallery:[...gallery,p]};
  }
  throw Error('Esta propuesta requiere revisión manual');
}
