// Elegir las fotos del calendario mirando los descensos de cada mes: su álbum, ya filtrado para imprenta, y las Google Fotos de quien elige.
// Reglas en explorar-modelo.js; el hueco y la resolución, los mismos que la lámina (lamina.js y paginas.js).
import { api, can, gate } from '/admin/session.js?v=1';
import { TIPOS, esClave, largo, numeroOpcion, tipoDe } from '/js/calendario-fotos-modelo.js';
import { montarVersiones } from '../versiones.js';
import { montarOpciones } from '../opciones.js';
import { FULL, googleDay, photosOn } from '/admin/companeros/fotos/albumes.js?v=4';
import { view } from '/admin/companeros/fotos/visor.js?v=3';
import { MESES } from '../modelo.js';
import { ANYOS, esAlbum, vacia, visibles } from '../paginas.js';
import { FILTROS, REPARTOS, agrupar, anyos, anyosDe, cabe, deGaleria, delMes, diaDe, filas, misma, pasa, poner, uso } from './explorar-modelo.js?v=3';

const ANYO = ANYOS.at(-1), $ = (s) => document.querySelector(s), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nombre = (m) => (m ? MESES[m - 1] : 'Portada'), plural = (n, a, b) => `${n} ${n === 1 ? a : b}`, di = (t) => { $('#estado').textContent = t; };
const fecha = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const guardado = (() => { try { return JSON.parse(localStorage.getItem('rg-cal-explorar')) || {}; } catch { return {}; } })();
let rows = [], cands = [], laminas = {}, dias = [], turno = 0;
// clave: la versión que se prepara. Las candidatas son del calendario (tipo), comunes a todas sus versiones.
let clave = esClave(guardado.clave) ? guardado.clave : 'packrafters', tipo = tipoDe(clave), opcion = '', mes = guardado.mes >= 0 && guardado.mes <= 12 ? guardado.mes : 1, anyo = '', filtro = 'sirven', recorte = false, mesa = { forma: 'una', fotos: [] };
const taken = new Map(), cache = new Map();
async function pedir(path, method = 'GET', body) {
  const r = await api(path, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `error ${r.status}`), { status: r.status });
  return j;
}

// --------------------------------------------------------------- álbumes
function album(u) {
  if (!cache.has(u)) cache.set(u, fetch(`/api/album?v=3&u=${encodeURIComponent(u)}`).then((r) => r.json()).then((j) => {
    if (j.error) throw new Error(j.error);
    return { u, titulo: j.title || '', corto: (j.photos || []).length >= FULL, fotos: (j.photos || []).filter((p) => !p.v).map((p) => ({ src: p.u, w: p.w, h: p.h, t: p.t, album: u })) };
  }).catch((e) => { cache.delete(u); return { u, error: e.message || 'sin conexión', fotos: [] }; }));
  return cache.get(u);
}
/** Las fotos de un día: solo las hechas ese día, o todas las del álbum si se piden. */
async function leer(x) {
  const l = await Promise.all(x.albums.map(album)), vistas = [];
  x.partes = l.map((a) => ({ ...a, ...photosOn(a.fotos, x.d, taken.get(a.u)) }));
  for (const f of x.partes.flatMap((a) => (x.todas ? a.fotos : a.list))) if (!vistas.some((y) => misma(y, f))) vistas.push(f);
  x.fotos = [...(x.traidas || []), ...vistas].map((f) => ({ ...f, uso: uso(f, mes) }));
}
const de = (f) => cands.find((c) => c.tipo === tipo && misma(c, f)), activa = (f) => { const c = de(f); return !!c && c.estado !== 'no'; };
const enMesa = (f) => mesa.fotos.some((x) => x && misma(x, f));
const nota = (f) => [esFoton(f) && '⚡', de(f)?.antes && `ya en ${de(f).antes}`, !f.uso.forma ? f.uso.motivo : f.uso.justa ? 'justa' : f.uso.corta && 'recorte'].filter(Boolean).join(' · ');
const foto = (f, k, l, mas = '') => `<div class="ft${enMesa(f) ? ' on' : ''}${f.uso.forma ? '' : ' no'}" data-k="${k}" style="--r:${Math.min(3, f.w / f.h || 1).toFixed(3)}"><button type="button" data-ver aria-label="Ver en grande la foto ${k + 1}"><img loading="lazy" src="${esc(f.src)}=h320" alt="" referrerpolicy="no-referrer"></button><button type="button" class="est" data-est aria-pressed="${activa(f)}" aria-label="Candidata para ${nombre(mes)}">${activa(f) ? '★' : '☆'}</button>${nota(f) ? `<i>${esc(nota(f))}</i>` : ''}${mas}</div>`;

