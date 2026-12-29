// Capa de lluvia del mapa: el botón de la nube, al lado de «Filtros». Pinta bajo los ríos la lluvia que ha caído (radar) o la que
// se espera (previsión). Las imágenes y su index.json los hace scripts/lluvia/mapas.py; aquí solo se enseñan (functions/api/lluvia).
const DIR = '/api/lluvia/';
const KEY = 'rg-lluvia'; // intensidad elegida, en este navegador
const saved = () => { try { const v = Number(localStorage.getItem(KEY)); return v >= 20 && v <= 100 ? v : 60; } catch { return 60; } };
const CREDIT = {
  prevista: 'Lluvia prevista: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a> (ECMWF, CC BY 4.0)',
  caida: 'Radar: <a href="https://eumetnet.eu/" target="_blank" rel="noopener">EUMETNET OPERA</a> (CC BY 4.0)',
};
// También en la tira: en el móvil, la leyenda tapa los créditos del mapa.
const SOURCE = {
  prevista: '<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>',
  caida: '<a href="https://eumetnet.eu/" target="_blank" rel="noopener">EUMETNET</a>',
};
const CLOUD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 15a4.500 4.500 0 01-.4-9A6 6 0 0118 7.200 4 4 0 0117.500 15z"/><path class="drops" d="M8 17.500l-1 3M12.500 17.500l-1 3M17 17.500l-1 3"/></svg>';
const when = (iso) => new Date(iso).toLocaleString(window.RG_LANG || 'es', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const label = (h) => (h < 48 ? `${h} h` : `${h / 24} días`);
const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';
const SHORTCUTS = [24, 72, 168]; // con botón propio; los demás días, con la barra

export function initRain(L, map) {
  map.createPane('lluvia').style.cssText = 'z-index:250;pointer-events:none';
  const btn = document.createElement('button'), bar = document.createElement('section');
  btn.type = 'button'; btn.className = 'rain-btn'; btn.innerHTML = CLOUD; btn.title = 'Lluvia'; btn.setAttribute('aria-label', 'Lluvia');
  btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'rain-bar');
  bar.id = 'rain-bar'; bar.className = 'rain-bar'; bar.hidden = true; bar.setAttribute('aria-label', 'Lluvia');
  document.querySelector('.searchbox').after(btn, bar);
  // Lo que va debajo de la tira (el botón de capas y «Ver la ficha de…») se coloca según lo que ocupe en cada pantalla e idioma.
  const place = () => document.documentElement.style.setProperty('--rain-bottom', `${Math.ceil(bar.getBoundingClientRect().bottom)}px`);
  new ResizeObserver(() => { if (!bar.hidden) place(); }).observe(bar);
  let info = null, layer = null, layers = [], credit = '', strength = saved(), folded = false;

  const setCredit = (next) => {
    if (credit) map.attributionControl.removeAttribution(credit);
    credit = next; if (credit) map.attributionControl.addAttribution(credit);
  };
  // En pantallas estrechas la tira tapa medio mapa: se recoge en una pastilla con el periodo y la lluvia sigue puesta (lluvia.css).
  function fold(next) {
    folded = next; bar.classList.toggle('is-folded', folded);
    bar.querySelector('.rain-fold')?.setAttribute('aria-expanded', String(!folded));
  }
  function show(id) {
    const m = info.mapas.find((x) => x.id === id) || info.mapas[0];
    const next = L.imageOverlay(`${DIR}${m.img}?v=${Date.parse(m.desde) / 36e5}`, info.limites, { pane: 'lluvia', opacity: strength / 100 }).addTo(map);
    // Las de antes se quitan cuando la nueva ya se ve: sin parpadeo. Al arrastrar la barra se piden varias: manda la última.
    layer = next; layers.push(next);
    next.once('load error', () => { if (layer !== next) return; layers.forEach((l) => l !== next && map.removeLayer(l)); layers = [next]; });
    setCredit(CREDIT[m.tipo]);
    bar.querySelectorAll('[data-id]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === m.id)));
    const list = info.mapas.filter((x) => x.tipo === m.tipo), days = bar.querySelector('.rain-days'), range = days.querySelector('input');
    days.hidden = list.length < 2; range.max = list.length - 1; range.value = list.indexOf(m);
    range.setAttribute('aria-valuetext', label(m.horas)); days.querySelector('b').textContent = label(m.horas);
    bar.dataset.tipo = m.tipo;
    bar.querySelector('.rain-now').innerHTML = `<span>${m.tipo === 'caida' ? 'Ya caída' : 'Prevista'}</span> <b>${label(m.horas)}</b>`;
    const text = bar.querySelector('.rain-when'), late = Date.now() - Date.parse(info.hecho) > 6 * 36e5;
    text.innerHTML = `<span>${m.tipo === 'caida' ? 'Medida por radar hasta el' : 'Prevista hasta el'}</span> <b>${when(m.hasta)}</b>`
      + (m.tipo === 'caida' ? ' · <span class="rain-gap"><i></i><span>sin radar</span></span>' : '')
      + ` · ${SOURCE[m.tipo]}`
      + (late ? ` · <strong>Mapa sin actualizar desde el</strong> <b>${when(info.hecho)}</b>` : '');
  }
  function build() {
    const group = (tipo, name) => {
      const list = info.mapas.filter((m) => m.tipo === tipo && SHORTCUTS.includes(m.horas));
      return list.length ? `<div class="rain-g" role="group" aria-label="${name}"><span>${name}</span>${list.map((m) => `<button type="button" data-id="${m.id}" aria-pressed="false">${label(m.horas)}</button>`).join('')}</div>` : '';
    };
    bar.innerHTML = `<div class="rain-pick">${group('caida', 'Ya caída')}${group('prevista', 'Prevista')}</div>
      <label class="rain-fade rain-days"><span>Días</span><input type="range" min="0" step="1"><b></b></label>
      <div class="rain-scale">${info.escala.map(([mm, c]) => `<span><i style="background:${c}"></i>${mm}</span>`).join('')}<em>mm</em></div>
      <label class="rain-fade rain-strength"><span>Intensidad</span><input type="range" min="20" max="100" step="5" value="${strength}"></label>
      <div class="rain-foot"><p class="rain-when"></p><button type="button" class="rain-fold" aria-expanded="true"><span class="rain-now"></span><span class="rain-hide">Ocultar</span>${CHEVRON}</button></div>`;
    bar.querySelector('.rain-fold').addEventListener('click', () => fold(!folded));
    bar.querySelector('.rain-days input').addEventListener('input', (e) => show(info.mapas.filter((m) => m.tipo === bar.dataset.tipo)[e.target.value]?.id));
    const range = bar.querySelector('.rain-strength input');
    range.addEventListener('input', () => { strength = Number(range.value); layer?.setOpacity(strength / 100); });
    range.addEventListener('change', () => { try { localStorage.setItem(KEY, String(strength)); } catch { /* sin almacenamiento */ } });
    bar.addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) show(b.dataset.id); });
  }
  async function toggle() {
    const open = bar.hidden;
    fold(false); // al volver a poner la lluvia, la tira sale entera
    bar.hidden = !open; btn.setAttribute('aria-expanded', String(open)); document.body.classList.toggle('rain-on', open);
    if (!open) { layers.forEach((l) => map.removeLayer(l)); layers = []; layer = null; setCredit(''); return; }
    if (!info) {
      bar.innerHTML = '<p class="rain-when" role="status">Cargando…</p>';
      info = await fetch(`${DIR}index.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!info?.mapas?.length) { info = null; bar.innerHTML = '<p class="rain-when" role="status">No se ha podido cargar la lluvia. Inténtalo más tarde.</p>'; return; }
      build();
    }
    if (!bar.hidden) show('p72');
  }
  btn.addEventListener('click', toggle);
}
