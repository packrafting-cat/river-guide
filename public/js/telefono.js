/** '600 11 22 33', '0034 600…', '+33 6…' → '34600112233', como lo pide wa.me. Sin prefijo se entiende que es de España. '' si no se reconoce. */
export function phone(v) {
  const s = String(v ?? '').trim(), d = s.replace(/\D/g, ''), n = s.startsWith('+') ? d : d.startsWith('00') ? d.slice(2) : /^[6-9]\d{8}$/.test(d) ? `34${d}` : /^34[6-9]\d{8}$/.test(d) ? d : '';
  return /^[1-9]\d{7,14}$/.test(n) && !/[a-z]/i.test(s) ? n : '';
}
/** '34600112233' → '+34 600 11 22 33' */
export const showPhone = (n) => (/^34\d{9}$/.test(n) ? `+34 ${n.slice(2, 5)} ${n.slice(5, 7)} ${n.slice(7, 9)} ${n.slice(9)}` : n ? `+${n}` : '');
/** Abre WhatsApp con el mensaje escrito. Sin teléfono, deja elegir el chat. */
export const waLink = (tel, text) => `https://wa.me/${tel || ''}?text=${encodeURIComponent(text)}`;
