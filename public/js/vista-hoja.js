// /admin/hoja/vista/?fila=246: cómo quedaría la ficha de una fila de la hoja que aún no la tiene, con los datos de la última sincronización.
import { paint, sameRiver } from './vista-ficha.js?v=1';

const row = Number(new URLSearchParams(location.search).get('fila')), back = `/admin/hoja/?fila=${row}`;
const get = (u) => fetch(u, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

async function show() {
  const fail = (t) => { document.querySelector('#vista').innerHTML = `<p>${t}</p><p><a href="${back}">Volver a los errores de la hoja</a></p>`; };
  const r = await fetch(`/api/hoja/ficha/${row}`, { cache: 'no-store' }).catch(() => null);
  if (r?.status === 401) return fail('Entra primero en administración: esta vista es solo para el equipo.');
  if (r?.status === 404) return fail('No hay vista previa de esta fila. Puede que ya tenga ficha o que la hoja no se haya sincronizado todavía.');
  if (!r?.ok) return fail('No se ha podido leer la fila.');
  const { s, d } = await r.json(), [index, sources] = await Promise.all([get('/data/index.json'), get('/data/fuentes.json')]);
  const ok = await paint(s, null, {
    index, sources, same: sameRiver(s, index), days: d ? [d] : [], note: `fila ${row} de la hoja, sin publicar. Solo la ve el equipo.`, back, backText: '← Volver a los errores',
  });
  if (!ok) fail('No se ha podido cargar la página de la guía.');
}
show();
