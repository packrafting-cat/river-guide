/** Sincroniza únicamente las columnas necesarias. No escribe datos personales en disco ni en logs. */
import { pathToFileURL } from 'node:url';
import { hasActionsOIDC, ingestPost, waitForIngest } from './ingest-oidc.mjs';

export function parseMemberRanges(valueRanges) {
  const [names, emails, status] = valueRanges.map(r => r.values || []);
  const key = v => String(v ?? '').trim().toLowerCase();
  if (key(names[0]?.[0]) !== 'nombre' || key(names[0]?.[1]) !== 'apellidos' ||
      key(emails[0]?.[0]) !== 'correo electrónico' || key(status[0]?.[0]) !== 'socio' ||
      key(status[0]?.[1]) !== 'pagado') throw Error('Cabeceras de altas inesperadas');
  const end = Math.max(names.length, emails.length, status.length);
  if (end > 501) throw Error('Demasiadas filas de altas; revisar rango');
  const seen = new Set(), people = [];
  for (let i = 1; i < end; i++) {
    const name = [names[i]?.[0], names[i]?.[1]].map(v => String(v ?? '').trim()).filter(Boolean).join(' ');
    const email = key(emails[i]?.[0]), n = Number(status[i]?.[0]);
    if (!name || name.length > 60 || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email) || email.length > 120 || seen.has(email)) continue;
    seen.add(email);
    people.push({ name, email, number: Number.isInteger(n) && n > 0 && n < 100000 ? n : null, paid: ['1','s','sí','si','true'].includes(key(status[i]?.[1])) });
  }
  return people;
}

async function main() {
  const id = process.env.MEMBERS_SHEET_ID;
  if (!id) { console.log('Altas: sincronización no configurada.'); return; }
  if (!hasActionsOIDC() || process.env.GITHUB_REF !== 'refs/heads/main') throw Error('Altas: se requiere el workflow de producción');
  if (!/^[\w-]+$/.test(id) || !process.env.GOOGLE_ACCESS_TOKEN) throw Error('Configuración de altas incompleta');
  const tab = "'" + (process.env.MEMBERS_SHEET_TAB || 'Respuestas de formulario 1').replace(/'/g, "''") + "'";
  const url = new URL('https://sheets.googleapis.com/v4/spreadsheets/' + id + '/values:batchGet');
  for (const r of ['B:C', 'E:E', 'J:K']) url.searchParams.append('ranges', tab + '!' + r);
  url.searchParams.set('valueRenderOption', 'FORMATTED_VALUE');
  const r = await fetch(url, { headers: { authorization: 'Bearer ' + process.env.GOOGLE_ACCESS_TOKEN }, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw Error('Lectura de altas: HTTP ' + r.status);
  const { valueRanges } = await r.json();
  if (!Array.isArray(valueRanges) || valueRanges.length !== 3) throw Error('Respuesta de altas incompleta');
  const people = parseMemberRanges(valueRanges);
  if (!people.length) throw Error('No hay altas válidas; se conserva la última sincronización');
  const endpoint = (process.env.PUSH_BASE || 'https://kayak-whitewater-river-guide.packrafting.cat').replace(/\/$/, '') + '/api/socios-import';
  await waitForIngest(endpoint, 'river-guide-member-sheet');
  const saved = await ingestPost(endpoint, 'river-guide-member-sheet', { people });
  if (saved.count !== people.length) throw Error('Confirmación de altas no coincide');
  console.log('Altas: ' + saved.count + ' registros preparados para revisión administrativa.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => { console.error('Altas: sincronización no completada; revisar permisos y configuración.'); process.exitCode = 1; });