// --------------------------------------------------------------- descensos
const titulo = (x) => { let antes = ''; return x.trips.map((t) => { const igual = t.r === antes; antes = t.r; return [igual ? '' : t.r, t.s].filter(Boolean).join(' · '); }).join(' + '); };
const lista = (x) => x.fotos.filter((f) => pasa(f.uso, filtro, recorte));
/** Lo que se ve: una de cada grupo de casi iguales (la elegida, si la hay; si no, la del medio) o todas si se ha abierto. */
function muro(x) {
  return agrupar(lista(x)).map((g) => {
    const k = g[0].src, si = x.abiertos?.has(k), una = g.find((f) => enMesa(f) || activa(f)) || g[Math.floor(g.length / 2)];
    const boton = g.length > 1 ? `<button type="button" class="mas" data-g="${esc(k)}" aria-expanded="${!!si}" aria-label="${si ? 'Recoger' : 'Ver'} las ${g.length} casi iguales">${si ? '−' : `+${g.length - 1}`}</button>` : '';
    return (si ? g : [una]).map((f, i) => foto(f, x.fotos.indexOf(f), null, i ? '' : boton)).join('');
  }).join('');
}
const conRecorte = (x) => x.fotos.filter((f) => f.uso.corta && pasa(f.uso, filtro, true)).length;
const cuenta = (x) => (!x.fotos ? (x.albums.length ? '…' : 'sin álbum') : !x.fotos.length ? (x.albums.length ? 'sin fotos de ese día' : 'sin álbum') : `${agrupar(lista(x)).length} de ${x.fotos.length}`);
function cuerpo(x) {
  const l = lista(x), otras = x.partes.flatMap((a) => a.others), otrasN = otras.reduce((n, o) => n + o.n, 0), i = dias.indexOf(x);
  return `<div class="op">${x.albums.map((u, n) => `<a class="b" href="${esc(u)}" target="_blank" rel="noopener">Álbum${x.albums.length > 1 ? ` ${n + 1}` : ''} en Google Fotos ↗</a>`).join('')}<a class="b" href="${esc(googleDay(x.d))}" target="_blank" rel="noopener">Tus Google Fotos de ese día ↗</a><button type="button" data-traer aria-pressed="${!!x.traer}">Traer de tus fotos</button>${otrasN ? `<button type="button" data-todas aria-pressed="${!!x.todas}">${x.todas ? 'Solo las de ese día' : `Ver también ${otrasN} de otros días`}</button>` : ''}</div>
    ${x.traer ? `<form class="traer" data-i="${i}" novalidate><input type="url" name="u" aria-label="Enlace de tus fotos" placeholder="https://photos.app.goo.gl/…"><button>Traerlas</button><p class="nota" role="status">En tus Google Fotos, marca las que te gusten, «Compartir», «Crear enlace», y pégalo aquí. No hace falta hacer un álbum.</p></form>` : ''}
    ${l.length ? `<div class="muro">${muro(x)}</div>` : `<p>${x.fotos.length ? (conRecorte(x) ? `Aquí solo hay ${plural(conRecorte(x), 'foto', 'fotos')} que se recortan bastante. <button type="button" data-recorte>Verlas</button>` : 'Ninguna pasa el filtro. Prueba con «Todas».') : x.albums.length ? 'Su álbum no tiene fotos de ese día.' : 'Este descenso no tiene álbum.'}</p>`}
    ${x.partes.some((a) => a.error) ? '<p class="mal">Hay un álbum que no se ha podido abrir.</p>' : ''}${x.partes.some((a) => a.near) ? '<p class="nota">Son fotos del día de antes o de después: puede que la fecha de la hoja baile.</p>' : ''}${x.partes.some((a) => a.corto) ? `<p class="nota">Google solo da las ${FULL} primeras fotos del álbum. Para ver el resto, ábrelo.</p>` : ''}`;
}
// La galería de favoritas del equipo: un álbum fijo, filtrado por el mes que se prepara y por año. Se maneja como un descenso más, con data-i="top".
const top = { top: true, u: '', titulo: '', todas: [], fotos: null, partes: [], albums: [], delAlbum: [], fotones: [], soloFotones: false, anyo: '', libre: false, cambiar: false, error: '' };
const deCaja = (el) => { const i = el.closest('.dia').dataset.i; return i === 'top' ? top : dias[i]; };
const mesTop = () => (top.libre ? 0 : mes);
const cuando = () => [mesTop() ? nombre(mesTop()) : 'Todo el año', top.anyo || 'todos los años'].join(' · ');
/** El álbum y los fotones, juntos y sin repetir. */
function juntarTop() { const f = top.fotones; top.todas = top.soloFotones ? f : [...f, ...top.delAlbum.filter((a) => !f.some((x) => misma(a, x)))]; if (top.anyo && !anyosDe(top.todas).includes(top.anyo) && !top.soloFotones) top.anyo = ''; }
const esFoton = (f) => top.fotones.some((x) => misma(x, f));
function filtrarTop() { juntarTop(); top.fotos = deGaleria(top.todas, top.anyo, mesTop()).map((f) => ({ ...f, uso: uso(f, mes) })); }
function cuerpoTop() {
  const form = `<form class="traer" novalidate><input type="url" name="u" aria-label="Enlace del álbum" placeholder="https://photos.app.goo.gl/…"><button>Guardar álbum</button><p class="nota" role="status">Un álbum compartido de Google Fotos con tus mejores fotos. Vale para todo el equipo.</p></form>`;
  const hay = top.fotones.length > 0;
  if (!top.u && !hay) return form;
  if (top.error && !hay) return `<p class="mal">No se ha podido abrir el álbum: ${esc(top.error)}.</p><div class="op"><button type="button" data-otra-vez>Probar otra vez</button><button type="button" data-cambiar>Cambiar álbum</button></div>${top.cambiar ? form : ''}`;
  if (!top.todas.length && !top.soloFotones) return '<p>Cargando fotos…</p>';
  const m = mesTop(), n = (a) => deGaleria(top.todas, a, m).length, l = lista(top), otros = top.anyo ? n('') : 0;
  const vacio = top.fotos.length ? (conRecorte(top) ? `Aquí solo hay ${plural(conRecorte(top), 'foto', 'fotos')} que se recortan bastante. <button type="button" data-recorte>Verlas</button>` : 'Ninguna pasa el filtro. Prueba con «Todas».') : `Ninguna de ${m ? nombre(m).toLowerCase() : 'este año'}${m && top.anyo ? ` de ${top.anyo}` : ''}. ${otros ? `<button type="button" data-anyos>Ver ${otros} de otros años</button>` : m ? '<button type="button" data-libre>Ver las de cualquier mes</button>' : ''}`;
  return `<div class="op"><label>Año <select data-anyo-top><option value="">Todos (${n('')})</option>${[...new Set([...anyosDe(top.todas), top.anyo].filter(Boolean))].sort().reverse().map((y) => `<option value="${y}"${y === top.anyo ? ' selected' : ''}>${y} (${n(y)})</option>`).join('')}</select></label>${mes ? `<button type="button" data-libre aria-pressed="${top.libre}">De cualquier mes</button>` : ''}${hay ? `<button type="button" data-fotones aria-pressed="${top.soloFotones}">⚡ Solo fotones</button>` : ''}${top.u ? `<a class="b" href="${esc(top.u)}" target="_blank" rel="noopener">Álbum ↗</a>` : ''}<button type="button" data-cambiar aria-pressed="${top.cambiar}">${top.u ? 'Cambiar álbum' : 'Añadir un álbum'}</button></div>${top.error ? `<p class="mal">No se ha podido abrir el álbum: ${esc(top.error)}.</p>` : ''}${top.cambiar ? form : ''}
    ${l.length ? `<div class="muro">${muro(top)}</div>` : `<p>${vacio}</p>`}${top.corto ? `<p class="nota">Google solo da las ${FULL} primeras fotos del álbum.</p>` : ''}`;
}
function pintarTop(si) {
  filtrarTop(); const abierto = si ?? !$('#top .dia-b')?.hidden;
  $('#top').innerHTML = `<section class="dia" data-i="top"><button type="button" class="dia-h" aria-expanded="${abierto}"><span><b>${esc(top.titulo || 'Vuestras mejores fotos')}</b><small>${top.u || top.fotones.length ? esc(cuando()) : 'Un álbum con las favoritas, para tenerlas aquí a mano'}</small></span><span>${top.todas.length ? `${agrupar(lista(top)).length} de ${top.fotos.length}` : ''}</span></button><div class="dia-b"${abierto ? '' : ' hidden'}>${cuerpoTop()}</div></section>`;
}
async function cargarTop(u) {
  Object.assign(top, { u, albums: u ? [u] : [], delAlbum: [], error: '', cambiar: false }); pintarTop(!!u || top.fotones.length > 0); if (!u) return;
  const a = await album(u); if (top.u !== u) return;
  Object.assign(top, { delAlbum: a.fotos, titulo: a.titulo || '', corto: a.corto, error: a.error || (a.fotos.length ? '' : 'no se ven fotos') });
  juntarTop();
  // De entrada, el año que acaba: es del que salen las fotos del calendario.
  top.anyo = anyosDe(top.todas).includes(String(ANYO - 1)) ? String(ANYO - 1) : ''; pintarTop(); resumen();
}
/** De qué descenso es, si ese día hubo alguno. */
const origen = (f) => { const d = diaDe(f), l = d ? [...new Set(rows.filter((r) => r.d === d).map((r) => r.r))] : []; return [f.donde, d && new Date(f.t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), !f.donde && l.join(' + ')].filter(Boolean).join(' · '); };
const caja = (x) => $(`.dia[data-i="${dias.indexOf(x)}"]`);
function repintar(x) {
  if (x === top) { pintarTop(); return; }
  const c = caja(x); if (!c) return;
  c.querySelector('.dia-h > span:last-child').textContent = cuenta(x);
  if (!c.querySelector('.dia-b').hidden && x.fotos) c.querySelector('.dia-b').innerHTML = cuerpo(x);
}
function resumen() {
  const con = dias.filter((x) => x.fotos), rTop = top.fotos ? conRecorte(top) : 0, n = con.reduce((s, x) => s + agrupar(lista(x)).length, 0), l = con.reduce((s, x) => s + lista(x).length, 0), r = con.reduce((s, x) => s + conRecorte(x), rTop), t = con.reduce((s, x) => s + x.fotos.length, 0), faltan = dias.some((x) => !x.fotos);
  $('#cuantas').textContent = !dias.length ? (mes ? `Ningún descenso en ${nombre(mes).toLowerCase()} de ${anyo}. Prueba con otro año.` : '') : `${plural(dias.length, 'día', 'días')} en el agua${!mes ? ` en ${anyo}. Abre uno para ver sus fotos.` : faltan ? '. Leyendo los álbumes…' : `. ${plural(n, 'foto', 'fotos')} para mirar, de ${t}${l > n ? `; ${l - n} casi iguales, detrás de otra` : ''}.`}`;
  $('#recorte').hidden = filtro === 'todas' || !r; $('#recorte').textContent = `Con recorte (${r})`; $('#recorte').setAttribute('aria-pressed', recorte);
}
async function pintarDias() {
  const yo = ++turno;
  // La portada no es de ningún mes: se elige entre los descensos de todo el año.
  dias = mes ? delMes(rows, anyo, mes) : Array.from({ length: 12 }, (_, i) => delMes(rows, anyo, i + 1)).flat();
  $('#dias').innerHTML = dias.map((x, i) => `<section class="dia" data-i="${i}"><button type="button" class="dia-h" aria-expanded="false"><span><b>${esc(titulo(x))}</b><small>${esc(fecha(x.d))}${x.quien.length ? ` · ${esc(x.quien.slice(0, 4).join(', '))}${x.quien.length > 4 ? ` y ${x.quien.length - 4} más` : ''}` : ''}</small></span><span>${cuenta(x)}</span></button><div class="dia-b" hidden></div></section>`).join('');
  pintarTop(); resumen(); pintarCands();
  if (!mes) return; // en la portada, cada día se lee al abrirlo
  const cola = [...dias]; let abierto = false;
  await Promise.all([0, 1, 2, 3].map(async () => { while (cola.length && yo === turno) { const x = cola.shift(); await leer(x); if (yo !== turno) return; repintar(x); resumen(); if (!abierto && lista(x).length) { abierto = true; abrir(x, true); } } }));
}
async function abrir(x, si) {
  if (x === top) { pintarTop(si ?? $('#top .dia-b').hidden); return; }
  const c = caja(x), b = c.querySelector('.dia-b'), yo = turno; si ??= b.hidden;
  b.hidden = !si; c.querySelector('.dia-h').setAttribute('aria-expanded', si); if (!si) return;
  if (!x.fotos) { b.innerHTML = '<p>Cargando fotos…</p>'; await leer(x); if (yo !== turno) return; }
  repintar(x);
}

