import { enviar } from './humano.js?v=1';
import { dataNote } from './aviso-datos.js?v=1';
import { mountCommunityNotices } from './community-notices.js?v=3';
import { stockPhoto } from './event-photos.js?v=2';
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const safe = v => {try{const u=new URL(v,location.origin);return (!u.username&&!u.password&&(u.protocol==='https:'||u.origin===location.origin)&&(u.origin===location.origin||/^https:/i.test(v)))?u.href:''}catch{return ''}};
export async function approvedCovers(){
  try{const r=await fetch('/api/community/covers',{cache:'no-store',signal:AbortSignal.timeout(4000)});if(r.ok){const j=await r.json();return j.covers||{};}}catch{}
  return {};
}
const anchor=(url,label)=>safe(url)?'<a href="'+esc(safe(url))+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>':esc(label);
export function coverMarkup({key,label,event,approved,original,compact=false,expedition=false}){
  const stock=stockPhoto(event),real=approved?.url&&safe(approved.url),orig=original&&safe(original),src=real||orig||stock.src;
  const stockCaption='Imagen ilustrativa · '+anchor(stock.source,stock.author)+' · '+anchor(stock.licenseUrl,stock.license)+' · <button class="btn-link cover-propose" type="button" data-cover-key="'+esc(key)+'" data-cover-label="'+esc(label)+'">Proponer foto real</button>';
  const credit=!real&&orig&&event.imageCredit; // foto del organizador, puesta en la hoja («Imagen URL» y «Crédito imagen»)
  const approvedCaption=credit?'Foto · '+(event.url?anchor(event.url,credit):esc(credit)):'Foto aportada · '+(approved?.source?anchor(approved.source,approved.credit):esc(approved?.credit||''))+(approved?.title?' · '+esc(approved.title):'');
  return '<figure class="event-media'+(compact?' event-media-row':'')+(expedition?' expedition-media':'')+'"><img class="'+(expedition?'exp-img':'event-cover')+'" src="'+esc(src)+'" alt="'+esc(real?(approved.title||label):orig?'':stock.alt)+'" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-stock-src="'+esc(stock.src)+'" data-stock-alt="'+esc(stock.alt)+'"><figcaption class="event-photo-credit"'+(!real&&orig&&!credit?' hidden':'')+'>'+(compact?'<details class="cover-info"><summary aria-label="Créditos de la foto" title="Créditos de la foto">ⓘ</summary>':'')+'<span class="cover-approved"'+(real||credit?'':' hidden')+'>'+approvedCaption+'</span><span class="cover-stock"'+(real||orig?' hidden':'')+'>'+stockCaption+'</span>'+(compact?'</details>':'')+'</figcaption></figure>';
}
export function bindCoverUI(container){
  container.addEventListener('error',ev=>{
    const img=ev.target;if(!img.matches?.('img[data-stock-src]'))return;
    if(img.getAttribute('src')===img.dataset.stockSrc){img.removeAttribute('data-stock-src');return;}
    img.alt=img.dataset.stockAlt;img.src=img.dataset.stockSrc;
    const figure=img.parentElement;figure.querySelector('figcaption').hidden=false;figure.querySelector('.cover-approved').hidden=true;figure.querySelector('.cover-stock').hidden=false;
  },true);
  container.addEventListener('click',ev=>{
    const b=ev.target.closest('[data-cover-key]');if(b)openForm(b.dataset.coverKey,b.dataset.coverLabel);
  });
}
function clientId(){try{let id=localStorage.getItem('rg-cid');if(id) id=JSON.parse(id);if(!/^[\w-]{16,64}$/.test(id||'')){id=crypto.randomUUID();localStorage.setItem('rg-cid',JSON.stringify(id));}return id;}catch{return crypto.randomUUID();}}
async function photoFile(file){
  if(!file.type.startsWith('image/')||file.type==='image/svg+xml'||file.size>20*1024*1024)throw Error('Selecciona una fotografía de hasta 20 MB (JPEG, PNG o WebP).');
  const bitmap=await createImageBitmap(file);
  try{
    const c=document.createElement('canvas'), s=Math.min(1,1400/Math.max(bitmap.width,bitmap.height));
    c.width=Math.max(1,Math.round(bitmap.width*s));c.height=Math.max(1,Math.round(bitmap.height*s));
    const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);
    for(const q of [.85,.7,.5,.35]){
      const data=c.toDataURL('image/jpeg',q).split(',')[1];
      if(data.length<=700000)return data;
    }
    throw Error('La foto pesa demasiado. Prueba con otra imagen.');
  }finally{bitmap.close();}
}
function openForm(key,label){
  const d=document.createElement('dialog');d.className='cm-dialog cover-dialog';
  d.innerHTML='<form method="dialog" class="cm-close"><button aria-label="Cerrar">×</button></form><h2>Proponer foto real</h2><p class="muted">'+esc(label)+'</p><form class="cm-fix"><label>Sube una fotografía JPEG, PNG o WebP (hasta 20 MB)<input name="file" type="file" accept="image/jpeg,image/png,image/webp"></label><label>O enlace HTTPS directo a la fotografía<input name="url" type="url" maxlength="2048" placeholder="https://…"></label><label>Autor / crédito público<input name="credit" required maxlength="160" placeholder="Nombre o alias"></label><label>Descripción o lugar (opcional)<input name="title" maxlength="200"></label><label>Fuente de la fotografía (opcional)<input name="source" type="url" maxlength="2048" placeholder="https://…"></label><label>Email de contacto (opcional, no se publica)<input name="email" type="email" maxlength="120"></label><label class="cover-consent"><input name="permission" type="checkbox" required> Soy autor/a o tengo permiso para publicar esta foto en River Guide; confirmo que representa este evento, expedición o destino.</label><input name="web" tabindex="-1" autocomplete="off" aria-hidden="true" class="cover-hp"><p class="muted">La imagen no será pública hasta que la comunidad la revise. Si se aprueba, sustituirá la imagen ilustrativa de las páginas vinculadas.</p>'+dataNote()+'<button class="btn primary" type="submit">Enviar propuesta</button><p class="cm-msg" role="status"></p></form>';
  document.body.appendChild(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
  const f=d.querySelector('.cm-fix'),msg=f.querySelector('.cm-msg'),btn=f.querySelector('button[type=submit]');
  f.addEventListener('submit',async ev=>{
    ev.preventDefault();const v=new FormData(f),file=v.get('file'),url=String(v.get('url')||'').trim();
    if((!file?.size&&!url)||(file?.size&&url)){msg.textContent='Sube una foto o pega un enlace directo, no ambos.';return;}
    btn.disabled=true;msg.textContent='Enviando…';
    try{
      const payload={key,url,credit:v.get('credit'),title:v.get('title'),source:v.get('source'),email:v.get('email'),permission:v.get('permission')==='on',cid:clientId(),web:v.get('web')};
      if(file?.size)payload.jpeg=await photoFile(file);
      const r=await enviar('/api/community/cover-proposal',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
      const j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw Error(j.error||'No se ha podido enviar la propuesta.');
      f.innerHTML='<p class="cm-ok">'+(j.pending===false?'¡Gracias! Ya está publicado.':'¡Gracias! Tu fotografía queda pendiente de revisión.')+'</p><button class="btn" type="button">Cerrar</button>';f.querySelector('button').onclick=()=>d.close();mountCommunityNotices(f,payload.cid);
    }catch(e){msg.textContent=e.message||'No se ha podido enviar.';btn.disabled=false;}
  });
}

