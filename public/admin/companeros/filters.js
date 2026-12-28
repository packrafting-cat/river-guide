// Filtros de la vista privada; operan sobre datos y decisiones pendientes, sin modificar la hoja.
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const hasAvatar = c => !!String(c.avatar || '').trim();
export const incomplete = c => !String(c.name || '').trim() || !(Number(c.descents)>0) || !c.first || !c.last;
export function filterCompanions(list, {query='', publication='unpublished', avatar='all', data='all', socio='all', notes=false, decisions={}} = {}) {
  const terms=norm(query).split(/\s+/).filter(Boolean);
  // Al buscar por nombre salen también los publicados: si no, «Max» (publicado) no sale y parece que sea «Maxim».
  if (terms.length && publication==='unpublished') publication='all';
  const exact=c=>[c.name,...(c.variants||[])].some(v=>norm(v)===norm(query));
  const found=list.filter(c => {
    if (!terms.every(t=>norm([c.id,c.name,...(c.variants||[])].join(' ')).includes(t))) return false;
    if (publication==='unpublished' && c.publish || publication==='published' && !c.publish) return false;
    if (avatar==='missing' && hasAvatar(c) || avatar==='present' && !hasAvatar(c)) return false;
    if (data==='incomplete' && !incomplete(c) || data==='no-variants' && (c.variants||[]).some(v=>String(v).trim())) return false;
    if (socio==='yes' && !c.socio || socio==='no' && c.socio) return false;
    return !notes || (!!c.notes && !decisions[c.id]?.reviewed);
  });
  return terms.length ? found.sort((a,b)=>exact(b)-exact(a)) : found; // primero, quien se llama justo así
}

/** Buscador de «+ añadir»: sin acentos ni mayúsculas, también por las variantes. Primero lo que empieza igual que lo escrito. */
export function searchPeople(list, query, skip = []) {
  const key = v => norm(v).replace(/[^a-z0-9]+/g,' ').trim(), q = key(query), out = [];
  for (const c of list) {
    if (skip.includes(c.name)) continue;
    const name = key(c.name), vars = (c.variants||[]).map(key);
    const via = (c.variants||[]).find(v => key(v).startsWith(q) || key(v).includes(' '+q));
    const rank = !q ? 5 : name===q ? 0 : vars.includes(q) ? 1 : name.startsWith(q) ? 2 : name.includes(' '+q) ? 3 : via ? 4 : name.includes(q) ? 6 : -1;
    if (rank >= 0) out.push({ name: c.name, rank, via: q && ![0,2,3,6].includes(rank) && !name.includes(q) ? via : '' });
  }
  return out.sort((a,b) => a.rank-b.rank || a.name.localeCompare(b.name,'es'));
}
