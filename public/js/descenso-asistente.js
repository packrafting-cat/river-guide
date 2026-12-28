// /proponer/ → «Añadir un descenso»: primero el río y el tramo (tienen que estar en la guía) y después el formulario.
import { dataNote } from './aviso-datos.js?v=1';
import { loadIndex, riverKey, riverNames, searchRivers, isRm, sectionHref } from './tramo-existente.js?v=5';
import { rmTag } from './ruta-asistente.js?v=11';
import { countryLabel } from './paises.js';
import { mainCountry } from './places.js';
import { mountDescentForm, sendDescent, esc } from './descenso-form.js?v=3';
import { descensoWait } from './silueta.js?v=1';
import { cid } from './comunidad.js?v=7';
import { creditHtml, mountCredit, readCredit } from './credits.js?v=2';
import { mountCommunityNotices } from './community-notices.js?v=1';

/** sid y day: tramo y día ya elegidos (enlace desde otra página). onNew(río): dar de alta un tramo que no está. */
export async function descentScreen(root, { sid = '', day = '', onExit, onNew }) {
  root.innerHTML = descensoWait();
  const index = await loadIndex(), names = riverNames(index);
  const first = index.find((s) => s.id === sid);
  if (first) form(first); else pick();

  function pick(river = null, text = '') {
    root.innerHTML = `<section class="pp-step ds-pick"><h2 tabindex="-1">Añadir un descenso</h2>
      <p>Un descenso es un día en que bajaste un tramo que ya está en la guía. ¿Cuál fue?</p>
      <label class="ds-find"><span>Río o tramo</span><input type="search" autocomplete="off" spellcheck="false" placeholder="Por ejemplo: Ésera, Sort, Noguera…"></label>
      <div data-res aria-live="polite"></div>
      <div class="pp-wiz-nav"><button type="button" class="pp-btn alt" data-back>Atrás</button></div></section>`;
    const input = root.querySelector('input'), res = root.querySelector('[data-res]');
    const row = (s) => `<button type="button" data-sid="${esc(s.id)}"><b>${esc(s.r)} · ${esc(s.s)}</b><small>${[s.k && `${String(s.k).replace('.', ',')} km`, s.g, countryLabel(s.c)].filter(Boolean).map(esc).join(' · ')}${rmTag(s)}</small></button>`;
    const none = (r) => `<p class="ds-none"><span>¿No está tu tramo?</span> <button type="button" class="pp-link" data-new="${esc(r)}">Dalo de alta como tramo nuevo</button></p>`;
    const draw = () => {
      const t = input.value.trim(), k = riverKey(t);
      if (river) {
        const list = index.filter((s) => riverKey(s.r) === river.k && mainCountry(s.c, s.cs) === river.c).sort((a, b) => isRm(a) - isRm(b) || a.s.localeCompare(b.s, 'es', { numeric: true }));
        res.innerHTML = `<p><b>¿Qué tramo bajaste?</b></p><div class="ds-list">${list.map(row).join('')}</div>${none(river.r)}`;
        return;
      }
      if (k.length < 2) { res.innerHTML = ''; return; }
      const rivers = searchRivers(names, t).slice(0, 6);
      const words = k.split(' ');
      const secs = index.filter((s) => { const x = ` ${riverKey([s.r, s.s, s.pi, s.to].join(' '))}`; return words.every((w) => x.includes(` ${w}`)); })
        .filter((s) => !rivers.some((r) => r.k === riverKey(s.r) && r.c === mainCountry(s.c, s.cs))).slice(0, 8);
      res.innerHTML = `${rivers.length ? `<p><b>Ríos</b></p><div class="ds-list">${rivers.map((r) => `<button type="button" data-river="${names.indexOf(r)}"><b>${esc(r.r)}</b><small>${esc(countryLabel(r.c))} · <span>${r.n} ${r.n === 1 ? 'tramo' : 'tramos'}</span></small></button>`).join('')}</div>` : ''}
        ${secs.length ? `<p><b>Tramos</b></p><div class="ds-list">${secs.map(row).join('')}</div>` : ''}${rivers.length || secs.length ? '' : '<p>No encontramos ese río ni ese tramo en la guía.</p>'}${none(t)}`;
    };
    input.value = river ? river.r : text;
    input.addEventListener('input', () => { river = null; draw(); });
    res.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.sid) form(index.find((s) => s.id === b.dataset.sid));
      else if (b.dataset.river) { river = names[Number(b.dataset.river)]; input.value = river.r; draw(); }
      else onNew(b.dataset.new);
    });
    root.querySelector('[data-back]').onclick = onExit;
    draw();
    input.focus({ preventScroll: true });
    root.scrollIntoView({ block: 'start' });
  }

  function form(s) {
    root.innerHTML = `<section class="pp-step"><h2 tabindex="-1">Añadir un descenso</h2>
      <div class="ds-sel"><div><b>${esc(s.r)} · ${esc(s.s)}</b><small>${esc(countryLabel(s.c))}</small></div><button type="button" class="pp-link" data-change>Cambiar de tramo</button></div>
      <div data-ds></div>
      ${creditHtml()}
      <p class="pp-note">Se publicará en la ficha cuando lo revisemos. Pon solo nombres de personas que estén de acuerdo en aparecer.</p>
      <p class="pp-msg err" role="alert" hidden></p>
      ${dataNote()}
      <div class="pp-wiz-nav"><button type="button" class="pp-btn alt" data-back>Atrás</button><span class="grow"></span><button type="button" class="pp-btn" data-send>Enviar el descenso</button></div></section>`;
    const f = mountDescentForm(root.querySelector('[data-ds]'), { sid: s.id, value: day ? { date: day } : {}, onChange: () => { err.hidden = true; } });
    mountCredit(root);
    const err = root.querySelector('.pp-msg.err'), btn = root.querySelector('[data-send]');
    const same = () => pick(names.find((r) => r.k === riverKey(s.r) && r.c === mainCountry(s.c, s.cs)) || null);
    root.querySelector('[data-change]').onclick = same;
    root.querySelector('[data-back]').onclick = same;
    btn.onclick = async () => {
      const bad = f.check();
      err.hidden = !bad; err.textContent = bad?.text || '';
      if (bad) { bad.el.focus(); return; }
      btn.disabled = true;
      const credit = readCredit(root), r = await sendDescent(s.id, { ...f.get(), credit }, cid());
      if (!r.ok) { err.textContent = r.error; err.hidden = false; btn.disabled = false; return; }
      root.innerHTML = `<section class="pp-step pp-done"><h2 tabindex="-1">¡Gracias! 🛶</h2><p><b>${esc(s.r)} · ${esc(s.s)}</b></p><p>${r.pending ? 'Hemos recibido el descenso y lo publicaremos cuando lo revisemos.' : 'Ya está publicado.'}</p><div data-subida></div>
        <div data-notice></div><p><button type="button" class="pp-btn" data-more>Añadir otro descenso</button> <a class="pp-btn alt" href="${sectionHref(s)}">Ver la ficha</a></p></section>`;
      f.subirFotos(`tramo:${s.id}`, root.querySelector('[data-subida]'), credit || '');
      mountCommunityNotices(root.querySelector('[data-notice]'), cid());
      root.querySelector('[data-more]').onclick = () => pick();
      root.scrollIntoView({ block: 'start' });
    };
    root.querySelector('h2').focus({ preventScroll: true });
    root.scrollIntoView({ block: 'start' });
  }
}
