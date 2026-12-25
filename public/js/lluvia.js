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

export function initRain(L, map) {
  map.createPane('lluvia').style.cssText = 'z-index:250;pointer-events:none';
  const btn = document.createElement('button'), bar = document.createElement('section');
  btn.type = 'button'; btn.className = 'rain-btn'; btn.innerHTML = CLOUD; btn.title = 'Lluvia'; btn.setAttribute('aria-label', 'Lluvia');
  btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'rain-bar');
  bar.id = 'rain-bar'; bar.className = 'rain-bar'; bar.hidden = true; bar.setAttribute('aria-label', 'Lluvia');
  document.querySelector('.searchbox').after(btn, bar);
  let info = null, layer = null, credit = '', strength = saved();

  const setCredit = (next) => {
    if (credit) map.attributionControl.removeAttribution(credit);
    credit = next; if (credit) map.attributionControl.addAttribution(credit);
  };
  function show(id) {
    const m = info.mapas.find((x) => x.id === id) || info.mapas[0];
    const next = L.imageOverlay(`${DIR}${m.img}?v=${Date.parse(m.desde) / 36e5}`, info.limites, { pane: 'lluvia', opacity: strength / 100 }).addTo(map), old = layer;
    layer = next; // la de antes se quita cuando la nueva ya se ve: sin parpadeo
    if (old) { const drop = () => map.removeLayer(old); next.once('load error', drop); }
    setCredit(CREDIT[m.tipo]);
    bar.querySelectorAll('[data-id]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === m.id)));
    const text = bar.querySelector('.rain-when'), late = Date.now() - Date.parse(info.hecho) > 6 * 36e5;
    text.innerHTML = `<span>${m.tipo === 'caida' ? 'Medida por radar hasta el' : 'Prevista hasta el'}</span> <b>${when(m.hasta)}</b>`
      + (m.tipo === 'caida' ? ' · <span class="rain-gap"><i></i><span>sin radar</span></span>' : '')
      + ` · ${SOURCE[m.tipo]}`
      + (late ? ` · <strong>Mapa sin actualizar desde el</strong> <b>${when(info.hecho)}</b>` : '');
  }
  function build() {
    const group = (tipo, name) => {
      const list = info.mapas.filter((m) => m.tipo === tipo);
      return list.length ? `<div class="rain-g" role="group" aria-label="${name}"><span>${name}</span>${list.map((m) => `<button type="button" data-id="${m.id}" aria-pressed="false">${label(m.horas)}</button>`).join('')}</div>` : '';
    };
    bar.innerHTML = `<div class="rain-pick">${group('caida', 'Ya caída')}${group('prevista', 'Prevista')}</div>
      <div class="rain-scale">${info.escala.map(([mm, c]) => `<span><i style="background:${c}"></i>${mm}</span>`).join('')}<em>mm</em></div>
      <label class="rain-fade"><span>Intensidad</span><input type="range" min="20" max="100" step="5" value="${strength}"></label><p class="rain-when"></p>`;
    const range = bar.querySelector('input');
    range.addEventListener('input', () => { strength = Number(range.value); layer?.setOpacity(strength / 100); });
    range.addEventListener('change', () => { try { localStorage.setItem(KEY, String(strength)); } catch { /* sin almacenamiento */ } });
    bar.addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) show(b.dataset.id); });
  }
  async function toggle() {
    const open = bar.hidden;
    bar.hidden = !open; btn.setAttribute('aria-expanded', String(open)); document.body.classList.toggle('rain-on', open);
    if (!open) { if (layer) map.removeLayer(layer); layer = null; setCredit(''); return; }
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
