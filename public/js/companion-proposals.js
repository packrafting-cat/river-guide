import { enviar } from './humano.js?v=1';
import { dataNote } from './aviso-datos.js?v=1';
import { montarSubida } from './fotos.js?v=11';
import { mountCommunityNotices } from './community-notices.js?v=3';
import { cid, favorites, wishlist } from './comunidad.js?v=7';
const esc = v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
export const labels = {'avatar':'Cambiar avatar','add-photo':'Añadir foto a la galería','remove-photo':'Quitar foto de la galería','remove-avatar':'Quitar avatar','noindex':'No aparecer en Google u otros buscadores','unpublish':'Solicitar retirar la ficha pública','name':'Corregir nombre o alias','descent':'Corregir descensos o fechas','profile':'Completar la ficha (presentación y redes)','lists':'Publicar mis listas de ríos','other':'Otros ajustes'};
export function proposeCompanion(person, initial='avatar') {
  const d=document.createElement('dialog');d.className='cp-proposal';
  const options=Object.entries(labels).filter(([k])=>k!=='profile'&&k!=='lists').filter(([k])=>k!=='remove-photo'||person.gallery?.length).filter(([k])=>k!=='remove-avatar'||person.avatar);
  if(!options.some(([k])=>k===initial))initial='avatar';
  d.innerHTML=`<div class="cp-proposal-header"><h2>Proponer un cambio</h2><form method="dialog"><button aria-label="Cerrar">×</button></form></div><p class="cp-proposal-person">${esc(person.name)}</p><p class="muted">Revisaremos la propuesta antes de modificar la ficha.</p>
  <form id="cp-proposal-form"><label>¿Qué quieres cambiar?<select name="kind">${options.map(([k,l])=>`<option value="${k}"${k===initial?' selected':''}>${esc(l)}</option>`).join('')}</select></label>
  <div data-photo-fields><div data-sube></div><details class="cp-url"><summary>¿La foto ya está en internet? Pega el enlace</summary><label>Enlace directo de la imagen<input name="url" type="url" placeholder="https://…" maxlength="2048"></label><label>Fuente o álbum (opcional)<input name="source" type="url" placeholder="https://photos.app.goo.gl/…" maxlength="2048"></label></details><label>Pie de foto (opcional)<input name="title" maxlength="200"></label><label>Autor o crédito (opcional)<input name="credit" maxlength="200"></label><label class="cp-confirm"><input type="checkbox" name="permission"> Las fotos son mías o tengo permiso, y quien sale en ellas está de acuerdo.</label></div>
  <div data-remove-fields hidden><label>Selecciona la foto que quieres retirar<select name="removeUrl">${(person.gallery||[]).map((p,i)=>`<option value="${esc(p.url)}">${esc(p.title||('Foto '+(i+1)))}</option>`).join('')}</select></label></div>
  <p data-privacy hidden class="cp-proposal-notice"></p>
  <label>Detalles<textarea name="text" rows="3" maxlength="2000" placeholder="Explica el cambio o el motivo…"></textarea></label>
  <label>Tu nombre o alias (opcional)<input name="name" maxlength="80" autocomplete="name"></label>
  <label>Tu email (opcional, solo para aclarar la propuesta)<input name="email" type="email" maxlength="120" autocomplete="email"></label>
  <input class="cp-honeypot" name="web" tabindex="-1" aria-hidden="true" autocomplete="off">
  ${dataNote('ficha')}
  <button type="submit" class="btn cp-proposal-submit">Enviar propuesta</button><p class="cp-proposal-msg" role="status"></p></form>`;
  document.body.appendChild(d);d.addEventListener('close',()=>d.remove());d.showModal();
  const f=d.querySelector('#cp-proposal-form'),fields=f.elements;
  function paint(){
    const k=fields.kind.value,p=k==='avatar'||k==='add-photo',r=k==='remove-photo',privacy=k==='noindex'||k==='unpublish';
    d.querySelector('[data-photo-fields]').hidden=!p;fields.permission.required=p;
    for(const n of ['url','source','title','credit','permission'])fields[n].disabled=!p;
    d.querySelector('[data-remove-fields]').hidden=!r;fields.removeUrl.disabled=!r;fields.removeUrl.required=r;
    fields.text.required=!p&&k!=='remove-photo'&&k!=='remove-avatar';
    const note=d.querySelector('[data-privacy]');note.hidden=!privacy;note.textContent=k==='noindex'?'Las fichas ya incluyen una instrucción noindex para buscadores. Puedes solicitar que se mantenga esta preferencia. Google decide cuándo retira resultados ya indexados.':'La retirada completa se revisa manualmente para confirmar identidad y actualizar la lista de compañeros.';
  }
  if(!document.querySelector('link[data-fotos-css]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/css/fotos.css?v=6';l.dataset.fotosCss='';document.head.append(l);}
  let subidas=[]; // ya están en Drive; si falla el envío, no hay que volver a subirlas
  const sube=montarSubida(d.querySelector('[data-sube]'),{ctx:'persona:'+person.id,enForm:true,nota:'Se ven en la ficha cuando el equipo las revisa.',max:()=>fields.kind.value==='avatar'?1:6,alAcabar:l=>{subidas.push(...l.map(x=>x.id));}});
  fields.kind.onchange=paint;paint();
  f.addEventListener('submit',async e=>{
    e.preventDefault();const button=f.querySelector('[type=submit]'),msg=f.querySelector('.cp-proposal-msg'),k=fields.kind.value,foto=k==='avatar'||k==='add-photo';
    if(foto&&!sube.hay()&&!subidas.length&&!fields.url.value.trim()){msg.textContent='Añade una foto o pega un enlace.';return;}
    button.disabled=true;msg.textContent='Enviando…';
    const payload={id:person.id,kind:fields.kind.value,url:fields.kind.value==='remove-photo'?fields.removeUrl.value:fields.url.value,source:fields.source.value,title:fields.title.value,credit:fields.credit.value,permission:fields.permission.checked,text:fields.text.value,name:fields.name.value,email:fields.email.value,web:fields.web.value,cid:cid()};
    if(foto&&sube.hay()){msg.textContent='';await sube.enviar('persona:'+person.id,fields.credit.value.trim());if(sube.hay()){button.disabled=false;return;}msg.textContent='Enviando…';}
    if(foto&&subidas.length)payload.fotos=subidas;
    try{const r=await enviar('/api/community/companion-proposal',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'No se pudo enviar.');
      f.innerHTML=(j.pending===false?'<p class="cp-proposal-notice">¡Gracias! Ya está publicado.</p>':'<p class="cp-proposal-notice">¡Gracias! Tu propuesta está pendiente de revisión. Puedes consultar su estado en <a href="/mi/#companeros">Mi guía</a>.</p>')+'<button type="button" class="btn" data-close>Cerrar</button>';mountCommunityNotices(f, payload.cid);f.querySelector('[data-close]').onclick=()=>d.close();
    }catch(err){msg.textContent=err.message;button.disabled=false}
  });
}

/** Publicar en la ficha los ríos favoritos y los ríos donde quiero ir de este navegador (se revisa antes). */
export function publishLists(person) {
  const fav = [...favorites()], go = [...wishlist()];
  const d = document.createElement('dialog'); d.className = 'cp-proposal';
  d.innerHTML = `<div class="cp-proposal-header"><h2>Publicar mis listas</h2><form method="dialog"><button aria-label="Cerrar">×</button></form></div><p class="cp-proposal-person">${esc(person.name)}</p>
  <p class="muted">Elige qué listas salen en tu ficha pública. Sustituyen a las que haya ahora; la que no marques se retira. Lo revisamos antes de publicarlo.</p>
  <form data-lists>
    <label class="cp-confirm"><input type="checkbox" name="fav"${fav.length ? ' checked' : ' disabled'}> <span><span>★ Ríos favoritos</span> <small>(${fav.length})</small></span></label>
    <label class="cp-confirm"><input type="checkbox" name="go"${go.length ? ' checked' : ' disabled'}> <span><span>📌 Ríos donde quiero ir</span> <small>(${go.length})</small></span></label>
    <label class="cp-confirm"><input type="checkbox" name="permission" required> <span>Soy esta persona y acepto que estas listas salgan en mi ficha pública.</span></label>
    <input class="cp-honeypot" name="web" tabindex="-1" aria-hidden="true" autocomplete="off">
    ${dataNote('ficha')}
    <button type="submit" class="btn cp-proposal-submit">Enviar para revisar</button><p class="cp-proposal-msg" role="status"></p></form>`;
  document.body.appendChild(d); d.addEventListener('close', () => d.remove()); d.showModal();
  const f = d.querySelector('[data-lists]'), x = f.elements;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = f.querySelector('[type=submit]'), msg = f.querySelector('[role=status]');
    button.disabled = true; msg.textContent = 'Enviando…';
    const payload = { id: person.id, kind: 'lists', permission: x.permission.checked, lists: { fav: x.fav.checked ? fav : [], go: x.go.checked ? go : [] }, web: x.web.value, cid: cid() };
    try {
      const r = await enviar('/api/community/companion-proposal', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw Error(j.error || 'No se pudo enviar.');
      f.innerHTML = (j.pending === false ? '<p class="cp-proposal-notice">¡Gracias! Ya está publicado.</p>' : '<p class="cp-proposal-notice">¡Gracias! Tus listas saldrán en tu ficha cuando las revisemos.</p>') + '<button type="button" class="btn" data-close>Cerrar</button>';
      mountCommunityNotices(f, payload.cid);
      f.querySelector('[data-close]').onclick = () => d.close();
    } catch (err) { msg.textContent = err.message; button.disabled = false; }
  });
}

