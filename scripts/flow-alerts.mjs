#!/usr/bin/env node
/**
 * 54 · Avisos por caudal. Se ejecuta en «Recoger caudales en tiempo real» después de poner al día las
 * estaciones: pide a la guía qué tramos acaban de entrar «en su punto» (/api/push/flow-alerts) y envía cada
 * aviso solo a quien sigue ese tramo con el aviso por caudal (/api/push/notify con flow: true).
 * Se identifica con el token OIDC del workflow (sin secretos), como scripts/notify.mjs.
 *
 *   node scripts/flow-alerts.mjs          → evalúa y envía
 *   node scripts/flow-alerts.mjs --dry    → solo enseña qué haría (no guarda ni envía)
 */
const BASE = (process.env.PUSH_BASE || 'https://kayak-whitewater-river-guide.packrafting.cat').replace(/\/$/, '');
const dry = process.argv.includes('--dry');

async function oidcToken() {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: tok } = process.env;
  if (!url || !tok) throw new Error('Sin token OIDC (¿falta permissions: id-token: write?)');
  const r = await fetch(`${url}&audience=river-guide-notify`, { headers: { authorization: `Bearer ${tok}` } });
  if (!r.ok) throw new Error(`OIDC ${r.status}`);
  return (await r.json()).value;
}

const token = await oidcToken();
const post = async (route, body) => {
  const r = await fetch(`${BASE}/api/push/${route}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${route} ${r.status}: ${j.error || ''}`);
  return j;
};

const res = await post(`flow-alerts${dry ? '?dry=1' : ''}`);
console.log(`Tramos con aviso por caudal: ${res.watched}.`);
for (const c of res.checked || []) console.log(` - ${c.sid}: ${c.skip || `${c.prev || '—'} → ${c.level || '—'}${c.send ? ' ⇒ AVISO' : ''}`}`);
for (const a of res.alerts || []) {
  let body = { messageId: a.messageId, topic: a.sid, flow: true };
  let sent = 0, total = 0;
  for (let i = 0; i < 100; i++) {
    const j = await post('notify', body);
    sent += j.sent; total = j.total;
    if (!j.next) break;
    body = { ...body, cursor: j.next };
  }
  console.log(`Aviso «${a.title}»: ${sent} de ${total} dispositivos.`);
}
