// Botones de una corrección, los mismos en /admin/revision/ y /admin/comunidad/. Nada de aquí escribe en la hoja:
//   abierta → «Aceptar» → aceptada, falta aplicar → «Ya está aplicada» (cuando ya se ha cambiado la hoja) → aplicada.
// Un peligro no espera a la hoja: «Publicar como aviso de peligro» lo enseña en la ficha al momento, como «sin confirmar».
import { HAZARD } from '/js/hazards.js?v=1';
import { isHazard } from '/js/review-checks.js?v=1';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SHEET = 'https://docs.google.com/spreadsheets/d/1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E/edit#gid=198795228';
const LIVE = { open: 'Publicado como aviso de peligro, «sin confirmar».', ok: 'Publicado como aviso de peligro, confirmado.', gone: 'Hubo un aviso de peligro: ya no está.', rejected: 'El aviso de peligro se retiró.' };
export const STATE = { open: 'abierta', accepted: 'aceptada, falta aplicar', done: '✓ aplicada', rejected: '✗ descartada' };
const live = (c) => c.hazardStatus === 'open' || c.hazardStatus === 'ok';

const KINDS = [['siphon', /sif[oó]n|siphon|syphon/i], ['tree', /[aá]rbol|tronco|arbre|albero|tree|drzew/i], ['weir', /presa|azud|weir/i], ['debris', /cable|ferralla|hierro/i]];
export const guessKind = (text) => KINDS.find(([, re]) => re.test(text || ''))?.[0] || '';

export function correctionActs(c) {
  const cat = '<label class="meta">Qué aporta <select data-cat><option value="correction">Una corrección (20 gotas)</option><option value="range">Un rango de caudal con su fuente (40)</option><option value="gpx">Un GPX o un acceso (20)</option></select></label>';
  const b = (act, text, cls = '') => `<button type="button"${cls ? ` class="${cls}"` : ''} data-fix="${act}">${text}</button>`;
  const hz = live(c) ? '' : b('hazard', '⚠️ Publicar como aviso de peligro');
  const say = c.commented ? '' : b('comment', '💬 Dejar como comentario');
  const note = (c.commented ? '<p class="meta">💬 Publicada también como comentario.</p>' : '') + (c.hazardStatus ? `<p class="meta">⚠️ ${LIVE[c.hazardStatus]}</p>` : c.status !== 'done' && isHazard(c.text) ? '<p class="meta">⚠️ Parece un peligro: si lo es, publícalo ya, sin esperar a la hoja.</p>' : '');
  const acts = {
    open: `${cat}<div class="acts">${b('accepted', 'Aceptar', 'ok')}${hz}${say}${b('done', 'Ya está aplicada')}${b('reject', 'Descartar', 'no')}</div>`,
    accepted: `<p class="meta">Falta pasarlo a la <a href="${SHEET}" target="_blank" rel="noopener">hoja</a>: este botón no lo hace solo.</p>${cat}<div class="acts">${b('done', 'Ya está aplicada', 'ok')}${hz}${say}${b('open', 'Volver a abrir')}</div>`,
  }[c.status] || `<div class="acts">${b('open', 'Reabrir')}${c.status === 'done' ? hz + say : ''}</div>`;
  return `<div class="fixbox" data-correction="${Number(c.id)}">${note}${acts}<div class="fix-more" hidden></div></div>`;
}

