// /calendario-2027/: los socios votan las fotos, proponen las suyas, completan los pies y piden su calendario.
import { call, login, supported } from '/js/passkey.js?v=2';
import { dataNote } from '/js/aviso-datos.js?v=1';
import { montarSubida } from '/js/fotos.js?v=10';
import { ANYO, CIERRE, ENTREGA, MAX, MESES, PEDIDOS, TIPOS, conjunta, corto, largo, mesDe, talla, tipoDe } from '/js/calendario-fotos-modelo.js';

const $ = (s) => document.querySelector(s), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dia = (d) => `${Number(d.slice(8))} de ${MESES[Number(d.slice(5, 7)) - 1].toLowerCase()}`, nombreMes = (m) => (m ? MESES[m - 1] : 'Portada');
const img = (f, s) => `<img src="${esc(f.src || f.u)}=${s}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
let D = null, tipo = 'packrafters', mes = 1, anyo = ANYO, encuentros = [], elegidas = new Map(), album = null;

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
  if (location.hash === '#pago') verPago();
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
const laminas = () => { const l = D.anteriores?.[anyo]?.[tipo] || {}; return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((m) => l[m]).map((m) => ({ m, src: l[m] })); };
function pintarFotos() {
  const otros = Object.keys(D.anteriores || {}).map(Number).sort((a, b) => b - a), pasado = anyo !== ANYO;
  $('#tipos').innerHTML = Object.entries(TIPOS).map(([k, t]) => `<button type="button" data-t="${k}" aria-pressed="${k === tipo}">${t}</button>`).join('');
  $('#anyos').hidden = !otros.length;
  $('#anyos').innerHTML = [ANYO, ...otros].map((a) => `<button type="button" data-a="${a}" aria-pressed="${a === anyo}"${a === ANYO ? '' : ` aria-label="Ver el calendario de ${a}"`}>${a}</button>`).join('');
  $('#meses').hidden = pasado; $('#lista').className = pasado ? 'cf-antes' : 'cf-lista'; $('#nota').hidden = !pasado;
  if (pasado) {
    $('#nota').textContent = `Las fotos elegidas para ${anyo}. Toca una para ver la lámina entera.`;
    $('#lista').innerHTML = laminas().map(({ m, src }) => `<li><button type="button" data-lamina="${m}" aria-label="${nombreMes(m)} de ${anyo}, ver la lámina"><span>${img({ src }, 'w500')}</span>${nombreMes(m)}</button></li>`).join('') || `<li class="cf-nada">No tenemos el de ${TIPOS[tipo]} de ${anyo}.</li>`;
    return;
  }
  const l = del(tipo, mes);
  $('#lista').innerHTML = l.length ? l.map(tarjeta).join('') : `<li class="cf-nada">Todavía no hay fotos de ${nombreMes(mes).toLowerCase()}. ¿Tienes alguna? Propónla aquí abajo.</li>`;
  $('#meses').innerHTML = Array.from({ length: 13 }, (_, i) => (i + 1) % 13).map((m) => `<button type="button" data-m="${m}"${m === mes ? ' aria-current="true"' : ''} aria-label="${nombreMes(m)}, ${del(tipo, m).length} fotos">${m ? nombreMes(m).slice(0, 3) : 'Portada'}<b>${cuenta(m)}</b></button>`).join('');
}
/** Los calendarios acabados, con su portada: se escoge uno para verlo entero, descargarlo o personalizarlo. */
const escoger = () => (!D.acabados.length ? '' : `<section aria-labelledby="escoge"><h2 id="escoge">${D.acabados.length > 1 ? 'Escoge tu calendario' : 'Ya tienes el calendario'}</h2><ul class="cf-vers">${D.acabados.map((v) => `<li><a href="/calendario-2027/mio/#${v.clave}">${img({ src: v.portada }, 'w500-h625-c')}<b>${esc(largo(v, D.acabados))}</b><small>Ver y descargar</small></a></li>`).join('')}</ul></section>`);
function pintar() {
  const v = D.cierre.votos, p = D.cierre.pedidos;
  $('#view').innerHTML = `<p class="cf-plazo">${v ? `Puedes votar, proponer y cambiar de idea hasta el <b>${dia(CIERRE)}</b>. Los votos orientan; la selección final la hace el equipo.` : 'El plazo para votar ha terminado. ¡Gracias a todos!'}</p>
    ${escoger()}
    <aside id="pago" class="cf-pago" aria-label="Aportación"></aside>
    <section><div class="cf-sel"><div class="seg" id="tipos" role="group" aria-label="Qué calendario"></div><div class="cf-anyos" id="anyos" role="group" aria-label="De qué año"></div></div><p id="nota" class="meta" hidden></p><nav id="meses" class="cf-meses" aria-label="Meses"></nav><ul id="lista" class="cf-lista"></ul></section>
    <section class="cf-box" id="propias"></section><section class="cf-box" id="pedido"></section>`;
  pintarPago(); pintarFotos(); pintarPropias(); pintarPedido(p);
}
// El aviso de la aportación se puede quitar; vuelve desde «Cómo aportar», en el pedido.
const QUITADO = 'rg-cal-aporta'; let sinPago = false; try { sinPago = localStorage.getItem(QUITADO) === '1'; } catch {}
const quitarPago = (si) => { sinPago = si; try { if (si) localStorage.setItem(QUITADO, '1'); else localStorage.removeItem(QUITADO); } catch {} pintarPago(); };
function pintarPago() {
  $('#pago').hidden = sinPago;
  $('#pago').innerHTML = `<h2 tabindex="-1">Aporta lo que puedas</h2><button type="button" class="cf-x" data-quita-pago aria-label="Quitar este aviso"><span aria-hidden="true">×</span></button><p>La aportación cubre la imprenta y lo que sobra es para la asociación. Si ahora no te va bien, pídelo igual: <b>nadie se queda sin calendario por dinero</b>.</p>${D.pago ? `<p class="cf-datos">${esc(D.pago)}</p>` : ''}`;
}
const verPago = () => { quitarPago(false); $('#pago').scrollIntoView({ block: 'center' }); $('#pago h2').focus({ preventScroll: true }); };
$('#view').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.quitaPago !== undefined) { quitarPago(true); avisar('Aviso quitado. Lo tienes en «Cómo aportar», junto a tu pedido.'); return; }
  if (b.dataset.verPago !== undefined) { verPago(); return; }
  if (b.dataset.t) { tipo = b.dataset.t; mes = primero(); pintarFotos(); $(`#tipos [data-t="${tipo}"]`).focus(); return; }
  if (b.dataset.a) { anyo = Number(b.dataset.a); pintarFotos(); $(`#anyos [data-a="${anyo}"]`).focus(); return; }
  if (b.dataset.lamina !== undefined) { lamina(Number(b.dataset.lamina)); return; }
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

