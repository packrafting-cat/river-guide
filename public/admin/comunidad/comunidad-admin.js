// Panel de moderación: comentarios pendientes y correcciones propuestas.
import { pushState, enable } from '/js/push.js?v=3';
import { STATE, bindCorrections, correctionActs } from '/admin/correccion.js?v=1';
import { api as request, gate } from '/admin/session.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const api = (path, opts = {}) => request(`/api/community/${path}`, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
let names = new Map();
const date = (s) => (s || '').slice(0, 16).replace('T', ' ');
const tramo = (sid) => { const s = names.get(sid); return `<b>${esc(s ? `${s.r} · ${s.s}` : sid)}</b>`; };
const cpKinds={avatar:'Cambiar avatar','remove-avatar':'Quitar avatar','add-photo':'Añadir foto','remove-photo':'Retirar foto',noindex:'Excluir de buscadores',unpublish:'Retirar el perfil público',name:'Corregir nombre o alias',descent:'Corregir descensos o fechas',profile:'Completar la ficha (presentación y redes)',lists:'Publicar sus listas de ríos',top5:'Enseñar su top 5 en la ficha',other:'Otros ajustes'};
const autoKinds=new Set(['avatar','add-photo','remove-avatar','remove-photo','lists','top5']);
const https=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
// «Completa tu ficha»: campos propuestos y fila lista para pegar en «Compañeros» (Qué aporta · … · Instagram · Web / blog · YouTube · Wikiloc).
const PF=[['who','Quién lo envía'],['about','Presentación (→ Qué aporta)'],['zone','Dónde rema'],['boat','Packraft o kayak (→ Packrafts)'],['instagram','Instagram'],['web','Web / blog'],['youtube','YouTube'],['wikiloc','Wikiloc'],['strava','Strava (sin columna: va en notas)']];
function profileBlock(pf){
 const val=(k,v)=>k==='who'?(v==='self'?'La propia persona':'Otra persona'):/^https:/.test(v)?`<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>`:esc(v);
 const row=['instagram','web','youtube','wikiloc'].map(k=>pf[k]||'').join('\t');
 return `<dl class="cp-profile-prop">${PF.filter(([k])=>pf[k]).map(([k,l])=>`<dt>${l}</dt><dd>${val(k,pf[k])}</dd>`).join('')}</dl><p class="meta">Fila para «Compañeros» (columnas Instagram → Wikiloc): <button type="button" onclick="navigator.clipboard.writeText(this.dataset.row).then(()=>this.textContent='¡Copiado!')" data-row="${esc(row)}">Copiar</button> · la presentación va en «Qué aporta».</p>`;
}
function listsBlock(l){
 const block=(t,ids=[])=>`<p class="meta"><b>${t} (${ids.length})</b>${ids.length?': '+ids.map(id=>{const s=names.get(id);return `<a href="/?t=${encodeURIComponent(id)}" target="_blank" rel="noopener">${esc(s?`${s.r} · ${s.s}`:id)}</a>`}).join(', '):''}</p>`;
 return block('★ Ríos favoritos',l.fav)+block('📌 Ríos donde quiere ir',l.go);
}
function cpItem(c,closed=false){
 const p=c.payload?.photo, own=/^\/api\/companions\/avatar\/[a-z0-9-]+\/[0-9a-f]{32}$/.test(p?.url||'')?p.url:'', image=https(p?.url||c.payload?.url), source=https(p?.source);
 const automatic=autoKinds.has(c.kind);
 const isPrivacy=c.kind==='unpublish'||c.kind==='noindex';
 const note=c.kind==='noindex'?'La ficha ya tiene noindex. Confirma la preferencia del usuario.':c.kind==='top5'?'Comprueba que esa cuenta es de esta persona (arriba sale el nombre de la cuenta). Solo se aprueba una vez: después, sus cambios salen al momento.':c.kind==='lists'?'Comprueba que lo envía la propia persona. Al aprobar, estas listas sustituyen a las que haya en su ficha.':automatic?'Comprueba la identidad, el contenido de la foto y los permisos. Al aprobar se actualizará el selector y la ficha.':'Aplica primero el cambio solicitado en la hoja o en la configuración correspondiente (si hace falta, sincroniza) y marca como hecho.';
 return `<div class="item cp-proposal-item"><div class="meta"><span class="tag">Compañero</span><b>${esc(c.label)}</b> · ${esc(cpKinds[c.kind]||c.kind)} · ${date(c.date)}${closed?`<span class="tag ${c.status==='done'?'okk':'rej'}">${c.status==='done'?'✓ aprobada / hecha':'descartada'}</span>`:''}<a class="goto" href="/companeros/${encodeURIComponent(c.companion)}/" target="_blank" rel="noopener">Abrir perfil ↗</a></div>
 ${c.name||c.email?`<p class="meta">Propuesta por ${esc(c.name||'Sin nombre')}${c.email?` · <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`:''}</p>`:''}
 ${c.text?`<p>${esc(c.text)}</p>`:''}
 ${c.payload?.foto&&!closed?`<p><a href="/api/fotos/ver/${esc(c.payload.foto)}" target="_blank" rel="noopener"><img class="cover-preview" src="/api/fotos/ver/${esc(c.payload.foto)}" alt="Foto propuesta" loading="lazy"></a></p>`:own&&!closed?`<p><img class="cover-preview" src="${esc(own)}" alt="Foto propuesta" loading="lazy"></p><p class="meta">Es la foto de perfil de su cuenta, que está enlazada con esta ficha.</p>`:image?`<p><a href="${esc(image)}" target="_blank" rel="noopener noreferrer">Ver foto propuesta ↗</a> ${source?`· <a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Fuente ↗</a>`:''}</p>`:''}
 ${p?.title||p?.credit?`<p class="meta">${esc(p.title||'')} ${esc(p.credit||'')}</p>`:''}
 ${c.kind==='profile'&&c.payload?.profile?profileBlock(c.payload.profile):''}
 ${c.kind==='lists'&&c.payload?.lists?listsBlock(c.payload.lists):''}
 ${!closed?`<p class="meta">${isPrivacy?'Verifica que la petición corresponde a la persona interesada. ':''}${note}</p><div class="acts"><button class="ok" onclick="rgSet('companion',${c.id},'done')">${automatic?'Aprobar y aplicar':c.kind==='noindex'?'Confirmar preferencia':'Marcar como hecho'}</button><button class="no" onclick="rgSet('companion',${c.id},'rejected')">Descartar</button><a href="/admin/companeros/fotos/?c=${encodeURIComponent(c.companion)}" target="_blank" rel="noopener">Selector de fotos ↗</a></div>`:''}</div>`;
}
const goto = (sid) => `<a class="goto" href="/?t=${encodeURIComponent(sid)}" target="_blank" rel="noopener">Abrir el tramo ↗</a>`;

