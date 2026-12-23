// Recorta un texto largo a unas líneas y pone «Ver más» solo si no cabe. Sin JavaScript se ve entero.
export function recorta(el, lines = 3) {
  if (!el || el.dataset.rc) return;
  el.dataset.rc = lines;
  el.style.setProperty('--rc', lines);
  el.classList.add('rc');
  if (el.scrollHeight <= el.clientHeight + 2) { el.classList.remove('rc'); return; }
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'cd-link rc-more', textContent: 'Ver más' });
  b.setAttribute('aria-expanded', 'false');
  b.addEventListener('click', () => {
    const open = !el.classList.toggle('rc');
    b.textContent = open ? 'Ver menos' : 'Ver más';
    b.setAttribute('aria-expanded', String(open));
  });
  el.after(b);
}
