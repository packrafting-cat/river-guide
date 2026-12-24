/**
 * Subir y ver fotos en cualquier página de la guía.
 *   import { montarSubida, montarGaleria } from '/js/fotos.js?v=1';
 *   const g = montarGaleria(el, { ctx: 'tramo:mijares-…' });      // o { mias: true }
 *   montarSubida(el, { ctx: 'tramo:mijares-…', alAcabar: g.recargar });
 * Los estilos (/css/fotos.css) se cargan solos. A dónde va cada archivo: functions/_lib/fotos.js.
 */
import { APARTE, DE_IMPRENTA, LADO, LADO_CAL, MAX_ORIGINAL, MAX_WEB, TIPOS, fechaExif, paraVisor, reducir } from './fotos-modelo.js?v=4';
import * as drive from './fotos-drive.js?v=2';
import { openGallery } from './gallery.js?v=2';
import { call } from './passkey.js?v=1';
import { dataNote } from './aviso-datos.js?v=1';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** El mismo identificador que las demás aportaciones sin cuenta (comunidad.js). Se crea solo al subir algo. */
function cid(crear) {
  let id = ''; try { id = JSON.parse(localStorage.getItem('rg-cid')) || ''; } catch { /* sin almacenamiento */ }
  if (!id && crear) { id = crypto.randomUUID(); try { localStorage.setItem('rg-cid', JSON.stringify(id)); } catch { /* solo para esta visita */ } }
  return id;
}
async function api(path, method = 'GET', body) {
  let r;
  try { r = await fetch(`/api/fotos${path}`, { method, cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : { 'x-rg-cid': cid() }, body: body && JSON.stringify({ ...body, cid: cid(method === 'POST') }) }); } catch { throw new Error('Sin conexión. Vuelve a intentarlo.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'No se ha podido guardar. Vuelve a intentarlo.'), { status: r.status, code: j.code });
  return j;
}
let hoja;
/** Se cumple cuando están los estilos. */
export const estilos = () => hoja ||= new Promise((ok) => {
  if ([...document.styleSheets].some((x) => /\/fotos[.-][^/]*css/.test(x.href || ''))) { ok(); return; }
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/fotos.css?v=7'; l.onload = l.onerror = ok; document.head.append(l);
});
let modo;
const como = () => modo ||= api('/como').catch((e) => { modo = null; throw e; });
/** ¿Es socio quien mira? De momento, las páginas públicas solo enseñan el botón de subir a los socios. */
export const esSocio = async () => { const x = await como().catch(() => null); return !!x && (x.casa === 'socio' || (x.socio && !!x.casa)); };

/** La copia para la web: más pequeña y sin los datos de la cámara (ubicación, modelo…), porque se vuelve a dibujar. */
async function copia(file, lado) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), [w, h] = reducir(img.width, img.height, lado), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
  const size = { w: img.width, h: img.height }; img.close();
  for (const q of [0.86, 0.7, 0.5]) { const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q)); if (blob && blob.size <= MAX_WEB) { c.width = 0; return { blob, ...size }; } }
  throw new Error('No se ha podido preparar esta foto.');
}
const fecha = async (f) => fechaExif(new Uint8Array(await f.slice(0, 256e3).arrayBuffer()));

/** Botón «Añadir fotos», miniaturas con su estado y «Subir». Móvil: abre la galería del teléfono, con selección múltiple. Ordenador: también arrastrando. */
/** nota: qué pasa con las fotos, si no es lo de siempre · vale(ancho, alto): si no, la foto se quita y sale el texto «noVale» · max: cuántas caben, un número o una función · alCambiar(cuántas hay) · alAcabar([{ id, w, h, t }]).
 * enForm: dentro de otro formulario. No tiene botón propio: las fotos se eligen y se mandan con enviar(ctx), cuando lo demás ya ha llegado. */
