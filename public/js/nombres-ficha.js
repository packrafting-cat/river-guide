// ¿De quién es este nombre? Regla para llegar de una persona a su ficha de compañero. Sin DOM: la usan el servidor y los paneles.
export const nameWords = (v) => String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export const sameName = (a, b) => nameWords(a).join(' ') === nameWords(b).join(' ');

/**
 * Fichas que pueden ser de alguien, por su nombre completo: mismo nombre de pila y todas las palabras de la ficha dentro del
 * nombre, con un apellido por lo menos. «Juan Mut Merchan» → «Juan Mut»; «Leo» o «Leo V.» no bastan.
 * list: [{ name, variants? }]
 */
export function fichasFor(name, list) {
  const full = nameWords(name);
  return list.filter((c) => [c.name, ...(Array.isArray(c.variants) ? c.variants : [])].some((n) => {
    const w = nameWords(n);
    return w[0] === full[0] && w.slice(1).some((x) => x.length > 1) && w.every((x) => full.includes(x));
  }));
}

/** ¿Difieren en una letra como mucho, o en dos cambiadas de sitio? Solo en palabras largas: «Vilela» y «Vilella». */
function typo(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
const SMALL = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'da', 'do', 'dos', 'van', 'von', 'san', 'i', 'y']);
/**
 * ¿Podrían ser la misma persona? Más flojo que fichasFor: solo para preguntar, nunca para decidir. Vale el nombre de pila sin
 * apellido, con la inicial o mal escrito, y también el mismo apellido con otro nombre («Pep Vilella»).
 */
export function alike(a, b) {
  const [x, y] = [a, b].map((v) => nameWords(v).filter((w) => !SMALL.has(w)));
  if (!x.length || !y.length) return false;
  const last = (l) => l.slice(1), same = (p, q) => typo(p, q) || ((p.length === 1 || q.length === 1) && p[0] === q[0]);
  if (typo(x[0], y[0]) && (!last(x).length || !last(y).length || last(x).some((p) => last(y).some((q) => same(p, q))))) return true;
  const long = (l) => l.filter((w) => w.length > 2);
  return long(last(x)).some((p) => long(y).some((q) => typo(p, q))) || long(last(y)).some((p) => long(x).some((q) => typo(p, q)));
}
