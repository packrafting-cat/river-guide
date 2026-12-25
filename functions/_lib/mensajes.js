/** Tabla de los mensajes destacados (/api/mensajes) y alta automática de lo que se envía por push a todo el mundo. */
import { LANGS } from '../../public/js/mensajes-modelo.js';

/** El día en España: los mensajes empiezan y acaban a medianoche de aquí, no en UTC. */
export const today = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(d);

/** Día y hora en España, «2026-12-24T10:00»: con esto se comparan los mensajes programados. */
export const stamp = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' }).format(d).replace(' ', 'T');

const ready = new WeakSet();
export async function ensureMensajes(db) {
  if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS mensajes (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL, starts TEXT NOT NULL, ends TEXT NOT NULL, title TEXT NOT NULL, body TEXT, url TEXT, cta TEXT, tr TEXT, by TEXT, created TEXT, updated TEXT)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS mensajes_leidos (uid TEXT NOT NULL, mid INTEGER NOT NULL, PRIMARY KEY (uid, mid))').run();
  // Lo que se deja listo para cada red («Preparar para redes»): el texto, la imagen pública y cómo se hizo (data).
  await db.prepare('CREATE TABLE IF NOT EXISTS mensajes_redes (mid INTEGER NOT NULL, net TEXT NOT NULL, text TEXT NOT NULL, img TEXT NOT NULL, link TEXT NOT NULL, data TEXT NOT NULL, by TEXT, updated TEXT NOT NULL, PRIMARY KEY (mid, net))').run();
  // Envío por push: mensaje enviado, por qué dispositivo va, cuándo acabó y a cuántos llegó.
  // redes: { red: día en que se publicó allí }, apuntado a mano.
  // rev: veces que se ha reactivado (vuelve a flotar para todo el mundo).
  // hour: «10:00» o vacío (medianoche) · push_auto: sale por push al empezar · img: recortada, img_src: original, crop: su recorte.
  for (const c of ['hour TEXT', 'push_auto INTEGER', 'img TEXT', 'img_src TEXT', 'crop TEXT', 'alt TEXT', 'push_mid INTEGER', 'push_cursor TEXT', 'push_done TEXT', 'push_sent INTEGER DEFAULT 0', 'rev INTEGER DEFAULT 0', 'redes TEXT']) {
    try { await db.prepare(`ALTER TABLE mensajes ADD COLUMN ${c}`).run(); } catch { /* ya existe */ }
  }
  ready.add(db);
}

/** El aviso de tramos nuevos queda también en la campana de todo el mundo, sin flotar. tr: { ca: { title, body }, … }. → id */
export async function addNews(db, { title, body, url, tr }) {
  await ensureMensajes(db);
  const at = new Date().toISOString(), day = today(), other = {};
  for (const l of LANGS) if (tr?.[l]?.title) other[l] = { title: String(tr[l].title).slice(0, 120), body: String(tr[l].body || '').slice(0, 300) };
  const r = await db.prepare("INSERT INTO mensajes (kind, mode, status, starts, ends, title, body, url, cta, tr, by, created, updated) VALUES ('novedad', 'lista', 'published', ?, date(?, '+14 days'), ?, ?, ?, '', ?, 'sincronización', ?, ?) RETURNING id")
    .bind(day, day, String(title || '').slice(0, 120), String(body || '').slice(0, 300), String(url || ''), JSON.stringify(other), at, at).first();
  return r.id;
}
