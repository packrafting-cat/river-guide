// /calendario-2027/: los socios votan las fotos, proponen las suyas, completan los pies y piden su calendario.
import { call, login, supported } from '/js/passkey.js?v=1';
import { dataNote } from '/js/aviso-datos.js?v=1';
import { CIERRE, ENTREGA, MAX, MESES, PEDIDOS, TIPOS, conjunta, mesDe, talla } from '/js/calendario-fotos-modelo.js';

const $ = (s) => document.querySelector(s), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dia = (d) => `${Number(d.slice(8))} de ${MESES[Number(d.slice(5, 7)) - 1].toLowerCase()}`, nombreMes = (m) => (m ? MESES[m - 1] : 'Portada');
const img = (f, s) => `<img src="${esc(f.src || f.u)}=${s}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
let D = null, tipo = 'packrafters', mes = 1, encuentros = [], elegidas = new Map(), album = null;

let reloj = 0;
const avisar = (t, mal) => { const m = $('#msg'); m.textContent = t; m.className = t ? (mal ? 'bad' : 'good') : ''; clearTimeout(reloj); if (t) reloj = setTimeout(() => { m.textContent = ''; }, mal ? 9000 : 5000); };
async function api(path = '', method = 'GET', body) {
  const r = await fetch(`/api/calfotos${path}`, { method, cache: 'no-store', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'No ha funcionado. Vuelve a probar.'), { code: j.code });
  return j;
}

// ------------------------------------------------------------- entrar
function puerta(t = '') {
  $('#view').innerHTML = `<section class="cf-box"><h2>Entra en tu cuenta de socio</h2><p>Aquí los socios de Packrafting.cat eligen las fotos del calendario.</p><p class="bad" role="alert"${t ? '' : ' hidden'}>${esc(t)}</p>
    <p class="cf-acts">${supported() ? '<button type="button" class="btn primary" id="in">Entrar</button>' : ''}<a class="btn" href="/mi/#cuenta">Crear una cuenta</a></p></section>`;
  if ($('#in')) $('#in').onclick = async (e) => { e.target.disabled = true; try { await login(); await entrar(); } catch (x) { puerta(x.message); } };
}
async function entrar() {
  const { account } = await call('me');
  if (!account) return puerta();
  document.dispatchEvent(new CustomEvent('rg:cuenta', { detail: account }));
  try { D = await api(); } catch (e) {
    if (e.code === 'entrar') return puerta();
    if (e.code !== 'socio') throw e;
    $('#view').innerHTML = '<section class="cf-box"><h2>Esta página es para socios</h2><p>Si ya eres socio, tu cuenta todavía no está enlazada: escríbenos y lo arreglamos.</p><p class="cf-acts"><a class="btn primary" href="mailto:info@packrafting.cat?subject=Calendario%202027">Escribir a info@packrafting.cat</a></p></section>';
    return undefined;
  }
  const ev = await fetch('/data/eventos.json').then((r) => r.json()).catch(() => []);
  encuentros = ev.filter((e) => e.own && e.country === 'ES' && e.start > '2027-01-20' && ['confirmed', 'estimated'].includes(e.status)).map((e) => `${e.name} (${dia(e.start)}${e.status === 'estimated' ? ', por confirmar' : ''})`.slice(0, MAX.encuentro));
  mes = primero(); pintar();
  if (location.hash === '#pago') $('#pedido').scrollIntoView();
  return undefined;
}

// ------------------------------------------------------------- fotos
const del = (t, m) => D.fotos.filter((f) => f.tipo === t && f.mes === m && f.estado === 'si');
/** Se abre en el primer mes con fotos en el que aún no se ha votado. */
const primero = () => { const con = Array.from({ length: 13 }, (_, i) => (i + 1) % 13).filter((m) => del(tipo, m).length); return con.find((m) => !del(tipo, m).some((f) => f.voto)) ?? con[0] ?? 1; };
function tarjeta(f) {
  const pie = f.mipie || f.pie, abierto = D.cierre.votos;
  return `<li class="cf-foto${f.voto ? ' si' : ''}" data-id="${f.id}"><button type="button" class="cf-ver" aria-label="Ver la foto en grande">${img(f, 'w800')}</button>
    <button type="button" class="cf-voto" aria-pressed="${!!f.voto}"${abierto ? '' : ' disabled'}><span aria-hidden="true">${f.voto ? '♥' : '♡'}</span> ${f.voto ? 'Me gusta' : 'Votar'}</button>
    <div class="cf-pie"><p>${pie ? esc(pie) : '<i>¿Quién sale? ¿Qué río es?</i>'}${f.mipie ? ' <small>· tu texto, por revisar</small>' : ''}</p>${f.autor ? `<p class="meta">Foto: ${esc(f.autor)}</p>` : ''}${f.antes ? `<p class="meta">Ya salió en el de ${esc(f.antes)}</p>` : ''}
    ${abierto ? `<button type="button" class="btn-link" data-pie>${pie ? 'Corregir' : 'Lo sé, lo escribo'}</button>` : ''}</div></li>`;
}
const cuenta = (m) => { const l = del(tipo, m); return l.length ? `${l.filter((f) => f.voto).length ? '♥ ' : ''}${l.length}` : '–'; };
function pintarFotos() {
  const l = del(tipo, mes);
  $('#lista').innerHTML = l.length ? l.map(tarjeta).join('') : `<li class="cf-nada">Todavía no hay fotos de ${nombreMes(mes).toLowerCase()}. ¿Tienes alguna? Propónla aquí abajo.</li>`;
  $('#meses').innerHTML = Array.from({ length: 13 }, (_, i) => (i + 1) % 13).map((m) => `<button type="button" data-m="${m}"${m === mes ? ' aria-current="true"' : ''} aria-label="${nombreMes(m)}, ${del(tipo, m).length} fotos">${m ? nombreMes(m).slice(0, 3) : 'Portada'}<b>${cuenta(m)}</b></button>`).join('');
  $('#tipos').innerHTML = Object.entries(TIPOS).map(([k, t]) => `<button type="button" data-t="${k}" aria-pressed="${k === tipo}">${t}</button>`).join('');
}
function pintar() {
  const v = D.cierre.votos, p = D.cierre.pedidos;
  $('#view').innerHTML = `<p class="cf-plazo">${v ? `Puedes votar, proponer y cambiar de idea hasta el <b>${dia(CIERRE)}</b>. Los votos orientan; la selección final la hace el equipo.` : 'El plazo para votar ha terminado. ¡Gracias a todos!'}</p>
    ${D.acabados.length ? '<p class="cf-acts"><a class="btn primary" href="/calendario-2027/mio/">📅 Descargar el calendario o hacerte el tuyo</a></p>' : ''}
    <section><div class="seg" id="tipos" role="group" aria-label="Qué calendario"></div><nav id="meses" class="cf-meses" aria-label="Meses"></nav><ul id="lista" class="cf-lista"></ul></section>
    <section class="cf-box" id="propias"></section><section class="cf-box" id="pedido"></section>`;
  pintarFotos(); pintarPropias(); pintarPedido(p);
}
$('#view').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.t) { tipo = b.dataset.t; mes = primero(); pintarFotos(); return; }
  if (b.dataset.m !== undefined) { mes = Number(b.dataset.m); pintarFotos(); $('#meses [aria-current]').scrollIntoView({ block: 'nearest', inline: 'center' }); return; }
  const li = b.closest('.cf-foto'); if (!li) return;
  const f = D.fotos.find((x) => x.id === Number(li.dataset.id));
  if (b.classList.contains('cf-ver')) { grande(f); return; }
  if (b.classList.contains('cf-voto')) {
    f.voto = f.voto ? 0 : 1; b.setAttribute('aria-pressed', String(!!f.voto)); b.innerHTML = `<span aria-hidden="true">${f.voto ? '♥' : '♡'}</span> ${f.voto ? 'Me gusta' : 'Votar'}`; li.classList.toggle('si', !!f.voto); $(`#meses [data-m="${f.mes}"] b`).textContent = cuenta(f.mes);
    try { await api(`/voto/${f.id}`, 'PUT', { si: !!f.voto }); avisar(''); } catch (x) { f.voto = f.voto ? 0 : 1; pintarFotos(); avisar(x.message, true); }
  } else if (b.dataset.pie !== undefined) {
    const d = li.querySelector('.cf-pie');
    d.innerHTML = `<form><label>Quién sale, qué río y de quién es la foto<textarea rows="3" maxlength="${MAX.pie}">${esc(f.mipie || f.pie)}</textarea></label><p class="cf-acts"><button class="btn primary">Enviar</button><button type="button" class="btn" data-no>Cancelar</button></p></form>`;
    d.querySelector('textarea').focus(); d.querySelector('[data-no]').onclick = pintarFotos;
    d.querySelector('form').onsubmit = async (ev) => { ev.preventDefault(); const t = d.querySelector('textarea').value.trim(); try { await api(`/pie/${f.id}`, 'PUT', { pie: t }); f.mipie = t; pintarFotos(); avisar('Gracias. El equipo lo revisará.'); } catch (x) { avisar(x.message, true); } };
  }
});
function grande(f) {
  const d = document.createElement('dialog'); d.className = 'cf-grande';
  d.innerHTML = `${img(f, 'w1800-h1400')}<button type="button" class="btn">Cerrar</button>`;
  document.body.append(d); d.onclick = () => d.close(); d.onclose = () => d.remove(); d.showModal();
}