export function montarSubida(el, { ctx, enForm = false, nota: texto = '', vale = null, noVale = '', max = Infinity, alCambiar = () => {}, alAcabar = () => {} }) {
  const tope = () => (typeof max === 'function' ? max() : max);
  const aparte = enForm || !!texto; // ya se explica fuera a dónde van: sin «Solo para mí» ni resumen de privacidad propio
  let espera = enForm, firma = null, list = [], n = 0, busy = false, info = null, lock = null, abierto = false;
  estilos(); el.classList.add('fsub');
  el.innerHTML = `<div class="fsub-top"><label class="btn fsub-add">Añadir fotos<input type="file" accept="${TIPOS.join(',')}" multiple></label><p class="fsub-note"><span data-note></span> <span data-en hidden><span data-cta></span> <button type="button" class="btn-link" data-fuera>Desconectar</button></span></p></div>
    <ul class="fsub-list" hidden></ul>
    <div class="fsub-club" hidden><p class="fsub-h">Guarda tus fotos en tu cuenta del club</p>
      <p>Es gratis por ser socio y no gasta espacio de tu Google personal.</p>
      <ul><li data-ven></li><li>Los originales se quedan en tu Drive, sin compartir.</li><li>La guía no puede ver tu correo ni tus otros archivos.</li></ul>
      <p>Se abrirá una ventana de Google. Entra con <b data-dir></b> y acepta. <span>Solo hace falta una vez.</span></p>
      <div class="fsub-acts"><button type="button" class="btn primary" data-club>Continuar</button><button type="button" class="btn" data-sin>Subir sin entrar</button></div>
      <p class="fsub-alt">Sin entrar, se guardan en el espacio de la guía.</p>
      <button type="button" class="btn-link" data-ayuda>No puedo entrar en mi cuenta</button></div>
    <p class="fsub-note fsub-mias" hidden>Sube solo fotos tuyas o con permiso.</p>
    <div class="fsub-datos" hidden>${dataNote('fotos')}</div>
    <div class="fsub-go" hidden><label class="fsub-priv"><input type="checkbox" data-priv> Solo para mí</label><button type="button" class="btn primary" data-go></button></div>
    <p class="fsub-msg" role="status" aria-live="polite"></p>`;
  const $ = (s) => el.querySelector(s), ul = $('.fsub-list'), input = $('input[type=file]'), go = $('[data-go]'), priv = $('[data-priv]');
  const say = (t) => { $('.fsub-msg').textContent = t; };
  const quedan = () => list.filter((x) => x.st !== 'ok');
  const nota = () => {
    if (!info) return;
    $('[data-note]').textContent = !info.casa ? 'Ahora no se pueden subir fotos.' : texto || (info.casa === 'socio' || info.socio ? info.directo ? 'Se ven en la guía. Los originales se guardan en tu Drive del club, sin compartir.' : 'Se ven en la guía. Los originales no se comparten.' : 'Se ven en la guía cuando el equipo las revisa.');
    $('[data-en]').hidden = !info.club || info.directo; $('[data-cta]').textContent = info.google; $('[data-fuera]').disabled = busy;
    $('.fsub-priv').hidden = !info.cuenta || aparte; input.disabled = !info.casa || busy; $('.fsub-add').classList.toggle('off', input.disabled);
  };
  const pintar = () => {
    const q = quedan(); alCambiar(q.length);
    if (!q.length) abierto = false;
    ul.hidden = !list.length; $('.fsub-go').hidden = $('.fsub-datos').hidden = (!q.length && !busy) || abierto || espera;
    if (aparte) { $('.fsub-datos').hidden = true; $('.fsub-mias').hidden = !q.length || (enForm && !espera); }
    if (enForm) $('.fsub-top').hidden = !espera; $('.fsub-club').hidden = !abierto;
    $('[data-ven]').textContent = priv.checked ? 'Has marcado «Solo para mí»: no se enseñan en la guía.' : 'En la guía se enseña una copia, sin la ubicación.';
    go.disabled = busy || !q.length; priv.disabled = busy;
    go.textContent = busy ? 'Subiendo…' : q.some((x) => x.st === 'mal') && q.every((x) => x.st === 'mal') ? 'Reintentar' : q.length === 1 ? 'Subir 1 foto' : `Subir ${q.length} fotos`;
    nota();
  };
  const estado = (x, st, text = '') => {
    x.st = st; x.li.className = `fsub-item ${st}`;
    x.li.querySelector('.fsub-st').textContent = { ok: '✓', mal: '!' }[st] || '';
    x.li.querySelector('.fsub-err').textContent = text; x.li.querySelector('[data-x]').hidden = st === 'sube' || st === 'ok';
  };
  const anadir = (files) => {
    let malas = 0, sobran = 0;
    for (const f of files) {
      if (!TIPOS.includes(f.type) || f.size > MAX_ORIGINAL) { malas++; continue; }
      if (list.some((x) => x.f.name === f.name && x.f.size === f.size && x.f.lastModified === f.lastModified)) continue;
      if (quedan().length >= tope()) { sobran++; continue; }
      const x = { k: ++n, f, st: '', li: document.createElement('li'), url: URL.createObjectURL(f) };
      x.li.innerHTML = `<img src="${x.url}" alt="${esc(f.name)}" loading="lazy" decoding="async"><span class="fsub-st" aria-hidden="true"></span><progress max="1" value="0" aria-label="${esc(f.name)}"></progress><button type="button" data-x aria-label="Quitar">×</button><span class="fsub-err"></span>`;
      x.li.querySelector('[data-x]').onclick = () => { list = list.filter((y) => y !== x); URL.revokeObjectURL(x.url); x.li.remove(); pintar(); };
      if (vale) { const im = x.li.querySelector('img'); im.loading = 'eager'; im.onload = () => { if (!vale(im.naturalWidth, im.naturalHeight) && x.st === '') { x.li.querySelector('[data-x]').click(); say(noVale); } }; }
      estado(x, ''); list.push(x); ul.append(x.li);
    }
    say(malas ? `${malas === 1 ? 'Hay una foto que no vale' : `Hay ${malas} fotos que no valen`}: solo JPG, PNG o WebP de hasta 60 MB.` : sobran ? 'Ya no caben más fotos.' : '');
    if (list.length && info?.casa === 'socio' && !info.club) drive.preparar().catch((e) => say(e.message)); // antes de pulsar «Subir», para que Google no se bloquee
    pintar();
  };
  input.onchange = () => { anadir(input.files); input.value = ''; };
  el.ondragover = (e) => { if (!busy && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); el.classList.add('over'); } };
  el.ondragleave = (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('over'); };
  el.ondrop = (e) => { e.preventDefault(); el.classList.remove('over'); if (!busy && info?.casa) anadir(e.dataTransfer.files); };

  async function una(x, vis, casa) {
    estado(x, 'sube');
    const bar = x.li.querySelector('progress'), { blob, w, h } = await copia(x.f, DE_IMPRENTA.test(ctx) ? LADO_CAL : LADO), t = await fecha(x.f), all = x.f.size + blob.size, hecho = [0, 0];
    const av = (i, size) => (p) => { hecho[i] = p * size; bar.value = (hecho[0] + hecho[1]) / all; };
    const s = await api('/subir', 'POST', { ctx, casa, type: x.f.type, size: x.f.size, web: blob.size, w, h, t, vis, ...(firma === null ? {} : { firma }) });
    const web = await drive.mandar(s.web, blob, av(0, blob.size)), orig = await drive.mandar(s.orig, x.f, av(1, x.f.size));
    await api(`/subir/${s.id}`, 'POST', { orig, web });
    estado(x, 'ok');
    return { id: s.id, w, h, t };
  }
  const aviso = (e) => { e.preventDefault(); };
  const despierta = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* el móvil no deja */ } };
  const alVolver = () => { if (busy && document.visibilityState === 'visible') despierta(); };
  // El permiso se da una vez y la guía lo recuerda. La explicación sale solo si falta.
  const explicar = (si) => { abierto = si; $('[data-dir]').textContent = info.google; $('[data-sin]').hidden = $('.fsub-alt').hidden = !info.app; if (si) drive.preparar().catch(() => {}); pintar(); };
  const club = async (e) => {
    const b = e.currentTarget; say(''); b.disabled = true;
    try { await drive.preparar(); await api('/club', 'POST', { code: await drive.pedirCodigo(info.client, info.google) }); } catch (x) { say(x.message); return; } finally { b.disabled = false; }
    info.club = true; explicar(false); await todas('socio');
  };
  go.onclick = () => (enForm ? enviar() : info.casa !== 'socio' || info.club ? todas(info.casa) : (say(''), explicar(true), $('[data-club]').focus()));
  $('[data-fuera]').onclick = async (e) => {
    if (!confirm('¿Desconectar tu cuenta del club? Tus fotos no se borran. Para subir más, habrá que volver a conectarla.')) return;
    e.target.disabled = true;
    try { await api('/club', 'DELETE', {}); info.club = false; say(''); } catch (x) { say(x.message); }
    pintar();
  };
  $('[data-club]').onclick = club;
  $('[data-sin]').onclick = () => { explicar(false); return todas('app'); };
  $('[data-ayuda]').onclick = async (e) => {
    e.target.disabled = true;
    try { await call('google', 'POST', {}); say(info.app ? 'Hemos avisado al equipo: te ayudarán a entrar. Mientras, puedes subirlas sin entrar.' : 'Hemos avisado al equipo: te ayudarán a entrar.'); } catch (x) { say(x.message); e.target.disabled = false; }
  };
  async function todas(casa) {
    say('');
    busy = true; pintar(); addEventListener('beforeunload', aviso); document.addEventListener('visibilitychange', alVolver); despierta();
    const vis = info.cuenta && priv.checked ? 'no' : 'si', cola = quedan(), hechas = []; let bien = 0, stop = '';
    await Promise.all([0, 1].map(async () => {
      for (let x; !stop && (x = cola.shift());) try { hechas.push(await una(x, vis, casa)); bien++; } catch (e) { estado(x, 'mal', e.message); if (e.code === 'club' || e.status === 429 || e.code === 'off' || e.code === 'lleno') { stop = e.message; if (e.code === 'club') info.club = false; } }
    }));
    busy = false; removeEventListener('beforeunload', aviso); document.removeEventListener('visibilitychange', alVolver); lock?.release?.().catch(() => {}); lock = null;
    const mal = list.filter((x) => x.st === 'mal').length;
    say(stop || (mal ? `${mal === 1 ? 'Una foto no se ha subido' : `${mal} fotos no se han subido`}. Pulsa «Reintentar».` : casa === 'app' && vis === 'si' && !info.socio ? '¡Gracias! Se verán cuando el equipo las revise.' : vis === 'no' ? 'Guardadas solo para ti. Están en «Mis fotos».' : bien === 1 ? 'Foto subida.' : 'Fotos subidas.'));
    if (bien) { for (const x of list.filter((y) => y.st === 'ok')) { URL.revokeObjectURL(x.url); x.li.remove(); } list = quedan(); } // ya salen en la galería
    pintar(); if (casa === 'socio' && !info.club && !enForm) explicar(true);
    if (bien) return alAcabar(hechas);
    return undefined;
  }
  /** firma: el nombre con el que salen, o '' si no quiere salir; null, el de su cuenta. En un formulario no se para a explicar nada: si el Drive del socio no está conectado, van al de la guía. */
  const enviar = (a, f = null) => { if (a) { ctx = a; firma = f; } espera = false; return quedan().length ? todas(info?.casa === 'socio' && !info.club ? 'app' : info?.casa) : undefined; };
  como().then((x) => { info = x; pintar(); }).catch((e) => say(e.message));
  return { anadir, enviar, hay: () => quedan().length > 0 };
}

