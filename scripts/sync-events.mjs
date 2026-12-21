import { readFile, writeFile, rename } from 'node:fs/promises';
import { normalizeEvents } from './events-model.mjs';
// Lectura independiente: no depende de la fecha de modificación de la hoja de rutas.
// El acceso directo puede necesitar compartir la hoja con la cuenta de servicio; IMPORTRANGE es el fallback.
export async function syncEvents(token, routesSheet, outDir) {
  const eventSheet = process.env.EVENTS_SHEET_ID || '1rVOf_PDLWNm8ja2yD-bjYSYIh0sbrKtZWDvCGge0MVo';
  const sources = [[eventSheet,'Eventos 2027'],[routesSheet,'Eventos']];
  const file = outDir+'/eventos.json';
  for (const [id,tab] of sources) {
    try {
      const r = await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+'/values/'+encodeURIComponent(tab)+'?valueRenderOption=FORMATTED_VALUE', {headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)});
      if (!r.ok) throw new Error('HTTP '+r.status);
      const values = (await r.json()).values || [];
      const headers = values[0] || [];
      if (!['ID','Evento','Inicio ISO','Publicar Calendar'].every(k=>headers.includes(k))) throw new Error('Cabeceras no disponibles');
      const rows = values.slice(1).map(row=>Object.fromEntries(headers.map((h,i)=>[h,row[i] || ''])));
      const events = normalizeEvents(rows);
      // Si falla IMPORTRANGE o desaparecen datos de golpe no publicar un catálogo vacío.
      if (!events.length) throw new Error('Catálogo vacío; revisar fuente');
      const previous = await readFile(file,'utf8').catch(()=>null);
      if (previous && events.length < JSON.parse(previous).length * 0.6) throw new Error('Reducción anómala; requiere revisión');
      const json = JSON.stringify(events,null,2)+'\n';
      if (previous !== json) { await writeFile(file+'.tmp',json); await rename(file+'.tmp',file); }
      console.log('Eventos: '+events.length+' registros públicos ('+tab+').');
      return true;
    } catch (e) { console.log('Eventos '+tab+': '+e.message); }
  }
  console.log('Eventos: no se pudo actualizar; se conserva el último catálogo válido.');
  return false;
}
