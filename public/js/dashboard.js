import './equipo-pagina.js?v=1';
import { importedMapHref } from './places.js';
import { countries, riverKey, catalogFilter, eventFilter, aggregate, ranking, quality, importedQuality, compareQuality, importedSummary, descents, competitors, number } from './dashboard-model.js';

const $=id=>document.getElementById(id);
const fmt=(n,d=0)=>n==null?'—':new Intl.NumberFormat('es-ES',{maximumFractionDigits:d}).format(n);
const el=(tag,cls,txt)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(txt!=null)a.textContent=txt;return a;};
const link=(text,href)=>{const a=el('a','',text);a.href=href;return a;};
const sectionUrl=id=>'/?t='+encodeURIComponent(id);
const add=(parent,...nodes)=>parent.append(...nodes);
const unique=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
async function json(url,optional=false){try{const r=await fetch(url);if(!r.ok)throw Error(r.status);return await r.json();}catch(e){if(optional)return null;throw e;}}
const data=p=>json('/data/'+p+'.json',true);
const isQuality=document.body.dataset.mode==='quality';
const filters=$('filters');
function optionList(id,options,placeholder){
  const node=$(id);const prev=node.value;
  node.replaceChildren(new Option(placeholder,''),...options.map(o=>new Option(Array.isArray(o)?o[1]:o,Array.isArray(o)?o[0]:o)));
  if([...node.options].some(o=>o.value===prev))node.value=prev;
}
function cards(parent,items){
  const grid=el('div','dash-cards');
  for(const [label,value,note] of items){
    const c=el('article','dash-card');
    add(c,el('div','dash-label',label),el('strong','dash-number',value),el('small','dash-muted',note));grid.append(c);
  }parent.append(grid);
}
function heading(parent,title,sub){
  parent.append(el('h2','',title));if(sub)parent.append(el('p','dash-muted',sub));
}
function box(parent,title,sub){
  const b=el('section','dash-panel');heading(b,title,sub);parent.append(b);return b;
}
function rank(parent,title,rows,top,{suffix='',dec=0,labels=new Map(),routeLinks=false,note=''}={}){
  const b=box(parent,title,note);if(!rows.length){b.append(el('p','dash-muted','Sin datos para esta selección.'));return;}
  const list=el('ol','dash-ranks');const max=Math.max(...rows.slice(0,top).map(r=>r[1]),1);
  for(const [key,val,detail] of rows.slice(0,top)){
    const li=el('li','dash-rank'),label=el('span','dash-rank-name');
    if(routeLinks)label.append(link(labels.get(key)||key,sectionUrl(key)));else label.textContent=labels.get(key)||key;
    if(detail)label.append(el('small','dash-muted',' · '+detail));
    const fill=el('span','dash-bar'),inner=el('span','');inner.style.width=Math.max(0,Math.min(100,val/max*100))+'%';fill.append(inner);
    add(li,label,el('strong','dash-rank-value',fmt(val,dec)+suffix),fill);list.append(li);
  }b.append(list);
}
function issuesList(parent,title,rows,labels){
  const b=box(parent,title,rows===null?'Auditoría no disponible.':fmt(rows.length)+' fichas en el informe de auditoría.');
  if(!rows?.length)return;
  const d=el('details','dash-details'),sum=el('summary','','Ver fichas');d.append(sum);
  const ul=el('ul','dash-issue-list');
  for(const r of rows){const li=el('li','');li.append(link(labels.get(r.id)||r.r+' · '+r.s,r.page?.startsWith('/rios/')?r.page:sectionUrl(r.id)));ul.append(li);}
  d.append(ul);b.append(d);
}
function qualityCards(parent,rows,labels,href=s=>sectionUrl(s.id)){
  const grid=el('div','dash-quality');
  for(const r of rows){
    const c=el('article','dash-panel');const num=r.count==null?'—':fmt(r.count)+' / '+fmt(r.total);
    add(c,el('h3','',r.label),el('strong','dash-number',num));
    const percentage=r.total&&r.count!=null?Math.round(r.count/r.total*100):null;
    const bar=el('div','dash-bar'),inner=el('span','');inner.style.width=(percentage??0)+'%';bar.append(inner);
    add(c,bar,el('p','dash-muted',percentage==null?'Cobertura no calculable':percentage+'% · faltan '+fmt(r.total-r.count)),el('p','dash-muted',r.note));
    if(r.missing?.length){
      const d=el('details','dash-details');d.append(el('summary','','Ver '+fmt(r.missing.length)+' fichas pendientes'));
      const ul=el('ul','dash-issue-list');
      // El catálogo importado tiene miles de fichas: crear enlaces solo cuando se despliega la lista.
      d.addEventListener('toggle',()=>{if(d.open&&!ul.childElementCount){for(const s of r.missing){const li=el('li','');li.append(link(labels.get(s.id)||s.id,href(s)));ul.append(li);}}});d.append(ul);c.append(d);
    }grid.append(c);
  }
  parent.append(grid);
}
function showQuality(parent,index,all,model,labels){
  heading(parent,'River Guide · cobertura y completitud','Indicadores de las fichas propias seleccionadas. «—» significa que no disponemos del dato.');
  const q=quality(index,model.audit,model.stations,model.alerts,model.snapshot,model.levels,index.length===all.length);
  qualityCards(parent,q.rows,labels);
  heading(parent,'Coherencia de trazados','Se reutiliza la auditoría existente, incluidas las excepciones de GPX y accesos alternativos; no se recalculan aquí los avisos.');
  const issues=el('div','dash-columns');
  issuesList(issues,'Desajustes de coordenadas',q.issues,labels);
  issuesList(issues,'Casos para revisión',q.review,labels);
  issuesList(issues,'Sin trazado en auditoría',q.missingTrack,labels);
  parent.append(issues);
  const p=el('p','dash-muted');p.append('Para resolver los casos, abre ',link('Administración de trazados','/admin/trazados/'),' o ',link('Medidores','/admin/medidores/'),'.');parent.append(p);
}

