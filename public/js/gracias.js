// «¡Gracias!» animado en /mi/: una vez al aprobar lo que has enviado y otra cuando ya está en la guía. El aviso de la campana (/mi/#gracias) lo repite.
// Lo ya visto se guarda en este navegador (rg-gracias). Sin animación si el sistema pide reducir el movimiento.
const KEY = 'rg-gracias', DAYS = 30;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const mark = (p) => `${p.id}:${p.status}`;
const good = (p) => p.status === 'approved' || p.status === 'imported';

/** Qué celebrar: lo último aprobado que no se ha visto; con again, lo último aunque ya se haya visto. → propuesta o null */
export function pick(props, seen, { again = false, now = Date.now() } = {}) {
  const list = props.filter((p) => good(p) && p.updated).sort((a, b) => b.updated.localeCompare(a.updated));
  return (again ? list[0] : list.find((p) => !seen.includes(mark(p)) && now - Date.parse(p.updated) < DAYS * 864e5)) || null;
}
/** ¿Es el primer tramo de su río? index: Map id → tramo. */
export function firstOfRiver(p, index) {
  if (p.kind === 'edit') return false;
  const s = index.get(p.sid), river = plain(s?.r || p.river);
  return !!river && ![...index.values()].some((x) => x.id !== p.sid && plain(x.r) === river);
}

const WAVE = (y, h) => `M0 ${y} ${Array.from({ length: 8 }, (_, i) => `q25 ${i % 2 ? h : -h} 50 0 t50 0`).join(' ')} V200 H0Z`;
export const SCENE = `<svg class="gx-scene" viewBox="0 0 400 190" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs><linearGradient id="gx-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d4f6c"/><stop offset="1" stop-color="#7fd1c7"/></linearGradient></defs>
  <rect width="400" height="190" fill="url(#gx-sky)"/><circle class="gx-sun" cx="312" cy="62" r="24" fill="#ffd65c"/>
  <path d="M0 122 58 66l34 30 50-58 62 70 44-36 60 50 48-32 44 34v66H0Z" fill="#155e63"/><path d="M0 138l70-34 76 30 80-38 74 36 100-30v90H0Z" fill="#1d7a72"/>
  <path class="gx-w gx-w1" d="${WAVE(134, 9)}" fill="#2aa7b8"/>
  <g class="gx-trip"><g class="gx-bob">
    <path d="M176 92c0-9 7-14 15-14s15 5 15 14l3 34h-36Z" fill="#e2543f"/><path d="M181 90h20v26h-20Z" fill="#f6b93b"/>
    <circle cx="191" cy="68" r="11" fill="#f1c7a3"/><path d="M178 67a13 13 0 0 1 26 0Z" fill="#fff"/><path d="M186 72q5 5 10 0" stroke="#7a4a2b" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <g class="gx-paddle"><path d="M132 104 250 104" stroke="#10222c" stroke-width="4" stroke-linecap="round"/><rect x="112" y="97" width="24" height="14" rx="6" fill="#ffd65c"/><rect x="246" y="97" width="24" height="14" rx="6" fill="#ffd65c"/></g>
    <path d="M118 124c0-9 8-14 18-14h110c12 0 24 4 24 13 0 13-18 22-38 22h-78c-22 0-36-8-36-21Z" fill="#0f7f79"/><path d="M132 121c22-6 98-6 122 0" stroke="#7ff0de" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  </g></g>
  <path class="gx-w gx-w2" d="${WAVE(148, 8)}" fill="#1a8ea3"/><path class="gx-w gx-w3" d="${WAVE(166, 7)}" fill="#0f7189"/>
</svg>`;
export const DROPS = `<div class="gx-drops" aria-hidden="true">${Array.from({ length: 22 }, (_, i) => `<i style="--x:${Math.round(Math.cos((i / 21) * Math.PI) * (90 + (i * 37) % 80))}px;--y:${-70 - (i * 53) % 90}px;--s:${8 + (i * 5) % 9}px;--d:${(i * 41) % 260}ms"></i>`).join('')}</div>`;

/** p: { name, status, kind, sid, gotas }; who: nombre de la cuenta; asks: hay preguntas sin responder. */
export function celebrate(p, { who = '', index, asks = false } = {}) {
  document.querySelector('.gx')?.remove();
  const live = p.status === 'imported', edit = p.kind === 'edit', page = live && index.has(p.sid) ? `/?t=${encodeURIComponent(p.sid)}` : '', first = String(who).trim().split(/\s+/)[0];
  const text = live ? (edit ? 'Tu mejora ya está en la guía.' : 'Tu ruta ya está en la guía.') : (edit ? 'Hemos aprobado tu mejora. Pronto la verás en la guía.' : 'Hemos aprobado tu ruta. Pronto la verás en la guía.');
  const d = document.createElement('dialog');
  d.className = 'gx'; d.setAttribute('aria-labelledby', 'gx-t');
  d.innerHTML = `<div class="gx-top">${SCENE}${DROPS}</div><button type="button" class="gx-x" aria-label="Cerrar" data-x>×</button>
    <div class="gx-body"><h2 id="gx-t">${first ? `¡Gracias, ${esc(first)}!` : '¡Gracias!'}</h2><p class="gx-ref">${esc(p.name)}</p>
      <p><span>${text}</span> <span>Quien baje el río después lo tendrá más fácil gracias a ti.</span></p>
      ${firstOfRiver(p, index) ? '<p class="gx-new">🆕 <span>Es el primer tramo de este río en la guía</span></p>' : ''}
      ${live && p.gotas ? `<p class="gx-gotas">💧 <b aria-hidden="true" data-n="${p.gotas}">+${p.gotas}</b> <span class="sr-only">+${p.gotas}</span><span>gotas</span></p>` : ''}
      <div class="gx-acts">${asks ? '<button type="button" class="btn primary" data-asks>Responder las preguntas</button>' : page ? `<a class="btn primary" href="${page}">Ver la ficha</a>` : '<button type="button" class="btn primary" data-x>¡A remar!</button>'}${asks && page ? `<a class="btn" href="${page}">Ver la ficha</a>` : ''}</div></div>`;
  const close = () => d.close();
  d.querySelectorAll('[data-x]').forEach((b) => { b.onclick = close; });
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  d.addEventListener('close', () => { d.remove(); if (location.hash === '#gracias') history.replaceState(history.state, '', location.pathname + location.search); });
  const q = d.querySelector('[data-asks]'); if (q) q.onclick = () => { close(); document.getElementById('preguntas')?.scrollIntoView({ block: 'start' }); };
  document.body.append(d); d.showModal(); d.querySelector('.gx-acts .btn').focus({ preventScroll: true });
  const n = d.querySelector('[data-n]');
  if (n && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const to = Number(n.dataset.n), t0 = performance.now() + 1300;
    n.textContent = '+0';
    const tick = (t) => { if (!d.isConnected) return; const k = Math.min(1, Math.max(0, (t - t0) / 900)); n.textContent = `+${Math.round(to * (1 - (1 - k) ** 3))}`; if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
}
/** Al pintar /mi/ o al llegar desde el aviso (again). */
export function thank(props, o) {
  const seen = read(), p = pick(props, seen, o);
  if (!p) return;
  try { localStorage.setItem(KEY, JSON.stringify([...new Set([...seen, ...props.filter(good).map(mark)])].slice(-200))); } catch { /* nada */ }
  celebrate(p, o);
}
