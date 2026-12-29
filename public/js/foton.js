// «Fotón»: el equipo guarda una foto en la lista Top desde cualquier visor. Solo lo carga un dispositivo del equipo (equipo.js) y el servidor comprueba el papel.
const API = '/api/calfotos/foton', LH3 = /^https:\/\/lh3\.googleusercontent\.com\/(?:pw|d)\/[\w-]+$/;
/** La dirección sin el tamaño, o vacía si no es de Google Fotos ni subida a la guía. */
export const base = (u) => { const b = String(u || '').replace(/=[^/=]*$/, ''); return LH3.test(b) ? b : ''; };
let lista = null;
/** Las que ya están, o null si quien mira no es del equipo. */
const cargar = () => (lista ||= fetch(API, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => j && new Set(j.fotos.map((f) => f.src))).catch(() => null));
/** Medidas y fecha, si la foto está en alguno de estos álbumes. Si no, las medidas las toma el servidor. */
async function datos(src, albums) {
  for (const u of albums) {
    const j = await fetch(`/api/album?v=3&u=${encodeURIComponent(u)}`).then((r) => r.json()).catch(() => null), f = j?.photos?.find((p) => p.u === src);
    if (f) return { w: f.w, h: f.h, t: f.t, album: u };
  }
  return {};
}
/** b: el botón · foto(): { url, w?, h?, t?, album?, donde? } de la que se ve, o null · albums(): dónde buscarla. → repasar(), al cambiar de foto. */
export function montarFoton(b, foto, albums = () => []) {
  let error = '', ocupado = false; b.type = 'button'; b.hidden = true;
  const repasar = async () => {
    const f = foto(), src = base(f?.url); if (!src) { b.hidden = true; return; }
    const s = await cargar(); if (base(foto()?.url) !== src) return;
    b.hidden = !s; if (!s) return;
    const y = s.has(src); b.textContent = error || (ocupado ? 'Guardando…' : y ? '✓ Fotón' : '+ Fotón'); b.setAttribute('aria-pressed', y); b.title = y ? 'Quitar de la lista Top' : 'Guardar en la lista Top';
  };
  b.addEventListener('click', async (e) => {
    e.stopPropagation(); const f = foto(), src = base(f?.url), s = await cargar(); if (!src || !s || ocupado) return;
    const si = !s.has(src); ocupado = true; error = ''; repasar();
    try {
      const d = !si ? {} : f.w ? { w: f.w, h: f.h, t: f.t, album: f.album } : await datos(src, albums());
      const r = await fetch(API, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ src, si, ...d, donde: f.donde || '', pagina: location.pathname }) }), j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error);
      if (si) s.add(src); else s.delete(src);
      dispatchEvent(new CustomEvent('rg:foton', { detail: { src, si } }));
    } catch (x) { error = 'No se ha guardado'; b.title = x.message || ''; setTimeout(() => { error = ''; repasar(); }, 3000); }
    ocupado = false; repasar();
  });
  return repasar;
}