function showImported(parent,selected,model,labels) {
  heading(parent,'RiverMap · cobertura y completitud','Fichas importadas (ODbL 1.0); no equivalen a tramos descendidos o verificados por Packrafting.cat. Las fichas sin región o cuenca documentada quedan fuera al filtrar por esos campos. Los medidores oficiales de referencia se consultan bajo demanda y no son alertas.');
  const q=importedQuality(selected,model.importedSnapshot);
  if(!q.detailsAvailable)parent.append(el('p','dash-muted','Instantánea de detalle incompleta o no disponible. Los indicadores que requieren esas fichas aparecen como «—».'));
  qualityCards(parent,q.rows,labels,s=>{const p=model.importedSnapshot?.sections?.[s.id]?.page;return p?.startsWith('/rios/')?p:sectionUrl(s.id);});
  const p=el('p','dash-muted');p.append('Fuente: ',link('RiverMap','https://rivermap.org/'),' · ',link('ODbL 1.0','https://opendatacommons.org/licenses/odbl/1-0/'),' · con datos de Riverzone y Jonathan Riddell; trazados © colaboradores de OpenStreetMap.');parent.append(p);
}
function showComparison(parent,own,allOwn,imported,model) {
  heading(parent,'Comparación de cobertura','Catálogo propio e importado: registros publicados, no necesariamente tramos geográficos únicos. Las auditorías y las estaciones operativas se mantienen separadas.');
  cards(parent,[['River Guide',fmt(own.length),'Fichas propias'],['RiverMap',fmt(imported.length),'Fichas importadas'],['Total',fmt(own.length+imported.length),'Registros de ambos catálogos']]);
  const a=quality(own,model.audit,model.stations,model.alerts,model.snapshot,model.levels,own.length===allOwn.length);
  const b=importedQuality(imported,model.importedSnapshot);
  const grid=el('div','dash-quality');
  for(const r of compareQuality(a.rows,b.rows)){
    const c=el('article','dash-panel');
    add(c,el('h3','',r.label));
    for(const [name,v] of [['Sin RiverMap',r.own],['Solo RiverMap',r.imported],['Con RiverMap',r.combined]]){
      const percentage=v.total&&v.count!=null?Math.round(v.count/v.total*100):null;
      add(c,el('p','dash-muted',name+': '+(v.count==null?'—':fmt(v.count)+' / '+fmt(v.total)+(percentage==null?'':' · '+percentage+'%'))));
    }
    grid.append(c);
  }
  parent.append(grid);
}

