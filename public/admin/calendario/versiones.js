// La tira de versiones de un calendario: escoger cuál se prepara, hacer otra, ponerle nombre o borrarla. La usan «Montar láminas» y «Fotos por descensos».
import { api } from '/admin/session.js?v=1';
import { MAX_VERSIONES, NOMBRE_VERSION, TIPOS, corto, tipoDe } from '/js/calendario-fotos-modelo.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
async function pedir(path = '', method = 'GET', body) {
  const r = await api(`/api/calfotos/versiones${path}`, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `error ${r.status}`);
  return j;
}
/**
 * el: dónde va · clave(): la que se está preparando · abrir(clave, nueva): cambia a otra; nueva, si se acaba de crear
 * antes(): guarda lo pendiente antes de copiarla · cambia(): ha cambiado un nombre
 * → { leer(), pintar(), existe(clave), acabado(clave, fecha) }
 */
export function montarVersiones(el, { clave, abrir, antes = async () => {}, cambia = () => {} }) {
  let l = [], abierto = '', aviso = '', seguro = 0;
  el.classList.add('vers');
  const hermanas = () => l.filter((v) => tipoDe(v.clave) === tipoDe(clave())), esta = () => l.find((v) => v.clave === clave());
  const leer = async () => { l = (await pedir()).versiones; };
  const cerrar = () => { abierto = ''; aviso = ''; seguro = 0; };
  function pintar() {
    const h = hermanas(), v = esta(); if (!v) { el.innerHTML = ''; return; }
    const formulario = abierto === 'nueva' ? `<form data-f="nueva"><label>Nombre, el que verán los socios<input name="nombre" maxlength="${NOMBRE_VERSION}" required placeholder="Por ejemplo, Solo rápidos"></label><label>Empezar con<select name="desde"><option value="1">Las láminas de «${esc(corto(v))}»</option><option value="">Láminas vacías</option></select></label><button class="go">Crear</button><button type="button" data-a="no">Cancelar</button></form>`
      : abierto === 'nombre' ? `<form data-f="nombre"><label>Nombre, el que verán los socios<input name="nombre" maxlength="${NOMBRE_VERSION}" value="${esc(v.nombre)}" placeholder="${esc(corto({ ...v, nombre: '' }))}"${v.clave in TIPOS ? '' : ' required'}></label><button class="go">Guardar</button><button type="button" data-a="no">Cancelar</button></form>` : '';
    el.innerHTML = `<div class="vers-l" role="group" aria-label="Versiones de ${TIPOS[tipoDe(v.clave)]}">${h.map((x) => `<button type="button" data-c="${x.clave}" aria-pressed="${x === v}">${esc(corto(x))}<small>${x.acabado ? '✓ la ven los socios' : 'en preparación'}</small></button>`).join('')}${h.length < MAX_VERSIONES ? '<button type="button" class="mas-v" data-a="nueva">+ Nueva versión</button>' : ''}</div>
      ${formulario || `<div class="vers-a"><button type="button" data-a="nombre">Cambiar el nombre</button>${v.clave in TIPOS || v.acabado ? '' : `<button type="button" data-a="borrar">${seguro ? 'Toca otra vez: se borran sus láminas' : 'Borrar esta versión'}</button>`}</div>`}<p class="nota mal" role="alert">${esc(aviso)}</p>`;
    el.querySelector('form input')?.focus();
  }
  el.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) { if (b.dataset.c !== clave()) { cerrar(); await abrir(b.dataset.c); pintar(); } return; }
    const a = b.dataset.a; if (!a) return;
    if (a !== 'borrar') { cerrar(); if (a !== 'no') abierto = a; pintar(); return; }
    if (!seguro) { seguro = 1; pintar(); return; }
    b.disabled = true; const c = clave();
    try { await antes(); await pedir(`/${c}`, 'DELETE'); cerrar(); l = l.filter((x) => x.clave !== c); await abrir(tipoDe(c)); } catch (x) { cerrar(); aviso = x.message; }
    pintar();
  };
  el.onsubmit = async (e) => {
    e.preventDefault(); const f = e.target, x = f.elements, nombre = x.nombre.value.trim(), c = clave(), b = f.querySelector('.go'); b.disabled = true;
    try {
      if (f.dataset.f === 'nueva') { await antes(); const r = await pedir('', 'POST', { tipo: tipoDe(c), nombre, ...(x.desde.value ? { desde: c } : {}) }); await leer(); cerrar(); await abrir(r.clave, true); } else { await pedir('', 'PUT', { clave: c, nombre }); esta().nombre = nombre; cerrar(); cambia(); }
      pintar();
    } catch (y) { b.disabled = false; el.querySelector('.mal').textContent = y.message; } // sin rehacer el formulario: no se pierde lo escrito
  };
  return { leer, pintar, existe: (c) => l.some((v) => v.clave === c), de: (c) => l.find((v) => v.clave === c), lista: () => l, acabado(c, at) { const v = l.find((x) => x.clave === c); if (v) v.acabado = at; pintar(); } };
}
