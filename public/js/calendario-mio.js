// /calendario-2027/mio/: descargar los calendarios acabados o hacerse el propio a partir de uno. Solo lo ve quien lo hace.
import { call } from '/js/passkey.js?v=1';
import { montarEditor } from '/admin/calendario/editor.js';
import { montarSubida } from '/js/fotos.js?v=9';
import { LADO_CAL, reducir } from '/js/fotos-modelo.js?v=4';
import { MESES, TIPOS } from '/js/calendario-fotos-modelo.js';
import { comoEventos, faltas, leerMio, nuevo } from '/js/calendario-mio-modelo.js';

const $ = (s) => document.querySelector(s), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COMUN = 'ASOCIACIÓN PACKRAFTING.CAT 2027', dia = (d) => `${Number(d.slice(8))} de ${MESES[Number(d.slice(5, 7)) - 1].toLowerCase()}`;
const copia = (x) => JSON.parse(JSON.stringify(x));
let D = null, mio = null, v = 0, editor = null;
let reloj = 0; const avisar = (t, mal) => { const m = $('#msg'); m.textContent = t; m.className = t ? (mal ? 'bad' : 'good') : ''; clearTimeout(reloj); if (t) reloj = setTimeout(() => { m.textContent = ''; }, mal ? 9000 : 5000); };
async function api(path, method = 'GET', body) {
  const r = await fetch(`/api/calfotos/${path}`, { method, cache: 'no-store', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'No ha funcionado. Vuelve a probar.'), { status: r.status });
  return j;
}
const IMPRENTAS = '<p class="nota">Envía el PDF a la imprenta que quieras: A3 vertical, 13 hojas a una cara, con espiral arriba y 3 mm de sangrado. Por ejemplo, <a href="https://www.improset.es/calendarios-de-pared/81-calendario-personalizado.html" target="_blank" rel="noopener">Improset</a> (desde uno) u <a href="https://www.onlineprinters.es/p/calendarios-pared-espiral-a3" target="_blank" rel="noopener">Onlineprinters</a> (desde 10 iguales). No tenemos ningún acuerdo con ellas.</p><p class="nota">Si puedes, <a href="/calendario-2027/#pago">haz una aportación a la asociación</a>. Si ahora no te va bien, descárgalo igual.</p>';

// ------------------------------------------------------------- elegir
function portadas() {
  const l = Object.keys(TIPOS).filter((t) => D.acabados[t]);
  $('#editor').hidden = true;
  $('#view').innerHTML = l.length ? `<div class="cm-elige">${l.map((t) => `<section class="cf-box"><img src="${esc(D.acabados[t].paginas[0].fotos[0].src)}=w600-h750-c" alt="" referrerpolicy="no-referrer"><h2>${TIPOS[t]}</h2><p class="cf-acts"><button type="button" class="btn primary" data-parte="${t}">Verlo y personalizarlo</button></p></section>`).join('')}</div><p class="meta">Puedes descargarlo sin cambiar nada.</p>`
    : '<section class="cf-box"><h2>Todavía no está acabado</h2><p>Cuando el equipo termine los calendarios, podrás descargarlos aquí y hacerte el tuyo. Mientras tanto, puedes ayudar a elegir las fotos.</p><p class="cf-acts"><a class="btn primary" href="/calendario-2027/">Votar las fotos</a></p></section>';
  $('#view').querySelectorAll('[data-parte]').forEach((b) => { b.onclick = () => { mio = nuevo(b.dataset.parte); v = 0; abrir(); }; });
}

// ------------------------------------------------------------- editor
/** Sus fotos para este calendario: las que ya subió y el botón para añadir más. */
let subida = null;
async function subir(hueco, ensenar) {
  const ver = async () => {
    const l = (await fetch('/api/fotos/mias', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({}))).fotos || [];
    const mias = l.filter((f) => f.ctx === 'mio' && f.estado === 'ok').map((f) => { const [w, h] = reducir(f.w, f.h, LADO_CAL); return { u: f.src, w, h }; });
    if (mias.length) ensenar(mias);
  };
  subida ||= montarSubida(hueco, { ctx: 'mio', nota: 'Solo salen en tu calendario. Se guardan en tu Drive del club.', alAcabar: ver });
  await ver();
}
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

function pintarFechas() {
  $('#fechas').innerHTML = mio.fechas.map((f, i) => `<li><span>${esc(f.texto)}<small>${dia(f.dia)}${f.fin ? ` – ${dia(f.fin)}` : ''}</small></span><button type="button" data-f="${i}" aria-label="Quitar ${esc(f.texto)}">×</button></li>`).join('');
}
async function abrir() {
  $('#view').innerHTML = ''; $('#editor').hidden = false; $('#imprentas').innerHTML = IMPRENTAS;
  $('#base').innerHTML = `Partes de <b>${TIPOS[mio.tipo]}</b>. Lo que cambies solo lo ves tú.`;
  $('#titulo').value = mio.titulo; $('#titulo').placeholder = COMUN; pintarFechas();
  await Promise.all([document.fonts.load('400 20px "Open Sans"'), document.fonts.load('700 20px "Open Sans"')]);
  const nuevas = () => ({ eventos: [...D.acabados[mio.tipo].eventos, ...comoEventos(mio.fechas)], festivos: D.acabados[mio.tipo].festivos });
  editor = montarEditor({
    tipo: mio.tipo, datos: nuevas, titulo: () => mio.titulo || COMUN, faltas,
    cargar: async () => Object.fromEntries(Array.from({ length: 13 }, (_, m) => [m, { p: copia(mio.paginas[m] || comun(m)), v: 0 }])),
    async guardar(t, m, h) { const p = leerMio({ ...nuevo(t), paginas: { [m]: h.p } }); if (p.error) throw new Error(p.error); if (igual(p.mio.paginas[m], comun(m))) delete mio.paginas[m]; else mio.paginas[m] = p.mio.paginas[m]; $('#original').hidden = !mio.paginas[editor.mes]; await guardarYa(); return { v: 0 }; },
    subir,
    candidatas: async () => (await api('')).fotos.filter((f) => f.estado === 'si'),
    albumes: ({ usados }) => (usados.length ? `<optgroup label="Tus álbumes">${usados.map((u) => `<option value="${esc(u)}">…${esc(u.slice(-8))}</option>`).join('')}</optgroup>` : ''),
    fotoUrl: (u, w) => `/api/calfotos/foto?u=${encodeURIComponent(u)}&w=${w}`,
    nombre: () => mio.titulo || TIPOS[mio.tipo], archivo: (t) => (v ? 'el-mio' : t),
    alPintar(m) { $('#t-titulo').hidden = m !== 0; $('#original').hidden = !mio.paginas[m]; },
  });
  await editor.abrir(mio.tipo);
}
let espera = 0;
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
  if (D.mio && D.acabados[D.mio.tipo]) { ({ v, ...mio } = D.mio); await abrir(); return; }
  portadas();
  if (D.mio) $('#view').insertAdjacentHTML('afterbegin', '<p class="cf-plazo">El tuyo está guardado. El equipo está cambiando el calendario del que partes: vuelve en unos días.</p>');
})().catch((e) => avisar(e.message, true));
