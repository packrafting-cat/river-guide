import { getSettings } from './settings.js';
// Capas de meteo del mapa (lluvia, radar y viento): el botón de la nube, al lado de «Filtros». Pinta bajo los ríos la lluvia que ha caído (radar) o la que
// se espera (previsión), o el viento previsto, con flechas. Las imágenes y su index.json los hace scripts/lluvia/mapas.py; aquí solo se enseñan (functions/api/lluvia).
const DIR = '/api/lluvia/';
const KEY = 'rg-lluvia'; // intensidad elegida, en este navegador
const saved = () => { try { const v = Number(localStorage.getItem(KEY)); return v >= 20 && v <= 100 ? v : 60; } catch { return 60; } };
const CREDIT = {
  radar: 'Radar: <a href="https://eumetnet.eu/" target="_blank" rel="noopener">EUMETNET OPERA</a> (CC BY 4.0)',
  viento: 'Viento previsto: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a> (ECMWF, CC BY 4.0)',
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
const hour = (iso) => new Date(iso).toLocaleTimeString(window.RG_LANG || 'es', { hour: '2-digit', minute: '2-digit' });
const label = (h) => (h < 48 ? `${h} h` : `${h / 24} días`);
const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';
// Viento: qué se pinta, y cuánto falta para la hora de cada botón.
const WIND = [['viento', 'Viento medio'], ['racha', 'Rachas']], AHEAD = [[0, 'Ahora'], [24, '24 h'], [48, '48 h']];
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>', PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
const mph = () => getSettings().units.dist === 'mi';
const SHORTCUTS = [24, 72, 168]; // con botón propio; los demás días, con la barra

/** Mapa de viento más cercano a una hora: si los mapas se retrasan, «Ahora» sigue siendo ahora. */
export const nearest = (maps, t) => maps.reduce((best, m, i) => (Math.abs(Date.parse(m.t) - t) < Math.abs(Date.parse(maps[best].t) - t) ? i : best), 0);
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
/** Rumbo (0–15, hacia dónde va el viento; 0 = norte) en un punto de la rejilla de letras; null si está en calma o fuera. */
export function heading(rows, [[s, w], [n, e]], lat, lng) {
  const r = Math.floor(((merc(n) - merc(lat)) / (merc(n) - merc(s))) * rows.length), c = Math.floor(((lng - w) / (e - w)) * rows[0].length);
  const k = (rows[r]?.charCodeAt(c) ?? NaN) - 97;
  return k >= 0 && k < 16 ? k : null;
}
const STEP = 58; // píxeles entre flechas
/** Flechas del viento sobre el mapa, a la misma distancia en cualquier zoom. */
function arrowLayer(L, map) {
  const cv = L.DomUtil.create('canvas', 'wind-arrows leaflet-zoom-hide', map.getPane('lluvia')); cv.style.zIndex = 1; cv.setAttribute('aria-hidden', 'true');
  let rows = null, limits = null;
  function draw() {
    const { x: w, y: h } = map.getSize(), d = Math.min(window.devicePixelRatio || 1, 2), g = cv.getContext('2d');
    cv.width = w * d; cv.height = h * d; cv.style.width = `${w}px`; cv.style.height = `${h}px`; L.DomUtil.setPosition(cv, map.containerPointToLayerPoint([0, 0]));
    if (!rows) return;
    const o = map.getPixelBounds().min, x0 = STEP / 2 - (((o.x % STEP) + STEP) % STEP), y0 = STEP / 2 - (((o.y % STEP) + STEP) % STEP); // fijas al terreno al mover
    g.lineCap = g.lineJoin = 'round';
    for (let y = y0; y < h + STEP; y += STEP) for (let x = x0; x < w + STEP; x += STEP) {
      const p = map.containerPointToLatLng([x, y]), k = heading(rows, limits, p.lat, p.lng);
      if (k == null) continue;
      g.setTransform(d, 0, 0, d, x * d, y * d); g.rotate((k * Math.PI) / 8);
      g.beginPath(); g.moveTo(0, 10); g.lineTo(0, -10); g.moveTo(-5, -4); g.lineTo(0, -10); g.lineTo(5, -4);
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 4.5; g.stroke(); g.strokeStyle = '#2b1710'; g.lineWidth = 1.8; g.stroke();
    }
  }
  map.on('moveend zoomend resize viewreset', draw);
  return { set(next, lim) { rows = next; limits = lim; draw(); } };
}

export function initRain(L, map) {
  map.createPane('lluvia').style.cssText = 'z-index:250;pointer-events:none';
  const btn = document.createElement('button'), bar = document.createElement('section');
  btn.type = 'button'; btn.className = 'rain-btn'; btn.innerHTML = CLOUD; btn.title = 'Lluvia y viento'; btn.setAttribute('aria-label', 'Lluvia y viento');
  btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'rain-bar');
  bar.id = 'rain-bar'; bar.className = 'rain-bar'; bar.hidden = true; bar.setAttribute('aria-label', 'Lluvia y viento');
  document.querySelector('.searchbox').after(btn, bar);
  // Lo que va debajo de la tira (el botón de capas y «Ver la ficha de…») se coloca según lo que ocupe en cada pantalla e idioma.
  const place = () => document.documentElement.style.setProperty('--rain-bottom', `${Math.ceil(bar.getBoundingClientRect().bottom)}px`);
  new ResizeObserver(() => { if (!bar.hidden) place(); }).observe(bar);
  let info = null, layer = null, layers = [], credit = '', strength = saved(), folded = false;
  let kind = 'lluvia', wind = 'viento', at = 0, arrows = null, turn = 0; // viento: qué se pinta, qué hora y sus flechas
  let radar = null, frames = [], timer = 0, poll = 0; // radar: sus horas, una imagen por hora ya puesta en el mapa, la animación y la puesta al día

  const setCredit = (next) => {
    if (credit) map.attributionControl.removeAttribution(credit);
    credit = next; if (credit) map.attributionControl.addAttribution(credit);
  };
  // En pantallas estrechas la tira tapa medio mapa: se recoge en una pastilla con el periodo y la lluvia sigue puesta (lluvia.css).
  function fold(next) {
    folded = next; bar.classList.toggle('is-folded', folded);
    bar.querySelector('.rain-fold')?.setAttribute('aria-expanded', String(!folded));
  }
  function paint(img, t) {
    const next = L.imageOverlay(`${DIR}${img}?v=${Date.parse(t) / 36e5}`, info.limites, { pane: 'lluvia', opacity: strength / 100 }).addTo(map);
    // Las de antes se quitan cuando la nueva ya se ve: sin parpadeo. Al arrastrar la barra se piden varias: manda la última.
    layer = next; layers.push(next);
    next.once('load error', () => { if (layer !== next) return; layers.forEach((l) => l !== next && map.removeLayer(l)); layers = [next]; });
  }
  function show(id) {
    const m = info.mapas.find((x) => x.id === id) || info.mapas[0];
    paint(m.img, m.desde);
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
  /** Viento a la hora n de la lista. Las flechas llegan aparte: si tardan, nunca quedan las de otra hora. */
  async function showWind(n) {
    const list = info.viento.mapas, m = list[at = Math.min(Math.max(n, 0), list.length - 1)], mine = ++turn;
    paint(m[wind], m.t); setCredit(CREDIT.viento); arrows ||= arrowLayer(L, map);
    bar.querySelectorAll('[data-viento]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.viento === wind)));
    bar.querySelectorAll('[data-en]').forEach((b) => b.setAttribute('aria-pressed', String(nearest(list, Date.now() + b.dataset.en * 36e5) === at)));
    const range = bar.querySelector('.wind-hour input'), old = Date.now() - Date.parse(info.viento.pasada) > 30 * 36e5; range.value = at; range.setAttribute('aria-valuetext', when(m.t));
    bar.querySelector('.wind-hour b').textContent = when(m.t);
    bar.querySelector('.rain-now').innerHTML = `<span>${wind === 'racha' ? 'Rachas' : 'Viento'}</span> <b>${when(m.t)}</b>`;
    bar.querySelector('.rain-when').innerHTML = `<span>Es una previsión: en lagos y costa puede soplar más.</span> ${SOURCE.prevista}`
      + (old ? ` · <strong>Mapa sin actualizar desde el</strong> <b>${when(info.viento.pasada)}</b>` : '');
    const rows = await fetch(`${DIR}${m.flechas}?v=${Date.parse(m.t) / 36e5}`).then((r) => (r.ok ? r.text() : null)).catch(() => null);
    if (mine === turn) arrows.set(rows?.split('\n') || null, info.limites);
  }
  // ---- radar: todas las horas puestas a la vez y solo una visible, para que la animación no parpadee
  const clearRadar = () => { stop(); clearInterval(poll); frames.forEach((l) => map.removeLayer(l)); frames = []; };
  function stop() {
    clearInterval(timer); timer = 0;
    const b = bar.querySelector('.radar-play'); if (b) { b.innerHTML = PLAY; b.setAttribute('aria-label', 'Reproducir'); }
  }
  function showRadar(n) {
    const list = radar.imagenes, m = list[at = Math.min(Math.max(n, 0), list.length - 1)];
    frames[at] ||= L.imageOverlay(`${DIR}${m.img}`, radar.limites, { pane: 'lluvia', opacity: 0 }).addTo(map);
    frames.forEach((l, i) => l.setOpacity(i === at ? strength / 100 : 0));
    const last = at === list.length - 1, min = Math.max(0, Math.round((Date.now() - Date.parse(m.t)) / 6e4)), range = bar.querySelector('.radar-hour input');
    range.max = list.length - 1; range.value = at; range.setAttribute('aria-valuetext', hour(m.t)); bar.querySelector('.radar-hour b').textContent = hour(m.t);
    bar.querySelector('.rain-now').innerHTML = `<span>Radar</span> <b>${hour(m.t)}</b>`;
    bar.querySelector('.rain-when').innerHTML = `${last && min > 60 ? '<strong>Radar atrasado</strong>' : `<span>${last ? 'Lo último medido' : 'Medido'}</span>`}: <b>${min < 120 ? `hace ${min} min` : when(m.t)}</b> · <span class="rain-gap"><i></i><span>sin radar</span></span> · ${SOURCE.caida}`
      + '<br><span>En valles y montaña puede llover aunque aquí no salga.</span>';
  }
  function play() {
    if (timer) { stop(); return; }
    radar.imagenes.forEach((m, i) => { frames[i] ||= L.imageOverlay(`${DIR}${m.img}`, radar.limites, { pane: 'lluvia', opacity: 0 }).addTo(map); });
    const b = bar.querySelector('.radar-play'), end = radar.imagenes.length - 1; b.innerHTML = PAUSE; b.setAttribute('aria-label', 'Parar');
    let wait = 0;
    if (at === end) showRadar(0);
    timer = setInterval(() => { if (at < end) showRadar(at + 1); else if (++wait > 2) { wait = 0; showRadar(0); } }, 600); // se para un momento en la última
  }
  const getRadar = () => fetch(`${DIR}radar.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((r) => (r?.imagenes?.length ? r : null)).catch(() => null);
  function openRadar() {
    showRadar(radar.imagenes.length - 1); setCredit(CREDIT.radar);
    clearInterval(poll);
    poll = setInterval(async () => { // con el panel abierto, la imagen nueva entra sola
      if (document.hidden || timer) return;
      const next = await getRadar();
      if (kind !== 'radar' || bar.hidden || timer || !next || next.imagenes.at(-1).t === radar.imagenes.at(-1).t) return;
      const last = at === radar.imagenes.length - 1, t = radar.imagenes[at].t;
      frames.forEach((l) => map.removeLayer(l)); frames = []; radar = next;
      showRadar(last ? next.imagenes.length - 1 : Math.max(0, next.imagenes.findIndex((m) => m.t === t)));
    }, 5 * 6e4);
  }
  function choose(next) {
    kind = next; bar.dataset.capa = kind;
    bar.querySelectorAll('[data-capa]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.capa === kind)));
    bar.querySelectorAll('[data-de]').forEach((x) => { x.hidden = x.dataset.de !== kind; });
    clearRadar();
    if (kind !== 'viento') { turn++; arrows?.set(null); }
    if (kind === 'radar') { layers.forEach((l) => map.removeLayer(l)); layers = []; layer = null; openRadar(); }
    else if (kind === 'viento') showWind(nearest(info.viento.mapas, Date.now()));
    else show('p72');
  }
  const scale = (list, unit, de) => `<div class="rain-scale" data-de="${de}">${list.map(([v, c]) => `<span><i style="background:${c}"></i>${v}</span>`).join('')}<em>${unit}</em></div>`;
  function build() {
    const group = (tipo, name) => {
      const list = info.mapas.filter((m) => m.tipo === tipo && SHORTCUTS.includes(m.horas));
      return list.length ? `<div class="rain-g" role="group" aria-label="${name}"><span>${name}</span>${list.map((m) => `<button type="button" data-id="${m.id}" aria-pressed="false">${label(m.horas)}</button>`).join('')}</div>` : '';
    };
    const v = info.viento?.mapas?.length ? info.viento : null, press = (key, list) => list.map(([id, name]) => `<button type="button" data-${key}="${id}" aria-pressed="false">${name}</button>`).join('');
    bar.innerHTML = `${v || radar ? `<div class="rain-tabs" role="group" aria-label="Lluvia y viento">${press('capa', [['lluvia', 'Lluvia'], ...(radar ? [['radar', 'Radar']] : []), ...(v ? [['viento', 'Viento']] : [])])}</div>` : ''}
      <div data-de="lluvia"><div class="rain-pick">${group('caida', 'Ya caída')}${group('prevista', 'Prevista')}</div>
        <label class="rain-fade rain-days"><span>Días</span><input type="range" min="0" step="1"><b></b></label></div>
      ${v ? `<div data-de="viento"><div class="rain-pick"><div class="rain-g" role="group" aria-label="Viento">${press('viento', WIND)}</div><div class="rain-g" role="group" aria-label="Hora">${press('en', AHEAD)}</div></div>
        <label class="rain-fade wind-hour"><span>Hora</span><input type="range" min="0" step="1" max="${v.mapas.length - 1}"><b></b></label></div>` : ''}
      ${radar ? `<div data-de="radar" class="radar-row"><button type="button" class="radar-play" aria-label="Reproducir">${PLAY}</button><label class="rain-fade radar-hour"><span>Hora</span><input type="range" min="0" step="1"><b></b></label></div>` : ''}
      ${scale(info.escala, 'mm', 'lluvia')}${radar ? scale(radar.escala.map(([k, c]) => [k.toLocaleString(window.RG_LANG || 'es'), c]), 'mm/h', 'radar') : ''}${v ? scale(v.escala.map(([k, c]) => [mph() ? Math.round(k * 0.621371) : k, c]), mph() ? 'mph' : 'km/h', 'viento') : ''}
      <label class="rain-fade rain-strength"><span>Intensidad</span><input type="range" min="20" max="100" step="5" value="${strength}"></label>
      <div class="rain-foot"><p class="rain-when"></p><button type="button" class="rain-fold" aria-expanded="true"><span class="rain-now"></span><span class="rain-hide">Ocultar</span>${CHEVRON}</button></div>`;
    bar.querySelector('.rain-fold').addEventListener('click', () => fold(!folded));
    bar.querySelector('.rain-days input').addEventListener('input', (e) => show(info.mapas.filter((m) => m.tipo === bar.dataset.tipo)[e.target.value]?.id));
    bar.querySelector('.wind-hour input')?.addEventListener('input', (e) => showWind(Number(e.target.value)));
    bar.querySelector('.radar-hour input')?.addEventListener('input', (e) => { stop(); showRadar(Number(e.target.value)); });
    bar.querySelector('.radar-play')?.addEventListener('click', play);
    const range = bar.querySelector('.rain-strength input');
    range.addEventListener('input', () => { strength = Number(range.value); layer?.setOpacity(strength / 100); frames[at]?.setOpacity(kind === 'radar' ? strength / 100 : 0); });
    range.addEventListener('change', () => { try { localStorage.setItem(KEY, String(strength)); } catch { /* sin almacenamiento */ } });
    bar.addEventListener('click', (e) => { const b = e.target.closest('button'), d = b?.dataset; if (!d) return;
      if (d.id) show(d.id); else if (d.capa) choose(d.capa); else if (d.viento) { wind = d.viento; showWind(at); } else if (d.en) showWind(nearest(info.viento.mapas, Date.now() + d.en * 36e5));
    });
  }
  async function toggle() {
    const open = bar.hidden;
    fold(false); // al volver a poner la lluvia, la tira sale entera
    bar.hidden = !open; btn.setAttribute('aria-expanded', String(open)); document.body.classList.toggle('rain-on', open);
    if (!open) { clearRadar(); layers.forEach((l) => map.removeLayer(l)); layers = []; layer = null; turn++; arrows?.set(null); setCredit(''); return; }
    if (!info) {
      bar.innerHTML = '<p class="rain-when" role="status">Cargando…</p>';
      [info, radar] = await Promise.all([fetch(`${DIR}index.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null), getRadar()]);
      if (!info?.mapas?.length) { info = null; bar.innerHTML = '<p class="rain-when" role="status">No se ha podido cargar el mapa de lluvia y viento. Inténtalo más tarde.</p>'; return; }
      build();
    }
    else if (radar) radar = (await getRadar()) || radar; // al volver a abrir, lo último
    if (!bar.hidden) choose((kind === 'viento' && !info.viento?.mapas?.length) || (kind === 'radar' && !radar) ? 'lluvia' : kind);
  }
  btn.addEventListener('click', toggle);
}
