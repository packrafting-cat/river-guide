// /calendario-2027/mio/: descargar los calendarios acabados o hacerse el propio a partir de uno. Solo lo ve quien lo hace.
import { call } from '/js/passkey.js?v=2';
import { montarEditor } from '/admin/calendario/editor.js';
import { MESES, TIPOS, esClave, largo, numeroOpcion, tipoDe } from '/js/calendario-fotos-modelo.js';
import { comoEventos, faltas, leerMio, nuevo } from '/js/calendario-mio-modelo.js';

const $ = (s) => document.querySelector(s), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COMUN = 'ASOCIACIÓN PACKRAFTING.CAT 2027', dia = (d) => `${Number(d.slice(8))} de ${MESES[Number(d.slice(5, 7)) - 1].toLowerCase()}`;
const copia = (x) => JSON.parse(JSON.stringify(x));
let D = null, mio = null, v = 0, editor = null, espera = 0;
let reloj = 0; const avisar = (t, mal) => { const m = $('#msg'); m.textContent = t; m.className = t ? (mal ? 'bad' : 'good') : ''; clearTimeout(reloj); if (t) reloj = setTimeout(() => { m.textContent = ''; }, mal ? 9000 : 5000); };
async function api(path, method = 'GET', body) {
  const r = await fetch(`/api/calfotos/${path}`, { method, cache: 'no-store', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'No ha funcionado. Vuelve a probar.'), { status: r.status });
  return j;
}
const IMPRENTAS = '<p class="nota">Envía el PDF a la imprenta que quieras: A3 vertical, 13 hojas a una cara, con espiral arriba y 3 mm de sangrado. Por ejemplo, <a href="https://www.improset.es/calendarios-de-pared/81-calendario-personalizado.html" target="_blank" rel="noopener">Improset</a> (desde uno) u <a href="https://www.onlineprinters.es/p/calendarios-pared-espiral-a3" target="_blank" rel="noopener">Onlineprinters</a> (desde 10 iguales). No tenemos ningún acuerdo con ellas.</p><p class="nota">Si puedes, <a href="/calendario-2027/#pago">haz una aportación a la asociación</a>. Si ahora no te va bien, descárgalo igual.</p>';