/** La lámina de otro año, entera, con paso a la anterior y a la siguiente. */
function lamina(m) {
  const l = laminas(), d = document.createElement('dialog'); let i = l.findIndex((x) => x.m === m);
  d.className = 'cf-grande';
  d.innerHTML = '<img referrerpolicy="no-referrer"><div class="cf-pasa"><button type="button" class="btn" data-p="-1" aria-label="Lámina anterior">‹</button><button type="button" class="btn" data-c>Cerrar</button><button type="button" class="btn" data-p="1" aria-label="Lámina siguiente">›</button></div>';
  const ver = (n) => { i = (i + n + l.length) % l.length; const f = d.querySelector('img'); f.src = `${l[i].src}=w1200-h1700`; f.alt = `${TIPOS[tipo]}, ${nombreMes(l[i].m)} de ${anyo}`; };
  d.onclick = (e) => { const p = e.target.closest('[data-p]'); if (p) ver(Number(p.dataset.p)); else d.close(); };
  d.onkeydown = (e) => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n) ver(n); };
  d.onclose = () => d.remove(); ver(0); document.body.append(d); d.showModal();
}

// ------------------------------------------------------------- proponer
function pintarPropias() {
  const mias = D.fotos.filter((f) => f.mia), quedan = MAX.propias - mias.length, ESTADO = { nueva: 'Por revisar', si: 'Aceptada', no: 'No elegida' };
  $('#propias').innerHTML = `<h2>Propón tus fotos</h2><p>De packraft o de paisajes de río, mejor apaisadas y en tamaño original. Hasta ${MAX.propias} por persona.</p>
    ${mias.length ? `<ul class="cf-mias">${mias.map((f) => `<li>${img(f, 'w300-h220-c')}<span>${nombreMes(f.mes)} · ${ESTADO[f.estado]}</span><button type="button" class="btn-link" data-quitar="${f.id}">Retirar</button></li>`).join('')}</ul>` : ''}
    ${!D.cierre.votos ? '' : quedan > 0 ? `<div id="sube"></div><form id="datos" hidden>${campos()}</form>
    <details class="cf-alb"><summary>¿Las tienes en un álbum de Google Fotos? Pega el enlace</summary><form id="alb"><label>Enlace de tu álbum de Google Fotos<input type="url" inputmode="url" placeholder="https://photos.app.goo.gl/…" required></label><p class="meta">En Google Fotos: abre el álbum, «Compartir», «Crear enlace» y pégalo aquí.</p><button class="btn">Ver mis fotos</button></form><div id="elige"></div></details>` : '<p class="meta">Ya has propuesto todas las que caben. Retira alguna para cambiarla.</p>'}`;
  $('#propias').querySelectorAll('[data-quitar]').forEach((b) => { b.onclick = async () => { b.disabled = true; try { await api(`/propias/${b.dataset.quitar}`, 'DELETE'); D.fotos = D.fotos.filter((f) => f.id !== Number(b.dataset.quitar)); pintarPropias(); pintarFotos(); avisar('Foto retirada.'); } catch (x) { avisar(x.message, true); b.disabled = false; } }; });
  if (!$('#alb')) return;
  $('#alb').onsubmit = abrir;
  const datos = $('#datos'), boton = datos.querySelector('button');
  const sub = montarSubida($('#sube'), { ctx: 'calendario', enForm: true, nota: 'Solo las veis tú y el equipo hasta que se aceptan.', max: quedan, vale: (w, h) => talla({ w, h }) !== 'no', noVale: 'Alguna foto es demasiado pequeña para imprimirla. Prueba con la original, no con la que llega por WhatsApp.',
    alCambiar: (n) => { datos.hidden = !n; boton.textContent = `Proponer ${n} ${n === 1 ? 'foto' : 'fotos'}`; },
    // Si alguna no ha subido, se quedan ella y sus datos para reintentarlo; las demás ya están propuestas.
    alAcabar: async (l) => {
      const f = datos.elements, m = f.mes.value;
      try {
        const r = await api('/propias', 'POST', { subidas: l.map((x) => x.id), ...(m === '' ? {} : { mes: Number(m) }), tipo: f.tipo.value, autor: f.autor.value, permiso: f.permiso.checked });
        D = await api(); if (!sub.hay()) pintarPropias(); gracias(r);
      } catch (x) { avisar(x.message, true); }
    } });
  datos.onsubmit = async (ev) => { ev.preventDefault(); if (!sub.hay()) return; datos.classList.add('enviando'); try { await sub.enviar('calendario', datos.elements.autor.value.trim()); } finally { datos.classList.remove('enviando'); } };
}
const gracias = (r) => avisar(r.nuevas ? `¡Gracias! ${r.nuevas === 1 ? 'Tu foto espera' : `Tus ${r.nuevas} fotos esperan`} la revisión del equipo.` : 'Esas fotos ya estaban propuestas.');
const campos = () => `<div class="cf-dos"><label>Para qué calendario<select name="tipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label>Mes<select name="mes"><option value="">El de cada foto</option>${MESES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}<option value="0">Portada</option></select></label></div>
      <label>¿De quién son las fotos?<input name="autor" maxlength="${MAX.autor}" required placeholder="Nombre y apellido de quien las hizo"></label>
      <label class="check"><input type="checkbox" name="permiso" required> Quien las hizo y las personas que se reconocen están de acuerdo en que salgan en el calendario, impreso y en la web<small>Si sale algún menor, hace falta el permiso escrito de sus tutores.</small></label>
      ${dataNote('calendario')}<button class="btn primary">Proponer</button>`;
