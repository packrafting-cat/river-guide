/**
 * Emails automáticos con Mailjet. Solo los imprescindibles: confirmar una dirección y recuperar una cuenta.
 * Los envíos a mucha gente no van por aquí: se hacen desde info@packrafting.cat.
 *
 * El plan gratis da 200 emails al día y 6.000 al mes. Lo que se pasa de 200 queda en una cola de Mailjet y un enlace
 * que llega al día siguiente ya no sirve: por eso el tope propio es más bajo y, al llegar, se dice en pantalla.
 *
 * Variables: MAILJET_API_KEY, MAILJET_SECRET_KEY, MAIL_FROM (dirección) y EMAIL_SECRET (ver _lib/emails.js).
 */
export const CAPS = {
  day: 150, month: 4500,
  /** Confirmar direcciones no puede gastar lo reservado para recuperar cuentas. */
  verifyDay: 100,
  /** Por dirección en 24 horas, cada tipo por su lado: confirmar no puede dejar a nadie sin recuperar su cuenta. */
  address: { verify: 5, recover: 3 },
  /** Por conexión. */
  ipHour: 10,
};
const WARN = 0.8;

export const mailReady = (env) => !!(env.MAILJET_API_KEY && env.MAILJET_SECRET_KEY && env.MAIL_FROM && /(^|,)\s*\d+:[^,]{32,}/.test(env.EMAIL_SECRET || ''));

/** El registro no guarda direcciones: solo su huella, para los topes. Se borra a los 32 días. */
export const MAIL_TABLES = [
  'CREATE TABLE IF NOT EXISTS mail_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, kind TEXT NOT NULL, who TEXT NOT NULL, failed INTEGER NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS mail_log_at ON mail_log(at)',
  'CREATE TABLE IF NOT EXISTS mail_tries (at INTEGER NOT NULL, ip TEXT NOT NULL)',
];

/** Intentos por conexión, haya o no haya envío. */
export async function tryAllowed(db, ip, t) {
  if (!ip) return true;
  await db.prepare('DELETE FROM mail_tries WHERE at <= ?').bind(t - 3600).run();
  return !!await db.prepare('INSERT INTO mail_tries (at, ip) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM mail_tries WHERE ip = ?2) < ?3 RETURNING at').bind(t, ip, CAPS.ipHour).first();
}

const dayStart = (t) => t - (t % 86400);
/** ¿Queda sitio hoy para este tipo de email? */
export async function roomFor(db, kind, t) {
  const n = await db.prepare("SELECT COUNT(*) AS month, SUM(at >= ?1) AS day, SUM(at >= ?1 AND kind = 'verify') AS verify FROM mail_log WHERE at > ?2").bind(dayStart(t), t - 31 * 86400).first();
  return n.month < CAPS.month && (n.day || 0) < CAPS.day && (kind !== 'verify' || (n.verify || 0) < CAPS.verifyDay);
}
/** Aparta un envío en una sola instrucción, para que dos a la vez no se pasen del tope. → id, o null si no cabe. */
async function reserve(db, kind, who, t) {
  await db.prepare('DELETE FROM mail_log WHERE at < ?').bind(t - 32 * 86400).run();
  const r = await db.prepare(`INSERT INTO mail_log (at, kind, who) SELECT ?1, ?2, ?3
    WHERE (SELECT COUNT(*) FROM mail_log WHERE at > ?1 - 2678400) < ?5
      AND (SELECT COUNT(*) FROM mail_log WHERE at >= ?4) < ?6
      AND (?2 <> 'verify' OR (SELECT COUNT(*) FROM mail_log WHERE at >= ?4 AND kind = 'verify') < ?7)
      AND (SELECT COUNT(*) FROM mail_log WHERE at > ?1 - 86400 AND who = ?3 AND kind = ?2 AND failed = 0) < ?8
    RETURNING id`).bind(t, kind, who, dayStart(t), CAPS.month, CAPS.day, CAPS.verifyDay, CAPS.address[kind]).first();
  return r?.id || null;
}

