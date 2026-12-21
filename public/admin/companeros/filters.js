// Filtros de la vista privada; operan sobre datos y decisiones pendientes, sin modificar la hoja.
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const hasAvatar = c => !!String(c.avatar || '').trim();
export const incomplete = c => !String(c.name || '').trim() || !(Number(c.descents)>0) || !c.first || !c.last;
export function filterCompanions(list, {query='', publication='unpublished', avatar='all', data='all', socio='all', notes=false, decisions={}} = {}) {
  const terms=norm(query).split(/\s+/).filter(Boolean);
  return list.filter(c => {
    if (!terms.every(t=>norm([c.id,c.name,...(c.variants||[])].join(' ')).includes(t))) return false;
    if (publication==='unpublished' && c.publish || publication==='published' && !c.publish) return false;
    if (avatar==='missing' && hasAvatar(c) || avatar==='present' && !hasAvatar(c)) return false;
    if (data==='incomplete' && !incomplete(c) || data==='no-variants' && (c.variants||[]).some(v=>String(v).trim())) return false;
    if (socio==='yes' && !c.socio || socio==='no' && c.socio) return false;
    return !notes || (!!c.notes && !decisions[c.id]?.reviewed);
  });
}