function descentItem(c, closed = false) {
  const albums = c.albums.map((u) => https(u)).filter(Boolean);
  const x = c.extra || {}, f = x.flow, val = (v) => `${String(v).replace('.', ',')} ${f.on === 'h' ? 'm' : 'm³/s'}`;
  const flow = f ? `\nCaudal: ${esc(val(f.v))} (${f.src === 'hist' ? `del histórico: ${esc(f.name || '')}${f.reference ? ', medidor orientativo' : ''}` : 'lo dice quien lo envía'})${f.check ? (f.check.ok ? ' ✓ cuadra con el histórico' : ` ⚠️ no cuadra: ese día el medidor marcó entre ${esc(val(f.check.min))} y ${esc(val(f.check.max))}`) : ''}` : '';
  const feel = { low: 'poca agua', ok: 'en su punto', high: 'mucha agua' }[x.feel];
  const more = `${x.time ? `\nHora de inicio: ${esc(x.time)}` : ''}${flow}${feel ? `\nSensación: ${feel}` : ''}${[['Porteos', x.portage === 'no' ? 'no hubo' : x.portage ? String(x.portages || 'sí') : ''], ['Obstáculos', x.hazards], ['Duración', x.minutes ? `${Math.floor(x.minutes / 60)} h ${x.minutes % 60} min` : ''], ['Embarcación', (x.craft || []).join(', ')]].filter(([, v]) => v).map(([k, v]) => `\n${k}: ${esc(v)}`).join('')}${x.notes ? `\nNotas: ${esc(x.notes)}` : ''}${x.proposal ? `\nViene de la propuesta #${Number(x.proposal)}${x.by ? `, de ${esc(x.by)}` : ''}` : ''}`;
  const joins = x.estuve && { cuenta: 'Con su cuenta.', lista: 'Sin cuenta: se ha elegido en la lista. Comprueba que es quien dice.', nombre: 'Sin cuenta ni ficha: ha escrito su nombre.' }[x.estuve.how];
  return `<div class="item"><div class="meta"><span class="tag">${joins ? 'Yo también estuve' : 'Descenso'}</span>${tramo(c.sid)} · ${date(c.date)}${closed ? `<span class="tag ${c.status === 'ok' ? 'okk' : 'rej'}">${c.status === 'ok' ? 'publicado' : 'descartado'}</span>` : ''}${goto(c.sid)}</div>
    <p><b>${esc(c.day.split('-').reverse().join('/') || 'Sin fecha')}</b>${c.companions.length ? `\n${joins ? 'Se suma' : 'Compañeros'}: ${esc(c.companions.join(', '))}` : ''}${joins ? `\n${joins}${x.estuve.sids?.length > 1 ? ` Vale para los ${Number(x.estuve.sids.length)} tramos de la salida.` : ''}\n<a href="/remanso/?salida=${encodeURIComponent(x.estuve.post)}" target="_blank" rel="noopener">Ver la salida ↗</a>` : ''}${more}${albums.map((u) => `\n<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u)}</a>`).join('')}</p>
    <div class="acts">${c.status !== 'ok' ? `<button class="ok" onclick="rgSet('descent', ${c.id}, 'ok')">Publicar</button>` : ''}${c.status !== 'rejected' ? `<button class="no" onclick="rgSet('descent', ${c.id}, 'rejected')">${closed ? 'Retirar' : 'Descartar'}</button>` : ''}</div>
    <details class="ds-fix"><summary>Corregir obstáculos y notas</summary><form onsubmit="rgTexts(event, ${c.id})">
      <label>Obstáculos <small>(solo peligros: árbol cruzado, presa, sifón…)</small><textarea name="hazards" rows="2" maxlength="600">${esc(x.hazards || '')}</textarea></label>
      <label>Notas <small>(caudal, ecoflow, comentarios…)</small><textarea name="notes" rows="3" maxlength="1500">${esc(x.notes || '')}</textarea></label>
      <div class="acts"><button class="ok">Guardar textos</button></div></form></details></div>`;
}
window.rgTexts = async (e, id) => {
  e.preventDefault();
  const f = e.target, r = await api(`admin/descent/${id}/texts`, { method: 'POST', body: JSON.stringify({ hazards: f.elements.hazards.value, notes: f.elements.notes.value }) });
  if (!r.ok) { alert((await r.json().catch(() => ({}))).error || 'No se ha podido guardar.'); return; }
  $('#moderation-result').textContent = 'Textos corregidos.';
  load();
};

