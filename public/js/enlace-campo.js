// Campo de enlace con un «Abrir ↗» al lado, que aparece en cuanto lo escrito es una dirección web.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** Dirección completa (sin https:// también vale) o ''. Mismo criterio que el servidor. */
export function address(v) {
  const s = String(v ?? '').trim();
  try { const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) ? s : `https://${s}`); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !u.username ? u.href : ''; } catch { return ''; }
}
export function linkField(name, value) {
  const u = address(value);
  return `<span class="link-field"><input name="${name}" inputmode="url" maxlength="500" value="${esc(value)}" data-link><a href="${esc(u || '#')}" target="_blank" rel="noopener"${u ? '' : ' hidden'}>Abrir ↗</a></span>`;
}
document.addEventListener('input', (e) => {
  if (!e.target.matches?.('[data-link]')) return;
  const a = e.target.nextElementSibling, u = address(e.target.value);
  a.hidden = !u; a.href = u || '#';
});
