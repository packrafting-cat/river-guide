// El editor de láminas: elegir foto, encuadrarla sobre la propia lámina, escribir el pie y sacar el PDF o el JPG.
// Lo usan el equipo (/admin/calendario/) y cada socio con el suyo (/calendario-2027/mio/).
// La lámina la calcula lamina.js; lo que se ve aquí (svg.js) y lo que se imprime (pdf.js) salen de la misma lista de elementos.
import { MESES, mes } from './modelo.js';
import { encaje, laminaMes, portada, resolucion } from './lamina.js';
import { aSvg } from './svg.js';
import { tipoDe } from '/js/calendario-fotos-modelo.js';
import { PEGAS, cribar } from './explorar/explorar-modelo.js?v=4';
import { etiquetar } from './calidad.js';
import { ANYOS, FORMAS, JUSTA, MAX_ZOOM, MINIMA, PIE, TIPOS, esAlbum, leerPagina, vacia, visibles } from './paginas.js';

const SELLO = '/admin/calendario/sello.png', LADO = [1215, 1215]; // «See you in the river», de fondo en los meses
const ANYO = ANYOS.at(-1), $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nombre = (m) => (m ? MESES[m - 1] : 'Portada'), limitar = (n, a, b) => Math.min(b, Math.max(a, n));

/**
 * «tipo» es siempre la clave de una versión: paisajes, packrafters, paisajes~2…
 * Monta el editor sobre los elementos de la página (los mismos id en /admin/calendario/ y en /calendario-2027/mio/).
 *   datos(tipo) → { eventos, festivos } · titulo(tipo) → el de la portada · faltas(página, ppp) → lo que le falta
 *   cargar(tipo) → { mes: { p, v } } · guardar(tipo, mes, hoja) → { v } o { choque: true }
 *   elegir() → si se da, abre su propia manera de elegir foto, dentro de la página, y no hacen falta ni el diálogo ni lo que sigue
 *   candidatas() → fotos aceptadas · albumes({ tipo, mes, usados }) → <option> con más álbumes · fotoUrl(src, ancho) → de dónde sale la foto para imprimir
 */