// Las fotos pendientes no se cargan automáticamente desde servidores de terceros.
let previews=[];
function coverItem(c,closed=false){
  const u=https(c.url),src=https(c.source);
  const target=c.target.split(':')[1],exp=c.target.startsWith('expedition:');
  const publicLink=exp?'/expediciones/#'+encodeURIComponent(target):'/calendario/?vista='+(target.startsWith('hist-')?'historico':'proximos')+'#event-'+encodeURIComponent(target);
  const stat={ok:'✓ publicada',rejected:'descartada',superseded:'sustituida'};
  return '<div class="item"><div class="meta"><span class="tag">'+(exp?'Expedición':'Evento')+'</span><b>'+esc(c.label)+'</b> · '+date(c.date)+(closed?' <span class="tag '+(c.status==='ok'?'okk':'rej')+'">'+esc(stat[c.status]||c.status)+'</span>':'')+'<a class="goto" href="'+esc(publicLink)+'" target="_blank" rel="noopener">Abrir ficha ↗</a></div>'+
    '<p><b>Autor:</b> '+esc(c.credit)+(c.title?' · '+esc(c.title):'')+'</p>'+
    (c.email?'<p class="meta">Contacto privado: '+esc(c.email)+'</p>':'')+
    '<p>'+(u?'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">Ver foto propuesta ↗</a>':c.uploaded?'<button type="button" onclick="rgPreviewCover('+c.id+',this)">Ver foto subida</button>':'Foto no disponible')+(src?' · <a href="'+esc(src)+'" target="_blank" rel="noopener noreferrer">Fuente ↗</a>':'')+'</p>'+
    (!closed?'<p class="meta">El remitente ha declarado disponer de permiso de publicación. Verifica que la imagen corresponde al evento o lugar.</p><div class="acts"><button class="ok" onclick="rgSet(\'cover\','+c.id+',\'ok\')">Aprobar y aplicar</button><button class="no" onclick="rgSet(\'cover\','+c.id+',\'rejected\')">Descartar</button></div>':c.status==='ok'?'<button class="no" onclick="rgSet(\'cover\','+c.id+',\'rejected\')">Retirar portada</button>':'')+'</div>';
}
window.rgPreviewCover=async(id,b)=>{
  b.disabled=true;try{const r=await api('admin/cover-photo/'+id);if(!r.ok)throw Error('No se pudo cargar la foto.');const url=URL.createObjectURL(await r.blob());previews.push(url);const img=document.createElement('img');img.className='cover-preview';img.src=url;img.alt='Foto propuesta';b.parentElement.after(img);b.textContent='Foto cargada';}
  catch(e){alert(e.message);b.disabled=false;}
};