async function abrir(e) {
  e.preventDefault();
  const u = e.target.querySelector('input').value.trim(), z = $('#elige'); elegidas = new Map(); z.innerHTML = '<p>Abriendo el álbum…</p>';
  let a; try { a = await (await fetch(`/api/album?v=3&u=${encodeURIComponent(u)}`)).json(); } catch { a = { error: 'sin conexión' }; }
  const todas = (a.photos || []).filter((f) => !f.v), l = todas.filter((f) => talla(f) !== 'no').map((f, i) => ({ ...f, i })), quedan = MAX.propias - D.fotos.filter((f) => f.mia).length;
  if (a.error || !l.length) { z.innerHTML = `<p class="bad">${a.error ? `No se ha podido abrir: ${esc(a.error)}. Comprueba que el enlace es de compartir.` : todas.length ? 'Las fotos de este álbum son demasiado pequeñas para imprimirlas. Prueba con las originales, no con las que llegan por WhatsApp.' : 'El álbum no tiene fotos.'}</p>`; return; }
  album = { u, l };
  z.innerHTML = `<p>Toca las que quieras proponer (hasta ${quedan}).${todas.length > l.length ? ` ${todas.length - l.length} no salen porque son pequeñas para imprimir.` : ''}</p>
    <div class="cf-rejilla">${l.map((f) => `<button type="button" data-i="${f.i}" aria-pressed="false" aria-label="Foto ${f.i + 1}">${img(f, 'w300-h220-c')}</button>`).join('')}</div>
    <form id="manda" hidden>${campos()}</form>`;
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
      D = await api(); pintarPropias(); gracias(r);
    } catch (x) { avisar(x.message, true); if (b) b.disabled = false; }
  };
}