// --------------------------------------------------------------- candidatas
const delMesC = () => cands.filter((c) => c.tipo === tipo && c.mes === mes && c.estado !== 'no').map((c) => ({ ...c, uso: uso(c, mes) }));
function pintarCands() {
  const l = delMesC(), abierto = $('#cand details')?.open;
  $('#cand').innerHTML = l.length ? `<details${abierto ? ' open' : ''}><summary>★ ${plural(l.length, 'candidata', 'candidatas')} para ${nombre(mes)} · ${TIPOS[tipo]}</summary><div class="muro">${l.map(foto).join('')}</div></details>` : '';
}
let cola = Promise.resolve();
/** Marca o desmarca una candidata. De una en una y en orden. */
function estrella(f) {
  cola = cola.then(async () => {
    const c = de(f), t = tipo, m = mes; di('Guardando…');
    try {
      if (c) { const b = c.estado !== 'no' ? { estado: 'no' } : { estado: 'nueva', mes: m }; await pedir('/api/calfotos/equipo', 'PUT', { ids: [c.id], ...b }); Object.assign(c, b); } else {
        const r = await pedir('/api/calfotos/equipo', 'POST', { fotos: [{ src: f.src, w: f.w, h: f.h, t: f.t, mes: m }], tipo: t, album: f.album, autor: '', estado: 'nueva' });
        if (r.fuera) throw new Error('es demasiado pequeña para imprimirla');
        cands = (await pedir('/api/calfotos/equipo')).fotos;
        const otra = cands.find((x) => misma(x, f));
        if (r.repetidas && otra && otra.tipo !== t) throw new Error(`ya es candidata de ${TIPOS[otra.tipo]}. Cámbiala de calendario en «Candidatas»`);
      }
      di(activa(f) ? `✓ Candidata para ${nombre(m).toLowerCase()}` : '✓ Quitada de las candidatas');
    } catch (e) { di(`No se ha guardado: ${e.message}`); }
    refrescar();
  });
  return cola;
}
/** Cambia estrellas y marcas sin rehacer la galería, para no perder el sitio. */
function refrescar() {
  for (const e of document.querySelectorAll('.dia .ft')) {
    const f = deCaja(e).fotos[e.dataset.k], s = e.querySelector('.est'), y = activa(f);
    e.classList.toggle('on', enMesa(f)); s.textContent = y ? '★' : '☆'; s.setAttribute('aria-pressed', y);
  }
  pintarCands();
}