const TEXT = {
  verify: {
    es: ['Confirma tu email', 'Pulsa el botón para poder recuperar tu cuenta de The River Guide con este email. El enlace vale 24 horas.', 'Confirmar mi email'],
    en: ['Confirm your email', 'Press the button so you can recover your The River Guide account with this email. The link works for 24 hours.', 'Confirm my email'],
    ca: ['Confirma el teu correu', 'Prem el botó per poder recuperar el teu compte de The River Guide amb aquest correu. L’enllaç val 24 hores.', 'Confirmar el meu correu'],
    fr: ['Confirmez votre e-mail', 'Appuyez sur le bouton pour pouvoir récupérer votre compte The River Guide avec cet e-mail. Le lien est valable 24 heures.', 'Confirmer mon e-mail'],
    it: ['Conferma la tua email', 'Premi il pulsante per poter recuperare il tuo account di The River Guide con questa email. Il link vale 24 ore.', 'Conferma la mia email'],
  },
  recover: {
    es: ['Recupera tu cuenta', 'Abre este enlace en el dispositivo con el que quieras entrar en The River Guide. Vale 30 minutos y una sola vez. Al terminar, los dispositivos anteriores dejarán de tener acceso.', 'Recuperar mi cuenta'],
    en: ['Recover your account', 'Open this link on the device you want to use to sign in to The River Guide. It works once, for 30 minutes. When you finish, your previous devices will lose access.', 'Recover my account'],
    ca: ['Recupera el teu compte', 'Obre aquest enllaç al dispositiu amb què vulguis entrar a The River Guide. Val 30 minuts i un sol cop. En acabar, els dispositius anteriors deixaran de tenir accés.', 'Recuperar el meu compte'],
    fr: ['Récupérez votre compte', 'Ouvrez ce lien sur l’appareil avec lequel vous voulez vous connecter à The River Guide. Il est valable 30 minutes et une seule fois. Ensuite, vos anciens appareils n’auront plus accès.', 'Récupérer mon compte'],
    it: ['Recupera il tuo account', 'Apri questo link sul dispositivo con cui vuoi accedere a The River Guide. Vale 30 minuti e una sola volta. Al termine, i dispositivi precedenti non avranno più accesso.', 'Recupera il mio account'],
  },
};
const IGNORE = {
  es: 'Si no lo has pedido tú, ignora este email: no pasará nada.', en: 'If you did not ask for this, ignore this email: nothing will happen.',
  ca: 'Si no ho has demanat tu, ignora aquest correu: no passarà res.', fr: 'Si vous n’avez rien demandé, ignorez cet e-mail : il ne se passera rien.', it: 'Se non l’hai chiesto tu, ignora questa email: non succederà nulla.',
};
export const mailLang = (l) => (Object.hasOwn(IGNORE, l) ? l : 'es');

export function compose(kind, lang, url) {
  const l = mailLang(lang), [subject, text, button] = TEXT[kind][l];
  return {
    Subject: `${subject} · The River Guide`,
    TextPart: `${text}\n\n${url}\n\n${IGNORE[l]}\n\nThe River Guide · Packrafting.cat`,
    HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px"><h1 style="font-size:20px">${subject}</h1><p>${text}</p><p><a href="${url}" style="display:inline-block;background:#0d5f82;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p><p style="font-size:14px;color:#52626c">${IGNORE[l]}</p><p style="font-size:14px;color:#52626c">The River Guide · Packrafting.cat</p></div>`,
  };
}

/**
 * Envía uno. to: dirección; who: su huella. notify(m): aviso al equipo cuando se gasta el 80 % del día.
 * → 'sent' · 'address' (demasiados a esa dirección) · 'full' (sin sitio para nadie) · 'failed'
 */
export async function sendMail(db, env, { kind, to, who, lang, url, t, notify }) {
  const id = await reserve(db, kind, who, t);
  if (!id) return await roomFor(db, kind, t) ? 'address' : 'full';
  if (notify) {
    const { n } = await db.prepare('SELECT COUNT(*) AS n FROM mail_log WHERE at >= ?').bind(dayStart(t)).first();
    if (n === Math.ceil(CAPS.day * WARN)) await notify({ title: 'Emails automáticos', body: `Hoy se han enviado ${n} de ${CAPS.day}. Al llegar al tope se paran hasta mañana.`, url: '/admin/accesos/' }).catch(() => {});
  }
  let ok = false;
  try {
    const r = await fetch('https://api.mailjet.com/v3.1/send', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { 'content-type': 'application/json', authorization: `Basic ${btoa(`${env.MAILJET_API_KEY}:${env.MAILJET_SECRET_KEY}`)}` },
      // Sin seguimiento: reescribiría el enlace, que da acceso a la cuenta, y contaría aperturas sin permiso.
      body: JSON.stringify({ Messages: [{ From: { Email: env.MAIL_FROM, Name: 'The River Guide' }, To: [{ Email: to }], ...compose(kind, lang, url), TrackOpens: 'disabled', TrackClicks: 'disabled' }] }),
    });
    const j = await r.json().catch(() => null);
    ok = r.ok && j?.Messages?.[0]?.Status === 'success';
    if (!ok) console.error('mailjet:', r.status); // nunca la respuesta: lleva la dirección
  } catch (e) { console.error('mailjet:', e?.name); }
  if (!ok) await db.prepare('UPDATE mail_log SET failed = 1 WHERE id = ?').bind(id).run();
  return ok ? 'sent' : 'failed';
}
