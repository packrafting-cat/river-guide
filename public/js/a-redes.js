// Llevar imágenes y texto a «Publicar en redes» (/admin/redes/), como borrador. Solo para quien lleva los accesos: la API lo comprueba.
const LIMIT = 880e3; // la API admite 900 KB por imagen (MAX.bytes, en admin/redes/redes-modelo.js)
const jpeg = (cv, q) => new Promise((ok) => { cv.toBlob(ok, 'image/jpeg', q); });
/** Un lienzo como JPEG que quepa, bajando la calidad lo justo. */
export async function pack(cv) {
  for (let q = 0.92; q > 0.4; q -= 0.1) { const b = await jpeg(cv, q); if (b && b.size <= LIMIT) return b; }
  throw Error('No se ha podido preparar la imagen.');
}
async function fit(file) {
  if (file.size <= LIMIT && file.type === 'image/jpeg') return file;
  const bmp = await createImageBitmap(file), cv = Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  cv.getContext('2d').drawImage(bmp, 0, 0);
  return pack(cv);
}
async function send(path, body, type) {
  const r = await fetch(`/api/redes${path}`, { method: 'POST', headers: { 'content-type': type }, body }).catch(() => { throw Error('Sin conexión. Vuelve a intentarlo.'); }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(r.status === 401 ? 'Entra antes en administración y vuelve a intentarlo.' : j.error || `Error ${r.status}`);
  return j;
}
/** Guarda el borrador y abre el panel. files: JPEG ya a su tamaño. kind: «post» o «story». */
export async function toNets({ kind, text = '', link = '', files, nets = ['instagram', 'facebook'] }) {
  const imgs = [];
  for (const f of files.slice(0, 10)) { const { id } = await send('/imagen', await fit(f), 'image/jpeg'); if (!imgs.includes(id)) imgs.push(id); }
  const { post } = await send('', JSON.stringify({ kind, nets, text, link, imgs, at: '', action: 'draft' }), 'application/json');
  location.assign(`/admin/redes/?id=${post.id}`);
}
