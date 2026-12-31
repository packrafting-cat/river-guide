// Revisar las fotos candidatas del calendario, añadir álbumes, ver los votos y llevar los pedidos de los socios.
import { api, can, gate } from '/admin/session.js?v=1';
import { ENTREGA, MAX, MESES, TIPOS, conjunta, corto, mesDe, talla, tipoDe } from '/js/calendario-fotos-modelo.js';
import { esAlbum } from '../paginas.js';
import { CAMPO, montarPersonas } from './personas.js';

const $ = (s) => document.querySelector(s), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ESTADO = { nueva: 'Por revisar', si: 'Aceptadas', no: 'Descartadas' }, LOTE = 60;
const nombre = (m) => (m ? MESES[m - 1] : 'Portada'), meses = (v) => Array.from({ length: 13 }, (_, i) => (i + 1) % 13).map((m) => `<option value="${m}"${m === v ? ' selected' : ''}>${nombre(m)}</option>`).join('');
let D = { fotos: [], pies: [] }, vista = 'fotos', filtro = { estado: 'nueva', tipo: '', mes: '' }, tope = LOTE, lote = null;
const di = (t, mal) => { $('#msg').textContent = t; $('#msg').className = mal ? 'mal' : ''; };
async function pedir(path, method = 'GET', body) {
  const r = await api(`/api/calfotos/${path}`, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `error ${r.status}`);
  return j;
}
const elegidas = () => D.fotos.filter((f) => f.estado === filtro.estado && (!filtro.tipo || f.tipo === filtro.tipo) && (filtro.mes === '' || f.mes === Number(filtro.mes)));

const rotulo = (f) => (f.vista ? '✨ Otra descripción' : '✨ Describir con IA'), sinVista = () => elegidas().filter((f) => !f.vista && f.estado !== 'no');
const textoLote = () => (lote ? `Parar (${lote.van} de ${lote.de})` : `✨ Describir con IA las ${sinVista().length} que faltan`);

