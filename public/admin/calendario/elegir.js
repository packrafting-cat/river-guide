// Elegir la foto sin salir de la lámina (/admin/calendario/): los descensos de ese mes con sus fotos, las favoritas del equipo, las candidatas o un enlace.
// Tocar una foto la pone en la lámina y se sigue eligiendo. Las reglas son las de «Fotos por descensos» (explorar/explorar-modelo.js).
import { FULL, photosOn } from '../companeros/fotos/albumes.js';
import { QUEDA, agrupar, anyos, anyosDe, captura, deGaleria, delMes, misma } from './explorar/explorar-modelo.js';
import { etiquetar } from './calidad.js';
import { MESES } from './modelo.js';
import { JUSTA, MINIMA, esAlbum } from './paginas.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nombre = (m) => (m ? MESES[m - 1] : 'Portada'), plural = (n, a, b) => `${n} ${n === 1 ? a : b}`, TANDA = 24;
const fecha = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const FUENTES = { descensos: 'Descensos', top: 'Top', candidatas: 'Candidatas', enlace: 'Pegar enlace' };
const cache = new Map();
function album(u) {
  if (!cache.has(u)) cache.set(u, fetch(`/api/album?todas=1&v=3&u=${encodeURIComponent(u)}`).then((r) => r.json()).then((j) => {
    if (j.error) throw new Error(j.error);
    return { titulo: j.title || '', corto: (j.photos || []).length >= FULL, fotos: (j.photos || []).filter((p) => !p.v).map((p) => ({ src: p.u, w: p.w, h: p.h, t: p.t, album: u })) };
  }).catch((e) => { cache.delete(u); return { error: e.message || 'sin conexión', fotos: [] }; }));
  return cache.get(u);
}

/**
 * el: dónde va · anyo: de qué año salen de entrada · filas(): descensos · top(): { u, fotos } álbum de favoritas y fotones · candidatas(): las del equipo
 * lugar(): { mes, tipo, hueco, huecos, foto } lo que se está montando · cabe(foto) → { ppp, queda } en ese hueco · fotoUrl(src, ancho): de dónde leerla para ver si sale oscura o borrosa · poner(foto o null) · cerrado(): al acabar
 */
