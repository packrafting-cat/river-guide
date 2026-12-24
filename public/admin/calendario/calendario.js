// Montar el calendario en papel: elegir foto, encuadrarla sobre la propia lámina, escribir el pie y sacar el PDF o el JPG.
// La lámina la calcula lamina.js; lo que se ve aquí (svg.js) y lo que se imprime (pdf.js) salen de la misma lista de elementos.
import { api, gate } from '/admin/session.js?v=1';
import { MESES, conPais, mes } from './modelo.js';
import { encaje, laminaMes, portada, resolucion } from './lamina.js';
import { aSvg } from './svg.js';
import { ANYOS, FORMAS, JUSTA, MAX_ZOOM, MINIMA, PIE, TIPOS, esAlbum, faltas, leerPagina, vacia, visibles } from './paginas.js';

const SELLO = '/admin/calendario/sello.png', LADO = [1215, 1215]; // «See you in the river», de fondo en los meses
const ANYO = ANYOS.at(-1), $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nombre = (m) => (m ? MESES[m - 1] : 'Portada'), limitar = (n, a, b) => Math.min(b, Math.max(a, n));
let tipo = 'paisajes', actual = 0, sel = 0, eventos = [], festivos = {}, descensos = [];
/** Por calendario: { paisajes: { 0: { p: página, v: versión guardada, sucia } } } */
const todo = {};
const hoja = (m = actual, t = tipo) => (todo[t][m] ||= { p: vacia(), v: 0 });

// --------------------------------------------------------------- lámina
const regla = document.createElement('canvas').getContext('2d'), anchos = new Map();
function medir(s, z, negrita) {
  const k = (negrita ? 'n' : 'r') + s;
  if (!anchos.has(k)) { regla.font = `${negrita ? 700 : 400} 100px "Open Sans"`; anchos.set(k, regla.measureText(s).width / 100); }
  return anchos.get(k) * z;
}
function lamina(m) {
  const { p } = hoja(m), [, reparto] = FORMAS[p.forma], datos = { fotos: visibles(p), tipo: reparto, pie: p.pie };
  return m ? laminaMes(mes(ANYO, m, eventos, festivos), { ...datos, sello: SELLO }, medir) : portada({ ...datos, titulo: `ASOCIACIÓN PACKRAFTING.CAT ${ANYO}` }, medir);
}
const medidas = (p) => ({ [SELLO]: LADO, ...Object.fromEntries(p.fotos.filter(Boolean).map((f) => [f.src, [f.w, f.h]])) });
const puntos = (m, L = lamina(m)) => resolucion(L, medidas(hoja(m).p));

