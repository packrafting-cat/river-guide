// Repasar las fotos de los descensos y decir cuáles valen: nivel, candidata a un calendario y quién sale. Reglas en modelo.js.
import { api, can, gate } from '/admin/session.js?v=1';
import { MESES, TIPOS } from '/js/calendario-fotos-modelo.js';
import { nameWords } from '/js/nombres-ficha.js';
import { FULL, daysOf, photosOn } from '/admin/companeros/fotos/albumes.js?v=4';
import { anyos, anyosDe, diaDe, filas } from '../calendario/explorar/explorar-modelo.js?v=4';
import { LADO } from '../calendario/calidad.js';
import { buscar } from '../calendario/candidatas/personas.js';
import { ACIERTO, HACEN_FALTA, aprender, ejemplos, progreso, puntuar, toca, vector } from './aprender.js';
import { guardar as guardarRasgos, leer as leerRasgos, rasgos } from './vision.js';
import { ALBUMES, ALTOS, BARCOS, DEFECTOS, FORMAS, NIVELES, TECLAS, VER, apilar, contar, crearMarcas, deAlbumes, entra, huella, medirBien, mejor, misma, ofrecer, pega, plegado, resumir, vecina, verBarcos } from './modelo.js';

const $ = (s) => document.querySelector(s), esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`, di = (t) => { $('#estado').textContent = t; };
const leerLocal = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } }, guardarLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin sitio */ } };
const op = { anyo: '', mes: '', ver: '', borrosas: true, imprenta: true, pilas: true, forma: 'mosaico', alto: innerWidth < 700 ? 1 : 2, tira: innerWidth >= 900, ...leerLocal('rg-favoritas'), q: '' };
if (!(op.ver in VER || String(op.ver).startsWith('barco:'))) op.ver = ''; if (!(op.forma in FORMAS)) op.forma = 'mosaico'; if (!ALTOS[op.alto]) op.alto = 2;
const recordar = () => guardarLocal('rg-favoritas', { ...op, q: '' });
let rows = [], dias = [], revisados = new Map(), marcas = crearMarcas(), personas = null, duenyo = '', turno = 0;
const taken = new Map(), albumes = new Map();
async function pedir(path, method = 'GET', body) {
  const r = await api(path, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `error ${r.status}`);
  return j;
}

// --------------------------------------------------------------- nitidez y parecido
// Google no deja leer sus fotos desde el navegador: pasan por el servidor, de doce en doce, y lo medido se recuerda aquí.
const medidas = leerLocal('rg-nitidez'), clave = (f) => f.src.slice(-14), medida = (f) => medidas[clave(f)];
let abiertas = 0, fallos = 0, tarda = 0; const espera = [];
const turnoRed = () => new Promise((ok) => { if (abiertas < 3) { abiertas++; ok(); } else espera.push(ok); }), soltar = () => { const s = espera.shift(); if (s) s(); else abiertas--; };
async function mirarFoto(blob) {
  const b = await createImageBitmap(blob), k = Math.min(1, LADO / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0, c.width, c.height); b.close();
  const px = x.getImageData(0, 0, c.width, c.height).data; return resumir(medirBien(px, c.width, c.height), huella(px, c.width, c.height));
}
async function docena(l, conVista = false) {
  await turnoRed();
  try {
    if (fallos >= 5) return; // cinco seguidos: sin conexión o sin cupo, no se insiste
    const r = await api('/api/calfotos/muestras', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ u: l.map((f) => f.src) }) }), tallas = r.headers.get('x-tallas')?.split(',').map(Number);
    if (!r.ok || tallas?.length !== l.length) throw new Error(String(r.status));
    const todo = await r.blob(); let p = 0; fallos = 0;
    for (const [i, n] of tallas.entries()) { const b = todo.slice(p, p += n, 'image/jpeg'); if (!n) continue; const k = clave(l[i]); if (!medidas[k]) await mirarFoto(b).then((m) => { medidas[k] = m; }, () => {}); if (conVista) await guardarRasgos(k, await rasgos(b)); }
    clearTimeout(tarda); tarda = setTimeout(() => guardarLocal('rg-nitidez', medidas), 1500);
  } catch (e) { fallos++; if (conVista) sinVista = e.message; } finally { soltar(); }
}
async function medirDia(x, avisa) {
  const l = x.fotos.filter((f) => !medida(f) && !(op.imprenta && pega(f, medida, { borrosas: false }))), grupos = Array.from({ length: Math.ceil(l.length / 12) }, (_, i) => l.slice(i * 12, i * 12 + 12)); let n = 0;
  await Promise.all(grupos.map(async (g) => { await docena(g); n += g.length; avisa(n, l.length); }));
  x.sinMedir = l.filter((f) => !medida(f)).length;
}

// --------------------------------------------------------------- aprender del criterio
let saber = (() => { const m = leerLocal('rg-criterio'); return m.w ? { ...m, w: Float32Array.from(m.w) } : null; })(), aprendiendo = null, sinVista = '';
/** Trae los rasgos que falten. avisa(hechas, total). */
async function mirarBien(fs, avisa = () => {}) {
  const v = await leerRasgos(fs.map(clave)), l = fs.filter((f) => !v.has(clave(f))), g = Array.from({ length: Math.ceil(l.length / 12) }, (_, i) => l.slice(i * 12, i * 12 + 12)); let n = 0;
  await Promise.all(g.map(async (x) => { await docena(x, true); n += x.length; avisa(n, l.length); }));
  return v;
}
const vectorDe = (v, f) => { const r = v.get(clave(f)); return r ? vector(r, f, medida(f)) : null; };
/** Aprende si toca. → el modelo o null si aún no se puede. */
function estudiar(avisa) {
  const marcas0 = marcas.lista(), p = progreso(marcas0); if (p.faltan) return Promise.resolve(null);
  if (!toca(saber, p.n)) return Promise.resolve(saber);
  return (aprendiendo ||= (async () => {
    const l = ejemplos(marcas0), v = await mirarBien(l, (n, de) => avisa(`Mirando tus elecciones: ${n} de ${de}…`));
    const e = l.map((r) => ({ v: vectorDe(v, r), si: r.nivel > 0, dia: diaDe(r) || r.album })).filter((x) => x.v);
    if (e.length < HACEN_FALTA * 0.9 || new Set(e.map((x) => x.si)).size < 2) throw new Error(sinVista ? `no se han podido mirar las fotos (${sinVista})` : 'no se han podido abrir bastantes fotos');
    avisa('Aprendiendo…'); const m = await aprender(e, () => new Promise((ok) => setTimeout(ok)));
    saber = { ...m, n: p.n }; guardarLocal('rg-criterio', { ...saber, w: [...saber.w].map((q) => Math.round(q * 1e4) / 1e4) }); return saber;
  })().finally(() => { aprendiendo = null; }));
}
let listoAntes = null;
function pintarAprende(t = '') {
  const p = progreso(marcas.lista()), c = $('#aprende'), en = op.ver === 'propuestas', de10 = saber && Math.round(saber.acierto * 10); c.hidden = false;
  c.innerHTML = t ? `<span>${esc(t)}</span>` : p.faltan ? `<b>${p.n} de ${HACEN_FALTA}</b><progress max="${p.n + p.faltan}" value="${p.n}"></progress><span>${esc(p.texto)} Cuentan las que tienen nivel (${p.si}) y las descartadas (${p.no}).</span>`
    : en ? `<span>${saber ? (saber.acierto < ACIERTO ? 'Todavía no distingo bien lo que te gusta: sigue eligiendo y descartando, y lo vuelvo a intentar.' : `He aprendido de ${saber.n} fotos. Entre una que te gusta y otra que no, acierto ${de10} de cada 10 veces. Marcar o descartar estas me ayuda a afinar.`) : ''}</span>`
      : `<span>Ya puedo proponerte fotos: tengo ${p.n} elecciones tuyas.</span><button type="button" data-propuestas>Ver propuestas</button>`;
  if (listoAntes === false && !p.faltan) avisar('¡Ya tengo bastantes! Puedes ver mis propuestas en «Propuestas para ti».');
  listoAntes = !p.faltan;
}

// --------------------------------------------------------------- los días
function album(u) {
  if (!albumes.has(u)) albumes.set(u, fetch(`/api/album?todas=1&v=3&u=${encodeURIComponent(u)}`).then((r) => r.json()).then((j) => {
    if (j.error) throw new Error(j.error);
    return { corto: (j.photos || []).length >= FULL, fotos: (j.photos || []).filter((p) => !p.v).map((p) => ({ src: p.u, w: p.w, h: p.h, t: p.t ?? null, album: u })) };
  }).catch((e) => { albumes.delete(u); return { error: e.message || 'sin conexión', fotos: [] }; }));
  return albumes.get(u);
}
const casa = (x) => { const w = nameWords([...x.trips.flatMap((t) => [t.r, t.s]), ...x.quien, ...(x.fotos || []).flatMap((f) => marcas.de(f)?.quien || [])].join(' ')); return nameWords(op.q).every((q) => w.some((p) => p.startsWith(q))); };
const enFecha = (d) => (!op.anyo || d.slice(0, 4) === op.anyo) && (!op.mes || d.slice(5, 7) === op.mes);
const quienIba = (l) => [...new Set([...l.flatMap((r) => r.quien), ...(l.length && duenyo ? [duenyo] : [])])];
function hacerDias() {
  if (deAlbumes(op.ver)) return daysOf(rows.filter((r) => enFecha(r.d))).map((x) => ({ ...x, quien: quienIba(rows.filter((r) => r.d === x.d)) })).filter((x) => x.albums.length && casa(x)).sort((a, b) => b.d.localeCompare(a.d));
  const by = new Map();
  for (const m of marcas.lista()) { const d = diaDe(m); if (entra(m, op.ver) && enFecha(d)) by.set(d, [...(by.get(d) || []), m]); }
  return [...by].map(([d, fotos]) => { const l = d ? rows.filter((r) => r.d === d) : []; return { d, trips: l, albums: [], quien: quienIba(l), fotos: fotos.sort((a, b) => (a.t ?? 0) - (b.t ?? 0)), listo: true }; }).filter(casa).sort((a, b) => b.d.localeCompare(a.d));
}
const titulo = (x) => [...new Set(x.trips.map((t) => [t.r, t.s].filter(Boolean).join(' · ')))].join(' + ') || 'Sin descenso ese día', fecha = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'Sin fecha');
/** Reparte las fotos del día en pilas y escondidas. Solo al pintar: mientras se marca en grande, nada cambia de sitio. */
function repartir(x) {
  const l = x.fotos.filter((f) => entra(marcas.de(f), op.ver)), filtrar = deAlbumes(op.ver), con = l.map((f) => [f, filtrar && !(marcas.nivel(f) > 0) && !marcas.de(f)?.cal ? pega(f, medida, op) : '']);
  x.pegas = con.map(([, p]) => p).filter(Boolean);
  const fotos = con.filter(([, p]) => !p || x.todas).map(([f]) => f);
  x.pilas = (filtrar && op.pilas ? apilar(fotos, medida) : fotos.map((f) => [f])).map((fs) => ({ fs, f: mejor(fs, medida, marcas.nivel), x }));
  if (op.ver === 'propuestas' && x.notas) x.pilas = x.pilas.map((p) => ({ ...p, nota: x.notas.get(p.f) ?? 0 })).filter((p) => p.nota >= saber.umbral);
}
const signo = (r) => (r?.nivel > 0 ? NIVELES[r.nivel][0] : '♡');
const pie = (r) => (r ? [r.defecto ? DEFECTOS[r.defecto][0].toLowerCase() : r.nivel === -1 && 'descartada', r.oculta && 'no se ve en la app', r.cal && TIPOS[r.cal], r.listas.join(', '), r.quien.join(', '), r.barcos.join(', ')].filter(Boolean).join(' · ') : '');
function celda(p, k) {
  const r = marcas.de(p.f), n = p.fs.length;
  return `<div class="ft${r?.nivel === -1 ? ' x' : ''}" data-k="${k}" style="--r:${Math.min(3, p.f.w / p.f.h || 1).toFixed(3)}"><button type="button" data-ver aria-label="Ver en grande${n > 1 ? `: ${n} parecidas` : ''}"><img loading="lazy" src="${esc(p.f.src)}=h${op.alto > 2 ? 680 : 340}" alt="" referrerpolicy="no-referrer"></button>${n > 1 ? `<b>+${n - 1}</b>` : ''}<button type="button" class="cor" data-cor aria-pressed="${r?.nivel > 0}" aria-label="Favorita">${signo(r)}</button>${pie(r) || p.nota ? `<i>${esc([p.nota && `✨ ${Math.round(p.nota * 100)}`, pie(r)].filter(Boolean).join(' · '))}</i>` : ''}</div>`;
}
const caja = (x) => $(`.dia[data-i="${dias.indexOf(x)}"]`);
const doblado = (x) => plegado(x, revisados, op.ver), revisable = (x) => !!x.d && ['', 'nuevas'].includes(op.ver);
const cabeza = (x) => `<h2>${esc(titulo(x))}<small>${esc(fecha(x.d))}</small></h2>`;
const botonDia = (x) => (!revisable(x) ? '' : revisados.has(x.d) ? '<button type="button" class="esc" data-plegar>Plegar</button><button type="button" class="esc" data-rev="0">Quitar «revisado»</button>' : '<button type="button" class="rev" data-rev="1">✓ Día revisado</button>');
/** Una línea: qué día es, cuántas fotos tenía y cuántas se eligieron. */
function doblez(x) {
  const n = revisados.get(x.d), si = marcas.lista().filter((r) => r.nivel > 0 && diaDe(r) === x.d).length;
  return `<button type="button" class="doblez" data-abrir aria-expanded="false"><b>✓ ${esc(titulo(x))}</b><span>${esc([fecha(x.d).replace(/^\S+ /, ''), n && plural(n, 'foto', 'fotos'), si && `♥ ${si}`].filter(Boolean).join(' · '))}</span></button>`;
}
function pintar(x) {
  const c = caja(x); if (!c) return; const pl = doblado(x); c.classList.toggle('pl', pl);
  if (pl) { c.innerHTML = doblez(x); c.style.minHeight = '0'; resumen(); return; }
  if (!x.listo) return; repartir(x);
  const hay = x.pegas.length;
  c.innerHTML = `${cabeza(x)}${x.pilas.length ? `<div class="muro">${x.pilas.map(celda).join('')}</div>` : `<p>${x.error ? 'No se ha podido abrir su álbum.' : hay ? 'Todas están escondidas.' : x.fotos.length ? 'Nada que ver con este filtro.' : 'Su álbum no tiene fotos de ese día.'}</p>`}
    ${hay ? `<button type="button" class="esc" data-esc>${x.todas ? 'Volver a esconder' : 'Ver las escondidas'}: ${esc(contar(x.pegas))}</button>` : ''}${x.sinMedir && op.borrosas ? `<p>${plural(x.sinMedir, 'foto', 'fotos')} sin comprobar la nitidez.</p>` : ''}${x.corto ? `<p>Google solo da las ${FULL} primeras fotos del álbum.</p>` : ''}${!x.error ? `<div class="pie-dia">${botonDia(x)}</div>` : ''}`;
  c.style.minHeight = '0'; c.hidden = op.ver === 'propuestas' && !x.pilas.length; resumen(); // un día sin propuestas no estorba
}
function cargar(x) {
  return (x.carga ||= (async () => {
    if (!x.listo) {
      const yo = turno, l = await Promise.all(x.albums.map(album)), v = [];
      for (const [i, a] of l.entries()) for (const f of photosOn(a.fotos, x.d, taken.get(x.albums[i])).list) if (!v.some((y) => misma(y, f))) v.push(f);
      x.fotos = v; x.error = !v.length && l.some((a) => a.error); x.corto = l.some((a) => a.corto);
      if (op.borrosas || op.pilas) await medirDia(x, (n, de) => { const s = yo === turno && caja(x)?.querySelector('[data-va]'); if (s) s.textContent = `Mirando la nitidez: ${n} de ${de}…`; });
      if (op.ver === 'propuestas') {
        // Solo la mejor de cada pila que pase los filtros: es la que se enseñaría.
        repartir(x); const fs = x.pilas.map((p) => p.f); x.pilas = null; const va = await mirarBien(fs, (n, de) => { const s = yo === turno && caja(x)?.querySelector('[data-va]'); if (s) s.textContent = `Buscando propuestas: ${n} de ${de}…`; });
        x.notas = new Map(fs.map((f) => { const q = vectorDe(va, f); return [f, q ? puntuar(saber, q) : 0]; }));
      }
      if (yo !== turno) return; x.listo = true;
    }
    pintar(x);
  })());
}
const ve = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { ve.unobserve(e.target); cargar(dias[e.target.dataset.i]); } }, { rootMargin: '900px 0px' });
function resumen() {
  const vivos = dias.filter((x) => !doblado(x)), rev = dias.length - vivos.length, l = vivos.filter((x) => x.pilas), n = l.reduce((s, x) => s + x.pilas.length, 0), m = marcas.lista().filter((r) => enFecha(diaDe(r))), de = (k) => m.filter((r) => r.nivel === k).length;
  $('#cuantas').textContent = !dias.length ? 'No hay ninguna foto con estos filtros.' : [plural(dias.length, 'día', 'días'), `${plural(n, 'foto', 'fotos')} a la vista${l.length < vivos.length ? ' (baja para cargar más)' : ''}`, ...(rev ? [plural(rev, 'día revisado', 'días revisados')] : []), ...[1, 2, 3].map((k) => `${NIVELES[k][0]} ${de(k)}`)].join(' · ');
  pintarAprende();
}
async function empezar() {
  turno++; ve.disconnect(); dias = hacerDias(); recordar();
  for (const b of $('#ayudas').children) b.setAttribute('aria-pressed', op[b.dataset.a]);
  $('#ayudas').hidden = !deAlbumes(op.ver);
  if (op.ver === 'propuestas') {
    const yo = turno, espera0 = dias; dias = []; $('#dias').innerHTML = ''; $('#cuantas').textContent = '';
    try { pintarAprende(progreso(marcas.lista()).faltan ? '' : 'Preparando las propuestas. La primera vez tarda un poco…'); const m = await estudiar((t) => { if (yo === turno) pintarAprende(t); }); if (yo !== turno) return; pintarAprende(); if (!m || m.acierto < ACIERTO) return; } catch (e) { if (yo === turno) pintarAprende(`No he podido aprender: ${e.message}. Prueba otra vez más tarde.`); return; }
    dias = espera0;
  }
  $('#dias').innerHTML = dias.map((x, i) => (doblado(x) ? `<section class="dia pl" data-i="${i}" style="min-height:0">${doblez(x)}</section>` : `<section class="dia" data-i="${i}">${cabeza(x)}<p data-va>Cargando…</p></section>`)).join('');
  resumen(); for (const [i, c] of [...$('#dias').children].entries()) if (!doblado(dias[i])) ve.observe(c);
}

// --------------------------------------------------------------- guardar
let cola = Promise.resolve(), pendientes = 0; const hechas = [];
const estado = (f) => { const r = marcas.de(f); return { nivel: r?.nivel || 0, quien: r?.quien || [], barcos: r?.barcos || [], defecto: r?.defecto || '', oculta: !!r?.oculta, listas: r?.listas || [], cal: r?.cal || '' }; };
/** Se ve al momento y se guarda detrás, en orden: se puede pasar a la siguiente sin esperar. */
function marcar(p, fs, cambio, deshacer = false) {
  if ('cal' in cambio && fs.some((f) => marcas.de(f)?.fija)) { avisar('Ya está aceptada o la propuso un socio. Cámbiala en «Candidatas».'); return false; }
  if (!deshacer) hechas.push({ p, f: fs[0], fs: fs.map((f) => [f, estado(f)]) });
  const cuerpo = fs.map((f) => { const r = marcas.meter(f), d = p.x.d; Object.assign(r, cambio); return { src: r.src, w: r.w, h: r.h, t: r.t, album: f.album || r.album, donde: r.donde || [...new Set(p.x.trips.map((t) => t.r))].join(' + '), mes: Number((diaDe(f) || d).slice(5, 7)) || 0 }; });
  pintarAprende(); pendientes++; di('Guardando…');
  encolar(async () => { for (let i = 0; i < cuerpo.length; i += 40) await pedir('/api/calfotos/seleccion', 'PUT', { fotos: cuerpo.slice(i, i + 40), ...cambio }); });
  return true;
}
function encolar(guardar) {
  cola = cola.then(async () => {
    try { await guardar(); if (!--pendientes) di('✓ Guardado'); } catch (e) {
      pendientes--; di('No se ha guardado'); avisar(`No se ha guardado: ${e.message}`);
      if (!pendientes) await releer().catch(() => {});
    }
  });
}
/** Marcar un día entero como revisado, o quitarlo. */
function revisar(x, si, deshaciendo = false) {
  if (!revisable(x) || si === revisados.has(x.d)) return false;
  const n = x.fotos?.length || revisados.get(x.d) || 0; if (si) revisados.set(x.d, n); else revisados.delete(x.d); x.abierto = false;
  if (!deshaciendo) hechas.push({ dia: x, si });
  pendientes++; di('Guardando…'); encolar(() => pedir('/api/calfotos/seleccion', 'PUT', { dia: x.d, revisado: si, n }));
  if (!v.p) { if (si || x.listo) pintar(x); else desplegar(x); } return true;
}
/** Un día plegado que nunca se ha cargado hay que cargarlo al abrirlo. */
function desplegar(x) {
  const c = caja(x); if (!c) return; if (x.listo) { pintar(x); return; }
  c.classList.remove('pl'); c.innerHTML = `${cabeza(x)}<p data-va>Cargando…</p>`; cargar(x);
}
/** Al plegar un día largo, la página se queda en su línea y no más abajo. */
function volverA(x) { const c = caja(x); if (c && c.getBoundingClientRect().top < 60) c.scrollIntoView({ block: 'start' }); c?.querySelector('button')?.focus({ preventScroll: true }); }
/** Tras un fallo, manda lo que hay guardado de verdad. */
async function releer() { const j = await pedir('/api/calfotos/seleccion'); marcas = crearMarcas(j); revisados = new Map((j.dias || []).map((r) => [r.dia, r.n])); if (v.p) pintarV(); else dias.forEach(pintar); }
addEventListener('beforeunload', (e) => { if (pendientes) e.preventDefault(); });

// --------------------------------------------------------------- en grande
const d = $('#v'), v = { p: null, f: null, gente: false, barcos: false, q: '', mal: '' }; let ultimos = leerLocal('rg-favoritas-gente').l || [], mal = 0;
function avisar(t) { v.mal = t; clearTimeout(mal); mal = setTimeout(() => { v.mal = ''; $('#v-mal')?.remove(); }, 6000); if (v.p) pintarV(); else di(t); }
const serie = () => dias.flatMap((x) => (doblado(x) && x !== v.p?.x ? [] : x.pilas || []));
/** Los nombres que se ofrecen: al escribir, los que casan; si no, quien iba ese día. */
const nombres = () => { const puestos = estado(v.f).quien; return v.q ? buscar(personas || [], v.q).slice(0, 8).map((p) => p.name) : ofrecer(v.p.x.quien, puestos); };
const boton = (dato, si, t, tecla) => `<button type="button" ${dato} aria-pressed="${si}">${t}${tecla ? `<kbd>${tecla}</kbd>` : ''}</button>`;
function pintarV() {
  const { p, f } = v, e = estado(f), l = serie(), i = l.indexOf(p), src = `${f.src}=w1800`, tocado = document.activeElement?.closest?.('#v-m button')?.dataset, escribe = document.activeElement?.id === 'v-q';
  const img = $('#v-img');
  if (img.dataset.src !== src) { img.dataset.src = src; img.src = `${f.src}=h340`; const g = new Image(); g.referrerPolicy = 'no-referrer'; g.onload = () => { if (img.dataset.src === src) img.src = src; }; g.src = src; for (const n of [l[i + 1], l[i - 1]]) if (n) { const y = new Image(); y.referrerPolicy = 'no-referrer'; y.src = `${n.f.src}=w1800`; } }
  const m = medida(f), peg = pega(f, medida);
  $('#v-n').innerHTML = `<b>${esc(titulo(p.x))}</b><span>${esc([fecha(p.x.d), `${i + 1} de ${l.length}`, `${f.w} × ${f.h}`, p.nota && `✨ propuesta ${Math.round(p.nota * 100)}`, (() => { const a = progreso(marcas.lista()); return a.faltan && `aprendo con ${a.n} de ${HACEN_FALTA}`; })(), peg && (m?.a === peg ? peg : `no imprimible: ${peg}`)].filter(Boolean).join(' · '))}</span>`;
  $('.v-f').classList.remove('lupa');
  $('[data-tira]').setAttribute('aria-pressed', op.tira); $('#v-s').hidden = !op.tira;
  if (op.tira) {
    const de = Math.max(0, i - 15); $('#v-s').innerHTML = l.slice(de, i + 16).map((x, k) => { const r = marcas.de(x.f); return `<button type="button" data-s="${de + k}" class="${r?.nivel === -1 ? 'x' : ''}"${x === p ? ' aria-current="true"' : ''} aria-label="Foto ${de + k + 1}"><img src="${esc(x.f.src)}=h340" alt="" referrerpolicy="no-referrer">${r?.nivel > 0 ? `<i>${signo(r)}</i>` : ''}</button>`; }).join('');
    const c = $('#v-s [aria-current]'); if (c) $('#v-s').scrollLeft = c.offsetLeft - ($('#v-s').clientWidth - c.offsetWidth) / 2;
  }
  $('#v-p').hidden = p.fs.length < 2;
  $('#v-p').innerHTML = p.fs.length < 2 ? '' : `${p.fs.map((x, k) => `<button type="button" data-pila="${k}" class="${estado(x).nivel === -1 ? 'x' : ''}"${x === f ? ' aria-current="true"' : ''} aria-label="Parecida ${k + 1} de ${p.fs.length}"><img src="${esc(x.src)}=h112" alt="" referrerpolicy="no-referrer"></button>`).join('')}<button type="button" class="todas" data-otras>${p.fs.length > 2 ? `Descartar las otras ${p.fs.length - 1}` : 'Descartar la otra'}</button>`;
  $('#v-p [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const otros = v.barcos || e.barcos.some((b) => b !== BARCOS[0]), gente = v.gente || v.p.x.quien.length > 0 || e.cal === 'packrafters' || e.quien.length > 0, corrida = $('#v-m .gente')?.scrollLeft || 0, n = gente ? nombres() : [], mismos = ultimos.length && ultimos.join() !== e.quien.join();
  $('#v-m').innerHTML = `${v.mal ? `<p id="v-mal" role="alert">${esc(v.mal)}</p>` : ''}
    <div class="fila" role="group" aria-label="Nivel">${Object.entries(NIVELES).map(([k, [s, t, c]]) => boton(`data-nivel="${k}"`, e.nivel === Number(k), `${s} ${t}`, c)).join('')}${boton('data-nivel="-1"', e.nivel === -1, '✕<span> Descartar</span>', 'X').replace('>', ' aria-label="Descartar">')}${Object.entries(DEFECTOS).map(([k, [t, c]]) => boton(`data-defecto="${k}"`, e.defecto === k, t, c)).join('')}</div>
    <div class="fila" role="group" aria-label="Calendario y personas">${boton('data-cal="packrafters"', e.cal === 'packrafters', 'Cal. Packrafters', 'P')}${boton('data-cal="paisajes"', e.cal === 'paisajes', 'Cal. Paisajes', 'S')}${gente ? '' : '<button type="button" data-gente>¿Quién sale?<kbd>Q</kbd></button>'}${boton(`data-barco="${BARCOS[0]}"`, e.barcos.includes(BARCOS[0]), BARCOS[0], 'M')}${otros ? '' : '<button type="button" data-otros>Otro packraft…</button>'}${Object.entries(ALBUMES).map(([a, t]) => boton(`data-album="${a}"`, e.listas.includes(a), a, t)).join('')}${boton('data-oculta', e.oculta, 'No mostrar en la app', 'H')}</div>
    ${otros ? `<div class="fila" role="group" aria-label="Marca del packraft">${[...new Set([...BARCOS.slice(1), ...marcas.lista().flatMap((r) => r.barcos), ...e.barcos])].filter((b) => b !== BARCOS[0]).map((b) => boton(`data-barco="${esc(b)}"`, e.barcos.includes(b), esc(b))).join('')}<button type="button" data-escribe>Otra marca…</button></div>` : ''}
    ${gente ? `<div class="fila gente" role="group" aria-label="Quién sale">${n.map((x, k) => boton(`data-n="${esc(x)}"`, e.quien.includes(x), esc(x), !v.q && k < 10 ? String((k + 1) % 10) : '')).join('')}${mismos && !v.q ? `<button type="button" data-mismos>↻ Los de antes: ${esc(ultimos.slice(0, 3).join(', '))}${ultimos.length > 3 ? ` y ${ultimos.length - 3} más` : ''}<kbd>R</kbd></button>` : ''}<input id="v-q" type="search" value="${esc(v.q)}" placeholder="Otra persona…" aria-label="Buscar a otra persona" autocomplete="off" enterkeyhint="done"></div>` : ''}`;
  if (v.vista === f && $('#v-m .gente')) $('#v-m .gente').scrollLeft = corrida; v.vista = f;
  if (escribe) { const q = $('#v-q'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); } else if (tocado) [...$('#v-m').querySelectorAll('button')].find((b) => Object.entries(tocado).every(([k, x]) => b.dataset[k] === x))?.focus();
  $('[data-paso="-1"]').disabled = i <= 0;
}
function abrirV(p) { Object.assign(v, { p, f: p.f, gente: false, barcos: false, q: '', mal: '' }); if (!d.open) d.showModal(); d.focus(); pintarV(); }
async function paso(n) {
  let l = serie(), i = l.indexOf(v.p); const p = v.p;
  // Al acabar lo cargado se sigue con el día siguiente.
  while (n > 0 && i === l.length - 1) { const x = dias.find((y) => !y.pilas && !doblado(y)); if (!x) { avisar('Era la última.'); return; } $('#v-n').textContent = 'Cargando el día siguiente…'; await cargar(x); if (v.p !== p) return; l = serie(); i = l.indexOf(p); }
  if (l[i + n]) abrirV(l[i + n]);
}
/** El primer hueco de otro día (salto 1 o -1) o la siguiente sin marcar (salto 0). Carga los días que hagan falta. → pila o null */
async function lejos(p, salto) {
  if (salto < 0) { const l = dias.slice(0, dias.indexOf(p.x)).reverse(); return l.find((x) => x.pilas?.length && !doblado(x))?.pilas[0] || null; }
  const sin = (q) => !entra(marcas.de(q.f), 'nuevas'), primera = dias.indexOf(p.x);
  if (!salto) { const q = p.x.pilas.slice(p.x.pilas.indexOf(p) + 1).find((y) => !sin(y)); if (q) return q; }
  for (const x of dias.slice(primera + 1)) { if (doblado(x)) continue; if (!x.pilas) { di('Cargando…'); await cargar(x); di(''); } const q = salto ? x.pilas?.[0] : x.pilas?.find((y) => !sin(y)); if (q) return q; }
  return null;
}
async function saltar(salto) { const p = v.p, q = await lejos(p, salto); if (v.p !== p) return; if (q) abrirV(q); else avisar(salto < 0 ? 'Es el primer día.' : 'No hay más.'); }
/** Al tamaño real y donde se toque, para ver si está nítida. */
function lupa(x = 0.5, y = 0.5) {
  const c = $('.v-f'), img = $('#v-img'); if (c.classList.toggle('lupa')) { img.style.objectPosition = `${x * 100}% ${y * 100}%`; const f = v.f, g = new Image(); g.referrerPolicy = 'no-referrer'; g.onload = () => { if (v.f === f && c.classList.contains('lupa')) img.src = g.src; }; g.src = `${f.src}=w${Math.min(f.w, 4096)}`; } else img.style.objectPosition = '';
}
const nivel = (k) => {
  const ya = estado(v.f).nivel === k, { p, f } = v; marcar(p, [f], k === -1 && ya ? { nivel: 0, defecto: '' } : { nivel: ya ? 0 : k });
  if (k !== -1 || ya) { pintarV(); return; }
  seguir(p, f);
};
/** Tras descartar: a la siguiente de la pila que quede o, si no, a la otra foto. */
function seguir(p, f) {
  const otra = p.fs.slice(p.fs.indexOf(f) + 1).concat(p.fs).find((x) => estado(x).nivel !== -1); if (otra && !p.fs.some((x) => estado(x).nivel > 0)) { v.f = otra; pintarV(); } else paso(1);
}
function albumPropio(a, p = v.p, f = v.f) { const l = estado(f).listas; marcar(p, [f], { listas: l.includes(a) ? l.filter((x) => x !== a) : [...l, a] }); if (v.p) pintarV(); }
/** Fuera de las galerías de la guía. No la descarta: puede valer para el calendario. */
function ocultar(p = v.p, f = v.f) { marcar(p, [f], { oculta: !estado(f).oculta }); if (v.p) pintarV(); }
/** Marcar un defecto descarta la foto, salvo que ya tenga nivel. Quitarlo la recupera. → ¿se ha descartado? */
function defecto(k, p = v.p, f = v.f) {
  const e = estado(f), quita = e.defecto === k, baja = !quita && e.nivel < 1; marcar(p, [f], { defecto: quita ? '' : k, ...(baja ? { nivel: -1 } : quita && e.nivel === -1 ? { nivel: 0 } : {}) });
  if (v.p) { if (baja) seguir(p, f); else pintarV(); } return baja;
}
const cal = (t) => { if (marcar(v.p, [v.f], { cal: estado(v.f).cal === t ? '' : t })) pintarV(); };
function gente(l) { marcar(v.p, [v.f], { quien: l }); if (l.length) { ultimos = l; guardarLocal('rg-favoritas-gente', { l }); } v.q = ''; v.gente = true; pintarV(); }
function barco(b, p = v.p, f = v.f) { const l = estado(f).barcos; marcar(p, [f], { barcos: l.includes(b) ? l.filter((x) => x !== b) : [...l, b] }); pintarVer(); if (v.p) pintarV(); }
const persona = (n) => { const l = estado(v.f).quien; gente(l.includes(n) ? l.filter((x) => x !== n) : [...l, n]); };
function pedirGente() { v.gente = true; if (!personas) pedir('/api/calfotos/personas').then((j) => { personas = j.personas; if (v.q) pintarV(); }, () => {}); }
function deshacer() {
  const h = hechas.pop(); if (!h) return;
  if (h.dia) { revisar(h.dia, !h.si, true); if (v.p) { if (!h.si || !h.dia.pilas?.length) pintarV(); else abrirV(h.dia.pilas[0]); } return; }
  for (const [f, e] of h.fs) marcar(h.p, [f], marcas.de(f)?.fija || estado(f).cal === e.cal ? { nivel: e.nivel, quien: e.quien, barcos: e.barcos, defecto: e.defecto, oculta: e.oculta, listas: e.listas } : e, true);
  if (!v.p) return;
  if (h.p.x.pilas?.includes(h.p)) { v.p = h.p; v.f = h.f; } pintarV();
}
d.onclick = (e) => {
  if (e.target.id === 'v-img') { const r = e.target.getBoundingClientRect(), { w, h } = v.f, k = Math.min(r.width / w, r.height / h), en = (p, lado, foto) => Math.min(1, Math.max(0, (p - (lado - foto * k) / 2) / (foto * k))); lupa(en(e.clientX - r.left, r.width, w), en(e.clientY - r.top, r.height, h)); return; }
  const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
  if ('cerrar' in s) d.close(); else if ('teclas' in s) leyenda(); else if ('tira' in s) { op.tira = !op.tira; recordar(); pintarV(); } else if (s.s) abrirV(serie()[s.s]); else if (s.paso) paso(Number(s.paso)); else if (s.nivel) nivel(Number(s.nivel)); else if (s.cal) { pedirGente(); v.gente = s.cal === 'packrafters'; cal(s.cal); }
  else if (s.defecto) defecto(s.defecto); else if ('oculta' in s) ocultar(); else if (s.album) albumPropio(s.album); else if (s.barco) barco(s.barco); else if ('otros' in s) { v.barcos = true; pintarV(); }
  else if ('escribe' in s) { const n = prompt('¿Qué marca es?')?.trim().slice(0, 40); v.barcos = true; if (n) { const ya = [...BARCOS, ...marcas.lista().flatMap((r) => r.barcos)].find((b) => b.toLowerCase() === n.toLowerCase()) || n; if (!estado(v.f).barcos.includes(ya)) barco(ya); } }
  else if ('gente' in s) { pedirGente(); pintarV(); } else if ('mismos' in s) gente(ultimos); else if (s.n) persona(s.n);
  else if (s.pila) { v.f = v.p.fs[s.pila]; pintarV(); } else if ('otras' in s) { const l = v.p.fs.filter((f) => f !== v.f && estado(f).nivel < 1 && !estado(f).cal); if (l.length) { marcar(v.p, l, { nivel: -1 }); pintarV(); } }
};
d.oninput = (e) => { if (e.target.id === 'v-q') { v.q = e.target.value; pedirGente(); pintarV(); } };
d.onkeydown = (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.id === 'v-q') { if (e.key === 'Enter') { e.preventDefault(); const n = v.q.trim() && (nombres()[0] || v.q.trim()); if (n) persona(n); } else if (e.key === 'Escape') { e.preventDefault(); v.q = ''; d.focus(); pintarV(); } else if (!v.q && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); d.focus(); paso(e.key === 'ArrowRight' ? 1 : -1); } return; }
  const k = e.key.toLowerCase(), n = Object.keys(NIVELES).find((x) => NIVELES[x][2].toLowerCase() === k), hecho = () => e.preventDefault();
  if (k === 'arrowright' || (k === ' ' && e.target === d)) { hecho(); paso(1); } else if (k === 'arrowleft') { hecho(); paso(-1); } else if (n) nivel(Number(n)); else if (k === 'x') nivel(-1); else if (k === 'z') deshacer(); else if (k === 'm') barco(BARCOS[0]); else if (k === 'h') ocultar(); else if (k === 'c') albumPropio('Carnage'); else if (k === 'b') defecto('borrosa'); else if (k === 'o') defecto('otro'); else if (k === '?') leyenda(); else if (k === 'l') lupa(); else if (k === 'v') { op.tira = !op.tira; recordar(); pintarV(); } else if (k === 'j' || k === 'pagedown') { hecho(); saltar(1); } else if (k === 'k' || k === 'pageup') { hecho(); saltar(-1); } else if (k === 'n') saltar(0); else if (k === 'e') { if (revisar(v.p.x, true)) saltar(1); }
  else if (k === 'p' || k === 's') { pedirGente(); v.gente = k === 'p'; cal(k === 'p' ? 'packrafters' : 'paisajes'); } else if (k === 'q') { hecho(); pedirGente(); pintarV(); $('#v-q').focus(); } else if (k === 'r' && ultimos.length) gente(ultimos);
  else if (/^[0-9]$/.test(k) && $('#v-q')) { const x = nombres()[(Number(k) || 10) - 1]; if (x) persona(x); }
  else if ((k === 'arrowdown' || k === 'arrowup') && v.p.fs.length > 1) { hecho(); const l = v.p.fs; v.f = l[(l.indexOf(v.f) + (k === 'arrowdown' ? 1 : l.length - 1)) % l.length]; pintarV(); }
};
let x0 = null;
$('.v-f').addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
$('.v-f').addEventListener('touchend', (e) => { const dx = x0 === null ? 0 : e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) paso(dx < 0 ? 1 : -1); });
d.addEventListener('close', () => { const x = v.p?.x, f = v.p?.f; v.p = null; $('#v-img').removeAttribute('src'); delete $('#v-img').dataset.src; dias.forEach(pintar); if (x && doblado(x)) volverA(x); else if (x) enfocar(x.pilas?.find((p) => p.fs.includes(f)) || x.pilas?.[0]); });

// --------------------------------------------------------------- las miniaturas con el teclado
const celdaDe = (p) => p && caja(p.x)?.querySelector(`.ft[data-k="${p.x.pilas.indexOf(p)}"]`);
function enfocar(p) { const c = celdaDe(p); if (!c) return; c.querySelector('[data-ver]').focus({ preventScroll: true }); c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
const enFoco = () => { const c = document.activeElement?.closest?.('.ft'); return c ? dias[c.closest('.dia').dataset.i].pilas[c.dataset.k] : null; };
function repintarCelda(p) { const c = celdaDe(p); if (c) c.outerHTML = celda(p, p.x.pilas.indexOf(p)); resumen(); }
const ley = $('#ley');
function leyenda() {
  ley.innerHTML = `<button type="button" aria-label="Cerrar">×</button>${TECLAS.map(([t, l]) => `<section><h2>${t}</h2><dl>${l.map(([k, q]) => `<dt>${k.split(k.includes(' a ') ? '|' : ' ').map((x) => `<kbd>${esc(x)}</kbd>`).join('')}</dt><dd>${esc(q)}</dd>`).join('')}</dl></section>`).join('')}`;
  ley.showModal();
}
ley.onclick = (e) => { if (e.target === ley || e.target.closest('button')) ley.close(); }; ley.onkeydown = (e) => { if (e.key === '?') ley.close(); };
function vista() { const c = $('#dias'); c.dataset.forma = op.forma; c.style.setProperty('--h', `${ALTOS[op.alto]}px`); $('#forma').value = op.forma; $('[data-t="-1"]').disabled = !op.alto; $('[data-t="1"]').disabled = op.alto === ALTOS.length - 1; recordar(); }
/** Cambiar de vista o de tamaño sin perder de vista la foto en la que se estaba. */
function cambiarVista(x) { const p = enFoco(), grande = op.alto > 2; Object.assign(op, x); vista(); if (op.alto > 2 !== grande) dias.forEach(pintar); if (p) enfocar(p); }
const tamanyo = (n) => cambiarVista({ alto: Math.min(ALTOS.length - 1, Math.max(0, op.alto + n)) });
document.addEventListener('keydown', async (e) => {
  if (d.open || ley.open || e.ctrlKey || e.metaKey || e.altKey || $('main').hidden || e.target.closest?.('input, select, dialog')) return;
  const k = e.key.toLowerCase(), hecho = () => e.preventDefault(), p = enFoco();
  if (k === '?') { leyenda(); return; } if (k === '+' || k === '-') { tamanyo(k === '+' ? 1 : -1); return; }
  if (k === 'v') { const l = Object.keys(FORMAS); cambiarVista({ forma: l[(l.indexOf(op.forma) + 1) % l.length] }); return; }
  if (k === 'z' && hechas.length) { const h = hechas.at(-1); deshacer(); if (h.dia) { volverA(h.dia); return; } if (h.p.x.pilas?.includes(h.p)) { repintarCelda(h.p); enfocar(h.p); } return; }
  const flecha = { arrowleft: -1, arrowright: 1, arrowup: -1, arrowdown: 1 }[k];
  if (!p) { if (flecha || k === 'j' || k === 'n') { const q = serie().find((y) => celdaDe(y)?.getBoundingClientRect().bottom > 60); if (q) { hecho(); enfocar(q); } } return; }
  const l = serie(), i = l.indexOf(p), n = Object.keys(NIVELES).find((x) => NIVELES[x][2].toLowerCase() === k);
  if (k === 'arrowleft' || k === 'arrowright') { hecho(); enfocar(l[i + flecha]); }
  else if (flecha) { hecho(); const c = l.map((q) => { const r = celdaDe(q).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }), j = vecina(c, i, flecha); if (j >= 0) enfocar(l[j]); }
  else if (n || k === 'x') { const a = n ? Number(n) : -1; marcar(p, [p.f], { nivel: estado(p.f).nivel === a ? 0 : a }); const baja = estado(p.f).nivel === -1; repintarCelda(p); enfocar(baja && l[i + 1] ? l[i + 1] : p); }
  else if (k === 's') { marcar(p, [p.f], { cal: estado(p.f).cal === 'paisajes' ? '' : 'paisajes' }); repintarCelda(p); enfocar(p); }
  else if (k === 'b' || k === 'o') { const baja = defecto(k === 'b' ? 'borrosa' : 'otro', p, p.f); repintarCelda(p); enfocar(baja && l[i + 1] ? l[i + 1] : p); }
  else if (k === 'c') { albumPropio('Carnage', p, p.f); repintarCelda(p); enfocar(p); }
  else if (k === 'h') { ocultar(p, p.f); repintarCelda(p); enfocar(p); }
  else if (k === 'm') { barco(BARCOS[0], p, p.f); repintarCelda(p); enfocar(p); }
  else if (k === 'p' || k === 'q') { hecho(); abrirV(p); pedirGente(); if (k === 'p' && estado(p.f).cal !== 'packrafters') cal('packrafters'); else pintarV(); if (k === 'q') $('#v-q').focus(); }
  else if (k === 'e') { const q = await lejos(p, 1); if (enFoco() !== p) return; if (revisar(p.x, true)) { volverA(p.x); if (q) enfocar(q); } }
  else if (k === 'j' || k === 'k' || k === 'n') { const q = await lejos(p, { j: 1, k: -1, n: 0 }[k]); if (q && enFoco() === p) enfocar(q); }
});

// --------------------------------------------------------------- eventos
const opcion = (k, t, y) => `<option value="${esc(k)}"${k === y ? ' selected' : ''}>${esc(t)}</option>`;
function pintarVer() {
  const barcos = verBarcos(marcas.lista()); if (op.ver.startsWith('barco:') && !barcos.some(([k]) => k === op.ver)) barcos.push([op.ver, `Packraft ${op.ver.slice(6)}`]);
  // Con claves numéricas, Object.entries las pone delante: el orden se dice aquí.
  $('#ver').innerHTML = [...['', 'nuevas', 'propuestas', '1', '2', '3', 'packrafters', 'paisajes', 'album:Carnage'].map((k) => [k, VER[k]]), ...barcos, ...['-1', 'defecto:borrosa', 'defecto:otro', 'ocultas'].map((k) => [k, VER[k]])].map(([k, t]) => opcion(k, t, op.ver)).join('');
}
$('#dias').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = dias[b.closest('.dia').dataset.i];
  if ('abrir' in b.dataset) { x.abierto = true; desplegar(x); return; } if ('plegar' in b.dataset) { x.abierto = false; pintar(x); volverA(x); return; }
  if (b.dataset.rev) { const si = b.dataset.rev === '1'; revisar(x, si); if (si) volverA(x); return; }
  if ('esc' in b.dataset) { x.todas = !x.todas; pintar(x); return; }
  const c = b.closest('.ft'), k = c.dataset.k, p = x.pilas[k]; if ('ver' in b.dataset) { abrirV(p); return; }
  marcar(p, [p.f], { nivel: estado(p.f).nivel > 0 ? 0 : 1 }); c.outerHTML = celda(p, k); caja(x).querySelector(`[data-k="${k}"] [data-cor]`).focus(); resumen();
};
$('#aprende').onclick = (e) => { if ('propuestas' in e.target.dataset) { op.ver = $('#ver').value = 'propuestas'; empezar(); } };
for (const k of ['anyo', 'mes', 'ver']) $(`#${k}`).onchange = (e) => { op[k] = e.target.value; empezar(); };
let teclea = 0; $('#q').oninput = (e) => { clearTimeout(teclea); teclea = setTimeout(() => { op.q = e.target.value; empezar(); }, 300); };
$('.vista').onclick = (e) => { const { t, teclas } = e.target.dataset; if (t) tamanyo(Number(t)); if (teclas !== undefined) leyenda(); }; $('#forma').onchange = (e) => cambiarVista({ forma: e.target.value });
$('#ayudas').onclick = (e) => { const k = e.target.dataset.a; if (!k) return; op[k] = !op[k]; empezar(); };