// ------------------------------------------------------------- proponer
function pintarPropias() {
  const mias = D.fotos.filter((f) => f.mia), quedan = MAX.propias - mias.length, ESTADO = { nueva: 'Por revisar', si: 'Aceptada', no: 'No elegida' };
  $('#propias').innerHTML = `<h2>Propón tus fotos</h2><p>De packraft o de paisajes de río, mejor apaisadas y en tamaño original. Hasta ${MAX.propias} por persona.</p>
    ${mias.length ? `<ul class="cf-mias">${mias.map((f) => `<li>${img(f, 'w300-h220-c')}<span>${nombreMes(f.mes)} · ${ESTADO[f.estado]}</span><button type="button" class="btn-link" data-quitar="${f.id}">Retirar</button></li>`).join('')}</ul>` : ''}
    ${!D.cierre.votos ? '' : quedan > 0 ? `<form id="alb"><label>Enlace de tu álbum de Google Fotos<input type="url" inputmode="url" placeholder="https://photos.app.goo.gl/…" required></label><p class="meta">En Google Fotos: abre el álbum, «Compartir», «Crear enlace» y pégalo aquí.</p><button class="btn primary">Ver mis fotos</button></form><div id="elige"></div>` : '<p class="meta">Ya has propuesto todas las que caben. Retira alguna para cambiarla.</p>'}`;
  $('#propias').querySelectorAll('[data-quitar]').forEach((b) => { b.onclick = async () => { b.disabled = true; try { await api(`/propias/${b.dataset.quitar}`, 'DELETE'); D.fotos = D.fotos.filter((f) => f.id !== Number(b.dataset.quitar)); pintarPropias(); pintarFotos(); avisar('Foto retirada.'); } catch (x) { avisar(x.message, true); b.disabled = false; } }; });
  if ($('#alb')) $('#alb').onsubmit = abrir;
}
async function abrir(e) {
  e.preventDefault();
  const u = e.target.querySelector('input').value.trim(), z = $('#elige'); elegidas = new Map(); z.innerHTML = '<p>Abriendo el álbum…</p>';
  let a; try { a = await (await fetch(`/api/album?v=3&u=${encodeURIComponent(u)}`)).json(); } catch { a = { error: 'sin conexión' }; }
  const todas = (a.photos || []).filter((f) => !f.v), l = todas.filter((f) => talla(f) !== 'no').map((f, i) => ({ ...f, i })), quedan = MAX.propias - D.fotos.filter((f) => f.mia).length;
  if (a.error || !l.length) { z.innerHTML = `<p class="bad">${a.error ? `No se ha podido abrir: ${esc(a.error)}. Comprueba que el enlace es de compartir.` : todas.length ? 'Las fotos de este álbum son demasiado pequeñas para imprimirlas. Prueba con las originales, no con las que llegan por WhatsApp.' : 'El álbum no tiene fotos.'}</p>`; return; }
  album = { u, l };
  z.innerHTML = `<p>Toca las que quieras proponer (hasta ${quedan}).${todas.length > l.length ? ` ${todas.length - l.length} no salen porque son pequeñas para imprimir.` : ''}</p>
    <div class="cf-rejilla">${l.map((f) => `<button type="button" data-i="${f.i}" aria-pressed="false" aria-label="Foto ${f.i + 1}">${img(f, 'w300-h220-c')}</button>`).join('')}</div>
    <form id="manda" hidden><div class="cf-dos"><label>Para qué calendario<select name="tipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label>Mes<select name="mes"><option value="">El de cada foto</option>${MESES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}<option value="0">Portada</option></select></label></div>
      <label>¿De quién son las fotos?<input name="autor" maxlength="${MAX.autor}" required placeholder="Nombre y apellido de quien las hizo"></label>
      <label class="check"><input type="checkbox" name="permiso" required> Quien las hizo y las personas que se reconocen están de acuerdo en que salgan en el calendario, impreso y en la web<small>Si sale algún menor, hace falta el permiso escrito de sus tutores.</small></label>
      ${dataNote('calendario')}<button class="btn primary">Proponer</button></form>`;
  z.querySelector('.cf-rejilla').onclick = (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const f = l[Number(b.dataset.i)];
    if (elegidas.has(f.i)) elegidas.delete(f.i); else if (elegidas.size < quedan) elegidas.set(f.i, f); else { avisar(`Puedes proponer ${quedan} más.`, true); return; }
    b.setAttribute('aria-pressed', String(elegidas.has(f.i))); $('#manda').hidden = !elegidas.size; $('#manda button').textContent = `Proponer ${elegidas.size} ${elegidas.size === 1 ? 'foto' : 'fotos'}`;
  };
  $('#manda').onsubmit = async (ev) => {
    ev.preventDefault(); const f = ev.target.elements, b = ev.submitter, m = f.mes.value;
    const l2 = [...elegidas.values()].map((x) => ({ src: x.u, w: x.w, h: x.h, t: x.t, mes: m === '' ? mesDe(x.t) : Number(m) }));
    if (b) b.disabled = true;
    try {
      const r = await api('/propias', 'POST', { fotos: l2, tipo: f.tipo.value, album: album.u, autor: f.autor.value, permiso: f.permiso.checked });
      D = await api(); pintarPropias(); avisar(r.nuevas ? `¡Gracias! ${r.nuevas === 1 ? 'Tu foto espera' : `Tus ${r.nuevas} fotos esperan`} la revisión del equipo.` : 'Esas fotos ya estaban propuestas.');
    } catch (x) { avisar(x.message, true); if (b) b.disabled = false; }
  };
}

