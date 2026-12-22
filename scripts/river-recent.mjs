// Primera aparición conocida de cada río del índice público. Conserva la misma
// normalización que el índice A–Z y no trata un nuevo tramo de un río existente como un alta.
export function riverAddedDates(sections, seen, baseline) {
  const dates = new Map();
  for (const s of sections) {
    if (!s.verified || !s.river) continue;
    const key = s.river.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const date = seen[s.id];
    // Si falta alguna fecha, no podemos asegurar cuándo se incorporó el río.
    const value = Number.isFinite(Date.parse(date)) ? date : '';
    if (!dates.has(key) || value < dates.get(key)) dates.set(key, value);
  }
  return Object.fromEntries([...dates].filter(([, date]) => date && date > baseline).sort(([a], [b]) => a.localeCompare(b)));
}