// --------------------------------------------------------------- pantalla
function pintarVista() {
  const { p } = hoja(), L = lamina(actual);
  $('#vista').innerHTML = aSvg(L, medidas(p), (u) => (u === SELLO ? u : `${u}=w1600`));
  $('#vista').querySelectorAll('svg[data-i]').forEach((e) => { e.classList.add('foto'); });
  const r = puntos(actual, L), f = faltas(p, r.map((x) => x.ppp)), el = $('#faltas');
  el.className = `faltas${f.length ? '' : ' bien'}`; el.textContent = f.length ? `Le falta para imprenta: ${f.join(', ')}.` : 'Lista para imprenta.';
  for (const x of r) { const t = $(`#huecos [data-h="${x.i}"] p`); if (t) { t.textContent = `${x.ppp} ppp · ${x.ppp < MINIMA ? 'no vale para imprimir a este tamaño' : x.ppp < JUSTA ? 'justa, puede salir blanda' : 'buena resolución'}`; t.className = x.ppp < MINIMA ? 'mal' : ''; } }
  $('#ayuda').hidden = !r.length;
}
/** Se cambia lo que toca, sin rehacer los botones: si se rehacen al salir de un campo, se pierde el toque que lo ha hecho salir. */
function pintarMeses() {
  const nav = $('#meses');
  if (!nav.children.length) nav.innerHTML = Array.from({ length: 13 }, (_, m) => `<button type="button" data-m="${m}">${m ? nombre(m).slice(0, 3) : 'Portada'}<b></b></button>`).join('');
  for (const b of nav.children) {
    const m = Number(b.dataset.m), f = faltas(hoja(m).p, puntos(m).map((x) => x.ppp));
    b.className = f.length ? '' : 'lista'; b.title = f.length ? `Le falta: ${f.join(', ')}` : 'Lista';
    b.lastChild.textContent = f.length ? (f[0] === 'sin foto' ? 'vacía' : 'a medias') : '✓ lista';
    if (m === actual) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  }
}
function pintarPanel() {
  const { p } = hoja(), f = visibles(p);
  sel = Math.min(sel, f.length - 1);
  $('#tipos').innerHTML = Object.entries(TIPOS).map(([k, t]) => `<button type="button" data-t="${k}" aria-pressed="${k === tipo}">${t}</button>`).join('');
  $('#formas').innerHTML = Object.entries(FORMAS).map(([k, [, , t]]) => `<button type="button" data-f="${k}" aria-pressed="${k === p.forma}">${t}</button>`).join('');
  $('#huecos').innerHTML = f.map((x, i) => `<div class="hueco${i === sel && f.length > 1 ? ' sel' : ''}" data-h="${i}">
    <button type="button" class="mini" data-sel="${i}" aria-label="Elegir la foto ${i + 1}">${x ? `<img src="${esc(x.src)}=w200-h150-c" alt="" referrerpolicy="no-referrer">` : i + 1}</button>
    <div>${x ? `<input type="range" min="1" max="${MAX_ZOOM}" step="0.01" value="${x.fz}" aria-label="Zoom de la foto ${i + 1}"><p></p>` : '<p>Sin foto</p>'}</div>
    ${x ? `<button type="button" class="fuera" data-quitar="${i}" aria-label="Quitar la foto ${i + 1}">×</button>` : ''}</div>`).join('');
  $('#elegir').textContent = `${f[sel] ? 'Cambiar' : 'Elegir'} foto${f.length > 1 ? ` ${sel + 1}` : ''}`;
  if ($('#pie').value !== p.pie) $('#pie').value = p.pie;
  $('#permiso').checked = p.permiso; $('#cuenta').textContent = p.pie.length > PIE - 60 ? `${p.pie.length} de ${PIE}` : '';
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
      const r = await api(`/api/laminas/${ANYO}/${t}/${m}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pagina: leerPagina(h.p).pagina, v: h.v }) }), j = await r.json().catch(() => ({}));
      if (r.status === 409) { await choque(t, m); return; }
      if (!r.ok) throw new Error(j.error || `error ${r.status}`);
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
  const r = await api(`/api/laminas/${ANYO}/${t}`), j = await r.json();
  if (!r.ok) throw new Error(j.error);
  const antes = todo[t] || {}; todo[t] = {};
  for (const [m, { v, ...p }] of Object.entries(j.paginas)) todo[t][m] = { p, v };
  for (const [m, h] of Object.entries(antes)) if (h.sucia) todo[t][m] = { ...h, v: todo[t][m]?.v || 0 };
}
addEventListener('beforeunload', (e) => { if (pendientes().length) e.preventDefault(); });

// --------------------------------------------------------------- cambios
const ir = (m) => { actual = m; sel = 0; $('#salida').textContent = ''; pintar(); };
$('#meses').onclick = (e) => { const b = e.target.closest('button'); if (b) { ir(Number(b.dataset.m)); $('#meses [aria-current]').scrollIntoView({ block: 'nearest', inline: 'center' }); } };
$('#tipos').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b || b.dataset.t === tipo) return;
  try { if (!todo[b.dataset.t]) await cargar(b.dataset.t); tipo = b.dataset.t; ir(actual); } catch (err) { estado(`No se ha podido abrir: ${err.message}`); }
};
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
$('#permiso').onchange = (e) => { hoja().p.permiso = e.target.checked; pintarVista(); pintarMeses(); cambio(); };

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
const OTRO = 'otro', VOTADAS = 'votadas'; let abierto = 0, candidatas = [];
/** Los álbumes de las bajadas de ese mes (de cualquier año) y los que ya se han usado en estos calendarios. */
function albumes() {
  const usados = [...new Set(Object.values(todo).flatMap((l) => Object.values(l).flatMap((h) => h.p.fotos.filter(Boolean).map((f) => f.album))).filter(Boolean))];
  const vistos = new Set(), delMes = descensos.filter((d) => esAlbum(d.f) && (!actual || Number(d.d.slice(5, 7)) === actual) && !vistos.has(d.f) && vistos.add(d.f));
  const op = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`, de = (u) => { const d = descensos.find((x) => x.f === u); return d ? `${d.r} · ${d.d.slice(0, 4)}` : `…${u.slice(-8)}`; };
  return `${op('', 'Elige un álbum')}${candidatasDe().length ? op(VOTADAS, `Candidatas de los socios (${candidatasDe().length})`) : ''}${op(OTRO, 'Pegar un enlace de Google Fotos')}
    ${usados.length ? `<optgroup label="Ya usados en el calendario">${usados.map((u) => op(u, de(u))).join('')}</optgroup>` : ''}
    <optgroup label="${actual ? `Bajadas de ${nombre(actual).toLowerCase()}` : 'Todas las bajadas'}">${delMes.map((d) => op(d.f, `${d.r}${d.s ? ` · ${d.s}` : ''} · ${d.d.slice(0, 4)}`)).join('')}</optgroup>`;
}
/** Las aceptadas de este calendario y mes, de más a menos votadas. */
const candidatasDe = () => candidatas.filter((f) => f.estado === 'si' && f.tipo === tipo && f.mes === actual);
async function abrirFotos() {
  try { const r = await api('/api/calfotos/equipo'); if (r.ok) candidatas = (await r.json()).fotos; } catch { /* sin candidatas, quedan los álbumes */ }
  const n = visibles(hoja().p).length;
  $('#fotos-t').textContent = `${nombre(actual)}${n > 1 ? ` · foto ${sel + 1}` : ''}`;
  $('#album').innerHTML = albumes(); $('#album').value = ''; $('#otro').hidden = $('#ver').hidden = true; $('#rejilla').innerHTML = ''; $('#aviso').textContent = '';
  $('#fotos').showModal();
  if (candidatasDe().length) { $('#album').value = VOTADAS; verCandidatas(); }
}
const verCandidatas = () => { abierto++; enseñar(candidatasDe().map((f) => ({ u: f.src, w: f.w, h: f.h, id: f.id, votos: f.votos, antes: f.antes })), ''); };
async function verAlbum(u) {
  const turno = ++abierto; $('#rejilla').innerHTML = ''; $('#aviso').textContent = 'Abriendo el álbum…';
  let a;
  try { a = await (await fetch(`/api/album?v=2&u=${encodeURIComponent(u)}`)).json(); } catch { a = { error: 'sin conexión' }; }
  if (turno !== abierto) return;
  enseñar((a.photos || []).filter((f) => !f.v), u, a.error);
}
function enseñar(fotos, u, error) {
  // La resolución que daría cada una en el hueco elegido, sin zoom. Primero las que valen, en el orden del álbum.
  const el = lamina(actual).find((x) => x.i === sel), ppp = (f) => Math.round(25.4 / encaje({ ...el, fz: 1 }, f.w, f.h).k);
  const l = fotos.map((f) => ({ ...f, n: ppp(f) })), sirven = l.filter((f) => f.n >= MINIMA), resto = l.length - sirven.length;
  $('#aviso').textContent = error ? `No se ha podido abrir: ${error}.` : !l.length ? 'No hay fotos.' : `${sirven.length} de ${l.length} fotos tienen tamaño para este hueco.${resto ? ' Las demás no salen.' : ''}`;
  $('#rejilla').innerHTML = sirven.map((f) => `<button type="button" data-u="${esc(f.u)}" data-w="${f.w}" data-h="${f.h}" data-id="${f.id || ''}" aria-label="Foto de ${f.w} por ${f.h}"><img loading="lazy" src="${esc(f.u)}=w400-h300-c" alt="" referrerpolicy="no-referrer">${f.votos != null || f.n < JUSTA ? `<span>${[f.votos != null && `♥ ${f.votos}`, f.antes && `ya en ${esc(f.antes)}`, f.n < JUSTA && 'justa'].filter(Boolean).join(' · ')}</span>` : ''}</button>`).join('');
  $('#rejilla').dataset.album = u;
}
$('#elegir').onclick = abrirFotos;
$('#cerrar').onclick = () => $('#fotos').close();
$('#album').onchange = (e) => { const u = e.target.value; $('#otro').hidden = $('#ver').hidden = u !== OTRO; if (u === OTRO) $('#enlace').focus(); else if (u === VOTADAS) verCandidatas(); else if (u) verAlbum(u); };
$('#abrir').onsubmit = (e) => { e.preventDefault(); const u = $('#enlace').value.trim(); if (esAlbum(u)) verAlbum(u); else $('#aviso').textContent = 'Pega el enlace para compartir de un álbum de Google Fotos.'; };
$('#rejilla').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const { p } = hoja(); while (p.fotos.length <= sel) p.fotos.push(null);
  p.fotos[sel] = { src: b.dataset.u, w: Number(b.dataset.w), h: Number(b.dataset.h), fx: 0.5, fy: 0.5, fz: 1, album: $('#rejilla').dataset.album };
  const c = candidatas.find((x) => x.id === Number(b.dataset.id));
  if (c && !p.pie) p.pie = [c.pie, c.autor && `Foto: ${c.autor}`].filter(Boolean).join('. ').slice(0, PIE);
  p.permiso = false; // el permiso era de la foto anterior
  $('#fotos').close(); pintar(); cambio();
};

