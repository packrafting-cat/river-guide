import { photoId, photoURL, normalizePhoto } from './companion-photos.js';
import { normalizeLists } from './companion-lists.js';
export const proposalKinds = {
  avatar: 'Cambiar avatar', 'remove-avatar':'Quitar avatar', 'add-photo':'Añadir foto a la galería',
  'remove-photo':'Quitar foto de la galería', noindex:'Excluir de buscadores',
  unpublish:'Retirar el perfil público', name:'Corregir nombre o alias', descent:'Corregir descensos o fechas', profile:'Completar la ficha (presentación y redes)', lists:'Publicar sus listas de ríos', top5:'Enseñar su top 5 en la ficha', other:'Otros ajustes',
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
  } else if (kind==='profile') {
    const p=normalizeProfile(b.profile);
    if(p.error) return p;
    if(b.permission!==true) return {error:'Confirma que aceptas que estos datos salgan en la ficha pública.'};
    data.profile=p.profile;
  } else if (kind==='lists') {
    if(b.permission!==true) return {error:'Confirma que aceptas que estas listas salgan en la ficha pública.'};
    data.lists=normalizeLists(b.lists);
  } else if (kind==='top5') {
    if(b.permission!==true) return {error:'Confirma que eres esta persona y que aceptas que tu top 5 salga en la ficha pública.'};
  } else if (!photoKinds.has(kind)&&text.length<5) return {error:'Explica brevemente qué quieres cambiar.'};
  return {id:b.id,kind,text,email,name,data};
}
export function photoProposalPatch(kind, data, current={}) {
  if(kind==='avatar') {const p=normalizePhoto(data?.photo); if(!p)throw Error('Foto no válida'); return {avatar:p};}
  if(kind==='remove-avatar') return {avatar:null};
  const gallery=Array.isArray(current.gallery)?current.gallery:[];
  // «fuera»: tampoco vuelve a salir por estar marcada con su nombre en /admin/favoritas/ (companion-salen.js).
  if(kind==='remove-photo') return {gallery:gallery.filter(p=>p.url!==data.url),fuera:[...new Set([...(Array.isArray(current.fuera)?current.fuera:[]),data.url])].slice(-200)};
  if(kind==='add-photo'){
    const p=normalizePhoto(data?.photo);if(!p)throw Error('Foto no válida');
    if(gallery.some(x=>x.url===p.url))return {gallery};
    if(gallery.length>=30)throw Error('La galería admite hasta 30 fotos. Retira una primero.');
    return {gallery:[...gallery,p]};
  }
  throw Error('Esta propuesta requiere revisión manual');
}

/** Asistente «Completa tu ficha»: presentación y enlaces públicos. Solo HTTPS; Instagram como @usuario. */
export function normalizeProfile(p={}) {
  const out={};
  const about=clean(p.about,400), zone=clean(p.zone,120), boat=clean(p.boat,120), who=clean(p.who,20);
  if(about)out.about=about; if(zone)out.zone=zone; if(boat)out.boat=boat; if(who)out.who=who==='self'?'self':'other';
  const ig=clean(p.instagram,200).replace(/^https?:\/\/(www\.)?instagram\.com\//i,'').replace(/^@/,'').replace(/[/?#].*$/,'');
  if(ig){ if(!/^[A-Za-z0-9._]{1,30}$/.test(ig)) return {error:'El usuario de Instagram no parece válido.'}; out.instagram='@'+ig; }
  for(const k of ['web','youtube','wikiloc','strava']){
    const v=clean(p[k],300).replace(/^http:\/\//i,'https://'); if(!v) continue;
    if(/\s/.test(v)||(/^[a-z]+:/i.test(v)&&!/^https?:\/\//i.test(v))) return {error:`El enlace de ${k} no es válido.`};
    let u; try{u=new URL(/^https?:\/\//i.test(v)?v:'https://'+v)}catch{return {error:`El enlace de ${k} no es válido.`}}
    if(u.protocol!=='https:'||u.username||!/\.[a-z]{2,}$/i.test(u.hostname)) return {error:`El enlace de ${k} no es válido (usa https://…).`};
    out[k]=u.href;
  }
  if(!Object.keys(out).some(k=>k!=='who')) return {error:'Rellena al menos un dato de la ficha.'};
  return {profile:out};
}
