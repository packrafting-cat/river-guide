/** Fichas públicas compartibles. La única fuente de identidad es companeros.json (Publicar = s).
 * Se conserva noindex, igual que el directorio original: publicación y permiso de indexación no son equivalentes.
 */
import path from 'node:path';
import { readFile, readdir, mkdir, writeFile, rm } from 'node:fs/promises';
import { validCompanionId, companionPath } from '../public/js/companion-directory.js';
const marker = '<!-- generated companion profile -->';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const set = (html, pattern, value) => html.replace(pattern, (_, prefix) => prefix + esc(value));
export function profileHTML(root, c, site) {
  const url = `${site.replace(/\/$/,'')}${companionPath(c.id)}`;
  const title = `${c.name} · Compañeros de ruta · The River Guide by Packrafting.cat`;
  const desc = `${c.name}: sus descensos, ríos, calendario y mapa de tramos compartidos con Packrafting.cat.`;
  let html = root.replace('<!DOCTYPE html>', `<!DOCTYPE html>\n${marker}`)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/<h1>Compañeros de ruta<\/h1>/, () => `<h1>${esc(c.name)}</h1>`)
    .replace('<div id="cp"><p class="loading">Cargando…</p></div>', () => `<div id="cp"><p>${esc(c.name)} · ${Number(c.descents)||0} descensos. <a href="/companeros/">Todos los compañeros de ruta</a>.</p><p class="loading">Cargando…</p></div>`);
  for (const [pattern,val] of [[/(<meta name="description" content=")[^"]*/,desc],[/(<link rel="canonical" href=")[^"]*/,url],[/(<meta property="og:title" content=")[^"]*/,title],[/(<meta name="twitter:title" content=")[^"]*/,title],[/(<meta property="og:description" content=")[^"]*/,desc],[/(<meta name="twitter:description" content=")[^"]*/,desc],[/(<meta property="og:url" content=")[^"]*/,url]]) html=set(html,pattern,val);
  if (/^https:\/\//.test(c.avatar||'')) {
    html=set(html,/(<meta property="og:image" content=")[^"]*/,c.avatar);
    html=set(html,/(<meta name="twitter:image" content=")[^"]*/,c.avatar).replace(/\s*<meta property="og:image:(?:width|height)" content="[^"]*">/g,'');
  }
  return html;
}
async function writeDefault(file, html) {
  if (await readFile(file,'utf8').catch(()=>null)===html) return false;
  await mkdir(path.dirname(file),{recursive:true}); await writeFile(file,html); return true;
}
export async function buildCompanionPages({publicDir,site,writeIfChanged=writeDefault}) {
  const dir=path.join(publicDir,'companeros');
  const root=await readFile(path.join(dir,'index.html'),'utf8');
  // No borrar fichas si el fichero público falta o es inválido.
  const people=JSON.parse(await readFile(path.join(publicDir,'data','companeros.json'),'utf8'));
  if (!Array.isArray(people)) throw Error('companeros.json no contiene una lista');
  const ids=new Set(); let written=0;
  for (const c of people) {
    if (!validCompanionId(c.id)||!c.name||ids.has(c.id)) throw Error(`ID público de compañero inválido o duplicado: ${c.id}`);
    ids.add(c.id);
  }
  for (const c of people) if(await writeIfChanged(path.join(dir,c.id,'index.html'), profileHTML(root,c,site))) written++;
  for (const e of await readdir(dir,{withFileTypes:true})) {
    if (!e.isDirectory() || ids.has(e.name)) continue;
    const file=path.join(dir,e.name,'index.html');
    const old=await readFile(file,'utf8').catch(()=>null);
    if (old?.includes(marker)) { await rm(file); written++; }
  }
  return written;
}
