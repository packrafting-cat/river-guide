// Calendario y eventos: vistas independientes, sin tocar el registro de descensos.
import { stockPhoto } from './event-photos.js?v=1';
import { googleUrl, toIcs, isAddable, expeditionEvents } from './calendar-export.js?v=1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const norm = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const params = new URLSearchParams(location.search);
const legacy = ['año','dia','mes','q','ambito','pais','g','blog','orden','imagen','tipo'].some(k=>params.has(k));
const views = ['proximos','calendario','descensos','historico'];
const view = views.includes(params.get('vista')) ? params.get('vista') : legacy ? 'descensos' : 'proximos';
const locale = location.pathname.match(/^\/(ca|en|fr|it)(\/|$)/)?.[1] || 'es';
const dnames = new Intl.DisplayNames([locale],{type:'region'});
const place = e => { try { return e.country && dnames.of(e.country) || ''; } catch { return e.country || ''; } };
const iso = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const today = iso(new Date());
const fmt = d => new Date(d+'T12:00:00').toLocaleDateString(locale,{day:'numeric',month:'short',year:'numeric'});
const status = {confirmed:'Confirmado',estimated:'Fecha estimada',pending:'Pendiente de confirmar',window:'Periodo orientativo',cancelled:'Cancelado',postponed:'Aplazado',announced:'Anunciado en su día'};
const types = {expedicion:'Expedición / tour',encuentro:'Encuentro',festival:'Festival',curso:'Curso',competicion:'Competición',descenso:'Descenso popular',cine:'Cine'};
const monthName = m => { const t = new Date(m+'-01T12:00:00').toLocaleDateString(locale,{month:'long',year:'numeric'}); return t.charAt(0).toLocaleUpperCase(locale)+t.slice(1); }; // «Diciembre de 2026» (no «Diciembre De»)
const href = v => { try { const u = new URL(v,location.origin); return /^https?:$/.test(u.protocol) && (u.origin===location.origin || /^https?:\/\//i.test(v)) ? esc(u.href) : ''; } catch { return ''; } };
const link = (url,label,cls='') => url && href(url) ? '<a class="'+cls+'" href="'+href(url)+'">'+esc(label)+'</a>' : '';
const period = e => e.status==='window' ? (e.when || monthName(e.start.slice(0,7))) : fmt(e.start)+(e.end && e.end!==e.start ? ' – '+fmt(e.end)+(e.endApprox?' (fin orientativo)':''):'');
const badge = e => '<span class="ev-tag ev-'+esc(e.status)+'">'+esc(status[e.status] || status.pending)+'</span>';
const cancelled = e => ['cancelled','postponed'].includes(e.status);
const active = e => !cancelled(e) && (e.end || e.start)>=today;
const load = async (url,optional=false) => {try{const r=await fetch(url,{cache:'no-cache'});if(!r.ok)throw Error(r.status);const v=await r.json();if(!Array.isArray(v))throw Error('Datos inválidos');return v;}catch(e){if(optional)return [];throw e;}};
document.querySelectorAll('.event-nav a').forEach(a=>{
  const prefix=locale==='es'?'':'/'+locale;
  a.href=prefix+'/calendario/?vista='+a.dataset.view;
  if(a.dataset.view===view)a.setAttribute('aria-current','page');
});
$('#cal-sub').hidden=view==='historico';
$('#cal-copy').addEventListener('click',async ev=>{
  const url=ev.currentTarget.dataset.url;
  try{await navigator.clipboard.writeText(url);$('#cal-copied').textContent='✓ Enlace copiado';}
  catch{$('#cal-copied').textContent=url;}
});
$('#descents-panel').hidden=view!=='descensos';
$('#events-panel').hidden=view==='descensos';
if(view==='descensos') {
  import('./calendario.js?v=6').catch(()=>{$('#cal-out').textContent='No se pudo cargar el calendario de descensos.';});
} else {
  start().catch(()=>{$('#events-list').innerHTML='<p class="idx-empty">No se pudo cargar la agenda. <a href="https://blog.packrafting.cat/calendario-packraft-y-kayak-2027">Consultar el calendario editorial</a>.</p>';});
}
async function start(){
  const [events,exps,archive]=await Promise.all([load('/data/eventos.json'),load('/data/expediciones.json',true),view==='historico'?load('/data/eventos-historico.json',true):Promise.resolve([])]);
  const expById=new Map(exps.map(e=>[e.id,e]));
  const all=events.map(e=>{
    const x=expById.get(e.expeditionId);
    return x?{...e,image:e.image||x.image,description:e.description||x.description,info:e.info||x.blog,expedition:x}:e;
  });
  // Las expediciones sin evento vinculado se incluyen una sola vez. No convertir deseos en eventos.
  all.push(...expeditionEvents(exps,events));
  const parents=new Map(all.map(e=>[e.id,e]));
  const where=e=>place(e)||e.expedition?.countries?.join(', ')||'';
  // Un solo evento a tu calendario: Google Calendar o fichero .ics (iPhone, Outlook…).
  const addTo=e=>active(e)&&isAddable(e)?'<span class="ev-add"><a href="'+esc(googleUrl(e,where(e)))+'" target="_blank" rel="noopener" title="Añadir a Google Calendar" aria-label="Añadir a Google Calendar: '+esc(e.name)+'">＋ Google Calendar</a> <button type="button" class="btn-link" data-ics="'+esc(e.id)+'" title="Descargar para iPhone, Mac u Outlook" aria-label="Descargar para iPhone, Mac u Outlook: '+esc(e.name)+'">＋ .ics</button></span>':'';
  $('#events-panel').addEventListener('click',ev=>{
    const b=ev.target.closest('[data-ics]'), e=b&&parents.get(b.dataset.ics);
    if(!e)return;
    const url=URL.createObjectURL(new Blob([toIcs([e],where)],{type:'text/calendar;charset=utf-8'}));
    const a=Object.assign(document.createElement('a'),{href:url,download:e.id+'.ics'});
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  });
  const dateSort=(a,b)=>a.start.localeCompare(b.start)||a.name.localeCompare(b.name);
  const scope=view==='historico'?[...archive,...all.filter(e=>!active(e))]:all.filter(active);
  const unique=[...new Map(scope.map(e=>[e.id,e])).values()].sort(dateSort);
  const years=[...new Set(unique.map(e=>e.start.slice(0,4)))].sort();
  const countries=[...new Set(unique.map(e=>e.country).filter(Boolean))].sort((a,b)=>place({country:a}).localeCompare(place({country:b}),locale));
  const options=(values,labels)=>values.map(v=>'<option value="'+esc(v)+'">'+esc(labels(v))+'</option>').join('');
  $('#ev-country').insertAdjacentHTML('beforeend',options(countries,c=>place({country:c})));
  $('#ev-type').insertAdjacentHTML('beforeend',options(Object.keys(types),k=>types[k]));
  $('#ev-year').insertAdjacentHTML('beforeend',options(years,y=>y));
  $('#events-heading').textContent=view==='historico'?'Eventos anteriores':view==='calendario'?'Calendario mensual':'Agenda de próximos eventos';
  $('#events-archive').hidden=view!=='historico';
  // Portadas de eventos: conservar fotos propias, con alternativa local temática incluso si falla la foto original.
  function eventPhoto(e, compact=false){
    const stock=stockPhoto(e), original=e.image&&href(e.image), useStock=!original;
    const credit='<figcaption'+(useStock?'':' hidden')+' class="event-photo-credit">Imagen ilustrativa · <a href="'+esc(stock.source)+'" target="_blank" rel="noopener" title="'+esc(stock.alt)+'">'+esc(stock.author)+'</a> · <a href="'+esc(stock.licenseUrl)+'" target="_blank" rel="noopener">'+esc(stock.license)+'</a></figcaption>';
    return '<figure class="event-media'+(compact?' event-media-row':'')+'"><img class="event-cover" src="'+(original||esc(stock.src))+'" alt="'+(useStock?esc(stock.alt):'')+'" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-stock-src="'+esc(stock.src)+'" data-stock-alt="'+esc(stock.alt)+'">'+credit+'</figure>';
  }
  $('#events-panel').addEventListener('error',ev=>{
    const img=ev.target;
    if(!img.matches?.('img[data-stock-src]'))return;
    const stock=img.dataset.stockSrc;
    if(img.getAttribute('src')===stock){img.removeAttribute('data-stock-src');return;}
    img.alt=img.dataset.stockAlt;img.src=stock;
    img.nextElementSibling.hidden=false;
  },true);
  // Prioridad editorial: futuras y confirmadas; una tarjeta por viaje, con enlaces a crónica y subeventos.
  function card(e){
    const children=all.filter(x=>x.parentId===e.id);
    return '<article class="event-card" id="featured-'+esc(e.id)+'">'+eventPhoto(e)+
      '<div class="event-card-body"><p class="event-date">'+esc(period(e))+' · '+esc(place(e)||e.expedition?.countries?.join(', ')||'')+'</p><h3>'+esc(e.name)+'</h3>'+badge(e)+
      (e.description?'<p>'+esc(e.description)+'</p>':'')+children.map(c=>'<p class="event-child"><b>'+esc(c.name)+'</b><br>'+esc(period(c))+'</p>').join('')+
      '<div class="event-actions">'+link(e.registration||e.info||e.url,'Información del evento','btn primary')+' '+(e.expeditionId?link('/expediciones/#'+encodeURIComponent(e.expeditionId),'Ver expedición','btn'):'')+'</div>'+addTo(e)+'</div></article>';
  }
  if(view==='proximos'){
    const own=all.filter(e=>active(e)&&e.status==='confirmed'&&e.own&&!e.parentId).sort(dateSort).slice(0,3);
    const picks=all.filter(e=>active(e)&&e.status==='confirmed'&&!e.own&&e.featured&&!e.parentId).sort((a,b)=>(a.priority||99)-(b.priority||99)||dateSort(a,b)).slice(0,4);
    $('#events-featured').hidden=!own.length&&!picks.length;
    $('#events-featured').innerHTML=(own.length?'<h2>Próximas aventuras de Packrafting.cat</h2><div class="event-cards">'+own.map(card).join('')+'</div>':'')+(picks.length?'<h2>Otros eventos destacados</h2><div class="event-cards event-compact">'+picks.map(card).join('')+'</div>':'');
  }
  let month=unique.find(e=>e.start<=today&&(e.end||e.start)>=today)?.start.slice(0,7)||unique.find(e=>e.start>=today)?.start.slice(0,7)||today.slice(0,7);
  let picked='';
  function matches(e){
    const q=norm($('#ev-search').value);
    return (!q||norm([e.name,e.org,place(e),types[e.type]].join(' ')).includes(q))&&
      (!$('#ev-country').value||e.country===$('#ev-country').value)&&(!$('#ev-type').value||e.type===$('#ev-type').value)&&
      (!$('#ev-discipline').value||e.discipline===$('#ev-discipline').value)&&(!$('#ev-status').value||e.status===$('#ev-status').value)&&
      (!$('#ev-year').value||Number(e.start.slice(0,4))<=Number($('#ev-year').value)&&Number((e.end||e.start).slice(0,4))>=Number($('#ev-year').value));
  }
  function row(e){
    const children=all.filter(x=>x.parentId===e.id);
    return '<li class="event-row" id="event-'+esc(e.id)+'"><time>'+esc(period(e))+'</time>'+eventPhoto(e,true)+'<div><h3>'+esc(e.name)+'</h3><small>'+esc([place(e),e.org,types[e.type]].filter(Boolean).join(' · '))+'</small>'+
      (e.parentId&&parents.has(e.parentId)?'<small>Parte de '+esc(parents.get(e.parentId).name)+'</small>':'')+
      (children.length?'<small>'+children.map(c=>esc(c.name)).join(' · ')+'</small>':'')+
      '<div class="event-links">'+link(e.info||e.url,'Información')+' '+link(e.registration,'Inscripción')+' '+(e.expeditionId?link('/expediciones/#'+encodeURIComponent(e.expeditionId),'Expedición'):'')+
      (e.sections||[]).map(id=>link('/?t='+encodeURIComponent(id),'Tramo: '+id)).join(' ')+' '+addTo(e)+'</div></div>'+badge(e)+'</li>';
  }
  function render(){
    let list=unique.filter(matches);
    if(view==='calendario'){
      const [y,m]=month.split('-').map(Number), first=new Date(y,m-1,1), last=new Date(y,m,0), offset=(first.getDay()+6)%7, end=iso(last);
      const monthEvents=list.filter(e=>e.start<=end&&(e.end||e.start)>=month+'-01');
      const cells=Array.from({length:offset},()=>'<span></span>');
      for(let d=1;d<=last.getDate();d++){
        const day=iso(new Date(y,m-1,d)), hits=monthEvents.filter(e=>e.status!=='window'&&e.start<=day&&(e.end||e.start)>=day);
        cells.push('<button type="button" class="event-day'+(hits.length?' has-events':'')+(picked===day?' selected':'')+'" data-date="'+day+'" aria-label="'+esc(fmt(day)+': '+hits.length+' eventos')+'">'+d+(hits.length?'<small>'+hits.length+'</small>':'')+'</button>');
      }
      const node=$('#events-month-view');node.hidden=false;node.innerHTML='<div class="event-month-head"><button class="btn" data-step="-1" aria-label="Mes anterior">‹</button><h3>'+esc(monthName(month))+'</h3><button class="btn" data-step="1" aria-label="Mes siguiente">›</button></div><div class="event-month-grid">'+['L','M','X','J','V','S','D'].map(d=>'<span class="event-weekday">'+d+'</span>').join('')+cells.join('')+'</div><p class="muted">Selecciona un día. Los periodos orientativos se muestran en la lista, no como fechas exactas.</p>';
      node.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{month=iso(new Date(y,m-1+Number(b.dataset.step),1)).slice(0,7);picked='';render();});
      node.querySelectorAll('[data-date]').forEach(b=>b.onclick=()=>{picked=picked===b.dataset.date?'':b.dataset.date;render();node.querySelector('[data-date="'+b.dataset.date+'"]')?.focus();});
      list=monthEvents.filter(e=>!picked||e.status==='window'||(e.start<=picked&&(e.end||e.start)>=picked));
    }
    if(view==='historico')list.sort((a,b)=>dateSort(b,a));
    const groups=new Map();
    for(const e of list){const k=e.start.slice(0,7);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);}
    $('#events-list').innerHTML=list.length?'<p class="muted">'+list.length+' eventos</p>'+[...groups].map(([m,es])=>'<section class="event-month"><h3>'+esc(monthName(m))+'</h3><ul>'+es.map(row).join('')+'</ul></section>').join(''):'<p class="idx-empty">No hay eventos con estos filtros.</p>';
  }
  $('#events-filters').addEventListener('input',e=>{if(e.target.id==='ev-year'&&e.target.value&&view==='calendario'){month=e.target.value+'-01';picked='';}render();});
  render();
}
