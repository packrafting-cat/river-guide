// Genera las láminas A3 del calendario en salida/: PDF de imprenta y un SVG por página. Uso: node hacer.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { mes } from './modelo.mjs';
import { laminaMes, portada, resolucion } from './lamina.mjs';
import { aPdf } from './pdf.mjs';
import { aSvg } from './svg.mjs';
const ANYO = 2027;
/** País que falta en la hoja de eventos (Sergi, 24/12/2026): la organizan en Polonia. Quitar cuando esté puesto allí. */
const PAIS = { EV078: 'PL' };
const aqui = (p) => new URL(p, import.meta.url), leer = (p) => readFileSync(aqui(p)), json = (p) => JSON.parse(leer(p));
const letras = { regular: leer('recursos/regular.ttf'), negrita: leer('recursos/negrita.ttf') };
const fk = Object.fromEntries(Object.entries(letras).map(([k, b]) => [k, fontkit.create(b)]));
const medir = (s, z, negrita) => { const f = fk[negrita ? 'negrita' : 'regular']; return f.layout(s).advanceWidth / f.unitsPerEm * z; };
const eventos = json('../../public/data/eventos.json').map((e) => ({ ...e, country: e.country || PAIS[e.id] || null }));
const festivos = json(`festivos-${ANYO}.json`);
// fotos/fotos.json (no se sube): { "0": { "fotos": ["portada.jpg"], "pie": "…" }, "1": { … } }. Sin foto, hueco gris.
const F = existsSync(aqui('fotos/fotos.json')) ? json('fotos/fotos.json') : {};
const de = (m) => { const x = F[m] || { fotos: ['hueco.jpg'], pie: 'Foto por elegir' }; return { ...x, fotos: x.fotos.map((f) => (typeof f === 'string' ? { src: f } : f)) }; };
const paginas = Array.from({ length: 13 }, (_, i) => i).map((m) => (m
  ? laminaMes(mes(ANYO, m, eventos, festivos), { ...de(m), sello: existsSync(aqui('fotos/sello.png')) && 'sello.png' }, medir)
  : portada({ ...de(0), titulo: `ASOCIACIÓN PACKRAFTING.CAT ${ANYO}` }, medir)));
const imagenes = {}, medidas = {}, tmp = await PDFDocument.create();
for (const src of new Set(paginas.flat().filter((e) => e.t === 'img').map((e) => e.src))) {
  const b = imagenes[src] = leer((src === 'hueco.jpg' ? 'recursos/' : 'fotos/') + src);
  const im = src.endsWith('.png') ? await tmp.embedPng(b) : await tmp.embedJpg(b);
  medidas[src] = [im.width, im.height];
}
mkdirSync(aqui('salida/'), { recursive: true });
writeFileSync(aqui(`salida/calendario-${ANYO}-A3.pdf`), await aPdf(paginas, { ...letras, imagenes, titulo: `Calendario Packrafting.cat ${ANYO}` }));
paginas.forEach((L, m) => {
  writeFileSync(aqui(`salida/${String(m).padStart(2, '0')}.svg`), aSvg(L, medidas, (s) => (s === 'hueco.jpg' ? '../recursos/' : '../fotos/') + s));
  const cortados = L.filter((x) => x.str?.endsWith('…')).map((x) => x.str), ppp = resolucion(L, medidas).filter((r) => r.src !== 'hueco.jpg');
  console.log(String(m).padStart(2), '| letra', (L.letras || []).join(' '), '| cortados', cortados.join(' / ') || '-', '| al pie por falta de sitio', (L.fuera || []).map((e) => e.name).join(' / ') || '-', '| fotos', ppp.map((r) => `${r.src} ${r.ppp} ppp`).join(', ') || '-');
});