async function setStatus(kind, id, status) {
  if(kind==='companion'&&status==='done'&&!confirm('¿Confirmas que has revisado la propuesta, incluida la identidad y los permisos?'))return;
  if(kind==='cover'&&status==='ok'&&!confirm('¿Has comprobado que es una fotografía real del evento, expedición o destino y que dispone de permiso de publicación? Se aplicará a las páginas vinculadas.'))return;
  if(kind==='cover'&&status==='rejected'&&!confirm('¿Descartar o retirar esta foto?'))return;
  const r = await api(`admin/${kind}/${id}`, { method: 'POST', body: JSON.stringify({ status }) });
  const j=await r.json().catch(()=>({}));
  if (!r.ok) alert(j.error||'No se ha podido guardar.');
  else {
    const n=j.notification, output=$('#moderation-result');
    if(output)output.textContent = !n ? 'Estado guardado.' : n.error || n.failed || n.gone ?
      'Propuesta aceptada. Algún aviso no se pudo entregar; el estado queda disponible en Mi guía.' :
      n.sent ? 'Propuesta aceptada. Aviso enviado a los dispositivos suscritos del autor.' :
      'Propuesta aceptada. El autor no tiene avisos activos; puede consultar el estado en Mi guía.';
  }
  load();
}
window.rgSet = setStatus;

const noteItem = (c, closed = false) => `<div class="item"><div class="meta">${tramo(c.sid)} · ${date(c.date)} · ${esc(c.name || 'Anónimo')} · sin estrellas${c.correction ? ' · viene de una corrección' : ''}${closed ? ` <span class="tag ${c.status === 'ok' ? 'okk' : 'rej'}">${c.status === 'ok' ? 'publicado' : 'descartado'}</span>` : ''}${goto(c.sid)}</div><p>${esc(c.text)}</p>
    <div class="acts">${c.status !== 'ok' ? `<button class="ok" onclick="rgSet('note', ${c.id}, 'ok')">Publicar</button>` : ''}${c.status !== 'rejected' ? `<button class="no" onclick="rgSet('note', ${c.id}, 'rejected')">${closed ? 'Retirar' : 'Descartar'}</button>` : ''}</div></div>`;
