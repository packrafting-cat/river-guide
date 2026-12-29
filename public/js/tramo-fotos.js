/**
 * Fotos de la comunidad en la ficha de un tramo: van dentro de «Galería de imágenes» o, si no hay galería, en su propio apartado.
 * Con #fotos en la dirección (enlaces de /admin/galeria/) se cargan ya y se baja hasta ellas.
 * Sin fotos y sin poder subirlas, no sale nada. No se pide nada hasta que el lector se acerca a esa parte de la página.
 */
const conCuenta = () => { try { return localStorage.getItem('rg-con-cuenta') === '1'; } catch { return false; } };

export function mountTramoPhotos({ id }) {
  const gal = document.getElementById('galeria'), at = gal || document.getElementById('tracks');
  if (!id || !at || !window.IntersectionObserver) return;
  if (location.hash === '#fotos') { poner(id, gal, at).then(() => document.getElementById('fotos')?.scrollIntoView({ block: 'start' })).catch(() => {}); return; }
  const io = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) { io.disconnect(); poner(id, gal, at).catch(() => {}); } }, { rootMargin: '600px' });
  io.observe(at);
}
async function poner(id, gal, at) {
  const ctx = `tramo:${id}`, r = await fetch(`/api/fotos?ctx=${encodeURIComponent(ctx)}`), { fotos = [] } = r.ok ? await r.json() : {};
  if (!fotos.length && !conCuenta()) return;
  const m = await import('./fotos.js?v=10'), subir = conCuenta() && await m.esSocio();
  if (!fotos.length && !subir) return;
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/css/fotos.css?v=7';
  await new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
  const box = document.createElement('div'); box.className = 'tr-fotos';
  box.innerHTML = `${gal ? '<h3>Fotos de la comunidad</h3>' : ''}<div data-gal></div>${subir ? '<div data-sub></div><p class="note" data-mis hidden><a href="/mi/#mis-fotos">Mis fotos</a></p>' : ''}`;
  if (gal) { box.id = 'fotos'; gal.append(box); }
  else { const s = document.createElement('section'); s.id = 'fotos'; s.className = 'tr-block'; s.innerHTML = '<h2>Fotos de la comunidad</h2>'; s.append(box); at.before(s); }
  const g = m.montarGaleria(box.querySelector('[data-gal]'), { ctx, fotos, max: 6 });
  if (subir) m.montarSubida(box.querySelector('[data-sub]'), { ctx, alAcabar: () => { g.recargar(); box.querySelector('[data-mis]').hidden = false; } });
}
