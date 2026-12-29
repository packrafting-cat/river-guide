// ¿Sale oscura o borrosa? Se mide en el navegador con una copia pequeña de la foto. Solo pone una etiqueta: no esconde nada.
// medir() y avisos() no tocan la página: los prueba scripts/calendario-calidad.test.mjs.
export const LADO = 640;
/** Límites, probados con fotos de la guía y con ellas mismas desenfocadas. Con dudas, no se avisa. */
export const LUZ = 45, BRILLO = 150, BORROSA = 0.5;
const COLS = 6, FILAS = 4, RADIO = 4, TEXTURA = 1.2;

/** Píxeles RGBA → { luz: media de 0 a 255, brillo: el del 5 % más claro, borrosa: de 0 (nítida) a 1, o null si no hay detalle con que juzgar }. */
export function medir(px, w, h) {
  const g = new Float32Array(w * h), cuantos = new Uint32Array(256);
  let suma = 0;
  for (let i = 0; i < g.length; i++) { const v = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]; g[i] = v; suma += v; cuantos[Math.round(v)]++; }
  let brillo = 255; for (let n = 0; brillo > 0 && (n += cuantos[brillo]) < g.length * 0.05;) brillo--;
  // Por trozos: basta con que alguno esté nítido (fondo desenfocado a propósito, agua en movimiento). Cielo y agua lisa no cuentan.
  const l = [];
  for (let f = 0; f < FILAS; f++) for (let c = 0; c < COLS; c++) { const b = trozo(g, w, Math.floor(c * w / COLS), Math.floor(f * h / FILAS), Math.floor((c + 1) * w / COLS), Math.floor((f + 1) * h / FILAS)); if (b != null) l.push(b); }
  l.sort((a, b) => a - b);
  return { luz: suma / g.length, brillo, borrosa: l.length < 3 ? null : l[1] };
}
/** Cuánto cambia un trozo al desenfocarlo: si casi nada, ya lo estaba (Crete y otros, 2007). Manda la dirección peor, que delata las movidas. */
function trozo(g, w, x0, y0, x1, y1) {
  let peor = 0, detalle = 0;
  for (const [d, a0, a1, b0, b1, e] of [[1, x0, x1, y0, y1, w], [w, y0, y1, x0, x1, 1]]) {
    const n = a1 - a0, s = new Float32Array(n), t = 2 * RADIO + 1; let antes = 0, queda = 0;
    for (let b = b0; b < b1; b++) {
      const o = b * e + a0 * d;
      let m = 0; for (let k = -RADIO; k <= RADIO; k++) m += g[o + Math.min(n - 1, Math.max(0, k)) * d];
      for (let i = 0; i < n; i++) { s[i] = m / t; m += g[o + Math.min(n - 1, i + RADIO + 1) * d] - g[o + Math.max(0, i - RADIO) * d]; }
      for (let i = 1; i < n; i++) { const v = Math.abs(g[o + i * d] - g[o + (i - 1) * d]), q = v - Math.abs(s[i] - s[i - 1]); antes += v; if (q > 0) queda += q; }
    }
    detalle += antes / ((n - 1) * (b1 - b0));
    peor = Math.max(peor, antes ? 1 - queda / antes : 1);
  }
  return detalle / 2 < TEXTURA ? null : peor;
}
/** Medidas → ['oscura', 'borrosa'], las que toquen. Una foto muy oscura no se juzga de nitidez. */
export function avisos(m) {
  if (m.luz < LUZ && m.brillo < BRILLO) return ['oscura'];
  return m.borrosa != null && m.borrosa > BORROSA ? ['borrosa'] : [];
}

/**
 * Etiqueta las fotos de una galería a medida que se ven: cualquier [data-calidad="<dirección de la foto>"] que aparezca dentro de «raiz».
 * fotoUrl(src, ancho): de dónde se lee; Google no deja leer las suyas desde el navegador y pasan por nuestro servidor. Si no se puede, no sale etiqueta y ya está.
 */
export function etiquetar(raiz, fotoUrl) {
  const sabido = new Map(), cola = new Set(); let abiertas = 0, fallos = 0;
  const poner = (el, l) => {
    delete el.dataset.calidad; if (!l.length) return;
    let s = el.querySelector('span'); if (!s) { s = document.createElement('span'); el.append(s); }
    s.textContent = [s.textContent, ...l].filter(Boolean).join(' · ');
    el.setAttribute('aria-label', [el.getAttribute('aria-label'), ...l].filter(Boolean).join(', '));
  };
  async function leer(src) {
    const r = await fetch(fotoUrl(src, LADO)); if (!r.ok) throw new Error(String(r.status));
    const b = await createImageBitmap(await r.blob()), k = Math.min(1, LADO / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0, c.width, c.height); b.close();
    return avisos(medir(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height));
  }
  async function seguir() {
    if (abiertas >= 3 || fallos >= 5) return; // cinco fallos seguidos: sin conexión o sin permiso, no se insiste
    const el = cola.values().next().value; if (!el) return;
    cola.delete(el); const src = el.dataset.calidad; if (!src) { seguir(); return; }
    abiertas++;
    try { if (!sabido.has(src)) sabido.set(src, await leer(src)); fallos = 0; if (el.dataset.calidad) poner(el, sabido.get(src)); } catch { fallos++; }
    abiertas--; seguir();
  }
  // Solo las que están a la vista: al pasar deprisa por un álbum no se descargan todas.
  const ve = new IntersectionObserver((l) => { for (const e of l) { if (!e.isIntersecting || !e.target.dataset.calidad) cola.delete(e.target); else if (sabido.has(e.target.dataset.calidad)) poner(e.target, sabido.get(e.target.dataset.calidad)); else { cola.add(e.target); seguir(); } } });
  const mirar = () => { for (const el of raiz.querySelectorAll('[data-calidad]')) ve.observe(el); };
  new MutationObserver((l) => { for (const m of l) for (const n of m.removedNodes) if (n.nodeType === 1) for (const el of [n, ...n.querySelectorAll('button')]) { ve.unobserve(el); cola.delete(el); } mirar(); }).observe(raiz, { childList: true, subtree: true });
  mirar();
}
