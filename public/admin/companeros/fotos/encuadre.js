// Encuadre del avatar: zoom, posición horizontal y vertical, y vista previa en redondo como sale en la web.
import { MAX_ZOOM, drag, square, zoomTo } from './encuadre-modelo.js?v=1';

const SIDE = 512;
const d = document.createElement('dialog');
d.className = 'enc'; d.setAttribute('aria-labelledby', 'enc-t');
const align = (axis, list) => `<span class="enc-al" role="group" aria-label="${axis === 'x' ? 'Alinear en horizontal' : 'Alinear en vertical'}">${list.map(([v, t]) => `<button type="button" data-ax="${axis}" data-v="${v}">${t}</button>`).join('')}</span>`;
d.innerHTML = `<form method="dialog"><h2 id="enc-t"></h2>
  <div class="enc-main"><div class="enc-view"><canvas width="${SIDE}" height="${SIDE}" tabindex="0" role="img" aria-label="Encuadre. Arrastra la foto, o muévela con las flechas y cambia el zoom con + y −."></canvas><p class="enc-wait" role="status"></p></div>
  <div class="enc-tools">
    <div class="enc-row"><label for="enc-z">Zoom</label><input id="enc-z" type="range" min="1" max="${MAX_ZOOM}" step="0.01"></div>
    <div class="enc-row"><label for="enc-x">Horizontal</label><input id="enc-x" type="range" min="0" max="1" step="0.005">${align('x', [[0, 'Izquierda'], [0.5, 'Centro'], [1, 'Derecha']])}</div>
    <div class="enc-row"><label for="enc-y">Vertical</label><input id="enc-y" type="range" min="0" max="1" step="0.005">${align('y', [[0, 'Arriba'], [0.5, 'Centro'], [1, 'Abajo']])}</div>
    <div class="enc-prev" aria-hidden="true"><canvas width="192" height="192" style="width:96px;height:96px"></canvas><canvas width="88" height="88" style="width:44px;height:44px"></canvas><canvas width="56" height="56" style="width:28px;height:28px"></canvas><small>Así se verá</small></div>
    <p class="enc-soft" hidden>Con tanto zoom, la foto puede salir borrosa.</p>
  </div></div>
  <p class="enc-ok">Al guardar confirmas que es <b></b> y que se puede publicar.<span class="enc-pub" hidden> Su ficha, con su nombre y sus descensos, pasa a ser pública.</span></p>
  <p class="enc-err" role="alert" hidden></p>
  <div class="enc-acts"><button type="button" data-other hidden>Subir otra foto</button><button type="button" data-reset>Restablecer</button><button value="no">Cancelar</button><button type="button" class="go" data-save>Guardar avatar</button></div></form>`;
document.body.append(d);
const $ = (s) => d.querySelector(s), view = $('.enc-view canvas'), minis = [...d.querySelectorAll('.enc-prev canvas')];
const input = { x: $('#enc-x'), y: $('#enc-y'), z: $('#enc-z') };
let img = null, crop = null, start = null, onSave = null, onOther = null, turn = 0;

const paint = (cv) => { const g = cv.getContext('2d'), c = square(img.naturalWidth, img.naturalHeight, crop); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, c.sx, c.sy, c.side, c.side, 0, 0, cv.width, cv.height); };
function draw() {
  if (!img) return;
  const w = img.naturalWidth, h = img.naturalHeight, { side } = square(w, h, crop);
  paint(view); minis.forEach(paint);
  for (const k of ['x', 'y', 'z']) input[k].value = crop[k];
  // Si la foto encaja justa en un sentido, en ese no hay nada que mover hasta acercar.
  for (const [k, room] of [['x', w - side], ['y', h - side]]) { input[k].disabled = room < 1; d.querySelectorAll(`[data-ax=${k}]`).forEach((b) => { b.disabled = room < 1; b.setAttribute('aria-pressed', String(room >= 1 && Math.abs(crop[k] - b.dataset.v) < 0.01)); }); }
  $('.enc-soft').hidden = side >= 250;
}
const set = (c) => { if (img) { crop = c; draw(); } };
const zoom = (z) => set(zoomTo(img.naturalWidth, img.naturalHeight, crop, z));
input.z.oninput = () => img && zoom(Number(input.z.value));
for (const k of ['x', 'y']) input[k].oninput = () => set({ ...crop, [k]: Number(input[k].value) });