export function montarEditor(op) {
let tipo = op.tipo || 'paisajes', actual = op.mes || 0, sel = 0, extra = ''; // extra: la opción de mes abierta en vez de la lámina de la versión
/** Por calendario: { paisajes: { 0: { p: página, v: versión guardada, sucia } } } */
const todo = {};
const hoja = (m = actual, t = extra || tipo) => (todo[t][m] ||= { p: vacia(), v: 0 });

// --------------------------------------------------------------- lámina
const regla = document.createElement('canvas').getContext('2d'), anchos = new Map();
function medir(s, z, negrita) {
  const k = (negrita ? 'n' : 'r') + s;
  if (!anchos.has(k)) { regla.font = `${negrita ? 700 : 400} 100px "Open Sans"`; anchos.set(k, regla.measureText(s).width / 100); }
  return anchos.get(k) * z;
}
function lamina(m, t) {
  const { p } = hoja(m, t), [, reparto] = FORMAS[p.forma], datos = { fotos: visibles(p), tipo: reparto, pie: p.pie };
  const { eventos, festivos } = op.datos(tipo);
  return m ? laminaMes(mes(ANYO, m, eventos, festivos), { ...datos, sello: SELLO }, medir) : portada({ ...datos, titulo: op.titulo(tipo) }, medir);
}
const medidas = (p) => ({ [SELLO]: LADO, ...Object.fromEntries(p.fotos.filter(Boolean).map((f) => [f.src, [f.w, f.h]])) });
const puntos = (m, t, L = lamina(m, t)) => resolucion(L, medidas(hoja(m, t).p));
/** Lo que le falta a una lámina de la versión, aunque se esté viendo una opción. */
const faltaEn = (m) => op.faltas(hoja(m, tipo).p, puntos(m, tipo).map((x) => x.ppp));

// --------------------------------------------------------------- pantalla
function pintarVista() {
  const { p } = hoja(), L = lamina(actual);
  $('#vista').innerHTML = aSvg(L, medidas(p), (u) => (u === SELLO ? u : `${u}=w1600`));
  $('#vista').querySelectorAll('svg[data-i]').forEach((e) => { e.classList.add('foto'); });
  const r = puntos(actual, undefined, L), f = op.faltas(p, r.map((x) => x.ppp)), el = $('#faltas');
  el.className = `faltas${f.length ? '' : ' bien'}`; el.textContent = f.length ? `Le falta para imprenta: ${f.join(', ')}.` : 'Lista para imprenta.';
  for (const x of r) { const t = $(`#huecos [data-h="${x.i}"] p`); if (t) { t.textContent = `${x.ppp} ppp · ${x.ppp < MINIMA ? 'no vale para imprimir a este tamaño' : x.ppp < JUSTA ? 'justa, puede salir blanda' : 'buena resolución'}`; t.className = x.ppp < MINIMA ? 'mal' : ''; } }
  $('#ayuda').hidden = !r.length;
}
/** Se cambia lo que toca, sin rehacer los botones: si se rehacen al salir de un campo, se pierde el toque que lo ha hecho salir. */
function pintarMeses() {
  const nav = $('#meses');
  if (!nav.children.length) nav.innerHTML = Array.from({ length: 13 }, (_, m) => `<button type="button" data-m="${m}">${m ? nombre(m).slice(0, 3) : 'Portada'}<b></b></button>`).join('');
  for (const b of nav.children) {
    const m = Number(b.dataset.m), f = faltaEn(m);
    b.className = f.length ? '' : 'lista'; b.title = f.length ? `Le falta: ${f.join(', ')}` : 'Lista';
    b.lastChild.textContent = f.length ? (f[0] === 'sin foto' ? 'vacía' : 'a medias') : '✓ lista';
    if (m === actual) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  }
}
function pintarPanel() {
  const { p } = hoja(), f = visibles(p);
  sel = Math.min(sel, f.length - 1);
  if ($('#tipos')) $('#tipos').innerHTML = Object.entries(TIPOS).map(([k, t]) => `<button type="button" data-t="${k}" aria-pressed="${k === tipoDe(tipo)}">${t}</button>`).join('');
  $('#formas').innerHTML = Object.entries(FORMAS).filter(([k]) => ['una', 'columnas', p.forma].includes(k)).map(([k, [, , t]]) => `<button type="button" data-f="${k}" aria-pressed="${k === p.forma}">${t}</button>`).join('');
  $('#huecos').innerHTML = f.map((x, i) => `<div class="hueco${i === sel && f.length > 1 ? ' sel' : ''}" data-h="${i}">
    <button type="button" class="mini" data-sel="${i}" aria-label="Elegir la foto ${i + 1}">${x ? `<img src="${esc(x.src)}=w200-h150-c" alt="" referrerpolicy="no-referrer">` : i + 1}</button>
    <div>${x ? `<input type="range" min="1" max="${MAX_ZOOM}" step="0.01" value="${x.fz}" aria-label="Zoom de la foto ${i + 1}"><p></p>` : '<p>Sin foto</p>'}</div>
    ${x ? `<button type="button" class="fuera" data-quitar="${i}" aria-label="Quitar la foto ${i + 1}">×</button>` : ''}</div>`).join('');
  $('#elegir').textContent = `${f[sel] ? 'Cambiar' : 'Elegir'} foto${f.length > 1 ? ` ${sel + 1}` : ''}`;
  if ($('#pie').value !== p.pie) $('#pie').value = p.pie;
  $('#cuenta').textContent = p.pie.length > PIE - 60 ? `${p.pie.length} de ${PIE}` : '';
  op.alPintar?.(actual, tipo);
  $('#jpg').textContent = actual ? `JPG de ${nombre(actual).toLowerCase()}` : 'JPG de la portada';
}
function pintar() { pintarPanel(); pintarVista(); pintarMeses(); }

// --------------------------------------------------------------- guardar
let reloj = 0, cola = Promise.resolve();
const estado = (t) => { $('#estado').textContent = t; };
const pendientes = () => Object.entries(todo).flatMap(([t, l]) => Object.entries(l).filter(([, h]) => h.sucia).map(([m]) => [t, Number(m)]));
function cambio() { hoja().sucia = true; estado('Sin guardar…'); clearTimeout(reloj); reloj = setTimeout(guardar, 900); }
/** De una en una, para que cada guardado lleve la versión que dejó el anterior. */
function guardar() { clearTimeout(reloj); cola = cola.then(enviar, enviar); return cola; }
async function enviar() {
  for (const [t, m] of pendientes()) {
    const h = hoja(m, t);
    h.sucia = false; estado('Guardando…');
    try {
      const j = await op.guardar(t, m, h);
      if (j.choque) { await choque(t, m); return; }
      h.v = j.v;
    } catch (e) { h.sucia = true; estado(`No se ha guardado: ${e.message}`); clearTimeout(reloj); reloj = setTimeout(guardar, 15000); return; }
  }
  estado('✓ Guardado');
}
/** Otra persona la ha cambiado: se enseña la suya, y lo escrito aquí no se pierde sin avisar. */
async function choque(t, m) {
  const mia = hoja(m, t).p;
  await cargar(t);
  if (t === tipo) pintar();
  estado(`Otra persona ha cambiado ${nombre(m).toLowerCase()}: ves su versión.`);
  if (mia.pie && mia.pie !== hoja(m, t).p.pie) $('#salida').textContent = `Tu pie era: ${mia.pie}`;
}
async function cargar(t) {
  const nuevas = await op.cargar(t), antes = todo[t] || {};
  todo[t] = nuevas;
  for (const [m, h] of Object.entries(antes)) if (h.sucia) todo[t][m] = { ...h, v: todo[t][m]?.v || 0 };
}
addEventListener('beforeunload', (e) => { if (pendientes().length) e.preventDefault(); });

// --------------------------------------------------------------- cambios
const ir = (m, o = '') => { actual = m; extra = o; sel = 0; $('#salida').textContent = ''; pintar(); };
$('#meses').onclick = (e) => { const b = e.target.closest('button'); if (b) { ir(Number(b.dataset.m)); $('#meses [aria-current]').scrollIntoView({ block: 'nearest', inline: 'center' }); } };
/** denuevo: es una versión recién hecha; no vale lo que hubiera de otra con la misma clave. */
async function abrir(t, denuevo) { try { if (denuevo) delete todo[t]; if (!todo[t]) await cargar(t); tipo = t; ir(actual); } catch (err) { estado(`No se ha podido abrir: ${err.message}`); } }
if ($('#tipos')) $('#tipos').onclick = (e) => { const b = e.target.closest('button'); if (b && b.dataset.t !== tipoDe(tipo)) abrir(b.dataset.t); };
/** Abre otra lámina del mismo mes, o vuelve a la de la versión con ''. denuevo: está por hacer. */
async function abrirOpcion(o, denuevo) {
  if (o) { try { if (!todo[o]) await cargar(o); } catch (err) { estado(`No se ha podido abrir: ${err.message}`); return; } if (denuevo) delete todo[o][actual]; }
  ir(actual, o);
}
$('#formas').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; hoja().p.forma = b.dataset.f; pintar(); cambio(); };
$('#huecos').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.sel) { sel = Number(b.dataset.sel); pintarPanel(); pintarVista(); if (!hoja().p.fotos[sel]) abrirFotos(); return; }
  sel = Number(b.dataset.quitar); hoja().p.fotos[sel] = null; pintar(); cambio();
};
$('#huecos').oninput = (e) => { const f = hoja().p.fotos[Number(e.target.closest('[data-h]').dataset.h)]; f.fz = Number(e.target.value); pintarVista(); cambio(); };
$('#huecos').onchange = pintarMeses;
$('#pie').oninput = (e) => { const { p } = hoja(); p.pie = e.target.value.replace(/\s+/g, ' ').trimStart().slice(0, PIE); pintarVista(); $('#cuenta').textContent = p.pie.length > PIE - 60 ? `${p.pie.length} de ${PIE}` : ''; cambio(); };
$('#pie').onchange = pintarMeses;