/**
 * Mosaico de fotos. Al tocar una se abre el visor de siempre. mias: las de quien mira, con «Solo para mí» y «Quitar».
 * max: cuántas salen antes de «Ver más» · fotos: si ya se han pedido · sitio(ctx) → { t, href }, a qué página va cada una · alCargar(respuesta).
 */
export function montarGaleria(el, { ctx = '', mias = false, vacio = '', max = Infinity, fotos: dadas, sitio, alCargar = () => {} } = {}) {
  let fotos = dadas || [], todas = false;
  estilos(); el.classList.add('fgal');
  // Una foto que ya no está en Drive (cuenta cerrada, borrada a mano) no deja un hueco roto.
  if (!mias) el.addEventListener('error', (e) => { const li = e.target.closest?.('li'); if (li) li.hidden = true; }, true);
  const say = (t) => { el.querySelector('.fgal-msg').textContent = t; };
  const pintar = () => {
    if (!fotos.length) { el.innerHTML = vacio ? `<p class="fgal-none">${esc(vacio)}</p>` : ''; return; }
    const ver = todas ? fotos : fotos.slice(0, max);
    el.innerHTML = `<ul class="fgal-list">${ver.map((f, i) => {
      const s = sitio?.(f.ctx);
      const tag = !mias ? '' : f.vis === 'no' ? 'Solo para mí' : { rev: 'Por revisar', no: 'Retirada' }[f.estado] || '';
      return `<li><button type="button" class="fgal-pic" data-i="${i}" aria-label="${esc(f.pie || `Foto ${i + 1}`)}"><img src="${esc(paraVisor(f).mosaic)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">${tag ? `<span class="fgal-tag">${tag}</span>` : ''}</button>${s ? `<a class="fgal-sitio" href="${esc(s.href)}">${esc(s.t)}</a>` : ''}${mias ? `<div class="fgal-acts">${APARTE.test(f.ctx) && !f.ctx.startsWith('propuesta:') ? '<span></span>' : `<button type="button" class="btn-link" data-vis="${i}">${f.vis === 'si' ? 'Solo para mí' : 'Hacer pública'}</button>`}<button type="button" class="btn-link" data-del="${i}">Quitar</button></div>` : ''}</li>`;
    }).join('')}</ul>${ver.length < fotos.length ? `<p class="fgal-mas"><button type="button" class="btn" data-mas>Ver más fotos (${fotos.length - ver.length})</button></p>` : ''}<p class="fgal-msg" role="status" aria-live="polite"></p>`;
  };
  const recargar = async () => {
    try { const r = await api(mias ? '/mias' : `?ctx=${encodeURIComponent(ctx)}`); fotos = r.fotos; pintar(); alCargar(r); } catch (e) { el.innerHTML = `<p class="fgal-msg">${esc(e.message)}</p>`; }
  };
  el.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('mas' in b.dataset) { todas = true; pintar(); return; }
    const f = fotos[b.dataset.i ?? b.dataset.vis ?? b.dataset.del]; if (!f) return;
    if ('i' in b.dataset) { openGallery(fotos.map(paraVisor), fotos.indexOf(f)); return; }
    if ('del' in b.dataset && !confirm(f.casa === 'socio' ? '¿Quitar esta foto de la guía? También irá a la papelera de tu Drive.' : '¿Quitar esta foto de la guía?')) return;
    b.disabled = true; say('');
    try {
      if ('vis' in b.dataset) await api(`/${f.id}`, 'PUT', { vis: f.vis === 'si' ? 'no' : 'si' });
      else await api(`/${f.id}`, 'DELETE', {});
      await recargar();
    } catch (x) { say(x.message); b.disabled = false; }
  };
  if (dadas) pintar(); else recargar();
  return { recargar };
}
