// Compartir la ficha de un compañero: hoja con vista previa, redes, copiar enlace, QR y una tarjeta en imagen
// (1080×1350, formato publicación/historia de Instagram) generada en el navegador con canvas.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]);
const fmt = (n) => Math.round(n).toLocaleString('es-ES');

/** s: { name, url, avatar, eyebrow, stats:[[label,value]], rivers:[], since } */
export function shareProfile(s) {
  const text = `${s.name} en The River Guide by Packrafting.cat: ${s.stats.slice(0, 2).map(([l, v]) => `${v} ${l.toLowerCase()}`).join(' y ')} de río 🛶`;
  const u = encodeURIComponent(s.url), tt = encodeURIComponent(text);
  const nets = [
    ['WhatsApp', `https://wa.me/?text=${encodeURIComponent(`${text} ${s.url}`)}`, 'wa'],
    ['Telegram', `https://t.me/share/url?url=${u}&text=${tt}`, 'tg'],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`, 'fb'],
    ['X', `https://x.com/intent/post?url=${u}&text=${tt}`, 'x'],
    ['LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${u}`, 'li'],
    ['Email', `mailto:?subject=${encodeURIComponent(`${s.name} · The River Guide`)}&body=${encodeURIComponent(`${text}\n${s.url}`)}`, 'mail'],
  ];
  const d = document.createElement('dialog');
  d.className = 'cp-proposal cp-share-sheet';
  d.innerHTML = `<div class="cp-proposal-header"><h2>Compartir ficha</h2><form method="dialog"><button aria-label="Cerrar">×</button></form></div>
    <div class="cps-card"><canvas width="1080" height="1350" aria-label="Tarjeta para compartir"></canvas></div>
    <div class="cps-actions">
      <button type="button" class="btn cp-proposal-submit" data-img>⬇ Descargar tarjeta</button>
      ${navigator.canShare ? '<button type="button" class="btn" data-img-share hidden>📲 Compartir imagen (Instagram…)</button>' : ''}
    </div>
    <div class="share-row cps-nets">${nets.map(([n, h, c]) => `<a class="sh sh-${c}" href="${esc(h)}" target="_blank" rel="noopener">${n}</a>`).join('')}${navigator.share ? '<button class="sh sh-native" type="button" data-native>Más…</button>' : ''}</div>
    <label class="cps-link"><span>Enlace</span><span class="cps-copy"><input readonly value="${esc(s.url)}"><button type="button" class="btn" data-copy>Copiar</button></span></label>
    <p class="muted cps-hint">La tarjeta es ideal para una publicación o historia de Instagram: súbela y pon el enlace en la historia o en tu biografía.</p>`;
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
  const canvas = d.querySelector('canvas');
  let blob = null;
  drawCard(canvas, s).then(async () => {
    blob = await new Promise((ok) => { try { canvas.toBlob(ok, 'image/png'); } catch { ok(null); } });
    const file = blob && new File([blob], `${slug(s.name)}-river-guide.png`, { type: 'image/png' });
    const b = d.querySelector('[data-img-share]');
    if (b && file && navigator.canShare({ files: [file] })) { b.hidden = false; b.onclick = () => navigator.share({ files: [file], title: s.name, text: `${text} ${s.url}` }).catch(() => {}); }
  });
  d.querySelector('[data-img]').onclick = () => {
    if (!blob) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${slug(s.name)}-river-guide.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  d.querySelector('[data-native]')?.addEventListener('click', () => navigator.share({ title: `${s.name} · The River Guide`, text, url: s.url }).catch(() => {}));
  d.querySelector('[data-copy]').onclick = async (e) => {
    const inp = d.querySelector('.cps-copy input');
    try { await navigator.clipboard.writeText(s.url); e.target.textContent = '¡Copiado!'; } catch { inp.select(); document.execCommand?.('copy'); e.target.textContent = 'Seleccionado'; }
    setTimeout(() => { e.target.textContent = 'Copiar'; }, 2000);
  };
}

const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const loadImg = (src) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.referrerPolicy = 'no-referrer'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

async function drawCard(cv, s) {
  const x = cv.getContext('2d'), W = cv.width, H = cv.height;
  const font = (w, px) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const paint = (avatar) => {
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#0b2230'); g.addColorStop(.6, '#0d4f6c'); g.addColorStop(1, '#19a7a0');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // ondas
    x.strokeStyle = 'rgba(255,255,255,.07)'; x.lineWidth = 3;
    for (let k = 0; k < 9; k++) { x.beginPath(); for (let i = 0; i <= W; i += 20) { const y = 980 + k * 42 + Math.sin(i / 90 + k) * 16; i ? x.lineTo(i, y) : x.moveTo(i, y); } x.stroke(); }
    x.fillStyle = '#9fd8e3'; x.font = font(700, 30); x.fillText('THE RIVER GUIDE · PACKRAFTING.CAT', 80, 110);
    // avatar
    const cx = 210, cy = 300, r = 130;
    x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.closePath(); x.fillStyle = '#d9ecf4'; x.fill(); x.clip();
    if (avatar) { const sc = Math.max(2 * r / avatar.width, 2 * r / avatar.height); x.drawImage(avatar, cx - avatar.width * sc / 2, cy - avatar.height * sc / 2, avatar.width * sc, avatar.height * sc); }
    else { x.fillStyle = '#0d4f6c'; x.font = font(800, 130); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s.name.charAt(0), cx, cy + 6); x.textAlign = 'left'; x.textBaseline = 'alphabetic'; }
    x.restore(); x.lineWidth = 8; x.strokeStyle = '#f2a900'; x.beginPath(); x.arc(cx, cy, r + 4, 0, Math.PI * 2); x.stroke();
    // nombre y antetítulo
    x.fillStyle = '#fff'; let size = 76; x.font = font(800, size);
    while (x.measureText(s.name).width > W - 160 && size > 44) { size -= 4; x.font = font(800, size); }
    x.fillText(s.name, 80, 530);
    x.fillStyle = '#bfe3ea'; x.font = font(600, 34); x.fillText(s.eyebrow, 80, 585);
    // cifras
    const st = s.stats.slice(0, 4), cw = (W - 160 - 30) / 2;
    st.forEach(([l, v], i) => {
      const bx = 80 + (i % 2) * (cw + 30), by = 640 + Math.floor(i / 2) * 175;
      x.fillStyle = 'rgba(255,255,255,.1)'; roundRect(x, bx, by, cw, 150, 22); x.fill();
      x.fillStyle = '#fff'; x.font = font(800, 72); x.fillText(String(v), bx + 32, by + 88);
      x.fillStyle = '#bfe3ea'; x.font = font(700, 26); x.fillText(l.toUpperCase(), bx + 32, by + 127);
    });
    // ríos
    if (s.rivers?.length) {
      x.fillStyle = '#fff'; x.font = font(700, 30); x.fillText('Ríos favoritos', 80, 1045);
      let rx = 80, ry = 1080; x.font = font(600, 28);
      for (const r of s.rivers.slice(0, 6)) { const w = x.measureText(r).width + 40; if (rx + w > W - 80) { rx = 80; ry += 58; if (ry > 1150) break; } x.fillStyle = 'rgba(255,255,255,.16)'; roundRect(x, rx, ry, w, 46, 23); x.fill(); x.fillStyle = '#fff'; x.fillText(r, rx + 20, ry + 32); rx += w + 12; }
    }
    const shown = s.url.replace(/^https:\/\//, '').replace(/\/$/, ''); let us = 30; x.font = font(700, us); while (x.measureText(shown).width > W - 160 && us > 16) { us -= 2; x.font = font(700, us); } x.fillStyle = '#f2a900'; x.fillText(shown, 80, H - 70);
  };
  const img = await loadImg(s.avatar);
  paint(img);
  try { x.getImageData(0, 0, 1, 1); } catch { paint(null); } // la foto no permite CORS: tarjeta con inicial
}
function roundRect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
export { fmt };
