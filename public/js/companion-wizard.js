import { enviar } from './humano.js?v=1';
import { dataNote } from './aviso-datos.js?v=1';
import { mountCommunityNotices } from './community-notices.js?v=3';
// Asistente «Completa tu ficha»: guía en 4 pasos para que un compañero (o alguien del equipo) proponga
// su presentación y sus redes. Se envía como propuesta «profile» a /api/community/companion-proposal y se
// revisa a mano en /admin/comunidad/ antes de pasar a la hoja (pestaña «Compañeros»). Nunca publica nada solo.
import { cid } from './comunidad.js?v=7';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]);
const igHandle = (v) => String(v || '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
const asUrl = (v) => { const t = String(v || '').trim().replace(/^http:\/\//i, 'https://'); if (!t || /\s/.test(t) || (/^[a-z]+:/i.test(t) && !/^https?:\/\//i.test(t))) return ''; try { const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); return u.protocol === 'https:' && /\.[a-z]{2,}$/i.test(u.hostname) && !u.username ? u.href : ''; } catch { return ''; } };
const firstName = (n) => String(n || '').split(/\s+/)[0];

const NETS = [
  ['instagram', 'Instagram', '@tu_usuario', 'Solo el usuario, con o sin @.'],
  ['web', 'Web o blog', 'https://…', ''],
  ['youtube', 'YouTube', 'https://youtube.com/@…', ''],
  ['wikiloc', 'Wikiloc', 'https://es.wikiloc.com/wikiloc/user.do?id=…', 'Tu perfil, para que vean tus tracks.'],
  ['strava', 'Strava', 'https://www.strava.com/athletes/…', ''],
];

export function profileWizard(person) {
  const d = document.createElement('dialog');
  d.className = 'cp-proposal cp-wizard';
  const st = { step: 0, who: 'self', about: '', zone: '', boat: '', instagram: '', web: '', youtube: '', wikiloc: '', strava: '', name: '', email: '', permission: false };
  const fn = firstName(person.name);
  const steps = ['¿Quién eres?', 'Preséntate', 'Tus redes', 'Revisa y envía'];
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());

  const preview = () => {
    const ig = igHandle(st.instagram);
    const links = [ig && ['Instagram', `https://www.instagram.com/${ig}/`], ...NETS.slice(1).map(([k, l]) => asUrl(st[k]) && [l, asUrl(st[k])])].filter(Boolean);
    return `<div class="cpw-preview"><p class="cpw-eyebrow">Así se verá en la ficha</p><b>${esc(person.name)}</b>
      ${st.about ? `<p>${esc(st.about)}</p>` : '<p class="muted">Sin presentación.</p>'}
      ${st.zone || st.boat ? `<p class="muted">${[st.zone && `📍 ${esc(st.zone)}`, st.boat && `🛶 ${esc(st.boat)}`].filter(Boolean).join(' · ')}</p>` : ''}
      ${links.length ? `<p class="cp-links">${links.map(([l, u]) => `<span class="cp-link">${esc(l)}</span>`).join('')}</p>` : ''}</div>`;
  };

  const body = () => {
    if (st.step === 0) return `<p>Con este asistente completamos la ficha pública de <b>${esc(person.name)}</b> en The River Guide: una presentación corta y los enlaces a sus redes. Lo revisamos antes de publicarlo.</p>
      <fieldset class="cpw-choice"><legend>¿Quién rellena la ficha?</legend>
        <label><input type="radio" name="who" value="self"${st.who === 'self' ? ' checked' : ''}> Soy ${esc(fn)}</label>
        <label><input type="radio" name="who" value="other"${st.who === 'other' ? ' checked' : ''}> Soy otra persona (amigo, equipo de Packrafting.cat…)</label></fieldset>
      ${st.who === 'other' ? '<p class="cp-proposal-notice">Perfecto. Solo publicaremos los enlaces que la propia persona haya aceptado: le preguntaremos antes.</p>' : ''}`;
    if (st.step === 1) return `<label>Presentación <small class="muted">(${st.about.length}/280)</small><textarea name="about" rows="4" maxlength="280" placeholder="Ej.: Remo en packraft desde 2019, sobre todo en el Pirineo. Me encantan las travesías de varios días con vivac.">${esc(st.about)}</textarea></label>
      <div class="cpw-ideas"><span class="muted">Ideas:</span> ${['Desde cuándo remas', 'Tu río favorito', 'Qué te gusta del packraft', 'Un descenso que no olvidarás'].map((x) => `<button type="button" class="cpw-idea" data-idea="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <label>Dónde sueles remar (opcional)<input name="zone" maxlength="120" value="${esc(st.zone)}" placeholder="Pirineo, Castellón, Alpes…"></label>
      <label>Tu packraft o kayak (opcional)<input name="boat" maxlength="120" value="${esc(st.boat)}" placeholder="Mekong Scout, Alpacka Gnarwhal…"></label>`;
    if (st.step === 2) return `<p class="muted">Rellena solo las que quieras enseñar. Todas son opcionales.</p>${NETS.map(([k, l, ph, help]) => `<label>${l}<input name="${k}" value="${esc(st[k])}" placeholder="${esc(ph)}" maxlength="300" inputmode="url" autocomplete="off">${help ? `<small class="muted">${esc(help)}</small>` : ''}<small class="cpw-err" data-err="${k}" hidden></small></label>`).join('')}`;
    return `${preview()}
      <label class="cp-confirm"><input type="checkbox" name="permission"${st.permission ? ' checked' : ''}> ${st.who === 'self' ? 'Acepto que esta presentación y estos enlaces salgan en mi ficha pública.' : `${esc(fn)} está de acuerdo con que estos datos salgan en su ficha pública.`}</label>
      <label>Tu nombre o alias (opcional)<input name="name" maxlength="80" autocomplete="name" value="${esc(st.name)}"></label>
      <label>Tu email (opcional, solo para aclarar dudas; no se publica)<input name="email" type="email" maxlength="120" autocomplete="email" value="${esc(st.email)}"></label>
      ${dataNote('ficha')}
      <input class="cp-honeypot" name="web_hp" tabindex="-1" aria-hidden="true" autocomplete="off">`;
  };

  const paint = () => {
    d.innerHTML = `<div class="cp-proposal-header"><h2>Completa tu ficha</h2><form method="dialog"><button aria-label="Cerrar">×</button></form></div>
      <ol class="cpw-steps">${steps.map((s, i) => `<li${i === st.step ? ' aria-current="step"' : ''}${i < st.step ? ' class="done"' : ''}><span>${i + 1}</span>${esc(s)}</li>`).join('')}</ol>
      <form class="cpw-form" novalidate>${body()}
        <div class="cpw-nav">${st.step ? '<button type="button" class="btn" data-back>‹ Atrás</button>' : '<span></span>'}
        ${st.step < 3 ? '<button type="submit" class="btn cp-proposal-submit">Siguiente ›</button>' : '<button type="submit" class="btn cp-proposal-submit">Enviar para revisar</button>'}</div>
        <p class="cp-proposal-msg" role="status"></p></form>`;
    d.querySelector('input,textarea')?.focus();
  };

  const collect = () => {
    const f = d.querySelector('.cpw-form');
    for (const el of f.elements) {
      if (!el.name || el.name === 'web_hp') continue;
      if (el.type === 'radio') { if (el.checked) st[el.name] = el.value; } else if (el.type === 'checkbox') st[el.name] = el.checked; else st[el.name] = el.value.trim();
    }
  };
  const validNets = () => {
    let ok = true;
    for (const [k] of NETS) {
      const err = d.querySelector(`[data-err="${k}"]`); if (!err) continue;
      const v = st[k]; let msg = '';
      if (v && k === 'instagram' && !/^[A-Za-z0-9._]{1,30}$/.test(igHandle(v))) msg = 'Usuario no válido.';
      else if (v && k !== 'instagram' && !asUrl(v)) msg = 'Enlace no válido (debe ser https).';
      err.textContent = msg; err.hidden = !msg; if (msg) ok = false;
    }
    return ok;
  };

  d.addEventListener('change', (e) => { if (e.target.name === 'who') { collect(); paint(); } });
  d.addEventListener('input', (e) => { if (e.target.name === 'about') { const s = e.target.closest('label')?.querySelector('small'); if (s) s.textContent = `(${e.target.value.length}/280)`; } });
  d.addEventListener('click', (e) => {
    const idea = e.target.closest('[data-idea]');
    if (idea) { const t = d.querySelector('[name=about]'); t.value = `${t.value}${t.value && !/\s$/.test(t.value) ? ' ' : ''}${idea.dataset.idea}: `; t.focus(); return; }
    if (e.target.closest('[data-back]')) { collect(); st.step--; paint(); }
  });
  d.addEventListener('submit', async (e) => {
    if (!e.target.classList.contains('cpw-form')) return;
    e.preventDefault(); collect();
    const msg = d.querySelector('.cp-proposal-msg');
    if (st.step === 2 && !validNets()) return;
    if (st.step < 3) { st.step++; paint(); return; }
    if (![st.about, st.zone, st.boat, ...NETS.map(([k]) => st[k])].some(Boolean)) { msg.textContent = 'Rellena al menos un dato (vuelve atrás).'; return; }
    if (!st.permission) { msg.textContent = 'Marca la casilla de consentimiento para poder publicarlo.'; return; }
    const button = d.querySelector('[type=submit]'); button.disabled = true; msg.textContent = 'Enviando…';
    const payload = { id: person.id, kind: 'profile', permission: true, profile: { who: st.who, about: st.about, zone: st.zone, boat: st.boat, ...Object.fromEntries(NETS.map(([k]) => [k, st[k]])) }, name: st.name, email: st.email, web: d.querySelector('[name=web_hp]')?.value || '', cid: cid() };
    try {
      const r = await enviar('/api/community/companion-proposal', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw Error(j.error || 'No se pudo enviar.');
      d.querySelector('.cpw-form').innerHTML = `<p class="cp-proposal-notice">¡Gracias${st.who === 'self' ? `, ${esc(fn)}` : ''}! La revisamos y la publicamos en tu ficha en unos días. Puedes ver el estado en <a href="/mi/#companeros">Mi guía</a>.</p><button type="button" class="btn" data-close>Cerrar</button>`;
      mountCommunityNotices(d.querySelector('.cpw-form'), payload.cid);
      d.querySelector('[data-close]').onclick = () => d.close();
    } catch (err) { msg.textContent = err.message; button.disabled = false; }
  });
  paint();
  d.showModal();
}

