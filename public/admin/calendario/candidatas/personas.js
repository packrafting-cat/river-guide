// Campo de nombre con buscador: se despliega al tocarlo, filtra al escribir y admite también un nombre que no esté en la lista.
// Vale para cualquier <input data-personas>, también los que se pintan después.
import { nameWords } from '../../../js/nombres-ficha.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const CAMPO = 'data-personas role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="personas" autocomplete="off"';

/** Cada palabra escrita tiene que empezar alguna del nombre (o de sus otros nombres), sin acentos. usados: van primero los ya puestos en otras fotos. */
export function buscar(lista, q, usados = []) {
  const want = nameWords(q), todos = [...lista], clave = (n) => nameWords(n).join(' '), ya = new Set(usados.map(clave)), hay = new Set(lista.map((p) => clave(p.name)));
  for (const n of usados) if (n && !hay.has(clave(n))) { hay.add(clave(n)); todos.push({ name: n }); }
  return todos.filter((p) => { const w = nameWords([p.name, ...(p.also || [])].join(' ')); return want.every((x) => w.some((y) => y.startsWith(x))); })
    .sort((a, b) => ya.has(clave(b.name)) - ya.has(clave(a.name)) || a.name.localeCompare(b.name, 'es'));
}

/** leer(): promesa con [{ name, also?, socio? }] · usados(): nombres ya puestos. Al elegir lanza «change» en el campo, como si se hubiera escrito. */
export function montarPersonas({ leer, usados }) {
  const caja = document.createElement('ul'); caja.id = 'personas'; caja.setAttribute('role', 'listbox'); caja.setAttribute('aria-label', 'Socios y compañeros'); caja.hidden = true; document.body.append(caja);
  let campo = null, lista = null, fallo = false, sel = -1, todo = true;
  const ops = () => [...caja.querySelectorAll('[role=option]')];
  const cerrar = () => { if (!campo) return; campo.setAttribute('aria-expanded', 'false'); campo.removeAttribute('aria-activedescendant'); campo = null; caja.hidden = true; };
  function pintar() {
    const l = lista ? buscar(lista, todo ? '' : campo.value, usados()) : [];
    caja.innerHTML = l.map((p, i) => `<li role="option" id="persona-${i}" aria-selected="false" data-n="${esc(p.name)}"><span>${esc(p.name)}${p.also ? ` <small>${esc(p.also.join(' · '))}</small>` : ''}</span>${p.socio ? '<small>Socio</small>' : ''}</li>`).join('')
      || `<li class="nada">${fallo ? 'No se ha podido leer la lista. Puedes escribir el nombre.' : lista ? 'No está en la lista: se guarda tal como lo escribas.' : 'Cargando…'}</li>`;
    sel = -1; campo.removeAttribute('aria-activedescendant'); campo.setAttribute('aria-expanded', 'true'); caja.hidden = false; caja.scrollTop = 0;
    // Debajo del campo o, si no cabe (teclado del móvil), encima.
    const r = campo.getBoundingClientRect(), v = window.visualViewport, alto = v ? v.offsetTop + v.height : innerHeight, abajo = alto - r.bottom - 8, arriba = r.top - 8, sube = abajo < 160 && arriba > abajo;
    caja.style.maxHeight = `${Math.max(96, Math.min(264, sube ? arriba : abajo))}px`; caja.style.left = `${r.left + scrollX}px`; caja.style.width = `${r.width}px`;
    caja.style.top = `${(sube ? r.top - caja.offsetHeight - 4 : r.bottom + 4) + scrollY}px`;
  }
  async function abrir(t) {
    campo = t; todo = true; pintar();
    if (lista) return;
    try { lista = await leer(); fallo = false; } catch { fallo = true; }
    if (campo) pintar();
  }
  const elegir = (li) => { const t = campo; t.value = li.dataset.n; cerrar(); t.dispatchEvent(new Event('change', { bubbles: true })); };
  const marcar = (n) => { const l = ops(); if (!l.length) return; sel = (n + l.length) % l.length; l.forEach((x, i) => x.setAttribute('aria-selected', String(i === sel))); l[sel].scrollIntoView({ block: 'nearest' }); campo.setAttribute('aria-activedescendant', l[sel].id); };
  const es = (t) => t instanceof HTMLInputElement && t.dataset.personas !== undefined;
  document.addEventListener('focusin', (e) => { if (es(e.target)) abrir(e.target); });
  document.addEventListener('focusout', (e) => { if (e.target === campo) cerrar(); });
  document.addEventListener('click', (e) => { if (es(e.target) && !campo) abrir(e.target); });
  document.addEventListener('input', (e) => { if (es(e.target)) { campo = e.target; todo = false; pintar(); } });
  document.addEventListener('keydown', (e) => {
    if (!es(e.target)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!campo) abrir(e.target); else marcar(e.key === 'ArrowDown' ? sel + 1 : sel < 0 ? -1 : sel - 1); }
    else if (e.key === 'Enter' && campo && sel >= 0) { e.preventDefault(); elegir(ops()[sel]); }
    else if (e.key === 'Escape' && campo) { e.preventDefault(); cerrar(); }
  });
  caja.addEventListener('mousedown', (e) => e.preventDefault()); // que el campo no pierda el foco antes de elegir
  caja.addEventListener('click', (e) => { const li = e.target.closest('[role=option]'); if (li && campo) elegir(li); });
  addEventListener('resize', () => { if (campo) pintar(); });
}
