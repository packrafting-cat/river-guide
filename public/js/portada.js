// «Ocultar» en la cabecera azul de la guía y de cada apartado: deja solo el título, el buscador y las pestañas, para ganar sitio.
// Vale para esta visita (sessionStorage), en todos los apartados. En las páginas siguientes la pliega antes de pintar el
// script de la cabecera (scripts/cabecera-html.mjs). Estilos en css/guia.css.
const KEY = 'rg-portada', root = document.documentElement;
const hero = document.querySelector('.hero-guide');
if (hero) {
  const b = document.createElement('button'), text = document.createElement('span'), mark = document.createElement('span');
  b.type = 'button'; b.className = 'hero-fold'; mark.setAttribute('aria-hidden', 'true');
  b.append(mark, text);
  const paint = () => {
    const off = root.classList.contains('hero-min');
    mark.textContent = off ? '▾' : '▴'; text.textContent = off ? 'Mostrar' : 'Ocultar';
    b.title = off ? 'Mostrar la cabecera' : 'Ocultar la cabecera en esta visita'; b.setAttribute('aria-expanded', String(!off));
  };
  b.onclick = () => {
    const off = root.classList.toggle('hero-min');
    try { if (off) sessionStorage.setItem(KEY, '0'); else sessionStorage.removeItem(KEY); } catch { /* sin almacenamiento: vale en esta página */ }
    paint();
  };
  paint(); hero.prepend(b);
}
