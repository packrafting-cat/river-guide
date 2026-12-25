/**
 * Pasa a la hoja los álbumes puestos en /admin/companeros/fotos/ («Álbum de ese día»).
 * Es lo ÚNICO que la sincronización escribe en la hoja: «photosUrl» y «photos2Url» de la fila de ese descenso.
 * Busca la fila por río, tramo y fecha (nunca por el número), no pisa fórmulas y no quita un álbum que no esté en otra fila.
 *   --contar  deja en GITHUB_OUTPUT cuántos hay (n), sin tocar la hoja.
 * El registro de la Action es público: aquí no se imprimen enlaces ni descensos.
 */
import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { ingestGet, ingestPost } from './ingest-oidc.mjs';
import { sheetAlbums, tripKey } from '../public/admin/companeros/fotos/albumes.js';

const clean = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
const letter = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const iso = (v) => { const m = clean(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };

/** Valores de «Rutas» → { rows: [{ row, d, r, s, albums, cells }], cols }. Las columnas se buscan por su cabecera. */
export function readRows(values) {
  const head = (values[0] || []).map(clean), at = (n) => { const i = head.indexOf(n); if (i < 0 || head.lastIndexOf(n) !== i) throw Error(`Hoja: falta la columna «${n}» o está repetida`); return i; };
  const c = { r: at('Río'), s: at('Tramo'), d: at('Dia'), a: at('photosUrl'), b: at('photos2Url') };
  const rows = values.slice(1).map((v, i) => { const cells = [clean(v[c.a]), clean(v[c.b])]; return { row: i + 2, d: iso(v[c.d]), r: clean(v[c.r]), s: clean(v[c.s]), cells, albums: cells.filter(Boolean) }; });
  return { rows, cols: { a: letter(c.a), b: letter(c.b) } };
}
/** albums: { clave: enlace } → { writes: [{ key, row, before, after }], done: [resultados sin nada que escribir] } */
export function plan(rows, albums) {
  const writes = [], done = [];
  for (const [key, url] of Object.entries(albums)) {
    const mine = rows.filter((r) => r.d && tripKey(r) === key);
    if (!mine.length) { done.push({ key, url, problem: 'fila' }); continue; }
    const todo = mine.filter((r) => !r.albums.includes(url)).map((r) => ({ r, x: sheetAlbums(r, url, rows) }));
    if (!todo.length) { done.push({ key, url, ok: true, row: mine[0].row }); continue; }
    if (todo.some(({ x }) => x.lost.length)) { done.push({ key, url, problem: 'perder' }); continue; }
    for (const { r, x } of todo) writes.push({ key, url, row: r.row, before: r.cells, after: [x.first, x.second] });
  }
  return { writes, done };
}
/** Escribe y vuelve a leer. api(path, init) → JSON de la hoja. */
export async function run(api, albums) {
  const read = async () => readRows((await api('/values/Rutas?valueRenderOption=FORMATTED_VALUE')).values || []);
  const { rows, cols } = await read(), { writes, done } = plan(rows, albums);
  if (!writes.length) return done;
  const range = (w) => `Rutas!${cols.a}${w.row}:${cols.b}${w.row}`;
  if (letter(letterIndex(cols.a) + 1) !== cols.b) throw Error('Hoja: «photosUrl» y «photos2Url» ya no están juntas');
  const q = new URLSearchParams({ valueRenderOption: 'FORMULA' }); for (const w of writes) q.append('ranges', range(w));
  const raw = (await api('/values:batchGet?' + q)).valueRanges || [];
  const formula = new Set(writes.filter((w, i) => (raw[i]?.values?.[0] || []).some((v) => String(v).startsWith('='))).map((w) => w.key));
  for (const key of formula) done.push({ key, url: albums[key], problem: 'formula' });
  const go = writes.filter((w) => !formula.has(w.key));
  if (!go.length) return done;
  try {
    await api('/values:batchUpdate', { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data: go.map((w) => ({ range: range(w), values: [w.after] })) }) });
  } catch (e) {
    if (e.status !== 403) throw e;
    return [...done, ...go.map((w) => ({ key: w.key, url: w.url, problem: 'permiso' }))];
  }
  // Alguien puede mover filas justo entonces: se comprueba que cada enlace ha quedado en su descenso.
  const now = (await read()).rows;
  for (const w of go) { const r = now.find((x) => x.row === w.row), ok = !!r && tripKey(r) === w.key && r.cells[0] === w.after[0] && r.cells[1] === w.after[1]; done.push({ key: w.key, url: w.url, row: w.row, before: w.before, after: w.after, ...(ok ? { ok: true } : { problem: 'comprobar' }) }); }
  return done;
}
const letterIndex = (s) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

async function main() {
  const url = (process.env.PUSH_BASE || 'https://kayak-whitewater-river-guide.packrafting.cat').replace(/\/$/, '') + '/api/companions/albumes-hoja', audience = 'river-guide-companions';
  const { albums } = await ingestGet(url, audience), n = Object.keys(albums).length;
  if (process.argv.includes('--contar')) { if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `n=${n}\n`); console.log(`Álbumes por pasar a la hoja: ${n}.`); return; }
  if (!n) return;
  if (process.env.GITHUB_REF !== 'refs/heads/main') throw Error('Solo desde main');
  const id = process.env.SHEET_ID || '1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E'; /* la misma por defecto que sync-sheet.mjs */ if (!/^[\w-]+$/.test(id) || !process.env.GOOGLE_ACCESS_TOKEN) throw Error('Falta la configuración de la hoja');
  const api = async (path, init = {}) => {
    const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}${path}`, { ...init, headers: { authorization: `Bearer ${process.env.GOOGLE_ACCESS_TOKEN}`, 'content-type': 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw Object.assign(Error(`Hoja: HTTP ${r.status}`), { status: r.status });
    return r.json();
  };
  const results = await run(api, albums);
  await ingestPost(url, audience, { results });
  const bad = results.filter((x) => !x.ok), ok = results.length - bad.length;
  console.log(`Álbumes pasados a la hoja: ${ok}; sin pasar: ${bad.length}${bad.length ? ` (${[...new Set(bad.map((x) => x.problem))].join(', ')})` : ''}.`);
  if (bad.some((x) => x.problem === 'permiso')) console.log('::warning title=Álbumes sin pasar::La cuenta de servicio no puede escribir: en la hoja, «Compartir», tiene que ser Editor.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