async function start(){
  const [index,events,profiles,contributors,sources,audit,stations,alerts,snapshot,meta,levels,ratings,approx,rivermap,importedSnapshot]=await Promise.all([
    json('/data/index.json'),json('/data/calendar.json'),data('companeros'),data('colaboradores'),data('fuentes'),
    data('auditoria'),data('flow-stations'),data('flow-alerts'),data('dashboard-quality'),data('meta'),
    json('/api/flow/levels',true),json('/api/community/stats',true),data('descensos-aprox'),data('rivermap'),isQuality?data('dashboard-rivermap-quality'):null
  ]);
  if(!Array.isArray(index)||!Array.isArray(events))throw Error('Formato de datos inesperado');
  const activity=events.concat(Array.isArray(approx)?approx:[]);
  const people=Array.isArray(profiles)?profiles:[],byId=new Map(index.map(s=>[s.id,s])),labels=new Map(index.map(s=>[s.id,s.r+' · '+s.s]));
  const imported=Array.isArray(rivermap?.sections)?rivermap.sections.map(s=>({...s,rg:importedSnapshot?.sections?.[s.id]?.region,cu:importedSnapshot?.sections?.[s.id]?.basin})):null;
  for(const s of imported||[])labels.set(s.id,s.r+' · '+s.s);
  optionList('country',unique(index.flatMap(countries)),'Todos los países');
  optionList('year',unique(activity.map(e=>e.d?.slice(0,4))).reverse(),'Todos los años');
  optionList('person',people.map(p=>[p.id,p.name]).sort((a,b)=>a[1].localeCompare(b[1],'es')),'Toda la comunidad');
  const model={audit,stations,alerts,snapshot,levels,importedSnapshot};
  if(meta?.generatedAt)$('updated').textContent='Catálogo sincronizado: '+new Date(meta.generatedAt).toLocaleString('es-ES',{timeZone:'Europe/Madrid',dateStyle:'medium',timeStyle:'short'});
  function current(){return Object.fromEntries([...filters.querySelectorAll('select')].map(x=>[x.id,x.value]));}
  function render(){
    let f=current();
    const scope=isQuality?(f.scope||'own'):'own';
    const source=scope==='imported'?(imported||[]):scope==='all'?index.concat(imported||[]):index;
    optionList('country',unique(source.flatMap(countries)),'Todos los países');
    f=current();
    const scoped=catalogFilter(source,{country:f.country});
    optionList('region',unique(scoped.map(s=>s.rg)),'Todas las regiones');
    optionList('basin',unique(catalogFilter(scoped,{region:$('region').value}).map(s=>s.cu)),'Todas las cuencas');
    optionList('river',unique(catalogFilter(scoped,{region:$('region').value,basin:$('basin').value}).map(riverKey)),'Todos los ríos / masas de agua');
    f=current();
    const catalog=catalogFilter(index,f),filtered=eventFilter(activity,index,people,f),a=aggregate(catalog,filtered,people),top=Number(f.top)||10;
    const root=$('results');root.replaceChildren();
    if(isQuality){
      if(scope!=='own' && !imported){root.append(el('p','dash-error','No se ha podido cargar el catálogo RiverMap. No se calcularán ceros ni totales combinados.'));if(scope==='all')showQuality(root,catalog,index,model,labels);return;}
      const rm=catalogFilter(imported||[],f);
      if(scope==='all')showComparison(root,catalog,index,rm,model);
      if(scope!=='imported')showQuality(root,catalog,index,model,labels);
      if(scope!=='own')showImported(root,rm,model,labels);
      return;
    }
    heading(root,'La guía','El catálogo se filtra por territorio y tipo de agua, no por el año ni por quién ha remado.');
    cards(root,[['Tramos',fmt(a.sections),fmt(a.verified)+' verificados'],['Ríos',fmt(a.rivers),'Los mismos del índice Ríos A–Z'],['Países y territorios',fmt(a.countries),'Incluye territorios y tramos fronterizos'],['Regiones',fmt(a.regions),'País y región'],['Cuencas',fmt(a.basins),'Con cuenca documentada'],['Km catalogados',fmt(a.catalogKm,1)+' km','Tramos verificados']]);
    const rm=importedSummary(rivermap?.sections,f);
    if(rm){
      const n=v=>v.toLocaleString('es-ES',{useGrouping:'always'}),p=el('p','dash-muted dash-rm');
      const text=rm.sections===1?'Además, 1 tramo importado de RiverMap':'Además, '+n(rm.sections)+' tramos importados de RiverMap';
      p.append(el('b','',text),' · ',el('span','',n(rm.rivers)+(rm.rivers===1?' río':' ríos')),' · ',el('span','','No cuentan en estas cifras.'),' ',link('Verlos en el mapa →',importedMapHref(f.country)));
      root.append(p);
    }
    heading(root,'Actividad registrada','Los filtros de año, grupo y persona afectan a los descensos y las visitas físicas, no a las cifras del catálogo. Los registros aproximados, si existen, se incluyen sin convertirlos en días precisos.');
    cards(root,[['Descensos',fmt(a.descents),'Repeticiones registradas incluidas'],['Kilómetros remados',a.km==null?'—':fmt(a.km,1)+' km',fmt(a.kmCoverage)+' / '+fmt(a.activeRecords)+' registros con distancia (remada o de ficha)'],['Horas remadas',a.hours==null?'—':fmt(a.hours,1)+' h',fmt(a.hoursCoverage)+' registros con duración real'],['Días de actividad',fmt(a.days),'Fechas distintas'],['Tramos descendidos',fmt(a.done),'Identificadores distintos registrados'],['Visitas físicas',fmt(a.visits),'Visitas sin descenso registrado'],['Participantes identificados',profiles?fmt(a.people):'—','Perfiles públicos de descensos seleccionados'],['Participaciones',profiles?fmt(a.participations):'—','Descensos por participante identificado; no se suman al total de descensos']]);
    const geo=el('div','dash-columns');root.append(geo);
    rank(geo,'Países y territorios · tramos',ranking(catalog,countries),top,{note:'Los tramos fronterizos pueden aparecer en varios territorios.'});
    rank(geo,'Regiones · tramos',ranking(catalog,s=>s.rg?[s.c+' · '+s.rg]:[]),top);
    rank(geo,'Cuencas · tramos',ranking(catalog,s=>[s.cu]),top);
    const active=filtered.filter(e=>!e.v),rivers=e=>[riverKey(byId.get(e.id)||e)],sections=e=>[e.id];
    heading(root,'Rankings de actividad','Los ríos se distinguen por país principal. Los tramos sin identificador no se incluyen en el ranking de fichas.');
    const ranks=el('div','dash-columns');root.append(ranks);
    rank(ranks,'Ríos más descendidos',ranking(active,rivers,descents),top);
    rank(ranks,'Tramos más descendidos',ranking(active,sections,descents),top,{labels,routeLinks:true});
    rank(ranks,'Ríos más visitados físicamente',ranking(filtered,rivers),top,{note:'Registros de actividad y visitas sin descenso.'});
    rank(ranks,'Tramos más visitados físicamente',ranking(filtered,sections),top,{labels,routeLinks:true,note:'Registros de actividad y visitas sin descenso.'});
    rank(ranks,'Participantes · descensos',ranking(active,e=>competitors(e,people),descents),top,{labels:new Map(people.map(p=>[p.id,p.name])),note:'Perfiles públicos de los descensos seleccionados; incluye compañeros del grupo, no todos los usuarios. Quien administra la guía no compite, aunque sus descensos cuentan en los totales.'});
    const rated=(ratings?.r?catalog.flatMap(s=>{const r=ratings.r[s.id];return Array.isArray(r)&&r[0]>=3&&number(r[1])!=null?[[s.id,r[1],fmt(r[0])+' valoraciones']]:[]}).sort((a,b)=>b[1]-a[1]):[]);
    rank(ranks,'Tramos mejor valorados por la comunidad',rated,top,{labels,routeLinks:true,dec:2,suffix:' / 5',note:ratings?.r?'Mínimo 3 valoraciones; territorio seleccionado, sin filtro temporal.':'Servicio de valoraciones no disponible.'});
    rank(ranks,'Tramos mejor valorados en la guía',catalog.filter(s=>number(s.v)>0).map(s=>[s.id,s.v]).sort((a,b)=>b[1]-a[1]),top,{labels,routeLinks:true,suffix:' / 5',dec:1,note:'Valoración editorial de la ficha; separada de las votaciones.'});
    heading(root,'Comunidad y fuentes','Censo público de la guía completo, no filtrado por periodo.');
    cards(root,[['Perfiles publicados',profiles?fmt(people.length):'—','Solo perfiles con permiso de publicación'],['Socios identificados',profiles?fmt(people.filter(p=>p.socio).length):'—','No es el padrón completo de la asociación'],['Colaboradores destacados / honor',profiles?fmt(people.filter(p=>['destacado','honor'].includes(p.role)).length):'—','Roles públicos'],['Entidades colaboradoras',Array.isArray(contributors)?fmt(contributors.length):'—','Directorio de colaboradores'],['Fuentes documentales',Array.isArray(sources)?fmt(sources.length):'—','Catálogo de fuentes']]);
    const q=box(root,'Calidad de datos','GPX, coordenadas, fuentes, cobertura hidrológica y fichas pendientes.');
    const qa=quality(catalog,audit,stations,alerts,snapshot,levels,catalog.length===index.length);
    cards(q,qa.rows.filter(r=>['Trazado disponible','Trazado GPS (no OSM)','Lectura directa reciente','Rangos con estación y alertas'].includes(r.label)).map(r=>[r.label,r.count==null?'—':fmt(r.count)+' / '+fmt(r.total),r.note]));
    q.append(link('Abrir panel de calidad →','/admin/estadisticas/calidad/'));
    const w=box(root,'Audiencia web','Las visitas al sitio, páginas, procedencia y fichas más abiertas se mantienen en el panel de administración protegido.');
    w.append(link('Ver estadísticas de audiencia →','/admin/estadisticas/'));
  }
  filters.addEventListener('change',render);$('reset').addEventListener('click',()=>{HTMLFormElement.prototype.reset.call(filters);render();});render();
}
start().catch(e=>{$('results').replaceChildren(el('p','dash-error','No se han podido cargar los datos principales. Vuelve a intentarlo más tarde.'));console.error(e);});
