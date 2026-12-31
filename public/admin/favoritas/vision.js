// Lo que se ve en una foto, en 1.280 números (MobileNetV2). Corre en este navegador: la foto no va a ningún servicio de IA. No reconoce personas.
// El motor y el modelo (17 MB) solo se descargan al aprender o al pedir propuestas, y el navegador los guarda.
const ORT = '/vendor/ort-1.31.1/', MODELO = '/vendor/mobilenetv2-12/huella.onnx', LADO = 224, MEDIA = [0.485, 0.456, 0.406], DESV = [0.229, 0.224, 0.225];
let motor = null;
const abrir = () => (motor ||= (async () => {
  const ruta = `${ORT}ort.wasm.min.mjs`, ort = await import(ruta); // en una variable, para que la compilación no lo junte con lo demás
  ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = 1;
  return { ort, s: await ort.InferenceSession.create(MODELO, { executionProviders: ['wasm'] }) };
})().catch((e) => { motor = null; throw e; }));
/** La foto entera, aplastada a un cuadrado: recortarla quitaría parte de la composición. → Uint8Array */
export async function rasgos(blob) {
  const { ort, s } = await abrir(), b = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = c.height = LADO;
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, LADO, LADO); b.close();
  const px = x.getImageData(0, 0, LADO, LADO).data, n = LADO * LADO, t = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) t[k * n + i] = (px[i * 4 + k] / 255 - MEDIA[k]) / DESV[k];
  const { huella } = await s.run({ input: new ort.Tensor('float32', t, [1, 3, LADO, LADO]) });
  return Uint8Array.from(huella.data, (v) => Math.max(0, Math.min(255, Math.round(v * 40))));
}

// --------------------------------------------------------------- lo ya mirado, guardado en este navegador
let base = null; const vistos = new Map();
const db = () => (base ||= new Promise((ok, no) => { const r = indexedDB.open('rg-favoritas', 1); r.onupgradeneeded = () => r.result.createObjectStore('rasgos-1'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
/** Los que ya se saben, de estas claves → Map */
export async function leer(claves) {
  const faltan = claves.filter((k) => !vistos.has(k));
  if (faltan.length) try { const t = (await db()).transaction('rasgos-1').objectStore('rasgos-1'); await Promise.all(faltan.map((k) => new Promise((ok) => { const r = t.get(k); r.onsuccess = () => { if (r.result) vistos.set(k, r.result); ok(); }; r.onerror = ok; }))); } catch { /* sin almacén: solo en memoria */ }
  return vistos;
}
export async function guardar(k, v) { vistos.set(k, v); try { (await db()).transaction('rasgos-1', 'readwrite').objectStore('rasgos-1').put(v, k); } catch { /* solo en memoria */ } }