// ------------------------------------------------------------- elegir
const lista = () => Object.entries(D.acabados).map(([clave, a]) => ({ clave, nombre: a.nombre })), rotulo = (c) => { const l = lista(); return largo(l.find((v) => v.clave === c), l); };
/** Cada versión, con la portada y sus doce meses. Se entra por la portada o por el mes que se toque. */
function tarjeta({ clave }) {
  const p = D.acabados[clave].paginas, mia = mio?.tipo === clave, foto = (m, s) => `<img src="${esc(p[m].fotos[0].src)}=${s}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
  return `<section class="cf-box" id="v-${clave}"><h2>${esc(rotulo(clave))}</h2><div class="cm-hojas"><button type="button" data-parte="${clave}" data-m="0" aria-label="Portada de ${esc(rotulo(clave))}">${foto(0, 'w400-h500-c')}</button>${MESES.map((n, i) => `<button type="button" data-parte="${clave}" data-m="${i + 1}" aria-label="${n} de ${esc(rotulo(clave))}">${foto(i + 1, 'w240-h170-c')}<span>${n.slice(0, 3)}</span></button>`).join('')}</div><p class="cf-acts"><button type="button" class="btn primary" data-parte="${clave}" data-m="0">${!mio ? 'Verlo y personalizarlo' : mia ? 'Seguir con el mío' : 'Pasar el mío a esta versión'}</button></p></section>`;
}
function portadas(ver) {
  const l = lista();
  $('#editor').hidden = true;
  $('#view').innerHTML = l.length ? `<p class="cf-plazo">${mio ? 'Si cambias de versión, conservas tu título, tus fechas y las láminas que hayas cambiado.' : `${l.length > 1 ? 'Escoge la que más te guste. ' : ''}Puedes descargarlo sin cambiar nada o, ya dentro, escoger otra lámina para cada mes.`}</p><div class="cm-elige">${l.map(tarjeta).join('')}</div>`
    : '<section class="cf-box"><h2>Todavía no está acabado</h2><p>Cuando el equipo termine los calendarios, podrás descargarlos aquí y hacerte el tuyo. Mientras tanto, puedes ayudar a elegir las fotos.</p><p class="cf-acts"><a class="btn primary" href="/calendario-2027/">Votar las fotos</a></p></section>';
  $('#view').querySelectorAll('[data-parte]').forEach((b) => { b.onclick = () => partir(b.dataset.parte, Number(b.dataset.m)); });
  if (ver) document.getElementById(`v-${ver}`)?.scrollIntoView({ block: 'start' });
}

/** Abre una versión. Si ya tenía el suyo, lo cambia de versión con todo lo que había puesto. */
async function partir(clave, m = 0) {
  const otra = mio && mio.tipo !== clave;
  if (mio) mio.tipo = clave; else { mio = nuevo(clave); v = 0; }
  await abrir(m); scrollTo(0, 0);
  if (otra) await fuera();
}
/** Vuelve a la lista, con lo último ya guardado: el editor nuevo no puede encontrarse nada a medias. */
$('#otra').onclick = async () => {
  clearTimeout(espera); await editor.guardar(); await fuera();
  if (!v && !mio.titulo && !mio.fechas.length && !Object.keys(mio.paginas).length) mio = null; // solo la estaba mirando
  portadas(); scrollTo(0, 0);
};

// ------------------------------------------------------------- editor
const comun = (m) => D.acabados[mio.tipo].paginas[m];
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Solo se guardan las láminas distintas de la común: lo demás sigue al día si el equipo la corrige. */
async function guardar() {
  const { mio: x, error } = leerMio(mio);
  if (error) throw new Error(error);
  if (!v && !x.titulo && !x.fechas.length && !Object.keys(x.paginas).length) return;
  v = (await api('mio', 'PUT', { ...x, v })).v;
}
let cola = Promise.resolve();
const guardarYa = () => { const p = cola.then(guardar); cola = p.catch(() => {}); return p; };
async function fuera() { $('#estado').textContent = 'Guardando…'; try { await guardarYa(); $('#estado').textContent = '✓ Guardado'; } catch (e) { $('#estado').textContent = ''; avisar(e.message, true); } }

// ------------------------------------------------------------- escoger la lámina de cada mes
const fotosDe = (p) => p.fotos.filter(Boolean).map((f) => f.src).join(' ');
/** Todas las láminas de un mes, sin repetir: la de la versión de la que parte, las de las demás y las sueltas. Primero, las de su calendario. */
function laminasDe(m) {
  const l = lista(), mia = tipoDe(mio.tipo), out = [];
  const poner = (t, p) => { if (!out.some((x) => fotosDe(x.p) === fotosDe(p))) out.push({ t, p }); };
  poner(rotulo(mio.tipo), comun(m));
  for (const suyo of [true, false]) {
    for (const v of l) if ((tipoDe(v.clave) === mia) === suyo) poner(rotulo(v.clave), D.acabados[v.clave].paginas[m]);
    for (const o of D.opciones) if (o.mes === m && (tipoDe(o.clave) === mia) === suyo) poner(`${TIPOS[tipoDe(o.clave)]} · Opción ${numeroOpcion(o.clave)}`, o.pagina);
  }
  return out;
}
/** La que ha hecho con otra foto, por si prueba las demás y quiere volver. */
const suyas = {};
function pintarLaminas(m) {
  const l = laminasDe(m), p = editor?.pagina || mio.paginas[m] || comun(m), z = $('#laminas');
  if (p.fotos.some(Boolean) && !l.some((x) => fotosDe(x.p) === fotosDe(p))) suyas[m] = copia(p);
  if (suyas[m]) l.push({ t: 'La tuya', p: suyas[m] });
  z.hidden = l.length < 2; if (z.hidden) return;
  const foco = z.contains(document.activeElement) ? document.activeElement.dataset.l : null, donde = z.querySelector('div')?.scrollLeft || 0;
  z.innerHTML = `<p>Escoge la lámina de <b>${m ? MESES[m - 1].toLowerCase() : 'la portada'}</b></p><div role="group" aria-label="Láminas para escoger">${l.map((x, i) => `<button type="button" data-l="${i}" aria-pressed="${fotosDe(x.p) === fotosDe(p)}"><img src="${esc(x.p.fotos.find(Boolean).src)}=w300-h210-c" alt="" referrerpolicy="no-referrer"><span>${esc(x.t)}</span></button>`).join('')}</div>`;
  z.querySelector('div').scrollLeft = donde; if (foco) z.querySelector(`[data-l="${foco}"]`)?.focus();
  z.onclick = (e) => { const b = e.target.closest('[data-l]'); if (b && b.getAttribute('aria-pressed') !== 'true') editor.cambiar(() => copia(l[b.dataset.l].p)); };
}
function pintarFechas() {
  $('#fechas').innerHTML = mio.fechas.map((f, i) => `<li><span>${esc(f.texto)}<small>${dia(f.dia)}${f.fin ? ` – ${dia(f.fin)}` : ''}</small></span><button type="button" data-f="${i}" aria-label="Quitar ${esc(f.texto)}">×</button></li>`).join('');
}
async function abrir(m = 0) {
  editor = null;
  $('#view').innerHTML = ''; $('#editor').hidden = false; $('#imprentas').innerHTML = IMPRENTAS;
  $('#base').innerHTML = `Partes de <b>${esc(rotulo(mio.tipo))}</b>. Lo que cambies solo lo ves tú.`; $('#otra').hidden = lista().length < 2;
  $('#titulo').value = mio.titulo; $('#titulo').placeholder = COMUN; pintarFechas();
  await Promise.all([document.fonts.load('400 20px "Open Sans"'), document.fonts.load('700 20px "Open Sans"')]);
  const nuevas = () => ({ eventos: [...D.acabados[mio.tipo].eventos, ...comoEventos(mio.fechas)], festivos: D.acabados[mio.tipo].festivos });
  editor = montarEditor({
    tipo: mio.tipo, mes: m, datos: nuevas, titulo: () => mio.titulo || COMUN, faltas,
    cargar: async () => Object.fromEntries(Array.from({ length: 13 }, (_, m) => [m, { p: copia(mio.paginas[m] || comun(m)), v: 0 }])),
    async guardar(t, m, h) { const p = leerMio({ ...nuevo(t), paginas: { [m]: h.p } }); if (p.error) throw new Error(p.error); if (igual(p.mio.paginas[m], comun(m))) delete mio.paginas[m]; else mio.paginas[m] = p.mio.paginas[m]; $('#original').hidden = !mio.paginas[editor.mes]; await guardarYa(); return { v: 0 }; },
    candidatas: async () => (await api('')).fotos.filter((f) => f.estado === 'si'),
    albumes: ({ usados }) => (usados.length ? `<optgroup label="Tus álbumes">${usados.map((u) => `<option value="${esc(u)}">…${esc(u.slice(-8))}</option>`).join('')}</optgroup>` : ''),
    fotoUrl: (u, w) => `/api/calfotos/foto?u=${encodeURIComponent(u)}&w=${w}`,
    nombre: () => mio.titulo || rotulo(mio.tipo), archivo: (t) => (v ? 'el-mio' : t.replace('~', '-')),
    alPintar(n) { $('#t-titulo').hidden = n !== 0; $('#original').hidden = !mio.paginas[n]; pintarLaminas(n); },
  });
  await editor.abrir(mio.tipo);
}
$('#titulo').oninput = (e) => { mio.titulo = e.target.value; editor.pintar(); clearTimeout(espera); espera = setTimeout(fuera, 900); };
$('#original').onclick = () => { const m = editor.mes; editor.cambiar(() => copia(comun(m))); $('#original').hidden = true; };
$('#nueva').onsubmit = (e) => {
  e.preventDefault(); const f = e.target.elements, n = { dia: f.dia.value, fin: f.fin.value || undefined, texto: f.texto.value.trim() }, r = leerMio({ ...mio, paginas: {}, fechas: [...mio.fechas, n] });
  if (r.error) { avisar(r.error, true); return; }
  mio.fechas = r.mio.fechas; e.target.reset(); pintarFechas(); editor.pintar(); $(`#meses [data-m="${Number(n.dia.slice(5, 7))}"]`).click(); fuera();
};
$('#fechas').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; mio.fechas.splice(Number(b.dataset.f), 1); pintarFechas(); editor.pintar(); fuera(); };
$('#borrar').onclick = async (e) => {
  const b = e.target;
  if (!b.dataset.seguro) { b.dataset.seguro = 1; b.textContent = 'Toca otra vez para borrarlo: no se puede recuperar'; setTimeout(() => { delete b.dataset.seguro; b.textContent = 'Borrar el mío y empezar de nuevo'; }, 5000); return; }
  try { await cola; await api('mio', 'DELETE'); location.reload(); } catch (x) { avisar(x.message, true); }
};

(async () => {
  const { account } = await call('me');
  if (!account) { location.replace('/calendario-2027/'); return; }
  document.dispatchEvent(new CustomEvent('rg:cuenta', { detail: account }));
  try { D = await api('mio'); } catch (e) { if (e.status === 401 || e.status === 403) { location.replace('/calendario-2027/'); return; } throw e; }
  // Desde la portada que se ha tocado en /calendario-2027/. Quien ya tiene el suyo decide aquí si lo pasa a esa versión.
  const h = location.hash.slice(1), pide = esClave(h) && D.acabados[h] ? h : '';
  if (D.mio) ({ v, ...mio } = D.mio);
  if (mio && D.acabados[mio.tipo] && (!pide || pide === mio.tipo)) { await abrir(); return; }
  if (!mio && pide) { await partir(pide); return; }
  portadas(pide);
  if (mio && !D.acabados[mio.tipo]) $('#view').insertAdjacentHTML('afterbegin', '<p class="cf-plazo">El tuyo está guardado. El equipo está cambiando el calendario del que partes: vuelve en unos días o pásalo a otra versión.</p>');
})().catch((e) => avisar(e.message, true));
