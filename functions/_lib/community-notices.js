/** Avisos privados de moderación, opcionales por navegador. El cid se guarda solo como hash. */
import { schema, saveMessage, pushTo } from './push.js';

export async function noticePreference(db, cid, endpoint, on) {
  await schema(db);
  if (!await db.prepare('SELECT 1 FROM subs WHERE endpoint=?').bind(endpoint).first()) return null;
  if (on === true) {
    // Limitamos el número de dispositivos enlazados a un mismo identificador.
    const exists = await db.prepare('SELECT 1 FROM community_notice_subs WHERE cid=? AND endpoint=?').bind(cid, endpoint).first();
    if (!exists) {
      const result = await db.prepare('INSERT OR IGNORE INTO community_notice_subs (cid,endpoint) SELECT ?,? WHERE (SELECT COUNT(*) FROM community_notice_subs WHERE cid=?) < 10')
        .bind(cid, endpoint, cid).run();
      if (!result.meta.changes) return { subscribed: false, limit: true };
    }
  } else if (on === false) {
    await db.prepare('DELETE FROM community_notice_subs WHERE cid=? AND endpoint=?').bind(cid, endpoint).run();
  }
  return { subscribed: !!await db.prepare('SELECT 1 FROM community_notice_subs WHERE cid=? AND endpoint=?').bind(cid, endpoint).first() };
}

const sections = { companion: 'companeros', correction: 'correcciones', descent: 'descensos', cover: 'portadas', hazard: 'peligros', gift: 'regalos', outing: 'patos', buy: 'cuenta' };
/** Llamar únicamente después de una transición de estado confirmada. No expone datos personales en el aviso. */
export async function notifyCommunityAccepted(db, cid, kind, text = {}) {
  if (!cid || !Object.hasOwn(sections, kind)) return { sent: 0 };
  try {
    await schema(db);
    const { results } = await db.prepare('SELECT p.endpoint FROM community_notice_subs p JOIN subs s ON s.endpoint=p.endpoint WHERE p.cid=? LIMIT 10').bind(cid).all();
    if (!results.length) return { sent: 0, gone: 0, failed: 0 };
    const mid = await saveMessage(db, {
      title: '¡Tu propuesta ha sido aceptada!',
      body: 'Gracias por contribuir a River Guide. Consulta el estado de tu aportación en Mi guía.',
      url: '/mi/#' + sections[kind],
      ...text,
    });
    return await pushTo(db, results.map(x => x.endpoint), mid, { targeted: true });
  } catch {
    // Una incidencia del proveedor de avisos nunca revierte una moderación ya confirmada.
    return { error: true };
  }
}