// --------------------------------------------------------------- descargar
const bajar = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); };
/** Las fotos de estas láminas, al tamaño que pide la imprenta (300 ppp) y nunca más grandes que la original. */
async function traer(laminas, avisar) {
  const ancho = {};
  for (const { m, L } of laminas) for (const e of L) if (e.t === 'img' && e.src !== SELLO) { const [w, h] = medidas(hoja(m).p)[e.src], q = Math.ceil(Math.min(w, encaje(e, w, h).w / 25.4 * 300)); ancho[e.src] = Math.max(ancho[e.src] || 100, q); }
  const lista = Object.entries(ancho), out = {};
  for (const [i, [u, w]] of lista.entries()) {
    avisar(`Trayendo la foto ${i + 1} de ${lista.length}…`);
    const r = await api(`/api/laminas/foto?u=${encodeURIComponent(u)}&w=${w}`);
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
  const t = tipo, laminas = Array.from({ length: 13 }, (_, m) => ({ m, L: lamina(m) })), mal = laminas.filter(({ m, L }) => faltas(hoja(m).p, puntos(m, L).map((x) => x.ppp)).length);
  const fotos = await traer(laminas, di), imagenes = {};
  di('Montando el PDF…');
  for (const [u, b] of Object.entries(fotos)) imagenes[u] = new Uint8Array(await b.arrayBuffer());
  const letra = async (n) => (await fetch(`/vendor/open-sans/open-sans-${n}.ttf`)).arrayBuffer();
  const [{ aPdf }, regular, negrita] = await Promise.all([import('./pdf.js'), letra(400), letra(700)]);
  const pdf = await aPdf(laminas.map((x) => x.L), { regular, negrita, imagenes, titulo: `Calendario Packrafting.cat ${ANYO} · ${TIPOS[t]}` });
  bajar(new Blob([pdf], { type: 'application/pdf' }), `calendario-${ANYO}-${t}${mal.length ? '-BORRADOR' : ''}.pdf`);
  return mal.length ? `Descargado como borrador. Faltan cosas en: ${mal.map(({ m }) => nombre(m).toLowerCase()).join(', ')}.` : 'PDF de imprenta descargado: 13 láminas A3 con 3 mm de sangrado.';
});
$('#jpg').onclick = (e) => sacar(e.target, async (di) => {
  const m = actual, t = tipo, L = lamina(m), fotos = await traer([{ m, L }], di), imagenes = {};
  di('Montando la imagen…');
  for (const [u, b] of Object.entries(fotos)) { const i = new Image(); i.src = URL.createObjectURL(b); await i.decode(); imagenes[u] = i; }
  const { aJpg } = await import('./lienzo.js'), jpg = await aJpg(L, imagenes);
  Object.values(imagenes).forEach((i) => URL.revokeObjectURL(i.src));
  bajar(jpg, `calendario-${ANYO}-${t}-${String(m).padStart(2, '0')}-${nombre(m).toLowerCase()}.jpg`);
  return 'Imagen A3 a 300 ppp descargada.';
});

gate('calendario', async () => {
  const datos = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`no se ha podido leer ${u}`); return r.json(); };
  let ev;
  [ev, festivos, descensos] = await Promise.all([datos('/data/eventos.json'), datos(`./festivos-${ANYO}.json`), datos('/data/calendar.json'), cargar(tipo), document.fonts.load('400 20px "Open Sans"'), document.fonts.load('700 20px "Open Sans"')]);
  descensos = descensos.flatMap((d) => [d.f || []].flat().map((f, i, l) => ({ ...d, f, s: [d.s, l.length > 1 && `álbum ${i + 1}`].filter(Boolean).join(' · ') })));
  eventos = conPais(ev); $('main').hidden = false; estado(''); pintar();
});