export function montarElegir(el, op) {
  let fuente = 'descensos', anyo = String(op.anyo), anyoTop = String(op.anyo), libre = false, todas = false, turno = 0, clave = '', antes = null, pegado = null, rows = null, grupos = [], opcionesAnyo = [];
  const abierta = () => !el.hidden;
  /** Las que valen para este hueco. justas y corta: cuántas no se recomiendan y se esconden, salvo que se pidan. De las que ya tienen ficha (candidatas) no se esconden las justas. */
  function sirven(fotos) {
    const l = fotos.filter((f) => !captura(f)).map((f) => ({ ...f, ...op.cabe(f) })).filter((f) => f.ppp >= MINIMA);
    const justa = (f) => f.queda >= QUEDA && f.ppp < JUSTA && !f.id;
    return { l: todas ? l : l.filter((f) => f.queda >= QUEDA && !justa(f)), justas: l.filter(justa).length, corta: l.filter((f) => f.queda < QUEDA).length };
  }
  const boton = (f, i, k, mas) => {
    const y = op.lugar().foto, si = y && misma(y, f), n = [f.votos ? `♥ ${f.votos}` : '', f.antes && `ya en ${f.antes}`, f.queda < QUEDA && 'se recorta', f.ppp < JUSTA && 'justa'].filter(Boolean).join(' · ');
    return `<div class="el-f"><button type="button" data-calidad="${esc(f.src)}" data-g="${i}" data-k="${k}" aria-pressed="${!!si}" aria-label="Poner esta foto en la lámina"><img loading="lazy" src="${esc(f.src)}=w400-h300-c" alt="" referrerpolicy="no-referrer">${n ? `<span>${esc(n)}</span>` : ''}</button>${mas}</div>`;
  };
  /** Un grupo de fotos: un descenso o una lista. De cada tanda de casi iguales sale una, y el resto detrás. */
  function rejilla(g, i) {
    const { l, justas, corta } = sirven(g.fotos), fuera = [justas && plural(justas, 'justa de resolución', 'justas de resolución'), corta && `${corta} que se ${corta === 1 ? 'recorta' : 'recortan'} mucho`].filter(Boolean).join(' y '), tandas = agrupar(l), ver = tandas.slice(0, g.tope || TANDA); g.vistas = l;
    const una = (t) => { const k = t[0].src, si = g.abiertas?.has(k), y = op.lugar().foto, la = (y && t.find((f) => misma(f, y))) || t[Math.floor(t.length / 2)], mas = t.length > 1 ? `<button type="button" class="el-mas" data-g="${i}" data-abre="${esc(k)}" aria-expanded="${!!si}" aria-label="${si ? 'Recoger' : 'Ver'} las ${t.length} casi iguales">${si ? '−' : `+${t.length - 1}`}</button>` : ''; return (si ? t : [la]).map((f, n) => boton(f, i, l.indexOf(f), n ? '' : mas)).join(''); };
    return `${l.length ? `<div class="el-r">${ver.map(una).join('')}</div>` : `<p class="nota">${g.fotos.length ? (fuera ? 'Ninguna recomendada para este hueco.' : 'Ninguna vale para este hueco.') : g.vacio || 'No hay fotos.'}</p>`}
      ${tandas.length > ver.length ? `<button type="button" class="el-v" data-g="${i}" data-tope>Ver ${tandas.length - ver.length} más</button>` : ''}${fuera ? `<button type="button" class="el-v" data-todas>${todas ? 'Esconder' : 'Ver también'} ${fuera}</button>` : ''}${corta && !todas && op.lugar().huecos === 1 && op.lugar().mes && g.fotos.some((f) => f.h > f.w) ? '<p class="nota">Las verticales encajan mejor con «Dos al lado».</p>' : ''}`;
  }
  const dia = (g, i) => { const n = g.leido ? agrupar(sirven(g.fotos).l).length : 0; return `<details data-g="${i}"${g.abierto ? ' open' : ''}><summary><span><b>${esc(g.titulo)}</b><small>${esc(g.sub)}</small></span><small>${g.leido ? n || 'ninguna' : g.x.albums.length ? '…' : 'sin álbum'}</small></summary><div>${g.abierto ? (g.leido ? rejilla(g, i) : '<p class="nota">Cargando fotos…</p>') : ''}</div></details>`; };
  function pintarGrupo(i) { const g = grupos[i]; if (!g.x) { cuerpo().innerHTML = rejilla(g, i); return; } const c = el.querySelector(`details[data-g="${i}"]`); if (c) c.outerHTML = dia(g, i); }
  const cuerpo = () => el.querySelector('.el-c');

  function cabecera() {
    const { mes, hueco, huecos, foto } = op.lugar(), cual = huecos > 1 ? `foto ${hueco + 1} de ${huecos}` : '';
    return `<div class="el-t"><span>${foto ? `<img src="${esc(foto.src)}=w120-h90-c" alt="" referrerpolicy="no-referrer">` : ''}<b>${nombre(mes)}${cual ? `<small>${cual}</small>` : ''}</b></span>${antes && (!foto || !misma(antes, foto)) ? '<button type="button" data-volver>Dejar la de antes</button>' : ''}<button type="button" class="go" data-listo>Listo</button></div>`;
  }
  function marco() {
    el.innerHTML = `${cabecera()}
      <div class="seg" role="group" aria-label="De dónde">${Object.entries(FUENTES).map(([k, t]) => `<button type="button" data-de="${k}" aria-pressed="${k === fuente}">${t}</button>`).join('')}</div>
      <div class="el-a"></div><div class="el-c"></div>`;
  }
  const arriba = (h) => { el.querySelector('.el-a').innerHTML = h; };
  const selAnyo = (l, y, todos) => `<label>Año <select data-anyo>${todos ? '<option value="">Todos</option>' : ''}${[...new Set([...l, y].filter(Boolean))].sort().reverse().map((a) => `<option${a === y ? ' selected' : ''}>${a}</option>`).join('')}</select></label>`;
  async function mostrar() {
    const yo = ++turno, { mes, tipo } = op.lugar(); grupos = []; marco(); cuerpo().innerHTML = '<p class="nota">Cargando…</p>';
    const sigue = () => yo === turno && abierta();
    if (fuente === 'descensos') {
      try { rows ||= await op.filas(); } catch { if (sigue()) cuerpo().innerHTML = '<p class="mal">No se han podido leer los descensos.</p>'; return; }
      if (!sigue()) return;
      opcionesAnyo = anyos(rows); arriba(selAnyo(opcionesAnyo, anyo));
      const taken = new Map(); for (const r of rows) for (const u of r.albums || []) taken.set(u, [...(taken.get(u) || []), r.d]);
      const dias = mes ? delMes(rows, anyo, mes) : Array.from({ length: 12 }, (_, i) => delMes(rows, anyo, i + 1)).flat();
      grupos = dias.map((x) => ({ x, taken, fotos: [], titulo: [...new Set(x.trips.map((t) => t.r))].join(' + '), sub: [fecha(x.d), x.trips.map((t) => t.s).filter(Boolean).join(' + ')].filter(Boolean).join(' · '), vacio: x.albums.length ? 'Su álbum no tiene fotos de ese día.' : 'Este descenso no tiene álbum.' }));
      cuerpo().innerHTML = grupos.length ? grupos.map(dia).join('') : `<p class="nota">Ningún descenso en ${nombre(mes).toLowerCase()} de ${esc(anyo)}. Prueba con otro año.</p>`;
      if (!mes) return; // en la portada salen los de todo el año: cada uno se lee al abrirlo
      const cola = grupos.map((_, i) => i); let uno = false;
      await Promise.all([0, 1, 2, 3].map(async () => { while (cola.length && sigue()) { const i = cola.shift(), g = grupos[i]; await leer(g); if (!sigue()) return; if (!uno && sirven(g.fotos).l.length) { uno = true; g.abierto = true; } pintarGrupo(i); } }));
      return;
    }
    if (fuente === 'top') {
      const { u, fotos } = await op.top().catch(() => ({ u: '', fotos: [] })), a = u ? await album(u) : { fotos: [] }; if (!sigue()) return;
      const l = [...fotos, ...a.fotos.filter((x) => !fotos.some((f) => misma(f, x)))], m = libre ? 0 : mes; opcionesAnyo = anyosDe(l);
      arriba(`${selAnyo(opcionesAnyo, anyoTop, true)}${mes ? `<button type="button" data-libre aria-pressed="${libre}">De cualquier mes</button>` : ''}`);
      grupos = [{ fotos: deGaleria(l, anyoTop, m), vacio: l.length ? 'Ninguna con ese mes y ese año. Prueba con otro año o con cualquier mes.' : 'Aún no hay ninguna. Pon tu álbum en «Fotos por descensos» o marca fotones en la guía.' }];
      cuerpo().innerHTML = a.error ? '<p class="mal">No se ha podido abrir el álbum Top.</p>' : ''; if (!a.error || l.length) pintarGrupo(0); return;
    }
    if (fuente === 'candidatas') {
      const l = (await op.candidatas().catch(() => [])).filter((f) => f.tipo === tipo && f.mes === mes && f.estado !== 'no').sort((a, b) => (b.estado === 'si') - (a.estado === 'si') || b.votos - a.votos); if (!sigue()) return;
      grupos = [{ fotos: l, vacio: 'No hay candidatas para este mes.' }]; pintarGrupo(0); return;
    }
    arriba('<form><input type="url" name="u" aria-label="Enlace de Google Fotos" placeholder="https://photos.app.goo.gl/…"><button>Ver fotos</button></form>');
    grupos = [{ fotos: pegado || [], vacio: 'Pega el enlace para compartir de un álbum.' }]; pintarGrupo(0);
  }
  async function leer(g) {
    const l = await Promise.all(g.x.albums.map(album)), v = [];
    for (const [n, a] of l.entries()) for (const f of photosOn(a.fotos, g.x.d, g.taken.get(g.x.albums[n])).list) if (!v.some((y) => misma(y, f))) v.push(f);
    g.fotos = v; g.leido = true; if (!v.length && l.some((a) => a.error)) g.vacio = 'No se ha podido abrir su álbum.';
  }
  /** Al elegir solo cambian la cabecera y las marcas: la lista no se mueve. */
  function marcar() {
    const { foto } = op.lugar(), c = el.querySelector('.el-t'); if (!c) return; c.outerHTML = cabecera();
    for (const b of el.querySelectorAll('.el-f > [data-k]')) { const f = grupos[b.dataset.g]?.vistas?.[b.dataset.k]; b.setAttribute('aria-pressed', !!(foto && f && misma(foto, f))); }
  }
  el.addEventListener('toggle', async (e) => {
    const d = e.target; if (d.tagName !== 'DETAILS') return; const g = grupos[d.dataset.g], yo = turno; if (!g || g.abierto === d.open) return;
    g.abierto = d.open; if (!d.open) return;
    pintarGrupo(d.dataset.g); if (!g.leido) { await leer(g); if (yo === turno) pintarGrupo(d.dataset.g); }
  }, true);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.closest('form')) return; const s = b.dataset, g = grupos[s.g];
    if (s.de) { fuente = s.de; mostrar(); el.querySelector(`[data-de="${fuente}"]`).focus(); }
    else if ('listo' in s) api.cerrar();
    else if ('volver' in s) { op.poner(antes); marcar(); }
    else if ('libre' in s) { libre = !libre; mostrar(); }
    else if ('todas' in s) { todas = !todas; grupos.forEach((x, i) => { if (!x.x || x.leido) pintarGrupo(i); }); }
    else if ('tope' in s) { g.tope = (g.tope || TANDA) + 48; pintarGrupo(s.g); }
    else if (s.abre) { const l = g.abiertas ||= new Set(); if (!l.delete(s.abre)) l.add(s.abre); pintarGrupo(s.g); }
    else if (s.k) { op.poner(g.vistas[s.k]); marcar(); }
  });
  el.addEventListener('change', (e) => { if (!('anyo' in e.target.dataset)) return; if (fuente === 'top') anyoTop = e.target.value; else anyo = e.target.value; mostrar(); });
  el.addEventListener('submit', async (e) => {
    e.preventDefault(); const u = e.target.elements.u.value.trim(), yo = turno; if (!esAlbum(u)) { cuerpo().innerHTML = '<p class="mal">Pega un enlace de Google Fotos para compartir.</p>'; return; }
    cuerpo().innerHTML = '<p class="nota">Abriendo el álbum…</p>'; const a = await album(u); if (yo !== turno) return;
    pegado = a.fotos; grupos = [{ fotos: pegado, vacio: 'No se ven fotos en ese enlace.' }]; pintarGrupo(0);
  });
  etiquetar(el, op.fotoUrl);
  const deAhora = () => { const { mes, tipo, hueco, huecos } = op.lugar(); return [mes, tipo, hueco, huecos].join('|'); };
  const api = {
    abrir() { el.hidden = false; clave = deAhora(); antes = op.lugar().foto; todas = false; mostrar(); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); },
    cerrar() { if (!abierta()) return; turno++; el.hidden = true; el.innerHTML = ''; grupos = []; op.cerrado?.(); },
    /** Al pintar el panel: si se ha cambiado de mes, de hueco o de reparto, se vuelve a mirar qué fotos valen. */
    mirar() { if (abierta() && clave !== deAhora()) { clave = deAhora(); antes = op.lugar().foto; todas = false; mostrar(); } },
    get abierta() { return abierta(); },
  };
  return api;
}
