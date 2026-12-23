// Recorte de la imagen de un mensaje: qué parte se queda, con qué zoom y con qué forma.
import { SHAPES } from '/js/mensajes-modelo.js?v=2';
import { cropRect } from './recorte-modelo.js?v=1';

const WIDTH = 1000, SOURCE = 2000;
const toBlob = async (canvas, max) => {
  for (const q of [0.85, 0.72, 0.6, 0.45]) {
    const b = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', q));
    if (b && b.size <= max) return b;
  }
  throw Error('La imagen pesa demasiado. Prueba con otra.');
};
const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(Error('No se puede abrir esa imagen. Usa una foto JPG, PNG o WebP.')); i.src = src; });

/** box: el apartado del formulario. onChange: al cambiar algo, para la vista previa. */
export function cropper(box, onChange) {
  const $ = (s) => box.querySelector(s), view = $('canvas'), ctx = view.getContext('2d');
  const range = { x: $('[name=cropx]'), y: $('[name=cropy]'), z: $('[name=cropz]') }, shape = $('[name=cropr]');
  let source = null, saved = null, dirty = false; // source: original reducida · saved: { img, img_src } ya en el servidor
  shape.innerHTML = Object.entries(SHAPES).map(([k, [, n]]) => `<option value="${k}">${n}</option>`).join('');
  const crop = () => ({ r: shape.value, x: range.x.value / 100, y: range.y.value / 100, z: range.z.value / 100 });
  const rect = () => cropRect(source.width, source.height, crop());

  function draw() {
    box.classList.toggle('has-img', !!source);
    $('#cropping').hidden = !source; $('#imgoff').hidden = !source;
    if (!source) return;
    const c = rect();
    view.width = WIDTH; view.height = Math.round(WIDTH / SHAPES[shape.value][0]);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, view.width, view.height);
    ctx.drawImage(source, c.sx, c.sy, c.sw, c.sh, 0, 0, view.width, view.height);
    // Si la imagen encaja justa en un sentido, en ese no hay nada que mover.
    range.x.disabled = source.width - c.sw < 1; range.y.disabled = source.height - c.sh < 1;
    $('#blurry').hidden = c.sw >= 600;
  }
  const changed = () => { dirty = true; draw(); onChange(); };
  const set = (c) => { shape.value = c.r; range.x.value = c.x * 100; range.y.value = c.y * 100; range.z.value = c.z * 100; };
  async function use(src) {
    const i = await loadImg(src), k = Math.min(1, SOURCE / Math.max(i.naturalWidth, i.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height);
    return c;
  }
  box.addEventListener('input', (e) => { if (/^crop[xyzr]$/.test(e.target.name)) changed(); });
  $('#center').onclick = () => { set({ r: shape.value, x: 0.5, y: 0.5, z: 1 }); changed(); };

  // Arrastrar la imagen con el ratón o el dedo.
  let from = null;
  view.addEventListener('pointerdown', (e) => { from = { px: e.clientX, py: e.clientY, ...crop() }; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', (e) => {
    if (!from) return;
    const c = rect(), k = c.sw / view.clientWidth, move = (start, d, room) => (room < 1 ? start : Math.min(1, Math.max(0, start - (d * k) / room)));
    range.x.value = move(from.x, e.clientX - from.px, source.width - c.sw) * 100;
    range.y.value = move(from.y, e.clientY - from.py, source.height - c.sh) * 100;
    changed();
  });
  for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, () => { from = null; });

  return {
    /** Una foto elegida en el dispositivo. */
    async pick(file) {
      const url = URL.createObjectURL(file);
      try { source = await use(url); } finally { URL.revokeObjectURL(url); }
      saved = null; set({ r: shape.value || '16:9', x: 0.5, y: 0.5, z: 1 }); changed();
    },
    /** Al abrir un mensaje: con su original y su recorte, o vacío. */
    async open(m) {
      source = null; saved = null; dirty = false; set(m?.crop || { r: '16:9', x: 0.5, y: 0.5, z: 1 }); draw();
      if (!m?.img) return;
      saved = { img: m.img, img_src: m.img_src };
      const mine = saved, c = await use(`/api/mensajes/imagen/${m.img_src}`);
      if (saved === mine) { source = c; draw(); }
    },
    clear() { source = null; saved = null; dirty = false; draw(); onChange(); },
    /** Para la vista previa. */
    preview: () => (source ? { src: view.toDataURL('image/jpeg', 0.7), r: shape.value } : null),
    /** Sube lo que haya cambiado → los campos del mensaje. */
    async save(upload) {
      if (!source) return saved ? { ...saved, crop: crop() } : { img: '', img_src: '', crop: null };
      const img_src = saved?.img_src || await upload(await toBlob(source, 1200e3), true);
      const img = saved?.img && !dirty ? saved.img : await upload(await toBlob(view, 400e3), false);
      saved = { img, img_src }; dirty = false;
      return { img, img_src, crop: crop() };
    },
  };
}
