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