function ficha(f) {
  const pies = D.pies.filter((p) => p.foto === f.id && p.texto !== f.pie);
  return `<li class="ficha" data-id="${f.id}"><a href="${esc(f.src)}=w2400" target="_blank" rel="noopener noreferrer"><img src="${esc(f.src)}=w600" alt="" loading="lazy" referrerpolicy="no-referrer"></a><div class="cuerpo">
    <p><span class="votos">♥ ${f.votos}</span> · ${f.t ? new Date(f.t).toLocaleDateString('es-ES', { timeZone: 'UTC', month: 'short', year: 'numeric' }) : 'sin fecha'}${talla(f) === 'media' ? ' · solo para media lámina' : ''}${f.antes ? ` · ya salió en ${esc(f.antes)}` : ''}${f.socio ? `<br>La propone ${esc(f.de || 'un socio')}` : ''}</p>
    <div class="dos"><select data-k="tipo" aria-label="Calendario">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}"${k === f.tipo ? ' selected' : ''}>${t}</option>`).join('')}</select><select data-k="mes" aria-label="Mes">${meses(f.mes)}</select></div>
    <input data-k="autor" maxlength="${MAX.autor}" value="${esc(f.autor)}" placeholder="De quién es la foto" aria-label="De quién es la foto" ${CAMPO}><textarea data-k="pie" rows="2" maxlength="${MAX.pie}" placeholder="Pie: quién sale y qué río" aria-label="Pie">${esc(f.pie)}</textarea>
    ${pies.map((p) => `<button type="button" class="uso" data-pie="${esc(p.texto)}">Usar: «${esc(p.texto)}»${p.de ? ` · ${esc(p.de)}` : ''}</button>`).join('')}
    <div class="vista"><textarea data-k="vista" rows="2" maxlength="${MAX.vista}" placeholder="Qué se ve en la foto" aria-label="Qué se ve en la foto, solo para el equipo">${esc(f.vista)}</textarea><p><button type="button" data-ia>${rotulo(f)}</button><button type="button" data-al-pie${f.vista ? '' : ' hidden'}>Añadir al pie</button></p></div>
    <div class="acts">${f.estado !== 'si' ? '<button type="button" class="si" data-e="si">Aceptar</button>' : ''}${f.estado !== 'no' ? '<button type="button" data-e="no">Descartar</button>' : ''}</div></div></li>`;
}
function pintarFotos() {
  const l = elegidas(), n = (e) => D.fotos.filter((f) => f.estado === e).length;
  $('#view').innerHTML = `<details${D.fotos.length ? '' : ' open'}><summary>Añadir un álbum</summary><form id="album"><div class="filtros"><label>Enlace de Google Fotos<input name="u" type="url" required placeholder="https://photos.app.goo.gl/…"></label><label>Para<select name="tipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label><label>De quién son (si son de una sola persona)<input name="autor" maxlength="${MAX.autor}" ${CAMPO}></label><label>Al añadirlas<select name="estado"><option value="nueva">Dejarlas por revisar</option><option value="si">Aceptarlas ya, los socios las verán</option></select></label></div><button class="go">Añadir las que sirvan para imprimir</button><p class="nota">Cada foto va al mes en que se hizo. Antes de aceptarlas, comprueba el permiso de quien las hizo y de quien sale; con menores, el escrito de sus tutores.</p></form></details>
    <div class="filtros"><label>Estado<select data-f="estado">${Object.entries(ESTADO).map(([k, t]) => `<option value="${k}"${k === filtro.estado ? ' selected' : ''}>${t} (${n(k)})</option>`).join('')}</select></label><label>Calendario<select data-f="tipo"><option value="">Los dos</option>${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}"${k === filtro.tipo ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label>Mes<select data-f="mes"><option value="">Todos</option>${meses(filtro.mes === '' ? -1 : Number(filtro.mes))}</select></label></div>
    <div class="lote"><p class="nota">${l.length} ${l.length === 1 ? 'foto' : 'fotos'}${l.length ? ', de más a menos votadas' : ''}.</p>${lote || sinVista().length > 1 ? `<button type="button" id="todas">${textoLote()}</button>` : ''}</div><ul class="lista">${l.slice(0, tope).map(ficha).join('')}</ul>${l.length > tope ? '<p><button type="button" id="mas">Ver más</button></p>' : ''}`;
}
async function pintarPedidos() {
  const [{ pedidos, pago, versiones }, av] = await Promise.all([pedir('pedidos'), pedir('avisos')]), van = pedidos.filter((p) => conjunta(p.entrega)), suma = (k) => van.reduce((n, p) => n + p[k], 0), cuantos = (e) => pedidos.filter((p) => p.entrega === e).length;
  if (vista !== 'pedidos') return;
  // Cuántos de cada versión, solo si hay más de una: es lo que hay que pasar a la imprenta.
  const hay = (k) => versiones.filter((v) => tipoDe(v.clave) === k), dice = (p, k) => { const v = hay(k).find((x) => x.clave === p.versiones[k]); return v ? corto(v) : 'sin elegir'; };
  const reparto = Object.keys(TIPOS).filter((k) => hay(k).length > 1 && suma(k)).map((k) => `<p>${TIPOS[k]}: ${[...hay(k).map(corto), 'sin elegir'].map((t) => [t, van.reduce((n, p) => n + (dice(p, k) === t ? p[k] : 0), 0)]).filter(([, n]) => n).map(([t, n]) => `<b>${n}</b> de «${esc(t)}»`).join(' · ').replace('de «sin elegir»', 'sin elegir versión')}</p>`).join('');
  const celda = (p, k) => `${p[k]}${p[k] && hay(k).length > 1 ? `<br><small>${esc(dice(p, k))}</small>` : ''}`;
  $('#view').innerHTML = `<h2>Pedido conjunto: ${suma('packrafters')} de Packrafters y ${suma('paisajes')} de Paisajes</h2>${reparto}<p class="nota">Además, ${cuantos('casa')} lo piden a casa por su cuenta y ${cuantos('solo')} solo participan.</p>
    <div class="tabla"><table><thead><tr><th>Socio</th><th class="n">Packr.</th><th class="n">Pais.</th><th>Entrega</th><th>Dado</th></tr></thead><tbody>${van.map((p) => `<tr><td>${esc(p.de || '—')}</td><td class="n">${celda(p, 'packrafters')}</td><td class="n">${celda(p, 'paisajes')}</td><td>${esc(p.encuentro || ENTREGA[p.entrega][0])}</td><td><input type="checkbox" data-uid="${esc(p.uid)}"${p.entregado ? ' checked' : ''} aria-label="Entregado a ${esc(p.de)}"></td></tr>`).join('') || '<tr><td colspan="5">Todavía no hay ninguno.</td></tr>'}</tbody></table></div>
    <form id="pago"><label>Cómo hacer la aportación <small>IBAN, Bizum y concepto. Solo lo ven los socios que han entrado.</small><textarea rows="4" maxlength="600">${esc(pago)}</textarea></label><p><button class="go">Guardar</button></p></form>
    <h2>Avisar a los socios</h2><p class="nota">Sale solo en la campana de quien tiene cuenta de socio (ahora, ${av.socios}). No es un push ni un email: lo ven al entrar en la guía. Cada aviso se envía una sola vez.</p>
    ${['votar', 'acabado'].map((k) => `<div class="aviso"><p><b>${esc(av.textos[k].title)}</b><br>${esc(av.textos[k].body)}</p>${av[k] ? `<p class="nota">✓ Enviado el ${new Date(av[k]).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>` : `<button type="button" data-aviso="${k}">Enviar</button>`}</div>`).join('')}`;
}
async function pintar() {
  $('#vistas').innerHTML = [['fotos', 'Fotos'], ...(can('compras') ? [['pedidos', 'Pedidos y avisos']] : [])].map(([k, t]) => `<button type="button" data-v="${k}" aria-pressed="${k === vista}">${t}</button>`).join('');
  if (vista === 'fotos') pintarFotos(); else { try { await pintarPedidos(); } catch (e) { di(e.message, true); } }
}
const cambiar = async (id, b) => { try { await pedir('equipo', 'PUT', { ids: [id], ...b }); Object.assign(D.fotos.find((f) => f.id === id), b); di('✓ Guardado'); return true; } catch (e) { di(`No se ha guardado: ${e.message}`, true); return false; } };

/** Lleva a la ficha, si está pintada, lo que ha cambiado en la descripción. */
function verVista(f) {
  const li = $(`.ficha[data-id="${f.id}"]`); if (!li) return;
  li.querySelector('[data-k=vista]').value = f.vista; li.querySelector('[data-ia]').textContent = rotulo(f); li.querySelector('[data-al-pie]').hidden = !f.vista;
}
async function describir(f, otra = false) { f.vista = (await pedir('describir', 'POST', { id: f.id, otra })).vista; verVista(f); }
/** De una en una, para poder parar. A la tercera seguida que falla se para sola: será el cupo diario. */
async function describirTodas() {
  const l = sinVista(), yo = lote = { van: 0, de: l.length }; let bien = 0, seguidas = 0, error = '';
  const boton = () => { const b = $('#todas'); if (b) b.textContent = textoLote(); };
  di(''); boton();
  for (const f of l) {
    if (yo.parar || seguidas === 3) break;
    if (!f.vista) try { await describir(f); bien++; seguidas = 0; } catch (e) { error = e.message; seguidas++; }
    yo.van++; boton();
  }
  lote = null; if (vista === 'fotos') { boton(); if ($('#todas') && !sinVista().length) $('#todas').remove(); }
  di(`${bien} ${bien === 1 ? 'descrita' : 'descritas'}.${error ? ` Alguna no ha salido: ${error}` : ''}`, !!error);
}

$('#vistas').onclick = (e) => { const b = e.target.closest('button'); if (b) { vista = b.dataset.v; di(''); pintar(); } };
$('#view').addEventListener('click', async (e) => {
  const b = e.target.closest('button'), li = e.target.closest('.ficha'); if (!b) return;
  if (b.dataset.aviso) {
    if (!b.dataset.seguro) { b.dataset.seguro = 1; b.textContent = 'Toca otra vez para enviarlo'; setTimeout(() => { delete b.dataset.seguro; b.textContent = 'Enviar'; }, 5000); return; }
    b.disabled = true;
    try { const r = await pedir('avisos', 'POST', { clase: b.dataset.aviso }); await pintarPedidos(); di(`✓ Enviado a ${r.socios} ${r.socios === 1 ? 'cuenta' : 'cuentas'} de socio.`); } catch (x) { di(x.message, true); b.disabled = false; }
    return;
  }
  if (b.id === 'mas') { tope += LOTE; pintarFotos(); return; }
  if (b.id === 'todas') { if (lote) { lote.parar = true; b.textContent = 'Parando…'; } else await describirTodas(); return; }
  if (!li) return;
  const id = Number(li.dataset.id), f = D.fotos.find((x) => x.id === id);
  if (b.dataset.ia !== undefined) {
    b.disabled = true; b.textContent = 'Mirando la foto…';
    try { await describir(f, !!f.vista); di(''); } catch (x) { di(x.message, true); } finally { b.disabled = false; b.textContent = rotulo(f); }
  }
  if (b.dataset.alPie !== undefined) {
    const pie = [f.pie.replace(/[.\s]+$/, ''), f.vista].filter(Boolean).join('. ');
    if (f.pie.includes(f.vista)) di('Ya está en el pie.');
    else if (pie.length > MAX.pie) di(`No cabe: el pie admite ${MAX.pie} caracteres y serían ${pie.length}. Acorta la descripción.`, true);
    else if (await cambiar(id, { pie })) li.querySelector('[data-k=pie]').value = pie;
  }
  if (b.dataset.e) { b.disabled = true; if (await cambiar(id, { estado: b.dataset.e })) li.remove(); else b.disabled = false; }
  if (b.dataset.pie && await cambiar(id, { pie: b.dataset.pie })) { li.querySelector('[data-k=pie]').value = b.dataset.pie; b.remove(); }
});
$('#view').addEventListener('change', async (e) => {
  const t = e.target, li = t.closest('.ficha');
  if (t.dataset.f) { filtro[t.dataset.f] = t.value; tope = LOTE; pintarFotos(); return; }
  if (li && t.dataset.k) {
    const f = D.fotos.find((x) => x.id === Number(li.dataset.id)), k = t.dataset.k, v = k === 'mes' ? Number(t.value) : t.value.trim();
    if (f[k] !== v && await cambiar(f.id, { [k]: v }) && k === 'vista') verVista(f);
  }
  if (t.dataset.uid) { try { await pedir('pedidos', 'PUT', { uid: t.dataset.uid, entregado: t.checked }); di('✓ Guardado'); } catch (x) { t.checked = !t.checked; di(x.message, true); } }
});
$('#view').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, b = e.submitter;
  if (f.id === 'pago') { try { await pedir('pedidos', 'PUT', { pago: f.querySelector('textarea').value }); di('✓ Guardado'); } catch (x) { di(x.message, true); } return; }
  const x = f.elements, u = x.u.value.trim();
  if (!esAlbum(u)) { di('Pega el enlace para compartir de un álbum de Google Fotos.', true); return; }
  if (b) b.disabled = true; di('Abriendo el álbum…');
  try {
    const a = await (await fetch(`/api/album?todas=1&v=3&u=${encodeURIComponent(u)}`)).json();
    if (a.error) throw new Error(a.error);
    const fotos = (a.photos || []).filter((p) => !p.v), estado = x.estado.value;
    const r = await pedir('equipo', 'POST', { fotos: fotos.map((p) => ({ src: p.u, w: p.w, h: p.h, t: p.t, mes: mesDe(p.t) })), tipo: x.tipo.value, album: u, autor: x.autor.value, estado });
    D = await pedir('equipo'); filtro = { estado, tipo: '', mes: '' }; pintarFotos();
    di(`${r.nuevas} añadidas${r.repetidas ? `, ${r.repetidas} ya estaban` : ''}${r.fuera ? ` y ${r.fuera} son pequeñas para imprimir` : ''}.`);
  } catch (err) { di(`No se ha añadido: ${err.message}`, true); } finally { if (b) b.disabled = false; }
});
montarPersonas({ leer: async () => (await pedir('personas')).personas, usados: () => [...new Set(D.fotos.map((f) => f.autor).filter(Boolean))] });
gate('calendario', async () => { D = await pedir('equipo'); if (!D.fotos.some((f) => f.estado === 'nueva')) filtro.estado = 'si'; $('main').hidden = false; await pintar(); });