// --------------------------------------------------------------- la lámina
const versiones = montarVersiones($('#versiones'), { clave: () => clave, abrir: abrirVersion, cambia: () => pintarMesa() });
const opciones = montarOpciones($('#opciones'), { clave: () => clave, mes: () => mes, opcion: () => opcion, abrir: abrirOpcion });
/** La lámina que se ve: la de la versión o, si hay una abierta, una opción de ese mes. */
const enCurso = () => opcion || clave;
const hoja = () => laminas[enCurso()]?.[mes] || { ...vacia(), v: 0 };
let seguro = 0;
function pintarMesa() {
  const mia = mesa.fotos.some(Boolean), p = hoja(), ver = mia ? mesa : { forma: p.forma, fotos: visibles(p) }, dos = ver.fotos.length > 1 || ver.forma === 'columnas', fotos = dos ? [ver.fotos[0], ver.fotos[1]] : [ver.fotos[0]];
  $('#m-t').textContent = `${nombre(mes)} · ${opcion ? `${TIPOS[tipo]} · Opción ${numeroOpcion(opcion)}` : largo(versiones.de(clave), versiones.lista())}`;
  $('#reparto').innerHTML = Object.entries(REPARTOS).map(([k, [, t]]) => `<button type="button" data-r="${k}" aria-pressed="${(dos ? 'columnas' : 'una') === k}">${t}</button>`).join('');
  $('#m-v').innerHTML = `<div class="hojita${dos ? ' dos' : ''}${mes ? '' : ' portada'}">${fotos.map((f) => `<div>${f ? `<img src="${esc(f.src)}=w800" alt="" referrerpolicy="no-referrer"${f.fx != null ? ` style="object-position:${f.fx * 100}% ${f.fy * 100}%"` : ''}>` : dos ? 'Falta una vertical' : 'Sin foto'}</div>`).join('')}</div>`;
  const mal = mia && mesa.fotos.filter(Boolean).map((f) => cabe(f, dos ? 'columnas' : 'una', mes)), falta = dos && mia && fotos.some((f) => !f);
  $('#m-n').textContent = !mia ? (p.fotos.some(Boolean) ? 'Es lo que hay ahora en la lámina.' : 'Abre una foto y pulsa «Probar en la lámina».') : falta ? 'Falta la segunda.' : mal.some((x) => x.ppp < 150) ? 'Con este reparto queda demasiado pequeña para imprimirla.' : mal.some((x) => x.queda < 0.6) ? 'Con este reparto se recorta mucho.' : 'Buena resolución. Encuádrala después en «Montar láminas».';
  $('#usar').disabled = !mia || falta || mal.some((x) => x.ppp < 150);
  $('#usar').textContent = seguro ? 'Toca otra vez: cambia la que hay' : 'Poner en la lámina';
  $('#ver').href = `/admin/calendario/#${clave}-${mes}${opcion ? `_${numeroOpcion(opcion)}` : ''}`;
  for (const b of $('#meses').children) { const m = Number(b.dataset.m); b.lastChild.textContent = laminas[clave]?.[m]?.fotos.some(Boolean) ? '✓ con foto' : 'sin foto'; if (m === mes) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
}
function probar(f) { mesa = poner(mesa, f, f.uso?.forma || 'una'); seguro = 0; pintarMesa(); refrescar(); }
$('#reparto').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const l = mesa.fotos.filter(Boolean); if (!l.length) { di('Elige antes una foto.'); return; } mesa = { forma: b.dataset.r, fotos: b.dataset.r === 'una' ? [l[0]] : [l[0], l[1] || null] }; seguro = 0; pintarMesa(); refrescar(); };
$('#usar').onclick = async () => {
  const p = hoja(), t = enCurso(), m = mes; if (p.fotos.some(Boolean) && !seguro) { seguro = 1; pintarMesa(); return; }
  const fotos = mesa.fotos.map((f) => ({ src: f.src, w: f.w, h: f.h, fx: 0.5, fy: 0.5, fz: 1, album: f.album })), { v, ...antes } = p, pagina = { ...antes, forma: mesa.forma, fotos, permiso: false };
  $('#usar').disabled = true; di('Guardando…');
  try { const r = await pedir(`/api/laminas/${ANYO}/${t}/${m}`, 'PUT', { pagina, v }); (laminas[t] ||= {})[m] = { ...pagina, v: r.v }; mesa = { forma: 'una', fotos: [] }; di(`✓ Puesta en ${nombre(m).toLowerCase()}. Faltan el pie y el permiso.`); } catch (e) {
    if (e.status === 409) { await cargarLaminas(t); di('Otra persona ha cambiado esta lámina: mira cómo está ahora.'); } else di(`No se ha guardado: ${e.message}`);
  }
  seguro = 0; pintarMesa(); refrescar();
};
const cargarLaminas = async (t) => { laminas[t] = (await pedir(`/api/laminas/${ANYO}/${t}`)).paginas; };