gate('calendario', async () => {
  const json = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`no se ha podido leer ${u}`); return r.json(); };
  const [publico, gente, priv, sel] = await Promise.all([json('/data/calendar.json'), json('/data/companeros.json'), can('companeros') ? pedir('/api/companions/data').catch(() => null) : null, pedir('/api/calfotos/seleccion')]);
  marcas = crearMarcas(sel); revisados = new Map((sel.dias || []).map((r) => [r.dia, r.n])); duenyo = gente.find((g) => g.owner)?.name || '';
  rows = filas(publico, priv?.rows, new Map([...gente, ...(priv?.companions || [])].map((c) => [c.id, c.name])));
  for (const r of rows) for (const u of r.albums || []) taken.set(u, [...(taken.get(u) || []), r.d]);
  const l = [...new Set([...anyos(rows), ...anyosDe(marcas.lista())])].sort().reverse(); if (op.anyo && !l.includes(op.anyo)) op.anyo = '';
  if (!('anyo' in leerLocal('rg-favoritas'))) op.anyo = l[0] || '';
  $('#anyo').innerHTML = opcion('', 'Todos los años', op.anyo) + l.map((y) => opcion(y, y, op.anyo)).join('');
  $('#mes').innerHTML = opcion('', 'Todo el año', op.mes) + MESES.map((t, i) => opcion(String(i + 1).padStart(2, '0'), t, op.mes)).join('');
  pintarVer();
  $('#forma').innerHTML = Object.entries(FORMAS).map(([k, t]) => opcion(k, t, op.forma)).join(''); $('main').hidden = false; vista(); empezar();
});
