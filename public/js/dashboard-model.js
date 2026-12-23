import { countRivers, countryList, importedByCountry, mainCountry } from './places.js';

export const number = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
const distinct = list => [...new Set(list.filter(Boolean))];
export const countries = s => countryList(s.c, s.cs);
export const riverKey = s => [mainCountry(s.c, s.cs), s.r].join(' · ');
export const descents = e => e.v ? 0 : (number(e.n) ?? 1);
export const distance = e => e.v ? 0 : number(e.kp) ?? number(e.k);
export function publicParticipants(e, profiles) {
  const owner = profiles.find(p => p.owner);
  const known = new Set(profiles.map(p => p.id));
  return distinct([...(e.p || []), ...(!e.cm && owner ? [owner.id] : [])]).filter(id => known.has(id));
}
// Rankings de personas: quien administra la guía (owner) no compite. Sus descensos sí suman en los totales.
export function competitors(e, profiles) {
  const out = new Set(profiles.filter(p => p.owner).map(p => p.id));
  return publicParticipants(e, profiles).filter(id => !out.has(id));
}
export function catalogFilter(index, f = {}) {
  return index.filter(s => (!f.country || countries(s).includes(f.country)) &&
    (!f.region || s.rg === f.region) && (!f.basin || s.cu === f.basin) &&
    (!f.river || riverKey(s) === f.river) && (!f.kind || s.t === f.kind));
}
export function eventFilter(events, index, profiles, f = {}) {
  const byId = new Map(index.map(s => [s.id,s]));
  const matches = p => f.group === 'members' ? !!p.socio : f.group === 'contributors' ?
    ['destacado','honor'].includes(p.role) : f.group === 'companions' ? !p.owner : true;
  const allowed = new Set(profiles.filter(p => matches(p) && (!f.person || p.id === f.person)).map(p => p.id));
  return events.filter(e => {
    const s = byId.get(e.id) || e;
    if (f.year && !String(e.d || '').startsWith(f.year + '-')) return false;
    if (f.country && !countries(s).includes(f.country)) return false;
    if (f.region && s.rg !== f.region || f.basin && s.cu !== f.basin || f.river && riverKey(s) !== f.river || f.kind && s.t !== f.kind) return false;
    if ((f.group && f.group !== 'all') || f.person) return publicParticipants(e,profiles).some(p => allowed.has(p));
    return true;
  });
}
export function aggregate(index, events, profiles) {
  const active = events.filter(e => !e.v);
  const measured = active.filter(e => distance(e) != null);
  const durations = active.filter(e => number(e.minutes) != null && e.minutes > 0);
  return {
    sections:index.length, verified:index.filter(s=>s.ok).length,
    rivers:countRivers(index.filter(s=>s.ok).map(s=>s.r)), // los mismos que el índice Ríos A–Z
    countries:distinct(index.flatMap(countries)).length,
    regions:distinct(index.filter(s=>s.rg).map(s=>mainCountry(s.c,s.cs)+' · '+s.rg)).length,
    basins:distinct(index.map(s=>s.cu)).length,
    catalogKm:index.filter(s=>s.ok).reduce((a,s)=>a+(number(s.k)||0),0),
    descents:active.reduce((a,e)=>a+descents(e),0),
    visits:events.filter(e=>e.v).length,
    days:distinct(active.map(e=>/^\d{4}-\d{2}-\d{2}$/.test(e.d||'')?e.d:null)).length,
    done:new Set(active.filter(e=>descents(e)>0).map(e=>e.id).filter(Boolean)).size,
    km:measured.length ? measured.reduce((a,e)=>a+distance(e),0) : null,
    kmCoverage:measured.length, activeRecords:active.length,
    hours:durations.length ? durations.reduce((a,e)=>a+e.minutes,0)/60 : null,
    hoursCoverage:durations.length,
    people:distinct(active.flatMap(e=>publicParticipants(e,profiles))).length,
    participations:active.reduce((a,e)=>a+publicParticipants(e,profiles).length*descents(e),0)
  };
}
/** Tramos importados de RiverMap para la selección: cifra aparte, nunca sumada al catálogo. null si el filtro no les afecta. */
export function importedSummary(list, f = {}) {
  if (!list?.length || f.region || f.basin || f.river || f.kind && f.kind !== 'river') return null;
  const sel = f.country ? list.filter(s => countries(s).includes(f.country)) : list;
  return sel.length ? {sections:sel.length, rivers:countRivers(sel.map(s=>s.r)), countries:importedByCountry(sel).size} : null;
}
export function ranking(rows, keys, value = ()=>1) {
  const out = new Map();
  for (const row of rows) for (const key of distinct(keys(row))) {
    const v=value(row); if(number(v)==null) continue;
    out.set(key,(out.get(key)||0)+v);
  }
  return [...out].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'es'));
}
export function quality(index, audit, stations, alerts, snapshot, levels, full) {
  const ids = new Set(index.map(s=>s.id));
  const select = rows => (rows||[]).filter(s=>ids.has(s.id));
  const stationIds = new Set((stations||[]).flatMap(s=>s.tramos||[]));
  const alertsIds = new Set((alerts||[]).filter(s=>s.ranges?.length).map(s=>s.id));
  const flags = snapshot?.schema===1 && snapshot.sections &&
    index.every(s=>Object.hasOwn(snapshot.sections,s.id)) ? snapshot.sections : null;
  const rows = [];
  function add(label, eligible, pass, note='', available=true) {
    const missing=available?eligible.filter(s=>!pass(s)):null;
    rows.push({label, total:eligible.length, count:missing===null?null:eligible.length-missing.length, missing, note});
  }
  const rivers=index.filter(s=>s.t==='river');
  add('Trazado disponible',index,s=>!!s.tr,'Incluye reconstrucciones OSM.');
  if(flags) {
    add('Trazado GPS (no OSM)',index,s=>flags[s.id].gps,'Registro GPS disponible, no solo recorrido aproximado.');
    add('GPX identificado',index,s=>flags[s.id].gpx,'Archivo/enlace identificado; no garantiza que siga descargable.');
    add('KML identificado',index,s=>flags[s.id].kml,'Archivo o enlace KML.');
    add('Descripción',index,s=>flags[s.id].description);
    add('Fotografía de ficha',index,s=>flags[s.id].image,'Imagen real identificada en la ficha.');
    add('Galería o álbum',index,s=>flags[s.id].gallery);
    add('Duración orientativa',index,s=>flags[s.id].duration,'No es tiempo real remado.');
    add('Dificultad',rivers,s=>flags[s.id].grade);
    add('Fuente externa o bibliografía',index,s=>flags[s.id].source);
    add('Medidor directo documentado',rivers,s=>flags[s.id].gauge,'Puede requerir consulta manual.');
    add('Rangos de navegación documentados',rivers,s=>flags[s.id].ranges,'No implica estación integrada ni vigencia del umbral.');
  } else {
    rows.push({label:'Trazado GPS (no OSM)',count:full?audit?.counts?.gps??null:null,total:index.length,missing:null,note:'Auditoría existente. Desglose por ficha tras sincronización.'});
    rows.push({label:'GPX identificado',count:null,total:index.length,missing:null,note:'Pendiente de la primera sincronización del índice de calidad.'});
  }
  add('Embarque georreferenciado',index,s=>Array.isArray(s.p));
  add('Desembarque georreferenciado',index,s=>Array.isArray(s.e),'Algunos circuitos o campos de eslalon no requieren un final distinto.');
  add('Estación directa con API configurada',rivers,s=>stationIds.has(s.id),'No garantiza lectura reciente.',Array.isArray(stations));
  add('Rangos con estación y alertas',rivers,s=>alertsIds.has(s.id),'Combinación operativa de estación y rango.',Array.isArray(alerts));
  add('Lectura directa reciente',rivers,s=>{
    const v=levels?.tramos?.[s.id];
    return v && !['stale','reference'].includes(v.l) && number(v.t)>0 && number(v.v)!=null;
  },'Frescura calculada por el servicio hidrológico; excluye referencias indirectas.',!!levels?.tramos);
  return {rows,issues:audit?select(audit.issues):null,review:audit?select(audit.review):null,missingTrack:audit?select(audit.missing):null};
}