// --------------------------------------------------------------- eventos
const recordar = () => { try { localStorage.setItem('rg-cal-explorar', JSON.stringify({ clave, mes })); } catch { /* sin almacenamiento */ } };
function pintarTipos() { $('#tipos').innerHTML = Object.entries(TIPOS).map(([k, t]) => `<button type="button" data-t="${k}" aria-pressed="${k === tipo}">${t}</button>`).join(''); $('#filtro').innerHTML = Object.entries(FILTROS).map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="${k === filtro}">${t}</button>`).join(''); }
const limpiar = () => { mesa = { forma: 'una', fotos: [] }; seguro = 0; };
$('#meses').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; mes = Number(b.dataset.m); opcion = ''; limpiar(); recordar(); pintarMesa(); opciones.pintar(); pintarDias(); };
async function abrirOpcion(o, nueva) {
  opcion = o; limpiar();
  try { if (o && !laminas[o]) await cargarLaminas(o); } catch (x) { di(x.message); }
  if (nueva && laminas[o]) delete laminas[o][mes];
  if (o === opcion) { pintarMesa(); refrescar(); }
}
async function abrirVersion(c, nueva) {
  opcion = '';
  if (nueva) delete laminas[c];
  clave = c; tipo = tipoDe(c); limpiar(); recordar(); pintarTipos();
  try { if (!laminas[c]) await cargarLaminas(c); } catch (x) { di(x.message); }
  if (c === clave) { pintarMesa(); refrescar(); opciones.pintar(); }
}
$('#tipos').onclick = async (e) => { const b = e.target.closest('button'); if (!b || b.dataset.t === tipo) return; await abrirVersion(b.dataset.t); versiones.pintar(); };
const verRecorte = (v) => { recorte = v; pintarTop(); dias.forEach(repintar); resumen(); };
$('#recorte').onclick = () => verRecorte(!recorte);
$('#filtro').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; filtro = b.dataset.f; pintarTipos(); pintarTop(); dias.forEach(repintar); resumen(); };
$('#anyo').onchange = (e) => { anyo = e.target.value; pintarDias(); };
function enGrande(l, at) {
  view({ list: l, at, donde: (f) => f.donde || origen(f).split(' · ').slice(1).join(' · '), src: (f) => `${f.src}=w1600`, thumb: (f) => `${f.src}=h320`, marked: activa, mark: (f) => estrella(f), use: probar, useText: (f) => (enMesa(f) ? 'Quitar de la prueba' : 'Probar en la lámina'), note: (f) => [origen(f), `${f.w} × ${f.h}`, f.uso.forma ? `${f.uso.ppp} ppp en «${REPARTOS[f.uso.forma][1]}»` : `no sirve: ${f.uso.motivo}`, nota(f).replace(/^⚡(?: · )?/, '')].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ') });
}
$('#cand').onclick = (e) => { const c = e.target.closest('.ft'); if (!c) return; const l = delMesC(), k = Number(c.dataset.k); if (e.target.closest('[data-est]')) estrella(l[k]); else enGrande(l, k); };
$('#top').onclick = $('#dias').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b || b.closest('form')) return;
  const x = deCaja(b), c = b.closest('.ft');
  if (b.classList.contains('dia-h')) { abrir(x); return; }
  if (b.hasAttribute('data-recorte')) { verRecorte(true); return; }
  if (b.dataset.g) { const s = x.abiertos ||= new Set(); if (!s.delete(b.dataset.g)) s.add(b.dataset.g); repintar(x); return; }
  if (b.hasAttribute('data-libre')) { top.libre = !top.libre; pintarTop(); resumen(); $('#top [data-libre]')?.focus(); return; }
  if (b.hasAttribute('data-fotones')) { top.soloFotones = !top.soloFotones; pintarTop(); resumen(); $('#top [data-fotones]')?.focus(); return; }
  if (b.hasAttribute('data-anyos')) { top.anyo = ''; pintarTop(); resumen(); $('#top select').focus(); return; }
  if (b.hasAttribute('data-cambiar')) { top.cambiar = !top.cambiar; pintarTop(); $(top.cambiar ? '#top input' : '#top [data-cambiar]').focus(); return; }
  if (b.hasAttribute('data-otra-vez')) { cargarTop(top.u); return; }
  if (b.hasAttribute('data-traer')) { x.traer = !x.traer; repintar(x); if (x.traer) caja(x).querySelector('.traer input').focus(); return; }
  if (b.hasAttribute('data-todas')) { x.todas = !x.todas; await leer(x); repintar(x); resumen(); return; }
  if (c) { const f = x.fotos[c.dataset.k], l = lista(x); if (b.hasAttribute('data-est')) estrella(f); else enGrande(l, l.indexOf(f)); }
};
$('#top').onchange = (e) => { if (e.target.dataset.anyoTop === undefined) return; top.anyo = e.target.value; pintarTop(); resumen(); $('#top select').focus(); };
$('#top').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target, u = f.elements.u.value.trim(), n = f.querySelector('p'), mal = (t) => { n.textContent = t; n.classList.add('mal'); };
  if (!esAlbum(u)) { mal('Pega un enlace de Google Fotos para compartir.'); return; }
  n.classList.remove('mal'); n.textContent = 'Leyendo el álbum…';
  const a = await album(u); if (a.error || !a.fotos.length) { cache.delete(u); mal('No se ven fotos en ese enlace.'); return; }
  try { await pedir('/api/calfotos/galeria', 'PUT', { u }); } catch (x) { mal(`No se ha guardado: ${x.message}`); return; }
  di('✓ Álbum guardado'); await cargarTop(u);
};
$('#dias').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target, x = dias[f.dataset.i], u = f.elements.u.value.trim(), n = f.querySelector('p');
  if (!esAlbum(u)) { n.textContent = 'Pega un enlace de Google Fotos para compartir.'; n.classList.add('mal'); return; }
  n.classList.remove('mal'); n.textContent = 'Trayendo las fotos…';
  const a = await album(u);
  if (a.error || !a.fotos.length) { cache.delete(u); n.textContent = 'No se ven fotos en ese enlace.'; n.classList.add('mal'); return; }
  x.traidas = [...(x.traidas || []), ...a.fotos.filter((p) => !(x.traidas || []).some((y) => misma(y, p)))]; x.traer = false;
  await leer(x); repintar(x); resumen(); di(`✓ ${plural(a.fotos.length, 'foto traída', 'fotos traídas')}, al principio de la galería`);
};

gate('calendario', async () => {
  const json = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`no se ha podido leer ${u}`); return r.json(); };
  const priv = can('companeros') ? pedir('/api/companions/data').catch(() => null) : null;
  const [publico, gente, p, eq, , , gal, fot] = await Promise.all([json('/data/calendar.json'), json('/data/companeros.json'), priv, pedir('/api/calfotos/equipo'), versiones.leer(), opciones.leer(), pedir('/api/calfotos/galeria').catch(() => ({ u: '' })), pedir('/api/calfotos/foton').catch(() => ({ fotos: [] }))]);
  top.fotones = fot.fotos;
  if (!versiones.existe(clave)) clave = tipo;
  await cargarLaminas(clave);
  rows = filas(publico, p?.rows, new Map([...gente, ...(p?.companions || [])].map((c) => [c.id, c.name]))); cands = eq.fotos;
  for (const r of rows) for (const u of r.albums || []) taken.set(u, [...(taken.get(u) || []), r.d]);
  const l = anyos(rows); anyo = l.includes(String(ANYO - 1)) ? String(ANYO - 1) : l[0];
  $('#anyo').innerHTML = l.map((y) => `<option${y === anyo ? ' selected' : ''}>${y}</option>`).join('');
  $('#meses').innerHTML = Array.from({ length: 13 }, (_, m) => `<button type="button" data-m="${m}">${m ? nombre(m).slice(0, 3) : 'Portada'}<b></b></button>`).join('');
  $('main').hidden = false; pintarTipos(); versiones.pintar(); opciones.pintar(); pintarMesa(); cargarTop(gal.u); await pintarDias();
});
// Un fotón marcado aquí mismo, en grande: se vuelve a leer la lista al cerrar el visor, para no mover las fotos mientras se mira.
let cambiados = false; addEventListener('rg:foton', () => { cambiados = true; });
document.querySelector('.vis').addEventListener('close', async () => { if (!cambiados) return; cambiados = false; try { top.fotones = (await pedir('/api/calfotos/foton')).fotos; pintarTop(); dias.forEach(repintar); resumen(); } catch (e) { di(e.message); } });
