// Cambiar la foto de perfil de la cuenta: elegirla, encuadrarla en redondo y guardarla. Lo abre «Tu cuenta» (cuenta.js).
import { MAX_ZOOM, drag, square, zoomTo } from './encuadre-modelo.js';
import { cid } from './comunidad.js?v=6';

const SIDE = 512, WORK = 2000; // lo que se guarda y la copia con la que se trabaja: mover una foto de 50 MP iría a saltos
const send = async (url, method, body, type) => {
  let r;
  try { r = await fetch(url, { method, body, headers: type ? { 'content-type': type } : {} }); } catch { throw new Error('Sin conexión. Vuelve a intentarlo.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j;
};
export const removePhoto = () => send('/api/auth/foto', 'DELETE');

/** Abre el selector de fotos del dispositivo. → archivo o null */
const pick = () => new Promise((ok) => {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.hidden = true;
  const end = (f) => { i.remove(); ok(f); };
  i.onchange = () => end(i.files[0] || null); i.addEventListener('cancel', () => end(null));
  document.body.append(i); i.click(); // en la página: Safari no avisa si no está
});
/** La foto derecha (según su orientación) y reducida, en un lienzo. */
async function open(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    const w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, WORK / Math.max(w, h)), c = document.createElement('canvas');
    if (Math.min(w, h) < 1) throw Error();
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } catch { throw new Error('No se puede abrir esta foto. Prueba con otra, en JPG o PNG.'); } finally { URL.revokeObjectURL(url); }
}

/** ficha: id de su ficha pública de compañero, si la cuenta tiene una enlazada. → { photo, text, ok } o null si se cancela */
export async function changePhoto({ ficha = null } = {}) {
  const file = await pick();
  return file ? frame(file, ficha) : null;
}
function frame(first, ficha) {
  const d = document.createElement('dialog');
  d.className = 'push-dialog fp'; d.setAttribute('aria-labelledby', 'fp-t');
  d.innerHTML = `<form method="dialog" class="pd-close"><button aria-label="Cerrar">×</button></form><h2 id="fp-t">Tu foto de perfil</h2>
    <div class="fp-view"><canvas width="${SIDE}" height="${SIDE}" tabindex="0" role="img" aria-label="Encuadre de tu foto. Muévela con las flechas y cambia el zoom con + y −."></canvas></div>
    <p class="fp-tip">Arrastra la foto para centrarla</p>
    <label class="fp-zoom"><span>Zoom</span><input type="range" min="1" max="${MAX_ZOOM}" step="0.01" value="1"></label>
    ${ficha ? '<label class="fp-ficha"><input type="checkbox"><span><b>Usarla también en mi ficha pública</b><small>La verá todo el mundo cuando el equipo la revise.</small></span></label>' : ''}
    <p class="pd-msg" role="alert"></p>
    <div class="fp-acts"><button type="button" class="btn primary" data-save>Guardar foto</button><button type="button" class="btn" data-other>Elegir otra</button></div>`;
  document.body.append(d);
  const $ = (s) => d.querySelector(s), view = $('canvas'), z = $('[type=range]'), msg = $('.pd-msg'), save = $('[data-save]'), other = $('[data-other]');
  let src = null, crop = null, result = null, busy = false;
  const draw = () => {
    const c = square(src.width, src.height, crop), g = view.getContext('2d');
    g.imageSmoothingQuality = 'high'; g.drawImage(src, c.sx, c.sy, c.side, c.side, 0, 0, SIDE, SIDE); z.value = crop.z;
  };
  const set = (c) => { if (src && !busy) { crop = c; draw(); } };
  const zoom = (v) => src && set(zoomTo(src.width, src.height, crop, v));
  const move = (from, dx, dy) => set(drag(src.width, src.height, from, dx, dy, view.clientWidth));
  const use = async (file) => {
    msg.textContent = ''; save.disabled = true;
    try { src = await open(file); crop = { x: 0.5, y: 0.5, z: 1 }; draw(); } catch (x) { msg.textContent = x.message; }
    save.disabled = !src;
  };
  z.oninput = () => zoom(Number(z.value));

  // Arrastrar con el ratón o el dedo; con dos dedos o la rueda, zoom.
  const fingers = new Map(); let from = null, pinch = null;
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
  const grab = () => { const p = [...fingers.values()][0]; from = fingers.size === 1 ? { ...p, crop } : null; pinch = fingers.size === 2 ? { d: spread(), z: crop.z } : null; };
  view.onpointerdown = (e) => { if (!src) return; view.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); grab(); };
  view.onpointermove = (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) zoom(pinch.z * spread() / pinch.d); else if (from) move(from.crop, e.clientX - from.x, e.clientY - from.y);
  };
  view.onpointerup = view.onpointercancel = (e) => { fingers.delete(e.pointerId); if (src) grab(); };
  view.addEventListener('wheel', (e) => { if (!src) return; e.preventDefault(); zoom(crop.z * Math.exp(-e.deltaY / 400)); }, { passive: false });
  view.onkeydown = (e) => {
    const to = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key];
    if (!src || !(to || e.key === '+' || e.key === '-')) return;
    e.preventDefault();
    if (to) move(crop, ...to); else zoom(crop.z * (e.key === '+' ? 1.1 : 1 / 1.1));
  };

  other.onclick = async () => { const f = await pick(); if (f) await use(f); };
  save.onclick = async () => {
    const box = $('.fp-ficha input');
    busy = save.disabled = other.disabled = true; msg.textContent = ''; save.textContent = 'Guardando…';
    try {
      const jpeg = await new Promise((ok) => { view.toBlob(ok, 'image/jpeg', 0.86); });
      if (!jpeg) throw new Error('No se ha podido preparar la foto. Prueba con otra.');
      result = { photo: (await send('/api/auth/foto', 'PUT', jpeg, 'image/jpeg')).photo, text: 'Foto cambiada.', ok: true };
      if (box?.checked) {
        try {
          await send('/api/community/companion-proposal', 'POST', JSON.stringify({ id: ficha, kind: 'avatar', cuenta: true, permission: true, cid: cid() }), 'application/json');
          result.text = 'Foto cambiada. En tu ficha pública saldrá cuando el equipo la revise.';
        } catch (x) { result.text = `Tu foto está guardada, pero no se ha podido enviar para tu ficha pública. ${x.message}`; result.ok = false; }
      }
      d.close();
    } catch (x) { msg.textContent = x.message; }
    busy = save.disabled = other.disabled = false; save.textContent = 'Guardar foto';
  };
  return new Promise((done) => {
    d.addEventListener('close', () => { d.remove(); done(result); });
    d.addEventListener('cancel', (e) => { if (busy) e.preventDefault(); });
    d.showModal(); view.focus(); use(first);
  });
}
