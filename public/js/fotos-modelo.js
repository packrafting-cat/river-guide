/** Fotos subidas desde la guía: reglas comunes al navegador y al servidor. */
export const TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_ORIGINAL = 60e6, MAX_WEB = 9e6, LADO = 2560;
/** Las del calendario se imprimen en A3: a página entera, 300 puntos por pulgada son 3.580 px. */
export const LADO_CAL = 4000;
export const DRIVE_ID = /^[\w-]{20,100}$/;
/** A qué va la foto. «prueba» solo se usa en /admin/galeria/; «mio», en el calendario de cada socio; «propuesta» pasa a «tramo» cuando la ruta entra en la guía. */
export const CTX = /^(?:prueba|calendario|mio|(?:tramo|rio|descenso|persona|portada|propuesta):[\w./-]{1,120})$/;
/** Se revisan con su propuesta, en /admin/comunidad/. */
export const CON_PROPUESTA = /^(?:persona|portada):/;
/** No salen en ninguna galería, y su dueño no las esconde ni las enseña: las gestiona la página para la que son. */
export const APARTE = /^(?:calendario$|mio$|persona:|portada:|propuesta:)/;
/** Se imprimen en A3. */
export const DE_IMPRENTA = /^(?:calendario|mio)$/;

/** Fecha en que se hizo, de los datos EXIF de un JPEG (hora de la cámara, guardada como UTC), o null. b: los primeros bytes. */
export function fechaExif(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length;
  try {
    if (v.getUint16(0) !== 0xffd8) return null;
    for (let p = 2; p + 4 < n && b[p] === 0xff && b[p + 1] !== 0xda; p += 2 + v.getUint16(p + 2)) {
      if (b[p + 1] !== 0xe1 || v.getUint32(p + 4) !== 0x45786966) continue;
      const o = p + 10, le = v.getUint16(o) === 0x4949, u16 = (x) => v.getUint16(o + x, le), u32 = (x) => v.getUint32(o + x, le);
      const buscar = (dir, tag) => { for (let i = 0, k = u16(dir); i < k; i++) if (u16(dir + 2 + i * 12) === tag) return u32(dir + 10 + i * 12); return null; };
      const sub = buscar(u32(4), 0x8769), at = sub && buscar(sub, 0x9003);
      if (!at) return null;
      const m = String.fromCharCode(...b.subarray(o + at, o + at + 19)).match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/);
      return m && m[1] > '1990' ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]) || null : null;
    }
  } catch { /* datos cortados */ }
  return null;
}
/** Medidas para la web sin agrandar. */
export const reducir = (w, h, lado = LADO) => { const k = Math.min(1, lado / Math.max(w, h)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]; };
/** Lo que Google dice que ya tiene de una subida: siguiente byte. */
export const siguiente = (range) => { const m = /bytes=0-(\d+)/.exec(range || ''); return m ? Number(m[1]) + 1 : 0; };
/** Para el visor (gallery.js). */
export const paraVisor = (f) => {
  const propia = f.src.startsWith('/') || f.src.startsWith('blob:'), s = (x) => (propia ? f.src : `${f.src}=${x}`);
  return { src: s('w2048-h2048'), thumb: s('w800-h800'), mosaic: s('w400-h300-c'), alt: f.pie || 'Foto', caption: f.pie, credit: f.autor && `Foto: ${f.autor}` };
};
