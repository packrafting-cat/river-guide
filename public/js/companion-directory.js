// Funciones puras compartidas por las fichas y su generador. Solo reciben datos públicos.
export const normalizeName = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const coll = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
export const validCompanionId = (id) => typeof id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
export const companionPath = (id, lang = 'es') => `${['en','ca','fr','it','pl'].includes(lang) ? '/' + lang : ''}/companeros/${encodeURIComponent(id)}/`;
export const companionRoute = (pathname) => {
  const match = pathname.match(/^\/(?:(en|ca|fr|it|pl)\/)?companeros(?:\/([^/]+))?\/?$/);
  return { lang: match?.[1] || 'es', id: match?.[2] || null, matches: !!match };
};
// La hoja no separa nombre y apellidos: última palabra y partículas contiguas;
// los apodos de una palabra y los encabezados por artículo se ordenan como tal.
export function surnameKey(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || /^(el|la|los|las)$/i.test(words[0]) || /^l['’]/i.test(words[0])) return words.join(' ');
  let i = words.length - 1;
  while (i > 1 && /^(de|del|la|las|los|van|von|da|di|dos|du|le)$/i.test(words[i - 1])) i--;
  return words.slice(i).join(' ');
}
export function directoryResults(people, query = '', order = 'descents') {
  const words = normalizeName(query).split(/\s+/).filter(Boolean);
  const byName = (a,b) => coll.compare(a.name,b.name);
  const byNumber = (a,b,k) => (Number(b[k]) || 0) - (Number(a[k]) || 0) || byName(a,b);
  return people.filter(p => words.every(w => normalizeName(p.name).includes(w))).sort((a,b) => {
    if (order === 'surname') return coll.compare(surnameKey(a.name),surnameKey(b.name)) || byName(a,b);
    if (order === 'name') return byName(a,b);
    if (order === 'recent') return String(b.last || '').localeCompare(String(a.last || '')) || byName(a,b);
    if (order === 'km') return byNumber(a,b,'km');
    return byNumber(a,b,'descents');
  });
}
export function monthGrid(month) {
  const [year,m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year,m-1,1));
  const offset = (first.getUTCDay()+6)%7;
  const count = new Date(Date.UTC(year,m,0)).getUTCDate();
  return [...Array(offset).fill(null), ...Array.from({length:count},(_,i)=>`${month}-${String(i+1).padStart(2,'0')}`)];
}
export function shiftMonth(month, delta) {
  const [year,m] = month.split('-').map(Number);
  return new Date(Date.UTC(year,m-1+delta,1)).toISOString().slice(0,7);
}
