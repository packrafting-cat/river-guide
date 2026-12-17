/**
 * Pendientes de referencia: cómo de empinado es un tramo comparado con los demás de la guía y con los
 * de su misma clase. Se calcula en cada sincronización con los perfiles limpios de los GPX (s.profile)
 * y se publica en /data/pendientes.json para la ficha y la auditoría.
 *
 * Clase de comparación: la media de la dificultad (II-III → II, III(4) → III, IV → IV…).
 * Solo cuentan los tramos de río verificados, sin aguas tranquilas, con al menos 1 km de río.
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gradeBucket } from '../public/js/profile-clean.js';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];
const q = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.round(p * (sorted.length - 1)))] : null);
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const summary = (vals) => {
  const a = vals.filter((x) => x != null && Number.isFinite(x)).sort((x, y) => x - y);
  return { n: a.length, p10: r1(q(a, 0.1)), p25: r1(q(a, 0.25)), p50: r1(q(a, 0.5)), p75: r1(q(a, 0.75)), p90: r1(q(a, 0.9)) };
};

export function gradientStats(sections) {
  const rows = sections.filter((s) => s.verified && s.kind === 'river' && !s.flatwater && s.profile?.grad > 0 && s.profile.km >= 1);
  const byClass = {};
  for (const s of rows) {
    const b = gradeBucket(s.gmin, s.gmax);
    if (!b) continue;
    (byClass[b] ||= []).push(s);
  }
  return {
    note: 'Pendientes en m/km del perfil limpio de los GPX (solo la parte de río). p10…p90 = percentiles.',
    all: { grad: summary(rows.map((s) => s.profile.grad)), top: summary(rows.map((s) => s.profile.top)) },
    // Lista ordenada de pendientes medias para calcular el percentil de cualquier tramo.
    sorted: rows.map((s) => s.profile.grad).sort((a, b) => a - b),
    classes: Object.fromEntries(Object.entries(byClass).sort((a, b) => a[0] - b[0]).map(([b, list]) => [b, {
      label: ROMAN[b] || b,
      grad: summary(list.map((s) => s.profile.grad)),
      top: summary(list.map((s) => s.profile.top)),
    }])),
  };
}

/**
 * Tramos cuya pendiente no encaja con su clase (muy por debajo del p10 o por encima del p90 de su clase)
 * o cuyo GPX y RiverApp no coinciden. Para revisar dificultad, trazado o datos.
 */
export function gradientOutliers(sections, stats) {
  const out = [];
  for (const s of sections) {
    const g = s.profile?.grad;
    if (!(g > 0) || !s.verified || s.kind !== 'river' || s.flatwater || s.profile.km < 1) continue;
    const c = stats.classes[gradeBucket(s.gmin, s.gmax)];
    const why = [];
    if (c && c.grad.n >= 8) {
      if (g < c.grad.p10 / 1.5) why.push(`pendiente media ${r1(g)} m/km, muy baja para clase ${c.label} (lo normal en la guía: ${c.grad.p25}–${c.grad.p75})`);
      if (g > c.grad.p90 * 1.5) why.push(`pendiente media ${r1(g)} m/km, muy alta para clase ${c.label} (lo normal en la guía: ${c.grad.p25}–${c.grad.p75})`);
    }
    const ref = s.profileRef?.grad;
    if (ref > 0 && Math.abs(g - ref) > 3 && (g / ref > 1.6 || ref / g > 1.6)) why.push(`el GPX da ${r1(g)} m/km y RiverApp ${ref} m/km`);
    if (why.length) out.push({ id: s.id, r: s.river, s: s.section, grade: s.grade, grad: r1(g), ref: ref ?? null, why });
  }
  return out;
}

export async function writeGradientStats(sections, outDir) {
  const stats = gradientStats(sections);
  await writeFile(path.join(outDir, 'pendientes.json'), JSON.stringify(stats) + '\n');
  return stats;
}
