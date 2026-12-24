// Las láminas del calendario desde la terminal, con fotos de fotos/. Usa el mismo motor que /admin/calendario/. Uso: node hacer.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument, fontkit } from '../../public/vendor/pdf-lib/pdf-lib-1.17.1.js';
import { conPais, mes } from '../../public/admin/calendario/modelo.js';
import { laminaMes, portada, resolucion } from '../../public/admin/calendario/lamina.js';
import { aPdf } from '../../public/admin/calendario/pdf.js';
const ANYO = 2027;
const aqui = (p) => new URL(p, import.meta.url), leer = (p) => readFileSync(aqui(p)), json = (p) => JSON.parse(leer(p));
const letras = { regular: leer('../../public/vendor/open-sans/open-sans-400.ttf'), negrita: leer('../../public/vendor/open-sans/open-sans-700.ttf') };
const fk = Object.fromEntries(Object.entries(letras).map(([k, b]) => [k, fontkit.create(b)]));
const medir = (s, z, negrita) => { const f = fk[negrita ? 'negrita' : 'regular']; return f.layout(s).advanceWidth / f.unitsPerEm * z; };
const eventos = conPais(json('../../public/data/eventos.json')), festivos = json(`../../public/admin/calendario/festivos-${ANYO}.json`);
// fotos/fotos.json (no se sube): { "0": { "fotos": ["portada.jpg"], "pie": "…" }, "1": { … } }. Sin foto, hueco gris.
const F = existsSync(aqui('fotos/fotos.json')) ? json('fotos/fotos.json') : {};
const de = (m) => { const x = F[m] || { fotos: [null], pie: 'Foto por elegir' }; return { ...x, fotos: x.fotos.map((f) => (typeof f === 'string' ? { src: f } : f)) }; };
const paginas = Array.from({ length: 13 }, (_, m) => (m
  ? laminaMes(mes(ANYO, m, eventos, festivos), { ...de(m), sello: 'sello.png' }, medir)
  : portada({ ...de(0), titulo: `ASOCIACIÓN PACKRAFTING.CAT ${ANYO}` }, medir)));
const imagenes = {}, medidas = {}, tmp = await PDFDocument.create();
for (const src of new Set(paginas.flat().filter((e) => e.t === 'img').map((e) => e.src))) {
  const b = imagenes[src] = leer(src === 'sello.png' ? '../../public/admin/calendario/sello.png' : `fotos/${src}`), im = src.endsWith('.png') ? await tmp.embedPng(b) : await tmp.embedJpg(b);
  medidas[src] = [im.width, im.height];
}
mkdirSync(aqui('salida/'), { recursive: true });
writeFileSync(aqui(`salida/calendario-${ANYO}-A3.pdf`), await aPdf(paginas, { ...letras, imagenes, titulo: `Calendario Packrafting.cat ${ANYO}` }));
paginas.forEach((L, m) => {
  const cortados = L.filter((x) => x.str?.endsWith('…')).map((x) => x.str);
  console.log(String(m).padStart(2), '| letra', (L.letras || []).join(' '), '| cortados', cortados.join(' / ') || '-', '| al pie por falta de sitio', (L.fuera || []).map((e) => e.name).join(' / ') || '-', '| fotos', resolucion(L, medidas).map((r) => `${r.src} ${r.ppp} ppp`).join(', ') || '-');
});
