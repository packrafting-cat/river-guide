// Lee lo copiado de la hoja de altas de socios. Todo se queda en el navegador: solo se usan nombre, email, teléfono, número y pago.
/** Celdas de un texto separado por tabuladores, con las comillas que ponen las hojas de cálculo. */
export function cells(text) {
  const rows = [[]]; let v = '', q = false;
  const s = String(text ?? '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { v += '"'; i++; } else if (c === '"') q = false; else v += c; } else if (c === '"' && !v) q = true;
    else if (c === '\t' || c === '\n') { rows.at(-1).push(v.trim()); v = ''; if (c === '\n') rows.push([]); } else v += c;
  }
  rows.at(-1).push(v.trim());
  return rows.filter((r) => r.some(Boolean));
}
const yes = (v) => /^(1|s[ií]|x|ok|true|verdadero|pagado)$/i.test(v || '');
/**
 * Filas enteras de la hoja (B nombre, C apellidos, E email, F teléfono, J número de socio, K pagado) o, más corto, «nombre, email, número».
 * → { people: [{ name, email, number, paid, phone }], skipped: [{ name, why }] }
 */
export function readMembers(text) {
  const people = [], skipped = [], seen = new Map();
  for (const r of cells(text)) {
    const full = r.length >= 9, at = full ? 4 : r.findIndex((x) => x.includes('@'));
    if (r.some((x) => /^(correo|e-?mail|nombre)(\s|:|$)/i.test(x))) continue; // cabecera
    const name = (full ? [r[1], r[2]] : r.slice(0, at < 0 ? 1 : at)).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const email = at < 0 ? '' : (r[at] || '').toLowerCase();
    if (!name && !email) continue;
    const num = Number(full ? r[9] : r[at + 1]), why = !name ? 'sin nombre' : !email ? 'sin email' : !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email) ? 'email mal escrito' : seen.has(email) ? `mismo email que ${seen.get(email)}` : '';
    if (why) { skipped.push({ name: name || 'Sin nombre', why }); continue; }
    seen.set(email, name);
    people.push({ name, email, number: Number.isInteger(num) && num > 0 ? num : null, paid: yes(full ? r[10] : r[at + 2]), phone: full ? r[5] || '' : '' });
  }
  return { people, skipped };
}
