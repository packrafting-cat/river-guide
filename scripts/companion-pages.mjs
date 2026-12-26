/** Fichas públicas compartibles. La única fuente de identidad es companeros.json (Publicar = s).
 * Se conserva noindex, igual que el directorio original: publicación y permiso de indexación no son equivalentes.
 */
import path from 'node:path';
import { readFile, readdir, mkdir, writeFile, rm } from 'node:fs/promises';
import { companerosWait, companeroWait } from '../public/js/silueta.js';
import { validCompanionId, companionPath } from '../public/js/companion-directory.js';
const marker = '<!-- generated companion profile -->';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const set = (html, pattern, value) => html.replace(pattern, (_, prefix) => prefix + esc(value));
const MONTHS = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const since = (d) => (/^\d{4}-\d{2}/.test(d || '') ? `${MONTHS[Number(d.slice(5, 7)) - 1]} de ${d.slice(0, 4)}` : '');
const ROLE = { honor: 'Colaborador de honor de Packrafting.cat', destacado: 'Colaborador destacado de Packrafting.cat' };
/** Antetítulo del perfil: rol o pertenencia a la asociación. */
export const eyebrow = (c) => ROLE[c.role] || (c.socio || c.role === 'socio' ? 'Socio de la Asociación Packrafting.cat' : 'Compañero de ruta de Packrafting.cat');
/** Entradilla del perfil: lo que ha remado con nosotros, en una frase. */
export function lead(c) {
  const n = Number(c.descents) || 0, km = Number(c.km) || 0, p = (c.countries || []).length;
  if (!n) return 'Su ficha en The River Guide: ríos, mapa de tramos y calendario de descensos.';
  const parts = [`${n} descenso${n === 1 ? '' : 's'}`];
  if (km) parts.push(`${km.toLocaleString('es-ES')} km`);
  if (p > 1) parts.push(`${p} países`);
  const tail = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0];
  return `${tail} remando con Packrafting.cat${c.first ? ` desde ${since(c.first)}` : ''}. Sus ríos, su mapa y su calendario.`;
}
export function profileHTML(root, c, site) {
  const url = `${site.replace(/\/$/,'')}${companionPath(c.id)}`;
  const title = `${c.name} · Compañeros de ruta · The River Guide by Packrafting.cat`;
  const desc = `${c.name}: ${lead(c)}`;
  let html = root.replace('<!DOCTYPE html>', `<!DOCTYPE html>\n${marker}`)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/<p class="eyebrow">[^<]*<\/p>/, () => `<p class="eyebrow">${esc(eyebrow(c))}</p>`)
    .replace(/<p class="hero-links">.*?<\/p>/, '')
    .replace(/<h1>Compañeros de ruta<\/h1>/, () => `<h1>${esc(c.name)}</h1>`)
    .replace(/<p class="lead">[^<]*<\/p>/, () => `<p class="lead">${esc(lead(c))}</p>`)
    .replace(`<div id="cp">${companerosWait()}</div>`, () => `<div id="cp" data-profile="${esc(c.id)}">${companeroWait()}<p>${esc(c.name)} · ${Number(c.descents)||0} descensos. <a href="/companeros/">Todos los compañeros de ruta</a>.</p></div>`);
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