// ------------------------------------------------------------- pedido
function pintarPedido(abierto) {
  const p = D.pedido || { entrega: 'prisa', paisajes: 0, packrafters: 0, encuentro: '' }, n = (k) => `<label>${TIPOS[k]}<select name="${k}">${Array.from({ length: MAX.copias + 1 }, (_, i) => `<option${i === p[k] ? ' selected' : ''}>${i}</option>`).join('')}</select></label>`;
  const lugares = [...new Set([...encuentros, p.encuentro].filter(Boolean))];
  if (p.entregado) { $('#pedido').innerHTML = '<h2>Tu calendario</h2><p>✓ Ya te lo hemos dado. ¡Que lo disfrutes!</p>'; return; }
  $('#pedido').innerHTML = `<h2>Tu calendario de papel</h2><p>${abierto ? `Dinos cómo lo quieres antes del final del <b>${dia(PEDIDOS)}</b>. Participar no obliga a pedir ninguno.` : 'El pedido conjunto ya está cerrado.'}</p>
    <form><fieldset${abierto ? '' : ' disabled'}><legend class="sr">Cómo lo quieres</legend>${Object.entries(ENTREGA).map(([k, [t, d]]) => `<label class="cf-op"><input type="radio" name="entrega" value="${k}"${k === p.entrega ? ' checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>`).join('')}
      <label id="donde">Encuentro<select name="encuentro">${lugares.map((x) => `<option${x === p.encuentro ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
      <div class="cf-dos" id="cuantos">${n('paisajes')}${n('packrafters')}</div>
      <div id="encasa"><p>${D.acabados.length ? '<a class="btn primary" href="/calendario-2027/mio/">Descargarlo o hacerte el tuyo</a></p><p>Envía el PDF a la imprenta que quieras.' : 'Cuando esté acabado, podrás descargar aquí el PDF, cambiar fotos y añadir tus fechas, y enviarlo a la imprenta que quieras.'} Estas son una propuesta; no tenemos ningún acuerdo con ellas:</p><ul><li><a href="https://www.improset.es/calendarios-de-pared/81-calendario-personalizado.html" target="_blank" rel="noopener">Improset</a>, desde un calendario suelto</li><li><a href="https://www.onlineprinters.es/p/calendarios-pared-espiral-a3" target="_blank" rel="noopener">Onlineprinters</a>, desde 10 iguales</li></ul></div>
      ${dataNote('calendario')}<button class="btn primary">${D.pedido ? 'Guardar cambios' : 'Guardar'}</button></fieldset></form>
    <div id="pago" class="cf-pago"><h3>Aporta lo que puedas</h3><p>La aportación cubre la imprenta y lo que sobra es para la asociación. Si ahora no te va bien, pídelo igual: nadie se queda sin calendario por dinero.</p>${D.pago ? `<p class="cf-datos">${esc(D.pago)}</p>` : ''}</div>`;
  const f = $('#pedido form'), ver = () => { const e = f.elements.entrega.value; $('#donde').hidden = e !== 'encuentro'; $('#cuantos').hidden = !conjunta(e); $('#encasa').hidden = e !== 'casa'; $('#pago').hidden = e === 'solo'; };
  f.onchange = ver; ver();
  f.onsubmit = async (ev) => {
    ev.preventDefault(); const x = f.elements, b = { entrega: x.entrega.value, encuentro: x.encuentro.value, paisajes: Number(x.paisajes.value), packrafters: Number(x.packrafters.value) };
    try { await api('/pedido', 'PUT', b); D.pedido = { ...b, ...(conjunta(b.entrega) ? {} : { paisajes: 0, packrafters: 0 }) }; pintarPedido(true); avisar('Guardado. Puedes cambiarlo hasta que se cierre el pedido.'); } catch (e) { avisar(e.message, true); }
  };
}
entrar().catch((e) => puerta(e.message));
