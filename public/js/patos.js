// Salidas acompañadas en /mi/: quien acompañó apunta la salida y pasa el enlace; cada persona confirma la suya.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const show = (d) => d.split('-').reverse().join('/');
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plain = (v) => String(v || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const ST = { open: ['Por revisar', 'pend'], ok: ['Aprobada', 'ok'], rejected: ['Descartada', 'rej'] };

/** Enlace del grupo: /mi/#pato=código. Se guarda en la pestaña por si antes hay que crear la cuenta. */
const KEY = 'rg-pato';
const found = (location.hash.match(/^#pato=([\w-]{16})$/) || [])[1];
if (found) { history.replaceState(null, '', location.pathname); try { sessionStorage.setItem(KEY, found); } catch { /* nada */ } }
let code = found || (() => { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } })();
const forget = () => { code = ''; try { sessionStorage.removeItem(KEY); } catch { /* nada */ } };
export const pendingOuting = () => !!code;

async function call(path = '', method = 'GET', body) {
  const r = await fetch(`/api/patos${path}`, { method, cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : {}, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
  const j = await r?.json().catch(() => ({})) || {};
  if (!r?.ok) throw Object.assign(new Error(j.error || 'No se ha podido completar. Inténtalo más tarde.'), { status: r?.status });
  return j;
}

/** index: Map de tramos. account: si ha entrado. */
export async function mountDucks(el, { index, account, reload, note = '' }) {
  const name = (id) => { const s = index.get(id); return s ? `${s.r} · ${s.s}` : id; };
  let ask = '';
  if (code) {
    try {
      const o = await call(`/ver/${code}`);
      ask = `<div class="ac-link" data-ask><p><b>${esc(o.leader)}</b> <span>dice que te acompañó en esta salida:</span></p><p><b>${esc(name(o.sid))}</b> · ${show(o.day)}</p>
        ${account ? '<p><button type="button" class="btn primary" data-yes>Sí, me acompañó</button> <button type="button" class="btn" data-no>No</button></p><p class="muted">Esa persona verá tu nombre o alias.</p>' : '<p>Para confirmarlo, crea tu cuenta o entra en ella aquí arriba.</p>'}</div>`;
    } catch (e) { if (e.status === 410) { note ||= e.message; forget(); } }
  }
  const d = account ? await call().catch(() => null) : null;
  if (!ask && !d && !note) { el.remove(); return; }
  const now = new Date(), min = new Date(now - 60 * 864e5);
  el.innerHTML = `<h2>🦆 Salidas acompañadas (mamá Pato)</h2>${ask}<p class="ac-msg" role="status" data-dmsg>${esc(note)}</p>
    ${d ? `<p>¿Has llevado al río a gente con menos experiencia? Apunta la salida y pásales el enlace para que lo confirmen.</p>
    <p class="muted">Es un reconocimiento entre compañeros. No es un título, ni un servicio de guía, ni garantiza la seguridad de nadie.</p>
    ${d.led.length ? `<h3>He acompañado</h3><ul class="gt-list">${d.led.map((o) => `<li><span><b>${esc(name(o.sid))}</b> <span class="mi-tag ${ST[o.status][1]}">${ST[o.status][0]}</span><br><small>${show(o.day)}</small>${o.people.length ? `<br><small><span>Han confirmado:</span> ${esc(o.people.join(', '))}</small>` : '<br><small>Nadie lo ha confirmado todavía.</small>'}${o.note ? `<br><small><b>Motivo:</b> <span>${esc(o.note)}</span></small>` : ''}${o.status === 'open' ? `<br><button type="button" class="btn-link" data-share="${esc(o.code)}">Compartir el enlace</button> · <button type="button" class="btn-link" data-del="${o.id}">Borrar</button>` : ''}</span></li>`).join('')}</ul>` : ''}
    ${d.joined.length ? `<h3>Me han acompañado</h3><ul class="gt-list">${d.joined.map((o) => `<li><span><b>${esc(name(o.sid))}</b> <span class="mi-tag ${ST[o.status][1]}">${ST[o.status][0]}</span><br><small>${show(o.day)}${o.leader ? ` · ${esc(o.leader)}` : ''}</small></span></li>`).join('')}</ul>` : ''}
    <details><summary>Apuntar una salida</summary><form class="ac-new" novalidate>
      <label>Río o tramo<input name="q" type="search" autocomplete="off" spellcheck="false" placeholder="Por ejemplo: Ésera, Sort, Noguera…"></label>
      <div data-res class="dk-res"></div>
      <label>Día<input name="day" type="date" min="${ymd(min)}" max="${ymd(now)}" value="${ymd(now)}"></label>
      <button class="btn primary">Crear el enlace</button></form></details>` : ''}`;
  const say = (t) => { el.querySelector('[data-dmsg]').textContent = t; };
  const on = (s, fn) => el.querySelectorAll(s).forEach((b) => { b.onclick = async () => { b.disabled = true; try { await fn(b); } catch (e) { say(e.message); } if (b.isConnected) b.disabled = false; }; });
  const share = async (c) => {
    const url = `${location.origin}/mi/#pato=${c}`;
    if (navigator.share) { try { await navigator.share({ title: 'The River Guide', url }); return ''; } catch (e) { if (e.name === 'AbortError') return ''; } }
    try { await navigator.clipboard.writeText(url); return 'Enlace copiado: pásalo al grupo.'; } catch { return url; }
  };
  on('[data-yes]', async () => { await call('/confirmar', 'POST', { code }); forget(); await reload('¡Gracias! La insignia llegará cuando revisemos la salida.'); });
  on('[data-no]', async () => { forget(); el.querySelector('[data-ask]').remove(); });
  on('[data-share]', async (b) => say(await share(b.dataset.share)));
  on('[data-del]', async (b) => { if (confirm('¿Borrar esta salida?')) { await call(`/${b.dataset.del}`, 'DELETE'); await reload('Salida borrada.'); } });
  const f = el.querySelector('form');
  if (!f) return;
  let sid = '';
  const res = f.querySelector('[data-res]');
  f.elements.q.oninput = () => {
    sid = '';
    const words = plain(f.elements.q.value).split(/\s+/).filter(Boolean);
    const list = words.join('').length < 2 ? [] : [...index.values()].filter((s) => { const t = plain(`${s.r} ${s.s}`); return words.every((w) => t.includes(w)); }).slice(0, 6);
    res.innerHTML = list.map((s) => `<button type="button" data-sid="${esc(s.id)}">${esc(s.r)} · ${esc(s.s)}</button>`).join('');
  };
  res.onclick = (e) => { const b = e.target.closest('[data-sid]'); if (b) { sid = b.dataset.sid; f.elements.q.value = b.textContent; res.innerHTML = ''; } };
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (!sid) { say('Elige un tramo de la lista.'); f.elements.q.focus(); return; }
    const b = f.querySelector('.primary'); b.disabled = true;
    try { await call('', 'POST', { sid, day: f.elements.day.value }); await reload('Salida apuntada. Pulsa «Compartir el enlace» y pásalo al grupo.'); } catch (x) { say(x.message); b.disabled = false; }
  };
}
