#!/usr/bin/env node
/**
 * Envía el aviso de rutas nuevas a los suscriptores (Cloudflare Pages Function /api/push/notify).
 * Se ejecuta en GitHub Actions: se identifica con el token OIDC del workflow (sin secretos).
 *
 *   node scripts/notify.mjs            → envía lo que haya en $ANNOUNCE_FILE y lo marca como anunciado
 *   node scripts/notify.mjs --test     → envía un aviso de prueba
 */
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = (process.env.PUSH_BASE || 'https://kayak-whitewater-river-guide.packrafting.cat').replace(/\/$/, '');
const test = process.argv.includes('--test');
// --sample <id>: aviso de ejemplo idéntico al de un tramo nuevo (no marca nada como anunciado).
const sampleId = (() => { const i = process.argv.indexOf('--sample'); return i > -1 ? process.argv[i + 1] : null; })();

async function oidcToken() {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: tok } = process.env;
  if (!url || !tok) throw new Error('Sin token OIDC (¿falta permissions: id-token: write?)');
  const r = await fetch(`${url}&audience=river-guide-notify`, { headers: { authorization: `Bearer ${tok}` } });
  if (!r.ok) throw new Error(`OIDC ${r.status}`);
  return (await r.json()).value;
}

/** Avisos a quien sigue un tramo (solo a esos dispositivos). */
async function sendUpdates(updates) {
  const token = await oidcToken();
  for (const u of updates) {
    let body = { message: u.message, topic: u.topic };
    let sent = 0, total = 0;
    for (let i = 0; i < 100; i++) {
      const r = await fetch(`${BASE}/api/push/notify`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { console.log(`Aviso de ${u.topic}: error ${r.status} ${j.error || ''}`); break; }
      sent += j.sent; total = j.total;
      if (!j.next) break;
      body = { messageId: j.messageId, cursor: j.next, topic: u.topic };
    }
    if (total) console.log(`Aviso «${u.message.title}»: ${sent} de ${total} seguidores.`);
  }
}

async function main() {
  let announce;
  if (sampleId) {
    const { announcementMessage } = await import('./site-pages.mjs');
    const s = JSON.parse(await readFile(new URL(`../public/data/sections/${sampleId}.json`, import.meta.url), 'utf8'));
    announce = { ids: [], message: announcementMessage([s]) };
  } else if (test) {
    announce = { ids: [], message: { title: 'Prueba de avisos · The River Guide', body: 'Si ves esto, los avisos de rutas nuevas funcionan. ¡Nos vemos en el río!', url: '/' } };
  } else {
    const f = process.env.ANNOUNCE_FILE;
    if (!f || !existsSync(f)) { console.log('Sin avisos pendientes.'); return; }
    announce = JSON.parse(await readFile(f, 'utf8'));
    if (announce.updates?.length) await sendUpdates(announce.updates);
    if (!announce.message) { console.log('Sin avisos de tramos nuevos.'); return; }
  }
  const token = await oidcToken();
  let body = { message: announce.message, history: !test && !sampleId };
  let totals = { sent: 0, gone: 0, failed: 0 };
  for (let i = 0; i < 1000; i++) {
    const r = await fetch(`${BASE}/api/push/notify`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`notify ${r.status}: ${j.error || ''}`);
    totals = { sent: totals.sent + j.sent, gone: totals.gone + j.gone, failed: totals.failed + j.failed, total: j.total };
    if (!j.next) break;
    body = { messageId: j.messageId, cursor: j.next };
  }
  console.log(`Aviso «${announce.message.title}»: enviados ${totals.sent}, suscripciones caducadas ${totals.gone}, fallos ${totals.failed} (suscriptores: ${totals.total}).`);
  if (!test && !sampleId && announce.ids.length) {
    const file = path.join(ROOT, 'data-cache', 'notified.json');
    const done = new Set(existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : []);
    announce.ids.forEach((id) => done.add(id));
    await writeFile(file, JSON.stringify([...done].sort(), null, 1) + '\n');
  }
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