// ------------------------------------------------------------- pedido
function pintarPedido(abierto) {
  const p = D.pedido || { entrega: 'prisa', paisajes: 0, packrafters: 0, encuentro: '' }, n = (k) => `<label>${TIPOS[k]}<select name="${k}">${Array.from({ length: MAX.copias + 1 }, (_, i) => `<option${i === p[k] ? ' selected' : ''}>${i}</option>`).join('')}</select></label>`;
  // Con varias versiones acabadas hay que decir cuál. La que ya se había elegido sigue en la lista aunque el equipo la esté retocando.
  const pv = p.versiones || {}, cual = (k) => { const l = D.acabados.filter((v) => tipoDe(v.clave) === k); if (l.length < 2) return ''; return `<label data-cual="${k}">Qué versión de ${TIPOS[k]}<select name="v-${k}"><option value="">Elige una</option>${l.map((v) => `<option value="${v.clave}"${v.clave === pv[k] ? ' selected' : ''}>${esc(corto(v))}</option>`).join('')}${pv[k] && !l.some((v) => v.clave === pv[k]) ? `<option value="${pv[k]}" selected>La que elegiste (en revisión)</option>` : ''}</select></label>`; };
  const lugares = [...new Set([...encuentros, p.encuentro].filter(Boolean))];
  if (p.entregado) { $('#pedido').innerHTML = '<h2>Tu calendario</h2><p>✓ Ya te lo hemos dado. ¡Que lo disfrutes!</p>'; return; }
  $('#pedido').innerHTML = `<h2>Tu calendario de papel</h2><p>${abierto ? `Dinos cómo lo quieres antes del final del <b>${dia(PEDIDOS)}</b>. Participar no obliga a pedir ninguno.` : 'El pedido conjunto ya está cerrado.'}</p>
    <form><fieldset${abierto ? '' : ' disabled'}><legend class="sr">Cómo lo quieres</legend>${Object.entries(ENTREGA).map(([k, [t, d]]) => `<label class="cf-op"><input type="radio" name="entrega" value="${k}"${k === p.entrega ? ' checked' : ''}><span><b>${t}</b>${d ? `<small>${d}</small>` : ''}</span></label>`).join('')}
      <label id="donde">Quedada<select name="encuentro">${lugares.map((x) => `<option${x === p.encuentro ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
      <div class="cf-dos" id="cuantos">${n('paisajes')}${n('packrafters')}${cual('paisajes')}${cual('packrafters')}</div>
      <div id="encasa"><p>${D.acabados.length ? '<a class="btn primary" href="/calendario-2027/mio/">Descargarlo o hacerte el tuyo</a></p><p>Envía el PDF a la imprenta que quieras.' : 'Cuando esté acabado, podrás descargar aquí el PDF, cambiar fotos y añadir tus fechas, y enviarlo a la imprenta que quieras.'} Estas son una propuesta; no tenemos ningún acuerdo con ellas:</p><ul><li><a href="https://www.improset.es/calendarios-de-pared/81-calendario-personalizado.html" target="_blank" rel="noopener">Improset</a>, desde un calendario suelto</li><li><a href="https://www.onlineprinters.es/p/calendarios-pared-espiral-a3" target="_blank" rel="noopener">Onlineprinters</a>, desde 10 iguales</li></ul></div>
      ${dataNote('calendario')}<button class="btn primary">${D.pedido ? 'Guardar cambios' : 'Guardar'}</button></fieldset></form><p id="aportar"><button type="button" class="btn-link" data-ver-pago>Cómo aportar</button></p>`;
  const f = $('#pedido form'), ver = () => { const e = f.elements.entrega.value; $('#donde').hidden = e !== 'encuentro'; $('#cuantos').hidden = !conjunta(e); $('#encasa').hidden = e !== 'casa'; $('#aportar').hidden = e === 'solo'; f.querySelectorAll('[data-cual]').forEach((l) => { l.hidden = !conjunta(e) || f.elements[l.dataset.cual].value === '0'; l.firstElementChild.required = !l.hidden; }); };
  f.onchange = ver; ver();
  f.onsubmit = async (ev) => {
    ev.preventDefault(); const x = f.elements, b = { entrega: x.entrega.value, encuentro: x.encuentro.value, paisajes: Number(x.paisajes.value), packrafters: Number(x.packrafters.value) }; b.versiones = Object.fromEntries(Object.keys(TIPOS).map((t) => [t, x[`v-${t}`]?.value ?? pv[t]]).filter(([t, c]) => c && b[t]));
    try { await api('/pedido', 'PUT', b); D.pedido = { ...b, ...(conjunta(b.entrega) ? {} : { paisajes: 0, packrafters: 0, versiones: {} }) }; pintarPedido(true); avisar('Guardado. Puedes cambiarlo hasta que se cierre el pedido.'); } catch (e) { avisar(e.message, true); }
  };
}
entrar().catch((e) => puerta(e.message));
