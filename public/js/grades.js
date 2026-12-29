// Dificultad según cada fuente: la etiqueta de siempre y, debajo o al lado, de quién es, con un desplegable para ver la de
// las demás. Por defecto, la nuestra. Lo usan la ficha del mapa (map.js) y la página del tramo (scripts/section-pages.mjs).
// Los datos (s.grades) los prepara scripts/grades.mjs, con la principal la primera.
import { gradeClass } from './config.js';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** extra: el compromiso de Eaux-Vives (engagement.js), que va pegado al grado. */
export function gradeHtml(s, extra = '') {
  const list = !s.flatwater && s.grades?.length > 1 ? s.grades : null;
  if (!list) return `<span class="grade ${gradeClass(s)}">${esc(s.flatwater ? 'AT · aguas tranquilas' : s.grade)}</span>${extra}`;
  const cls = (x) => gradeClass({ gmax: x.max });
  // El <select> va transparente encima: en el móvil se abre el selector del propio teléfono.
  return `<span class="grade-by"><span class="grade ${cls(list[0])}">${esc(list[0].g)}</span>${extra}<span class="grade-src">${esc(list[0].src)}</span>`
    + `<select aria-label="Dificultad según cada fuente" title="Dificultad según cada fuente" autocomplete="off">${list.map((x, i) => `<option value="${esc(x.g)}" data-src="${esc(x.src)}" data-cls="${cls(x)}"${i ? '' : ' selected'}>${esc(x.src)}: ${esc(x.g)}</option>`).join('')}</select></span>`;
}

if (typeof document !== 'undefined') document.addEventListener('change', (e) => {
  const box = e.target.closest?.('.grade-by');
  if (!box) return;
  const o = e.target.selectedOptions[0], tag = box.querySelector('.grade');
  tag.className = `grade ${o.dataset.cls}`;
  tag.textContent = o.value;
  box.querySelector('.grade-src').textContent = o.dataset.src;
});
