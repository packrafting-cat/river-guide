/**
 * Publicar desde el panel (decisión de Sergi, 25/12/2026): elegir un avatar en /admin/companeros/fotos/ publica la ficha,
 * sin tener que poner «Publicar = s» en la hoja. Se apunta en la D1 (clave «publicar») y la sincronización lo aplica.
 * La marca se borra cuando la hoja ya dice «s» (desde ahí vuelve a mandar la hoja) o al desmarcar «Publicar» en el panel.
 */
const KEY = 'publicar';
const read = async (db, key) => { const r = await db.prepare('SELECT body FROM companions_admin WHERE key = ?').bind(key).first(); return r?.body ? JSON.parse(r.body) : {}; };
export const publishedHere = async (db) => Object.keys(await read(db, KEY));

/** Tras guardar un avatar. → true si la ficha estaba sin publicar */
export async function publishWithAvatar(db, id, data) {
  const c = data.companions?.find((x) => x.id === id), now = new Date().toISOString();
  const denied = (await read(db, 'decisions')).comp?.[id]?.publish === false;
  if (!c || c.publish === true && !denied) return false;
  await db.prepare("INSERT INTO companions_admin (key, body, updated) VALUES (?, json_object(?, ?), ?) ON CONFLICT(key) DO UPDATE SET body = json_set(companions_admin.body, ?, ?), updated = excluded.updated")
    .bind(KEY, id, now, now, `$."${id}"`, now).run();
  if (denied) await db.prepare("UPDATE companions_admin SET body = json_set(body, ?, json('true')) WHERE key = 'decisions'").bind(`$.comp."${id}".publish`).run();
  return true;
}
export async function clearPublished(db, ids) {
  for (const id of ids) await db.prepare('UPDATE companions_admin SET body = json_remove(body, ?) WHERE key = ?').bind(`$."${id}"`, KEY).run();
}
/** La hoja ya dice «s» en estas: la marca sobra. «panel»: público solo por la marca. */
export const settled = (marks, companions) => marks.filter((id) => companions.some((c) => c.id === id && c.publish === true && !c.panel));
/** Desmarcadas a mano en /admin/companeros/. */
export const withdrawn = (marks, comp = {}) => marks.filter((id) => comp?.[id]?.publish === false);