// Encuadrar arrastrando sobre la lámina. Un toque sin arrastrar elige la foto, o abre los álbumes si el hueco está vacío.
let arrastre = null;
$('#vista').onmousedown = (e) => e.preventDefault(); // que no se seleccione el texto de la página
$('#vista').onpointerdown = (e) => {
  const g = e.target.closest('[data-i]'); if (!g) return;
  const i = Number(g.dataset.i), L = lamina(actual), el = L.find((x) => x.i === i), f = hoja().p.fotos[i];
  arrastre = { i, el, f, x: e.clientX, y: e.clientY, de: f && { fx: f.fx, fy: f.fy }, mm: 297 / $('#vista svg').clientWidth, movido: false };
  if (f) $('#vista').setPointerCapture(e.pointerId);
};
$('#vista').onpointermove = (e) => {
  const a = arrastre; if (!a?.f) return;
  const dx = (e.clientX - a.x) * a.mm, dy = (e.clientY - a.y) * a.mm;
  if (!a.movido && Math.hypot(dx, dy) < 1.5) return;
  a.movido = true;
  const { w, h } = encaje({ ...a.el, fz: a.f.fz }, a.f.w, a.f.h), mover = (de, d, sobra) => (sobra < 0.5 ? de : limitar(de - d / sobra, 0, 1));
  a.f.fx = mover(a.de.fx, dx, w - a.el.w); a.f.fy = mover(a.de.fy, dy, h - a.el.h);
  cancelAnimationFrame(a.raf); a.raf = requestAnimationFrame(pintarVista);
};
$('#vista').onpointerup = () => {
  const a = arrastre; arrastre = null; if (!a) return;
  if (a.movido) { cambio(); return; }
  sel = a.i; pintarPanel(); pintarVista(); if (!a.f) abrirFotos();
};
$('#vista').onpointercancel = () => { if (arrastre?.movido) cambio(); arrastre = null; };

