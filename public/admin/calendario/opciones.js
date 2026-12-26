// Varias láminas para un mismo mes, para que cada socio escoja la suya. Son del calendario (Packrafters o Paisajes), no de una versión.
// La tira la usan «Montar láminas» y «Fotos por descensos».
import { api } from '/admin/session.js?v=1';
import { MAX_OPCIONES, MESES, numeroOpcion, tipoDe } from '/js/calendario-fotos-modelo.js';

async function pedir(path = '', method = 'GET', body) {
  const r = await api(`/api/calfotos/opciones${path}`, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `error ${r.status}`);
  return j;
}
/**
 * clave(): la versión abierta · mes() · opcion(): la clave de la opción abierta, o '' si es la lámina de la versión
 * abrir(opción, nueva) · antes(): guarda lo pendiente · falta(): lo que le falta a la lámina que se ve
 */
export function montarOpciones(el, { clave, mes, opcion, abrir, antes = async () => {}, falta = () => [] }) {
  let l = [], aviso = '', seguro = 0;
  el.classList.add('vers', 'opcs');
  const deMes = () => l.filter((o) => o.mes === mes() && tipoDe(o.clave) === tipoDe(clave())).sort((a, b) => a.clave.localeCompare(b.clave));
  const leer = async () => { l = (await pedir()).opciones; };
  function pintar() {
    const h = deMes(), si = opcion(), o = h.find((x) => x.clave === si), de = mes() ? MESES[mes() - 1].toLowerCase() : 'la portada';
    el.innerHTML = `<div class="vers-l" role="group" aria-label="Láminas de ${de}"><button type="button" data-o="" aria-pressed="${!si}">${mes() ? MESES[mes() - 1] : 'Portada'}<small>la de esta versión</small></button>${h.map((x) => `<button type="button" data-o="${x.clave}" aria-pressed="${x === o}">Opción ${numeroOpcion(x.clave)}<small>${x.acabada ? '✓ la ven los socios' : 'en preparación'}</small></button>`).join('')}${h.length < MAX_OPCIONES - 1 ? `<button type="button" class="mas-v" data-a="nueva">+ Otra lámina de ${de}</button>` : ''}</div>
      ${o ? `<div class="vers-a"><button type="button" data-a="ofrecer">${o.acabada ? 'Pasar los cambios a los socios' : 'Ofrecerla a los socios'}</button>${o.acabada ? '<button type="button" data-a="quitar">Quitársela a los socios</button>' : ''}<button type="button" data-a="borrar">${seguro ? 'Toca otra vez para borrarla' : 'Borrarla'}</button></div>` : ''}${aviso ? `<p class="nota${aviso.startsWith('✓') ? '' : ' mal'}" role="status">${aviso.replace(/</g, '&lt;')}</p>` : ''}`;
  }
  el.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.a, o = l.find((x) => x.clave === opcion() && x.mes === mes()); aviso = '';
    if (a !== 'borrar') seguro = 0;
    if (b.dataset.o !== undefined) { if (b.dataset.o !== opcion()) await abrir(b.dataset.o); pintar(); return; }
    if (a === 'nueva') {
      let n = 2; while (deMes().some((x) => numeroOpcion(x.clave) === n)) n++;
      const c = `${tipoDe(clave())}_${n}`; l.push({ clave: c, mes: mes(), acabada: null }); // se guarda al ponerle una foto
      await abrir(c, true); pintar(); return;
    }
    if (a === 'borrar' && !seguro) { seguro = 1; pintar(); return; }
    b.disabled = true;
    try {
      await antes();
      if (a === 'borrar') { await pedir(`/${o.clave}/${o.mes}`, 'DELETE'); l = l.filter((x) => x !== o); seguro = 0; await abrir(''); } else {
        const f = a === 'ofrecer' ? falta() : [];
        if (f.length) throw new Error(`Todavía no se puede. Le falta: ${f.join(', ')}.`);
        o.acabada = (await pedir(`/${o.clave}/${o.mes}`, 'PUT', { ofrecer: a === 'ofrecer' })).at;
        aviso = o.acabada ? '✓ Los socios ya pueden escogerla.' : '✓ Los socios ya no la ven.';
      }
    } catch (x) { aviso = x.message; seguro = 0; }
    pintar();
  };
  return { leer, pintar, existe: (c, m) => l.some((o) => o.clave === c && o.mes === m) };
}
