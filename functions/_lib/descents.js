// Descensos aportados desde la ficha de un tramo: validación de lo que llega del formulario.
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const nameKey = (s) => clean(s, 200).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Solo la fecha es obligatoria. Compañeros: separados por comas o líneas. Álbumes: un enlace por línea. */
export function normalizeDescent(b, today = Date.now()) {
  const date = String(b.date || '').trim();
  const t = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== date || date < '1950-01-01') return { error: 'Indica la fecha del descenso.' };
  // Margen de 14 h: en otros husos horarios ya puede ser mañana.
  if (t > today + 14 * 3600e3) return { error: 'La fecha no puede ser futura.' };
  const seen = new Set();
  const companions = String(b.companions || '').slice(0, 2000).split(/[,;\n]/).map((x) => clean(x, 60)).filter((x) => x && !seen.has(nameKey(x)) && seen.add(nameKey(x))).slice(0, 30);
  const albums = [];
  for (const raw of String(b.albums || '').slice(0, 5000).split(/[\s,]+/).filter(Boolean)) {
    let u;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`); } catch { u = null; }
    if (!u || u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.') || u.href.length > 600) return { error: 'Algún enlace de los álbumes no es válido: tiene que empezar por https://' };
    if (!albums.includes(u.href)) albums.push(u.href);
  }
  if (albums.length > 5) return { error: 'Como mucho 5 álbumes por descenso.' };
  return { date, companions, albums };
}
