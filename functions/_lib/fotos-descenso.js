/**
 * Fotos de un descenso (ctx «descenso:<fecha>-<río>», idDescenso en public/js/fotos-modelo.js), desde la ficha de un tramo o el Remanso (Sergi, 1/1/2027).
 * Puede subirlas cualquiera y las revisa el equipo. Quien iba, con su cuenta enlazada a su ficha de compañero (_lib/links.js), las publica al
 * momento, como un socio o alguien de confianza; de esas, el equipo recibe un aviso por si hay que retirar alguna.
 */
import { ensureLinks, fichaOf } from './links.js';
import { notifyAdmins, schema } from './push.js';
import { nOf } from '../../public/js/cifras.js';
import { idDescenso } from '../../public/js/fotos-modelo.js';

const esDescenso = (ctx) => String(ctx || '').startsWith('descenso:');
const datos = (env, f) => env.ASSETS.fetch(new URL(`https://assets.local/data/${f}.json`)).then((r) => r.json());

/** ¿Consta esta cuenta en ese descenso? El nombre que alguien escribe no vale: solo la ficha enlazada. */
export async function iba(db, env, uid, ctx) {
  if (!uid || !esDescenso(ctx)) return false;
  try {
    await ensureLinks(db);
    const ficha = await fichaOf(db, uid);
    if (!ficha) return false;
    const [cal, people] = await Promise.all([datos(env, 'calendar'), datos(env, 'companeros')]), id = ctx.slice(9), owner = people.find((p) => p.owner)?.id;
    return cal.some((e) => !e.v && idDescenso(e.d, e.r) === id && (e.p?.includes(ficha) || (ficha === owner && !e.cm && nOf(e) > 0)));
  } catch (e) { console.error('fotos, quién iba:', e?.message); return false; } // sin datos, a revisión
}

const PAUSA = 6 * 3600;
/** Aviso al equipo de las que han salido sin revisar: uno por persona y descenso cada seis horas, no uno por foto. */
export async function avisar(db, { ctx, quien, autor }, now = Math.floor(Date.now() / 1000)) {
  if (!esDescenso(ctx)) return false;
  await schema(db);
  await db.prepare("DELETE FROM config WHERE k LIKE 'foto-aviso:%' AND CAST(v AS INTEGER) <= ?").bind(now - PAUSA).run();
  if (!(await db.prepare('INSERT OR IGNORE INTO config (k, v) VALUES (?, ?)').bind(`foto-aviso:${ctx}|${quien}`, String(now)).run()).meta.changes) return false;
  const [, y, m, d, rio] = /^descenso:(\d{4})-(\d\d)-(\d\d)-(.*)$/.exec(ctx) || [];
  await notifyAdmins(db, { title: '📷 Fotos nuevas en un descenso', body: `${autor || 'Sin nombre'}: ${y ? `${rio.replaceAll('-', ' ')}, ${d}/${m}/${y}` : ctx.slice(9)}. Ya se ven en la guía; si alguna no toca, retírala.`, url: '/admin/galeria/' });
  return true;
}

/** Cuántas hay ya a la vista de los descensos de un río → { '2026-12-13': 4 } */
export async function cuantas(db, rio) {
  if (!/^[a-z0-9-]{1,100}$/.test(rio || '')) return {};
  const { results } = await db.prepare("SELECT ctx, COUNT(*) AS n FROM fotos WHERE ctx > 'descenso:' AND ctx < 'descenso;' AND estado = 'ok' AND vis = 'si' GROUP BY ctx").all().catch(() => ({ results: [] })); // sin tabla, no hay fotos
  return Object.fromEntries(results.filter((x) => x.ctx.slice(20) === rio).map((x) => [x.ctx.slice(9, 19), x.n]));
}