// --------------------------------------------------------------- elegir foto
const OTRO = 'otro', VOTADAS = 'votadas'; let abierto = 0, candidatas = [], vistas = [], todas = false; // todas: enseñar también las no recomendadas
const MARCA = { captura: 'captura', justa: 'justa', recorte: 'recorte', repetida: 'casi igual' };
if (!op.elegir) $('#rejilla').insertAdjacentHTML('beforebegin', '<div class="seg" id="criba" role="group" aria-label="Qué fotos enseñar" hidden></div><p class="nota" id="criba-n" role="status"></p>');
const usados = () => [...new Set(Object.values(todo).flatMap((l) => Object.values(l).flatMap((h) => h.p.fotos.filter(Boolean).map((f) => f.album))).filter(Boolean))];
const opcion = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`;
const albumes = () => `${opcion('', 'Elige de dónde')}${candidatasDe().length ? opcion(VOTADAS, `Candidatas de los socios (${candidatasDe().length})`) : ''}${opcion(OTRO, 'Pegar un enlace de Google Fotos')}${op.albumes({ tipo, mes: actual, usados: usados() })}`;
/** Las aceptadas de este calendario y mes, de más a menos votadas. */
const candidatasDe = () => candidatas.filter((f) => f.estado === 'si' && f.tipo === tipoDe(tipo) && f.mes === actual);
async function abrirFotos() {
  if (op.elegir) { op.elegir(); return; }
  try { candidatas = await op.candidatas(); } catch { /* sin candidatas, quedan los álbumes */ }
  const n = visibles(hoja().p).length;
  $('#fotos-t').textContent = `${nombre(actual)}${n > 1 ? ` · foto ${sel + 1}` : ''}`;
  $('#album').innerHTML = albumes(); $('#album').value = ''; $('#otro').hidden = $('#ver').hidden = true; limpiarRejilla(); $('#aviso').textContent = '';
  $('#fotos').showModal();
  if (candidatasDe().length) { $('#album').value = VOTADAS; verCandidatas(); }
}
const verCandidatas = () => { abierto++; enseñar(candidatasDe().map((f) => ({ u: f.src, w: f.w, h: f.h, id: f.id, votos: f.votos, antes: f.antes })), ''); };
const limpiarRejilla = () => { vistas = []; $('#rejilla').innerHTML = $('#criba-n').textContent = ''; $('#criba').hidden = true; };
async function verAlbum(u) {
  const turno = ++abierto; limpiarRejilla(); $('#aviso').textContent = 'Abriendo el álbum…';
  let a;
  try { a = await (await fetch(`/api/album?todas=1&v=3&u=${encodeURIComponent(u)}`)).json(); } catch { a = { error: 'sin conexión' }; }
  if (turno !== abierto) return;
  enseñar((a.photos || []).filter((f) => !f.v), u, a.error);
}
function enseñar(fotos, u, error) {
  // La resolución que daría cada una en el hueco elegido, sin zoom. Primero las que valen, en el orden del álbum.
  const el = lamina(actual).find((x) => x.i === sel), ppp = (f) => Math.round(25.4 / encaje({ ...el, fz: 1 }, f.w, f.h).k);
  const l = fotos.map((f) => ({ ...f, n: ppp(f) })), sirven = l.filter((f) => f.n >= MINIMA), resto = l.length - sirven.length;
  $('#aviso').textContent = error ? `No se ha podido abrir: ${error}.` : !l.length ? 'No hay fotos.' : `${sirven.length} de ${l.length} fotos tienen tamaño para este hueco.${resto ? ' Las demás no salen.' : ''}`;
  $('#rejilla').dataset.album = u;
  vistas = cribar(sirven, el.w, el.h); pintarRejilla();
}
/** Las recomendadas, o todas con su pega puesta. Las candidatas de los socios ya las ha aceptado el equipo: salen siempre todas. */
function pintarRejilla() {
  const buenas = vistas.filter((f) => !f.pega), criba = !!$('#rejilla').dataset.album && buenas.length < vistas.length, l = criba && !todas ? buenas : vistas;
  $('#criba').hidden = !criba;
  $('#criba').innerHTML = criba ? [[false, 'Recomendadas', buenas], [true, 'Todas', vistas]].map(([v, t, x]) => `<button type="button" data-todas="${v ? 1 : ''}" aria-pressed="${v === todas}">${t} (${x.length})</button>`).join('') : '';
  const cuantas = Object.entries(PEGAS).map(([k, t]) => [vistas.filter((f) => f.pega === k).length, t]).filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(', ');
  $('#criba-n').textContent = criba ? `${todas ? 'No recomendadas' : 'Escondidas'}: ${cuantas}.` : '';
  $('#rejilla').innerHTML = l.map((f) => {
    const marca = [f.votos != null && `♥ ${f.votos}`, f.antes && `ya en ${esc(f.antes)}`, MARCA[f.pega]].filter(Boolean).join(' · ');
    return `<button type="button" data-calidad="${esc(f.u)}" data-u="${esc(f.u)}" data-w="${f.w}" data-h="${f.h}" data-id="${f.id || ''}" aria-label="Foto de ${f.w} por ${f.h}${f.pega ? `, ${MARCA[f.pega]}` : ''}"><img loading="lazy" src="${esc(f.u)}=w400-h300-c" alt="" referrerpolicy="no-referrer">${marca ? `<span>${marca}</span>` : ''}</button>`;
  }).join('');
}
$('#elegir').onclick = abrirFotos;
if (!op.elegir) {
etiquetar($('#rejilla'), op.fotoUrl);
$('#criba').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; todas = !!b.dataset.todas; pintarRejilla(); $('#criba [aria-pressed=true]')?.focus(); };
$('#cerrar').onclick = () => $('#fotos').close();
$('#album').onchange = (e) => { const u = e.target.value; $('#otro').hidden = $('#ver').hidden = u !== OTRO; if (u === OTRO) $('#enlace').focus(); else if (u === VOTADAS) verCandidatas(); else if (u) verAlbum(u); };
$('#abrir').onsubmit = (e) => { e.preventDefault(); const u = $('#enlace').value.trim(); if (esAlbum(u)) verAlbum(u); else $('#aviso').textContent = 'Pega el enlace para compartir de un álbum de Google Fotos.'; };
$('#rejilla').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return;
  $('#fotos').close();
  ponerFoto({ src: b.dataset.u, w: Number(b.dataset.w), h: Number(b.dataset.h), album: $('#rejilla').dataset.album }, candidatas.find((x) => x.id === Number(b.dataset.id)));
};
}
/** Pone una foto en el hueco elegido. c: la candidata, si lo es: su pie vale de entrada. */
function ponerFoto(f, c) {
  const { p } = hoja(); while (p.fotos.length <= sel) p.fotos.push(null);
  p.fotos[sel] = f && { fx: 0.5, fy: 0.5, fz: 1, ...f };
  if (c?.pie && !p.pie) p.pie = [c.pie, c.autor && `Foto: ${c.autor}`].filter(Boolean).join('. ').slice(0, PIE);
  pintar(); cambio();
}

// --------------------------------------------------------------- descargar
const bajar = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); };
/** Las fotos de estas láminas, al tamaño que pide la imprenta (300 ppp) y nunca más grandes que la original. */
async function traer(laminas, avisar) {
  const ancho = {};
  for (const { m, t, L } of laminas) for (const e of L) if (e.t === 'img' && e.src !== SELLO) { const [w, h] = medidas(hoja(m, t).p)[e.src], q = Math.ceil(Math.min(w, encaje(e, w, h).w / 25.4 * 300)); ancho[e.src] = Math.max(ancho[e.src] || 100, q); }
  const lista = Object.entries(ancho), out = {};
  for (const [i, [u, w]] of lista.entries()) {
    avisar(`Trayendo la foto ${i + 1} de ${lista.length}…`);
    const r = await fetch(op.fotoUrl(u, w));
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'No se ha podido traer una foto.');
    out[u] = await r.blob();
  }
  if (laminas.some(({ L }) => L.some((e) => e.src === SELLO))) out[SELLO] = await (await fetch(SELLO)).blob();
  return out;
}
async function sacar(boton, hacer) {
  const di = (t) => { $('#salida').textContent = t; }, b = [$('#pdf'), $('#jpg')];
  b.forEach((x) => { x.disabled = true; });
  try { di(await hacer(di)); } catch (e) { di(`No ha salido: ${e.message}`); } finally { b.forEach((x) => { x.disabled = false; }); }
}
$('#pdf').onclick = (e) => sacar(e.target, async (di) => {
  const t = tipo, laminas = Array.from({ length: 13 }, (_, m) => ({ m, t, L: lamina(m, t) })), mal = laminas.filter(({ m }) => faltaEn(m).length);
  const fotos = await traer(laminas, di), imagenes = {};
  di('Montando el PDF…');
  for (const [u, b] of Object.entries(fotos)) imagenes[u] = new Uint8Array(await b.arrayBuffer());
  const letra = async (n) => (await fetch(`/vendor/open-sans/open-sans-${n}.ttf`)).arrayBuffer();
  const [{ aPdf }, regular, negrita] = await Promise.all([import('/admin/calendario/pdf.js'), letra(400), letra(700)]);
  const pdf = await aPdf(laminas.map((x) => x.L), { regular, negrita, imagenes, titulo: `Calendario Packrafting.cat ${ANYO} · ${op.nombre?.(t) || TIPOS[tipoDe(t)]}` });
  bajar(new Blob([pdf], { type: 'application/pdf' }), `calendario-${ANYO}-${op.archivo?.(t) || t.replace('~', '-')}${mal.length ? '-BORRADOR' : ''}.pdf`);
  return mal.length ? `Descargado como borrador. Faltan cosas en: ${mal.map(({ m }) => nombre(m).toLowerCase()).join(', ')}.` : 'PDF de imprenta descargado: 13 láminas A3 con 3 mm de sangrado.';
});
$('#jpg').onclick = (e) => sacar(e.target, async (di) => {
  const m = actual, t = extra || tipo, L = lamina(m, t), fotos = await traer([{ m, t, L }], di), imagenes = {};
  di('Montando la imagen…');
  for (const [u, b] of Object.entries(fotos)) { const i = new Image(); i.src = URL.createObjectURL(b); await i.decode(); imagenes[u] = i; }
  const { aJpg } = await import('/admin/calendario/lienzo.js'), jpg = await aJpg(L, imagenes);
  Object.values(imagenes).forEach((i) => URL.revokeObjectURL(i.src));
  bajar(jpg, `calendario-${ANYO}-${op.archivo?.(t) || t.replace(/[~_]/, '-')}-${String(m).padStart(2, '0')}-${nombre(m).toLowerCase()}.jpg`);
  return 'Imagen A3 a 300 ppp descargada.';
});

return {
  abrir, abrirOpcion, pintar, guardar,
  get tipo() { return tipo; }, get mes() { return actual; }, get extra() { return extra; }, get pagina() { return hoja().p; }, get hueco() { return sel; }, ponerFoto,
  /** Cómo quedaría una foto en el hueco elegido, sin zoom: puntos por pulgada y qué parte se ve. */
  cabe(f) { const e = lamina(actual).find((x) => x.i === sel), a = f.w / f.h, b = e.w / e.h; return { ppp: Math.round(25.4 / encaje({ ...e, fz: 1 }, f.w, f.h).k), queda: Math.min(a / b, b / a) }; },
  /** Lo que le falta a la lámina que se ve. */
  falta: () => op.faltas(hoja().p, puntos(actual).map((x) => x.ppp)),
  /** Cambia la lámina que se ve. poner(página) la modifica. */
  cambiar(poner) { const h = hoja(); h.p = poner(h.p) || h.p; pintar(); cambio(); },
  /** Lo que le falta a todo el calendario → [[mes, [faltas]]]. */
  pendiente: () => Array.from({ length: 13 }, (_, m) => [m, faltaEn(m)]).filter(([, f]) => f.length),
  paginas: () => Object.fromEntries(Array.from({ length: 13 }, (_, m) => [m, leerPagina(hoja(m, tipo).p).pagina])),
};
}
