// Compartir una quedada: historia de Instagram (imagen de 1080 × 1920), grupo de WhatsApp, otro chat, Facebook y enlace.
// La imagen y los textos llevan solo lo que se ve sin cuenta: río, tramo, día y nivel. Ni punto de encuentro ni nombres.
import { GRADES, longDay, shareText, whatsappUrl, whenOf } from './quedadas-modelo.js?v=3';
import { isTeam } from './equipo.js?v=1';
import { toNets } from './a-redes.js?v=1';

/** Una web no puede pasarle la imagen a Instagram: en el móvil se abre la cámara de historias, con la imagen ya en la galería. */
const MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const INSTAGRAM = MOBILE ? 'instagram://story-camera' : 'https://www.instagram.com/';
const W = 1080, H = 1920, L = 84;
const BLACK = '850 100px "RG Archivo"', TEXT = '600 100px "RG Archivo Text"';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const image = (src) => new Promise((ok) => {
  if (!src) { ok(null); return; }
  const i = new Image(), late = setTimeout(() => ok(null), 9000);
  i.onload = () => { clearTimeout(late); ok(i); }; i.onerror = () => { clearTimeout(late); ok(null); };
  i.src = src;
});
/** Las fotos de Google llegan por /api/resumen/foto: el navegador no puede leerlas de allí. Otra foto no se puede dibujar. */
async function photoOf(sid) {
  const d = await fetch(`/data/${/^rm-\d+$/.test(sid) ? 'rivermap' : 'sections'}/${sid}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return /^https:\/\/lh3\.googleusercontent\.com\//.test(d?.image || '') ? image(`/api/resumen/foto?${new URLSearchParams({ u: d.image })}`) : null;
}
function setFont(x, font, px) { x.font = `${font.replace('100px', `${px}px`)}, system-ui, sans-serif`; }
/** Texto en una o más líneas, cada vez más pequeño hasta que cabe. y: base de la última línea. Devuelve dónde acaba por arriba. */
function up(x, s, y, { font, px, color, lines = 1, lead = 1.02, min = 34 }) {
  let list;
  for (; ; px -= 4) {
    setFont(x, font, px); list = [];
    for (const w of s.split(/\s+/)) { const next = list.length ? `${list.at(-1)} ${w}` : w; if (list.length && x.measureText(next).width <= W - 2 * L) list[list.length - 1] = next; else list.push(w); }
    if ((list.length <= lines && list.every((l) => x.measureText(l).width <= W - 2 * L)) || px <= min) break;
  }
  x.fillStyle = color;
  list.forEach((l, i) => x.fillText(l, L, y - (list.length - 1 - i) * px * lead, W - 2 * L));
  return y - (list.length - 1) * px * lead - px * 0.8;
}
export async function drawStory(cv, m, today) {
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const [photo, logo] = await Promise.all([photoOf(m.sid), image('/img/icon-192.png'), document.fonts.load(BLACK, 'Ésera').catch(() => 0), document.fonts.load(TEXT, 'Ésera').catch(() => 0)]);
  const g = x.createLinearGradient(0, 0, W * 0.5, H);
  g.addColorStop(0, '#19a7a0'); g.addColorStop(0.5, '#0d5a6c'); g.addColorStop(1, '#0b2230');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  if (photo) {
    const k = Math.max(W / photo.naturalWidth, H / photo.naturalHeight), w = photo.naturalWidth * k, h = photo.naturalHeight * k;
    x.drawImage(photo, (W - w) / 2, (H - h) / 2, w, h);
    const dark = x.createLinearGradient(0, 0, 0, H);
    [[0, .5], [.2, .12], [.42, .2], [.68, .84], [1, .95]].forEach(([at, a]) => dark.addColorStop(at, `rgba(6, 24, 35, ${a})`));
    x.fillStyle = dark; x.fillRect(0, 0, W, H);
  } else { // ondas de río
    x.lineWidth = 5;
    for (let k = 0; k < 13; k++) { x.strokeStyle = `rgba(255, 255, 255, ${0.05 + k * 0.008})`; x.beginPath(); for (let i = -20; i <= W + 20; i += 20) x.lineTo(i, 360 + k * 46 + Math.sin(i / 150 + k * 0.6) * 34); x.stroke(); }
  }
  // Instagram tapa unos 250 px por arriba y 340 por abajo: el texto queda en medio.
  if (logo) x.drawImage(logo, L, 262, 84, 84);
  x.fillStyle = '#fff'; setFont(x, TEXT, 38); x.fillText('The River Guide', L + 106, 300); setFont(x, TEXT, 30); x.fillStyle = '#c3f0ec'; x.fillText('Packrafting.cat', L + 106, 340);
  // De abajo arriba: qué hacer, cuándo, tramo, río y título.
  const cancelled = m.status === 'cancelled', call = cancelled ? 'Quedada cancelada' : '¿Te apuntas?';
  setFont(x, BLACK, 54); const bw = x.measureText(call).width + 88;
  x.fillStyle = cancelled ? '#e5a69e' : '#ffd84d'; x.beginPath(); x.roundRect(L, 1430, bw, 112, 56); x.fill();
  x.fillStyle = '#0b2230'; x.fillText(call, L + 44, 1505);
  let y = up(x, [longDay(m.day), m.time, m.level ? `nivel mínimo ${GRADES[m.level]}` : ''].filter(Boolean).join(' · '), 1366, { font: TEXT, px: 46, color: '#fff', lines: 2, lead: 1.25 });
  y = up(x, m.section, y - 24, { font: TEXT, px: 46, color: '#c3f0ec', lines: 2, lead: 1.25 });
  y = up(x, m.river, y - 44, { font: BLACK, px: 190, color: '#fff', lines: 2, min: 70 });
  up(x, `${whenOf(m.day, today)} vamos a remar`, y - 40, { font: BLACK, px: 78, color: '#ffd84d' });
}

const canShare = (file) => { try { return !!navigator.canShare?.({ files: [file] }); } catch { return false; } };
/**
 * Ventana para compartir. fresh: recién convocada.
 * group: invitación al grupo, que el servidor solo da a quien ha entrado; sin ella no sale el botón. A quien ya está dentro, se lo abre.
 * El enlace de un grupo no puede llevar ni mensaje ni imagen: el mensaje va copiado. Con imagen y texto a la vez solo se puede desde
 * el menú de compartir del móvil («WhatsApp con la imagen»), donde se elige WhatsApp y después el grupo o el chat.
 */
export function openShare(m, { today, url, section = '', group = '', fresh = false }) {
  const d = document.createElement('dialog'), text = shareText(m, today, url, section);
  d.className = 'qd-share';
  d.innerHTML = `<form method="dialog"><button class="qd-x" aria-label="Cerrar">×</button></form>
    <h2>${fresh ? '¡Convocada! Ahora, compártela' : 'Compartir la quedada'}</h2>
    <div class="qd-share-in"><canvas role="img" aria-label="Imagen para la historia" width="${W}" height="${H}"></canvas>
      <div class="qd-share-go">
        ${MOBILE ? '<button type="button" class="btn wa-btn" data-wa disabled>🖼️ <span>WhatsApp con la imagen</span></button>' : ''}
        <button type="button" class="btn qd-ig" data-ig disabled>📸 <span>Historia de Instagram</span></button>
        <a class="btn qd-open" data-open href="${INSTAGRAM}"${INSTAGRAM.startsWith('https') ? ' target="_blank" rel="noopener"' : ''} hidden>↗ <span>Abrir Instagram</span></a>
        ${group ? `<a class="btn${MOBILE ? '' : ' wa-btn'}" data-group href="${esc(group)}" target="_blank" rel="noopener">👥 <span>Grupo de WhatsApp</span></a>` : ''}
        <a class="btn${group || MOBILE ? '' : ' wa-btn'}" data-chat href="${esc(whatsappUrl(text))}" target="_blank" rel="noopener">💬 <span>Otro chat de WhatsApp</span></a>
        <a class="btn qd-fb" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}" target="_blank" rel="noopener">👍 <span>Facebook</span></a>
        <button type="button" class="btn" data-copy>🔗 <span>Copiar enlace</span></button>
        ${isTeam() ? '<button type="button" class="btn" data-nets disabled>🗓️ <span>Programar en redes</span></button>' : ''}
        <button type="button" class="btn-link" data-down hidden>Descargar la imagen</button>
      </div></div>
    <p class="qd-small" role="status">El enlace no enseña el punto de encuentro ni quién va a quien no tiene cuenta.</p>`;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.showModal();
  const ig = d.querySelector('[data-ig]'), down = d.querySelector('[data-down]'), note = d.querySelector('[role=status]'), say = (t) => { note.textContent = t; note.classList.add('is-on'); };
  const copy = async (t = url) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };
  d.querySelector('[data-copy]').onclick = async () => say(await copy() ? 'Enlace copiado.' : 'No se ha podido copiar.');
  // Se copia al pulsar, antes de que la pestaña del grupo se ponga delante.
  const toGroup = d.querySelector('[data-group]');
  if (toGroup) toGroup.onclick = async () => say(await copy(text) ? 'Mensaje copiado: pégalo en el grupo.' : 'No se ha podido copiar.');
  const cv = d.querySelector('canvas');
  drawStory(cv, m, today).then(() => new Promise((ok) => { cv.toBlob(ok, 'image/jpeg', 0.92); })).then((blob) => {
    if (!blob) throw new Error('sin imagen');
    const file = new File([blob], `quedada-${slug(m.river)}-${m.day}.jpg`, { type: 'image/jpeg' });
    const save = () => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); d.querySelector('[data-open]').hidden = false; };
    const nets = d.querySelector('[data-nets]'); // el equipo: a /admin/redes/, como borrador
    if (nets) { nets.disabled = false; nets.onclick = async () => { nets.disabled = true; say('Preparando el borrador…'); try { await toNets({ kind: 'story', files: [file] }); } catch (e) { say(e.message); nets.disabled = false; } }; }
    ig.disabled = false; down.hidden = false;
    const wa = d.querySelector('[data-wa]');
    if (wa && !canShare(file)) { wa.remove(); (toGroup || d.querySelector('[data-chat]')).classList.add('wa-btn'); } else if (wa) {
      d.querySelector('[data-chat]').hidden = true; // ya se elige el chat en el menú
      wa.disabled = false;
      wa.onclick = async () => {
        const copied = copy(text); // por si WhatsApp recibe la imagen sin el texto
        try { await navigator.share({ files: [file], text }); } catch (e) { if (e.name !== 'AbortError') { save(); await copied; say('No se ha podido abrir el menú de compartir, así que se ha descargado la imagen.'); } return; }
        if (await copied) say('Mensaje copiado: si no sale con la imagen, pégalo.');
      };
    }
    down.onclick = () => { save(); say('Imagen descargada.'); };
    ig.onclick = async () => {
      const copied = copy(); // sin esperar: el menú de compartir solo se abre justo al pulsar
      if (!canShare(file)) { save(); await copied; say('Imagen descargada y enlace copiado. Súbela a tu historia y pega el enlace con el adhesivo «Enlace».'); return; }
      try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') { save(); say('No se ha podido abrir el menú de compartir, así que se ha descargado la imagen.'); } return; }
      if (await copied) say('Enlace copiado: pégalo en la historia con el adhesivo «Enlace».');
    };
  }).catch(() => { d.querySelector('[data-wa]')?.remove(); ig.hidden = true; cv.hidden = true; say('No se ha podido preparar la imagen. Puedes compartir el enlace.'); });
}