function hazardForm(c) {
  const kind = guessKind(c.text), day = String(c.date || '').slice(0, 10);
  return `<form class="fix-hazard">
    <label>Qué es<select name="kind"><option value="">Elige…</option>${Object.entries(HAZARD).map(([k, t]) => `<option value="${k}"${k === kind ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
    <label>Dónde está<input name="place" maxlength="160" autocomplete="off" placeholder="Si no se sabe, dilo: «punto exacto sin confirmar»"></label>
    <label>Qué día lo vieron<input name="day" type="date" value="${esc(day)}"></label>
    <label>Lo que se leerá en la ficha<textarea name="text" rows="4" maxlength="400">${esc(String(c.text || '').slice(0, 400))}</textarea></label>
    <p class="meta">Sale en la ficha al momento, como «sin confirmar» y sin decir quién lo envía. La corrección sigue en su lista por si trae algo más.</p>
    <p class="fix-msg" role="alert"></p>
    <div class="acts"><button class="ok">Publicar el aviso</button><button type="button" data-fix="cancel">Cancelar</button></div></form>`;
}

function commentForm(c) {
  return `<form class="fix-hazard" data-comment>
    <label>Comentario que se verá en la ficha<textarea name="text" rows="6" maxlength="1500">${esc(String(c.text || '').slice(0, 1500))}</textarea></label>
    <label>Firma (vacío = Anónimo)<input name="name" maxlength="60" autocomplete="off" value="${esc(c.credit || '')}"></label>
    <p class="meta">Se publica al momento. Quita datos personales y lo que no sirva a los demás; el email no sale nunca. La corrección sigue en su lista.</p>
    <p class="fix-msg" role="alert"></p>
    <div class="acts"><button class="ok">Publicar el comentario</button><button type="button" data-fix="cancel">Cancelar</button></div></form>`;
}

/**
 * Escucha los botones dentro de `root`. find(id) → corrección · post(ruta, cuerpo) → Response · done(texto) tras guardar ·
 * reject(corrección, caja, botón) → descartar, a la manera de cada pantalla.
 */
export function bindCorrections(root, { find, post, done, reject }) {
  const send = async (b, path, data, ok, fail) => {
    b.disabled = true;
    const r = await post(path, data).catch(() => null), j = await r?.json().catch(() => ({})) || {};
    if (r?.ok) await done(`${ok}${j.gotas ? ` +${j.gotas} gotas para quien lo envió.` : ''}${j.awardError ? ' No se han podido apuntar sus gotas: avisa a quien lleva la web.' : ''}`);
    else { b.disabled = false; fail(j.error || 'No se ha podido guardar.'); }
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fix]'), el = b?.closest('[data-correction]'), c = el && find(Number(el.dataset.correction));
    if (!c) return;
    const act = b.dataset.fix, more = el.querySelector('.fix-more');
    if (act === 'cancel') { more.hidden = true; more.innerHTML = ''; return; }
    if (act === 'hazard') { more.innerHTML = hazardForm(c); more.hidden = false; more.querySelector('[name=place]').focus(); return; }
    if (act === 'comment') { more.innerHTML = commentForm(c); more.hidden = false; more.querySelector('textarea').focus(); return; }
    if (act === 'reject') { reject(c, more, b); return; }
    if (act === 'done' && !confirm('¿Ya has cambiado la hoja o la ficha? Este botón solo lo apunta: no cambia la guía.')) return;
    send(b, `admin/correction/${c.id}`, { status: act, cat: el.querySelector('[data-cat]')?.value }, { accepted: 'Aceptada: queda en «Aceptadas, falta aplicar».', done: 'Aplicada.', open: 'Abierta de nuevo.' }[act], alert);
  });
  root.addEventListener('submit', (e) => {
    const f = e.target.closest('.fix-hazard'), c = f && find(Number(f.closest('[data-correction]').dataset.correction));
    if (!c) return;
    e.preventDefault();
    const x = f.elements, fail = (t) => { f.querySelector('.fix-msg').textContent = t; };
    if (f.hasAttribute('data-comment')) { send(f.querySelector('.ok'), `admin/correction/${c.id}/comment`, { text: x.text.value, name: x.name.value }, 'Comentario publicado en la ficha.', fail); return; }
    send(f.querySelector('.ok'), `admin/correction/${c.id}/hazard`, { kind: x.kind.value, place: x.place.value, day: x.day.value, text: x.text.value }, 'Aviso publicado: ya se ve en la ficha como «sin confirmar».', fail);
  });
}
