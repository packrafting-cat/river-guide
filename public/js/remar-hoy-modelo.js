// Motor puro de recomendaciones. El caudal es orientativo, no una evaluación de seguridad.
export const MAX_AGE = 6 * 3600000;
export const validPoint = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
export function distance(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin((b[0]-a[0])*rad/2)**2 + Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin((b[1]-a[1])*rad/2)**2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function condition(x, now) {
  if (!x || !Number.isFinite(x.v) || !Number.isFinite(x.t) || !['q','h'].includes(x.on)) return 'none';
  if (x.l === 'stale' || x.stale || now-x.t > MAX_AGE || x.t > now+300000) return 'stale';
  if (x.reference || x.l === 'reference') return 'reference';
  if (x.d) return 'conflict';
  return ['good','low','high','vlow','vhigh','norange'].includes(x.l) ? x.l : 'none';
}
// El conjunto mezcla ambos catálogos sin distinguir procedencia en la puntuación.
export function recommend(sections, levels, { point, radius=100, grade=3, mode='explore', history=null, saved=new Set(), favorites=new Set(), now=Date.now() }={}) {
  if (!validPoint(point) || !Number.isFinite(radius) || radius<=0 || !Number.isInteger(grade) || grade<1 || grade>5) return [];
  const out=[], seen=new Set();
  for (const s of sections) {
    if (!s?.id || seen.has(s.id) || s.t !== 'river' || s.at || !validPoint(s.p) || s.ban) continue;
    seen.add(s.id);
    const km=distance(point,s.p);
    if(km>radius || (Number.isFinite(s.g1) && s.g1>grade)) continue;
    const known=Number.isFinite(s.g1) && s.g1>=1 && s.g1<=6;
    const flow=levels?.[s.id], state=condition(flow,now);
    // Alto, sin rango, conflicto, lectura antigua y dificultad desconocida no son recomendaciones.
    const candidate=known && s.ok!==0 && state==='good';
    const visited=history===null ? null : history.has(s.id);
    const wished=saved.has(s.id), favorite=favorites.has(s.id);
    const priority=(state==='good'?30:state==='low'?10:0) + (wished?10:favorite?5:0) +
      (visited===false && mode==='explore'?15:visited===true && mode==='familiar'?15:0) - 30*km/radius;
    out.push({s,km,flow,state,candidate,visited,wished,favorite,priority});
  }
  return out.sort((a,b)=>Number(b.candidate)-Number(a.candidate) || b.priority-a.priority || a.km-b.km || a.s.id.localeCompare(b.s.id));
}