let fixes = [];
const fixItem = (c) => `<div class="item"><div class="meta">${tramo(c.sid)} · ${date(c.date)}${c.status === 'open' ? '' : ` · ${STATE[c.status]}`}${c.email ? ` · <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}${goto(c.sid)}</div><p>${esc(c.text)}</p>${correctionActs(c)}</div>`;
bindCorrections($('main'), {
  find: (id) => fixes.find((c) => c.id === id), post: (path, data) => api(path, { method: 'POST', body: JSON.stringify(data) }),
  done: async (t) => { await load(); $('#moderation-result').textContent = t; }, reject: (c) => setStatus('correction', c.id, 'rejected'),
});

async function load() {
  const all = $('#showAll').checked;
  const r = await api(all ? 'admin?all=1' : 'admin').catch(() => null);
  if (!r || !r.ok) { $('#moderation-result').textContent = 'No se han podido leer los datos. Recarga la página.'; return; }
  const d = await r.json();
  $('#tR').textContent = d.totals.ratings; $('#tC').textContent = d.totals.comments; $('#tV').textContent = d.totals.votes;
  $('#comments').innerHTML = d.comments.length ? d.comments.map((c) => `<div class="item"><div class="meta">${tramo(c.sid)} · ${date(c.date)} · <span class="stars">${'★'.repeat(c.stars)}${'☆'.repeat(5 - c.stars)}</span> · ${esc(c.name || 'Anónimo')}${goto(c.sid)}</div><p>${esc(c.text)}</p>
    <div class="acts"><button class="ok" onclick="rgSet('comment', ${c.id}, 'ok')">Publicar</button><button class="no" onclick="rgSet('comment', ${c.id}, 'rejected')">Descartar</button></div></div>`).join('') : '<p class="empty">No hay comentarios pendientes.</p>';
  $('#reviewed').hidden = !all;
  $('#reviewed').innerHTML = !all ? '' : d.reviewed.length ? d.reviewed.map((c) => `<div class="item"><div class="meta">${tramo(c.sid)} · ${date(c.date)} · <span class="stars">${'★'.repeat(c.stars)}${'☆'.repeat(5 - c.stars)}</span> · ${esc(c.name || 'Anónimo')} <span class="tag ${c.status === 'ok' ? 'okk' : 'rej'}">${c.status === 'ok' ? 'publicado' : 'descartado'}</span>${goto(c.sid)}</div><p>${esc(c.text)}</p>
    <div class="acts">${c.status === 'ok' ? `<button class="no" onclick="rgSet('comment', ${c.id}, 'rejected')">Retirar</button>` : `<button class="ok" onclick="rgSet('comment', ${c.id}, 'ok')">Publicar</button>`}</div></div>`).join('') : '<p class="empty">Todavía no hay comentarios revisados.</p>';
  if (d.notes?.length) $('#comments').innerHTML = `${d.comments.length ? $('#comments').innerHTML : ''}${d.notes.map((c) => noteItem(c)).join('')}`;
  if (all && d.notesReviewed?.length) $('#reviewed').innerHTML = `${d.reviewed.length ? $('#reviewed').innerHTML : ''}${d.notesReviewed.map((c) => noteItem(c, true)).join('')}`;
  $('#descents').innerHTML = (d.descents || []).length ? d.descents.map((c) => descentItem(c)).join('') : '<p class="empty">No hay descensos pendientes.</p>';
  $('#descentsClosed').innerHTML = (d.descentsClosed || []).length ? d.descentsClosed.map((c) => descentItem(c, true)).join('') : '<p class="empty">Ninguno todavía.</p>';
  for(const url of previews)URL.revokeObjectURL(url);previews=[];
  $('#coverProposals').innerHTML=(d.coverProposals||[]).length?d.coverProposals.map(c=>coverItem(c)).join(''):'<p class="empty">No hay fotos pendientes.</p>';
  $('#coverClosed').innerHTML=(d.coverClosed||[]).length?d.coverClosed.map(c=>coverItem(c,true)).join(''):'<p class="empty">Todavía no hay fotos revisadas.</p>';
  const waiting = d.correctionsAccepted || [];
  fixes = [...d.corrections, ...waiting, ...d.closed];
  $('#accepted').innerHTML = waiting.length ? waiting.map(fixItem).join('') : '<p class="empty">Nada por aplicar.</p>';
  // The same corrections queue combines route corrections and companion proposals.
  const queue=[...d.corrections,...(d.companionProposals||[])].sort((a,b)=>a.date.localeCompare(b.date));
  $('#corrections').innerHTML=queue.length?queue.map(c=>c.type==='companion'?cpItem(c):fixItem(c)).join(''):'<p class="empty">No hay correcciones abiertas.</p>';
  const closed=[...d.closed,...(d.companionClosed||[])].sort((a,b)=>(b.updated||b.date).localeCompare(a.updated||a.date)).slice(0,30);
  $('#closed').innerHTML=closed.length?closed.map(c=>c.type==='companion'?cpItem(c,true):fixItem(c)).join(''):'<p class="empty">Ninguna todavía.</p>';

}

$('#showAll').addEventListener('change', load);
$('#dev').addEventListener('click', async () => {
  try {
    let st = await pushState();
    if (!st.subscribed) { await enable(false); st = await pushState(); }
    const on = !st.admin;
    const r = await request('/api/push/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: st.endpoint, on }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'error');
    paintDev(on);
  } catch (e) { alert(`No se ha podido activar: ${e.message}`); }
});
function paintDev(on) { const b = $('#dev'); b.className = on ? 'on' : ''; b.textContent = on ? '🔔 Avisos activados aquí' : '🔔 Avisos en este dispositivo'; }

fetch('/data/index.json').then((r) => r.json()).then((list) => { names = new Map(list.map((s) => [s.id, { r: s.r, s: s.s }])); }).catch(() => {}).then(() => gate('comunidad', load));
pushState().then((st) => paintDev(!!st.admin)).catch(() => {});


