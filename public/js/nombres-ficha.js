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

const SMALL = new Set(['de', 'del', 'la', 'las', 'los', 'i', 'y', 'van', 'von']);
/** Letras de diferencia entre dos palabras; dos letras cambiadas de sitio cuentan como una. */
function typos(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const likeWord = (a, b, first) => {
  const min = Math.min(a.length, b.length);
  if (a === b) return true;
  if (min === 1 || (first && min >= 3)) return a.startsWith(b) || b.startsWith(a); // «Josep V.», «Dani» y «Daniel»
  return min >= 4 && typos(a, b) <= (min >= 8 ? 2 : 1);
};
/**
 * ¿Se parecen lo bastante como para preguntar si son la misma persona? 0 es que no; cuanto más alto, más se parecen.
 * Admite erratas, iniciales, solo el nombre y el apellido delante. Solo sirve para preguntar: nunca para unir sin que alguien lo confirme.
 */
export function alike(a, b) {
  if (sameName(a, b)) return 100;
  const x = nameWords(a).filter((w) => !SMALL.has(w)), y = nameWords(b).filter((w) => !SMALL.has(w)), used = new Set();
  if (!x.some((w) => w.length > 1) || !y.length) return 0;
  let n = 0, surname = false;
  x.forEach((w, i) => {
    const j = y.findIndex((v, k) => !used.has(k) && likeWord(w, v, i === 0 && k === 0));
    if (j < 0) return;
    used.add(j); n++;
    if (i > 0 && j > 0 && w.length > 3 && y[j].length > 3) surname = true;
  });
  return n && (n >= 2 || surname || n === x.length || n === y.length) ? n * 10 - Math.abs(x.length - y.length) : 0;
}
