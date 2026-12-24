import { awardsOf, badgesOf } from './awards.js';
import { badgeExtras } from './references.js';

/**
 * Agradecimientos en la ficha: el nombre o alias con el que quiere salir quien aporta algo. Es opcional; vacío = anónimo.
 * Se guarda con la aportación (columna «credit») y solo se publica mientras esté aprobada: si se retira, deja de salir.
 */
const TABLES = {
  correction: { table: 'corrections', ok: 'done', at: 'created' },
  descent: { table: 'descents', ok: 'ok', at: 'created' },
  proposal: { table: 'proposals', ok: 'imported', at: 'created' },
  hazard: { table: 'hazards', ok: ['ok', 'gone'], at: 'created' },
};
export const creditKinds = Object.keys(TABLES);

/** Nombre en una sola línea, sin enlaces, correos ni teléfonos (no es sitio para publicarlos). */
export function cleanCredit(v) {
  const s = String(v ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!/\p{L}/u.test(s) || /[<>@]|:\/\/|www\.|\.(com|cat|es|org|net|info)\b/i.test(s) || /(\d[\s.-]?){7}/.test(s)) return '';
  return [...s].slice(0, 40).join('').trim();
}

/** Añade la columna a una tabla que ya existe. */
export async function creditColumn(db, table) {
  try { await db.prepare(`ALTER TABLE ${table} ADD COLUMN credit TEXT`).run(); } catch { /* ya existe */ }
}

export async function setCredit(db, kind, id, credit) {
  const t = TABLES[kind];
  const r = await db.prepare(`UPDATE ${t.table} SET credit = ? WHERE id = ?`).bind(cleanCredit(credit), id).run();
  return !!r.meta.changes;
}

/**
 * → [{ name, kinds: ['correction', 'descent', 'proposal' (mejora), 'route' (aportó la ruta)], badges?: [{ id, level }] }], por orden de la primera aportación.
 * showBadges: las insignias de quien aportó con su cuenta. Nunca el saldo.
 */
export async function tramoCredits(db, sid, showBadges = false) {
  const rows = [];
  for (const [kind, t] of Object.entries(TABLES)) {
    const ok = [t.ok].flat();
    try {
      const { results } = await db.prepare(`SELECT credit, cid, ${t.at} AS at${kind === 'proposal' ? ', kind AS what' : ''} FROM ${t.table} WHERE sid = ? AND status IN (${ok.map(() => '?')}) AND credit <> '' ORDER BY id LIMIT 200`).bind(sid, ...ok).all();
      rows.push(...results.map((x) => ({ ...x, kind: x.what && x.what !== 'edit' ? 'route' : kind })));
    } catch { /* la tabla de propuestas se crea con la primera */ }
  }
  const out = new Map();
  for (const x of rows.sort((a, b) => a.at.localeCompare(b.at))) {
    const k = x.credit.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    if (!out.has(k)) out.set(k, { name: x.credit, kinds: [], owners: new Set() });
    if (x.cid?.startsWith('u:')) out.get(k).owners.add(x.cid);
    if (!out.get(k).kinds.includes(x.kind)) out.get(k).kinds.push(x.kind);
  }
  const list = [...out.values()].slice(0, 60);
  // Dos cuentas con el mismo nombre: no se sabe de quién son las insignias y no se enseñan.
  const owner = (x) => (x.owners.size === 1 ? [...x.owners][0] : null);
  const ids = showBadges ? list.map(owner).filter(Boolean) : [], won = await awardsOf(db, ids), extras = await badgeExtras(db, ids);
  return list.map((x) => {
    const badges = won[owner(x)] ? badgesOf(won[owner(x)], extras[owner(x)]).filter((b) => b.level).map(({ id, level }) => ({ id, level })) : [];
    return { name: x.name, kinds: x.kinds, ...(badges.length ? { badges } : {}) };
  });
}
