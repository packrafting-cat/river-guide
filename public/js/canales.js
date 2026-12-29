// /canales-slalom/: filtros de acceso y agua. La lista viene escrita en la página (scripts/canales-slalom.mjs).
const chips = [...document.querySelectorAll('.sl-filter .chip')];
function apply() {
  const on = chips.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.f);
  let n = 0;
  for (const g of document.querySelectorAll('.sl-group')) {
    let k = 0;
    for (const li of g.querySelectorAll('li')) {
      li.hidden = !((!on.includes('libre') || li.dataset.acceso === 'libre') && (!on.includes('anual') || li.dataset.agua.split(' ').includes('anual')));
      if (!li.hidden) k++;
    }
    g.hidden = !k;
    n += k;
  }
  document.querySelector('.idx-empty').hidden = n > 0;
}
for (const b of chips) b.addEventListener('click', () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); apply(); });
