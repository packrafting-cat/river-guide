import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildImportedDashboardQuality } from './dashboard-quality.mjs';

/** Una única instantánea compacta de las fichas ya exportadas. Nada de peticiones externas ni consultas por tramo en el navegador. */
export async function writeImportedDashboardQuality(publicDir) {
  const data=path.join(publicDir,'data');
  let index;
  try { index=JSON.parse(await readFile(path.join(data,'rivermap.json'),'utf8')); }
  catch(e) { if(e.code==='ENOENT') return null; throw e; }
  if(!Array.isArray(index.sections)) throw Error('Índice RiverMap inválido');
  const sections=[];
  for(const s of index.sections) {
    if(!/^rm-\d+$/.test(s.id)) continue;
    try {
      const row=JSON.parse(await readFile(path.join(data,'rivermap',s.id+'.json'),'utf8'));
      if(row.id===s.id) sections.push(row);
    } catch(e) { if(e.code!=='ENOENT') throw e; }
  }
  const payload=buildImportedDashboardQuality(sections);
  await writeFile(path.join(data,'dashboard-rivermap-quality.json'),JSON.stringify(payload)+'\n');
  return {total:index.sections.length,details:sections.length};
}