const load = (src, cors) => new Promise((ok, no) => { const i = new Image(); if (cors) { i.crossOrigin = 'anonymous'; i.referrerPolicy = 'no-referrer'; } i.onload = () => ok(i); i.onerror = no; i.src = src; });
/** Google Fotos y el blog, a través del servidor; las demás, solo si su web lo permite. */
async function open(url) {
  if (/^https:\/\/(lh3\.googleusercontent\.com|exposure\.accelerator\.net)\//.test(url)) return load(`/api/companions/source?u=${encodeURIComponent(url)}`);
  return load(url, true);
}

// Arrastrar con el ratón o el dedo; con dos dedos o la rueda, zoom.
const fingers = new Map(); let from = null, pinch = null;
const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
const grab = () => { const p = [...fingers.values()][0]; from = fingers.size === 1 ? { ...p, crop } : null; pinch = fingers.size === 2 ? { d: spread(), z: crop.z } : null; };
view.onpointerdown = (e) => { if (!img) return; view.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); grab(); };
view.onpointermove = (e) => {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch) zoom(pinch.z * spread() / pinch.d);
  else if (from) set(drag(img.naturalWidth, img.naturalHeight, from.crop, e.clientX - from.x, e.clientY - from.y, view.clientWidth));
};
view.onpointerup = view.onpointercancel = (e) => { fingers.delete(e.pointerId); if (img) grab(); };
view.addEventListener('wheel', (e) => { if (!img) return; e.preventDefault(); zoom(crop.z * Math.exp(-e.deltaY / 400)); }, { passive: false });
view.onkeydown = (e) => {
  const move = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key];
  if (!img || !(move || '+-'.includes(e.key))) return;
  e.preventDefault();
  if (move) set(drag(img.naturalWidth, img.naturalHeight, crop, move[0], move[1], view.clientWidth)); else zoom(crop.z * (e.key === '+' ? 1.1 : 1 / 1.1));
};

const fail = (t) => { const p = $('.enc-err'); p.textContent = t; p.hidden = !t; };
d.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.ax) set({ ...crop, [b.dataset.ax]: Number(b.dataset.v) });
  if (b.hasAttribute('data-other')) { onOther(); return; }
  if (b.hasAttribute('data-reset')) set({ ...start });
  if (!b.hasAttribute('data-save') || !img) return;
  b.disabled = true; b.textContent = 'Guardando…'; fail('');
  try {
    const jpeg = await new Promise((ok) => view.toBlob(ok, 'image/jpeg', 0.86));
    await onSave(jpeg, { ...crop }); d.close();
  } catch (err) { fail(`No se ha guardado: ${err.message}`); } finally { b.disabled = false; b.textContent = 'Guardar avatar'; }
});
d.addEventListener('close', () => { turn++; img = null; fingers.clear(); });

/** name: de quién es · url: la foto · crop: encuadre de partida · save(jpeg, crop): lo guarda, o lanza un error · other(): pedir otra foto · publishes: su ficha aún no es pública y lo será. */
export async function frame({ name, url, crop: at, save, other, publishes }) {
  const mine = ++turn; img = null; start = at || { x: 0.5, y: 0.5, z: 1 }; onSave = save; onOther = other; $('.enc-pub').hidden = !publishes; $('[data-other]').hidden = !other; fail('');
  $('#enc-t').textContent = `Avatar de ${name}`; $('.enc-ok b').textContent = name; $('.enc-soft').hidden = true;
  for (const c of [view, ...minis]) c.getContext('2d').clearRect(0, 0, c.width, c.height);
  $('.enc-wait').textContent = 'Abriendo la foto…'; $('[data-save]').disabled = true;
  if (!d.open) d.showModal();
  try {
    const i = await open(url);
    if (mine !== turn) return;
    img = i; crop = { ...start }; $('.enc-wait').textContent = ''; $('[data-save]').disabled = false; draw(); view.focus();
  } catch { if (mine === turn) { $('.enc-wait').textContent = ''; fail('No se puede abrir esta foto para recortarla. Si es de otra web, súbela a un álbum de Google Fotos y elígela desde ahí.'); } }
}