/** Calidad de la capa importada: nunca convierte un cauce OSM en un track GPS ni una referencia en estación operativa. */
export function importedQuality(index, snapshot) {
  const flags = snapshot?.schema === 1 ? snapshot.sections : null;
  const rows = [];
  const point = p => Array.isArray(p) && p.length === 2 && p.every(v => number(v) != null);
  const known = index.every(s => flags && Object.hasOwn(flags, s.id));
  function add(label, eligible, pass, note='', available=true) {
    const missing = available ? eligible.filter(s => !pass(s)) : null;
    rows.push({label,total:eligible.length,count:missing===null?null:eligible.length-missing.length,missing,note});
  }
  const rivers = index.filter(s=>s.t==='river');
  add('Trazado disponible',index,s=>!!s.tr,'Cauce cartográfico importado o reconstruido; no acredita un descenso.');
  add('Embarque georreferenciado',index,s=>point(s.p),'Coordenada importada, no acceso verificado por Packrafting.cat.');
  add('Desembarque georreferenciado',index,s=>point(s.e),'Coordenada importada, no acceso verificado por Packrafting.cat.');
  add('Dificultad',rivers,s=>!!s.g,'Clasificación de RiverMap; no validación propia.');
  add('Distancia documentada',index,s=>number(s.k)>0);
  const detail = (label, eligible, field, note='') => add(label,eligible,s=>!!flags?.[s.id]?.[field],note,known);
  detail('Trazado GPS (no OSM)',index,'gps','Solo registro GPS identificado; no se cuenta el cauce cartográfico.');
  detail('GPX identificado',index,'gpx','Archivo/enlace identificado, no garantiza descarga.');
  detail('KML identificado',index,'kml');
  detail('Descripción',index,'description');
  detail('Fotografía de ficha',index,'image');
  detail('Galería o álbum',index,'gallery');
  detail('Duración orientativa',index,'duration','Duración documentada; las estimaciones automáticas se cuentan aparte.');
  detail('Duración estimada automáticamente',index,'estimated','Estimación por distancia/dificultad, no tiempo real.');
  detail('Rangos de navegación documentados',rivers,'ranges','Umbrales importados; pueden corresponder a otro medidor. No implican alertas.');
  detail('Enlace al medidor de RiverMap',rivers,'graph','Enlace al gráfico externo; no significa lectura por nuestra API.');
  detail('Medidor oficial de referencia con API',rivers,'reference','Consulta bajo demanda; el rango de RiverMap puede corresponder a otro medidor.');
  detail('Referencia oficial en el propio tramo',rivers,'directReference','Ubicación en el tramo; no confirma que sea la estación de los umbrales.');
  return {rows,detailsAvailable:known};
}
/** Une los numeradores y denominadores de indicadores equivalentes, no las estaciones ni las auditorías. */
export function compareQuality(ownRows, importedRows) {
  const labels = ['Trazado disponible','Trazado GPS (no OSM)','GPX identificado','KML identificado','Descripción','Fotografía de ficha','Galería o álbum','Duración orientativa','Dificultad','Embarque georreferenciado','Desembarque georreferenciado','Rangos de navegación documentados'];
  return labels.flatMap(label=>{
    const own=ownRows.find(r=>r.label===label), imported=importedRows.find(r=>r.label===label);
    if (!own || !imported) return [];
    return [{label,own,imported,combined:{total:own.total+imported.total,count:own.count==null||imported.count==null?null:own.count+imported.count}}];
  });
}
