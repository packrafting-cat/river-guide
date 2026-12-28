// Uso de la guía: el top del año en /podios/actividad/ y, en /mi/, si se cuenta tu actividad y si sales en el top.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nf = (n) => n.toLocaleString('es-ES');
const get = (u) => fetch(u, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const LISTS = [['rios', '🔎', 'Ríos consultados'], ['tramos', '📖', 'Tramos consultados'], ['dias', '📅', 'Días en la guía']];
const MEDAL = { 1: '🥇', 2: '🥈', 3: '🥉' };

export async function mountActivityTop(el) {
  if (!el) return;
  const d = await get('/api/actividad/top');
  if (!d) { el.innerHTML = '<p>No se ha podido cargar. Inténtalo más tarde.</p>'; return; }
  const left = d.min - d.people;
  el.innerHTML = `${d.lists ? `<div class="pd-grid">${LISTS.filter(([k]) => d.lists[k].length).map(([k, icon, t]) => `<section><h3><span aria-hidden="true">${icon}</span> <span>${t}</span></h3><ol>${d.lists[k].map((x) => `<li>${MEDAL[x.place] ? `<span aria-hidden="true">${MEDAL[x.place]}</span><span class="sr-only">${x.place}</span>` : `<span>${x.place}</span>`} <span translate="no">${esc(x.name)}</span> <b>${nf(x.n)}</b></li>`).join('')}</ol></section>`).join('') || '<p>Todavía no hay actividad este año.</p>'}</div>`
    : `<p class="pa-locked"><span aria-hidden="true">🔒</span> <span>${left === 1 ? 'Falta 1 persona para abrir este top' : `Faltan ${left} personas para abrir este top`}</span></p>`}
    <p><a href="/mi/#actividad">Configurar mi actividad →</a></p>`;
}

export async function mountActivity(el, note = '') {
  const d = await get('/api/actividad');
  if (!d) { el.remove(); return; }
  const initial = d.initial === true;
  el.innerHTML = `<h2>📊 Tu actividad</h2><p>Al contar tu actividad, registramos qué tramos distintos consultas y qué días entras en la guía, para tus insignias. No da gotas. Administración puede ver tus cifras, aunque no salgas en el top; nunca qué has consultado.</p>
    <div class="pd-topics"><label><input type="checkbox" name="on"${initial || d.on ? ' checked' : ''}> <span>Contar mi actividad</span></label>
    ${d.owner ? '' : `<label><input type="checkbox" name="hide"${d.show === false ? ' checked' : ''}> <span>No quiero aparecer en el top de los más activos</span></label>`}</div>
    ${d.owner ? '<p class="muted">Quien administra la guía no compite.</p>' : `<p class="muted"><span>Si cuentas tu actividad, tu nombre y tus cifras aparecen en el top por defecto, salvo que marques la opción anterior:</span> <b translate="no">${esc(d.name)}</b></p>`}
    ${initial ? '<p class="muted">La opción «Contar mi actividad» está marcada por defecto. Confirma tus preferencias para empezar; puedes desmarcarla antes de guardar.</p><button class="btn primary" type="button" data-save-activity>Guardar preferencias</button>' : ''}
    <p class="ac-msg" role="status" data-amsg>${esc(note)}</p><p><a href="/podios/actividad/">Ver el top de actividad en la guía →</a></p>`;
  const on = el.querySelector('[name=on]'), hide = el.querySelector('[name=hide]');
  const saveButton = el.querySelector('[data-save-activity]');
  const warning = initial ? 'Sin contar tu actividad no podrás participar en las funciones sociales basadas en el uso de la guía (top de actividad e insignias de actividad). ¿Continuar?' : 'Si desactivas el conteo, no podrás participar en las funciones sociales basadas en el uso de la guía (top de actividad e insignias de actividad). Se borrará lo contado hasta ahora. ¿Continuar?';
  const save = (input) => async () => {
    if (!initial && input === on && !on.checked && !confirm(warning)) { on.checked = true; return; }
    const body = { on: on.checked, show: !d.owner && !hide?.checked };
    el.querySelectorAll('input, [data-save-activity]').forEach((x) => { x.disabled = true; });
    const r = await fetch('/api/actividad', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    await mountActivity(el, r?.ok ? 'Guardado.' : 'No se ha podido completar. Inténtalo más tarde.');
    if (input?.name) el.querySelector(`[name=${input.name}]`)?.focus({ preventScroll: true });
  };
  if (initial) {
    on.onchange = () => { if (!on.checked && !confirm(warning)) on.checked = true; };
    saveButton.onclick = save(saveButton);
  } else { on.onchange = save(on); if (hide) hide.onchange = save(hide); }
}
