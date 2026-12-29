// Publicación de eventos: lista blanca; no exportar notas, personas, IDs de Calendar ni filas internas.
const yes = v => /^(s|sí|si|yes|1|x|true)$/i.test(String(v || '').trim());
const clean = v => String(v ?? '').trim().replace(/\s+/g,' ');
export function validDate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '')) return false;
  const d = new Date(v+'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0,10) === v;
}
const http = v => { try { const u = new URL(clean(v)); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; } };
export function eventStatus(v) {
  const s = clean(v);
  if (/cancelad/i.test(s)) return 'cancelled';
  if (/aplazad/i.test(s)) return 'postponed';
  if (/^confirmado(?:\s|$)/i.test(s)) return 'confirmed';
  if (/ventana|temporada habitual/i.test(s)) return 'window';
  if (/estimad/i.test(s)) return 'estimated';
  return 'pending';
}
export function eventType(name) {
  if (/film|cine/i.test(name)) return 'cine';
  if (/curso|camp\b|rescue|training|tecnific|formaci|essentials|clinic/i.test(name)) return 'curso';
  if (/expedici|expedition|\btour\b|\btrip\b|overnight/i.test(name)) return 'expedicion';
  if (/race|carrera|campeonato|championship|trophy|marathon|maratón/i.test(name)) return 'competicion';
  if (/fest/i.test(name)) return 'festival';
  if (/descens|piraguada/i.test(name)) return 'descenso';
  return 'encuentro';
}
export function discipline(name) {
  const p = /packraft/i.test(name), k = /kayak|whitewater|creeking/i.test(name);
  return p && !k ? 'packraft' : k && !p ? 'kayak' : /canoe|canoa/i.test(name) ? 'canoa' : 'varias';
}
// Referencias editoriales verificadas. México Tour es el padre de La Venta; no duplicar portada.
const editor = {
 EV011:{own:true,priority:1,expeditionId:'galicia-packraft-tour-2027'},
 EV174:{own:true,priority:2,expeditionId:'mexico-2027'},
 EV013:{own:true,parentId:'EV174',endApprox:true},
 EV036:{priority:3,info:'https://blog.packrafting.cat/calendario-packraft-y-kayak-2027'},
 EV068:{own:true,priority:4},
};
export function normalizeEvents(rows) {
  const out = new Map();
  for (const r of rows) {
    const id = clean(r.ID), name = clean(r.Evento), status = clean(r.Estado);
    const explicit = clean(r['Publicar River Guide']);
    if (!/^EV\d+$/i.test(id) || !name || !yes(explicit || r['Publicar Calendar'])) continue;
    if (/duplicad|fuera de alcance|investigar continuidad|^pendiente$|^aplazad/i.test(status)) continue;
    if (!explicit && /calendario interno|validar publicación|propuesta/i.test(status)) continue;
    const start = clean(r['Inicio ISO']), end = clean(r['Fin inclusivo ISO']) || start;
    if (!validDate(start) || !validDate(end) || end < start || out.has(id)) continue;
    const country = clean(r['País ISO']).toUpperCase();
    const org = clean(r.Organizador);
    const e = { id, name, country: /^[A-Z]{2}$/.test(country) ? country : null, start, end,
      when: clean(r['Fecha anunciada / orientativa']) || null, status: eventStatus(status),
      org: org || null, featured: yes(r.Destacado), url: http(r.Fuente),
      type: clean(r.Tipo) || eventType(name), discipline: clean(r.Disciplina).toLowerCase() || discipline(name),
      own: yes(r['Actividad propia']) || /packrafting\.cat/i.test(org),
      ...editor[id] };
    const priority = Number(r['Prioridad portada']);
    if (priority > 0) e.priority = priority;
    for (const [k,v] of [['image',r['Imagen URL']],['info',r['URL información']],['registration',r['URL inscripción']]]) {
      const u = http(v); if (u) e[k] = u;
    }
    const credit = clean(r['Crédito imagen']); if (credit && e.image) e.imageCredit = credit;
    const description = clean(r['Descripción pública']); if (description) e.description = description;
    const expeditionId = clean(r['ID expedición River Guide']); if (expeditionId) e.expeditionId = expeditionId;
    const parentId = clean(r['Evento padre']); if (parentId) e.parentId = parentId;
    const sections = clean(r['IDs tramos relacionados']).split(/[,;\s]+/).filter(s=>/^[a-z0-9-]+$/.test(s)); if(sections.length) e.sections=sections;
    out.set(id,e);
  }
  return [...out.values()].sort((a,b)=>a.start.localeCompare(b.start)||a.name.localeCompare(b.name,'es'));
}
