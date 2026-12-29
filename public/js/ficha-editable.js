// Ficha de tramo editable «en sitio»: se ve como quedará y cada apartado se edita directamente
// (lo que ves es lo que se guarda). La usan /proponer/ (colaboradores) y /admin/propuestas/ (validación).
// Con pick = true, el embarque y el desembarque se marcan en el mapa (rutas sin GPX).
import { mountPicker } from '/js/point-picker.js?v=2';
import { sourceList } from '/js/puntos-fuentes.js?v=4';
import { durationText } from '/js/gpx-stats.js?v=2';
import { TRANSPORT, splitTransport } from '/js/tramo-info.js?v=24';
import { CHARACTER, CHARACTER_KEYS, tagPicker, cleanTags } from '/js/caracter.js?v=1';
import { countryPicker, countryLabel, canonicalCountry } from '/js/paises.js?v=4';
import { ownFields, ownRange, rangeText } from '/js/rango.js?v=1';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const TRANSPORTS = {
  'Dos coches': 'Dos coches (lanzadera)', 'Packraft Solo': 'Vuelta a pie u otros medios', 'Packraft trek': 'Con aproximación a pie',
  'Packraft MultiDay': 'Travesía de varios días', Bikeraft: 'Bikerafting (la bici en el bote)', 'Raft+Bike': 'Vuelta en bici',
  BusRafting: 'Autobús', Trainrafting: 'Tren', Avioneta: 'Avioneta', Autostop: 'Autostop', 'Patinete-Packraft': 'Patinete',
};
export const GRADES = ['I', 'I-II', 'II', 'II-III', 'III', 'III-IV', 'IV', 'IV-V', 'V', 'AT (aguas tranquilas)'];
const WATER = { river: 'Río', lake: 'Lago o embalse', sea: 'Mar' };

// Apartados de texto: [campo, título, ayuda (lo que se ve cuando está vacío)]
const BLOCKS = [
  ['description', 'Descripción', 'Cómo es el tramo en 2–4 frases: el río, el paisaje, el carácter, para quién es…'],
  ['highlights', '⚠️ Rápidos, peligros y puntos de interés', 'Rápidos con nombre, pasos a portear, presas, sifones, árboles, puntos de interés… separados por «;»'],
  ['logistics', '🚐 Logística y cómo llegar', 'Lanzadera, aparcamiento, permisos, alquiler, transporte público…'],
  ['lodging', '⛺ Dónde dormir', 'Camping, refugio, zona de acampada…'],
  ['food', '🍽️ Dónde comer', 'Bares o restaurantes cerca del embarque o del desembarque'],
  ['activities', '🥾 Actividades complementarias', 'Rutas a pie, cuevas, baños, visitas…'],
  ['park', '🅿️ Furgo o autocaravana', 'Dónde dormir en furgo (Park4Night u otros)'],
  ['localContact', '🤝 Club, guías o contacto local', 'Clubs, empresas o guías de la zona (no pongas datos de particulares)'],
];
const LINKS = [['wikilocUrl', 'Wikiloc'], ['photosUrl', 'Álbum de fotos'], ['videoUrl', 'Vídeo'], ['blogUrl', 'Artículo o crónica']];

const stars = (n) => [1, 2, 3, 4, 5].map((i) => `<button type="button" class="pf-star${i <= n ? ' on' : ''}" data-star="${i}" aria-label="${i} estrellas">★</button>`).join('');

function editable(field, value, ph, { tag = 'span', cls = '', multi = false } = {}) {
  return `<${tag} class="pf-ed${multi ? ' multi' : ''} ${cls}" data-f="${field}" data-ph="${esc(ph)}" contenteditable="plaintext-only" spellcheck="true">${esc(value || '')}</${tag}>`;
}
function select(field, value, options, ph) {
  const opts = Array.isArray(options) ? options.map((o) => [o, o]) : Object.entries(options);
  const known = opts.some(([v]) => v === value);
  return `<select class="pf-sel" data-f="${field}"><option value="">${esc(ph)}</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(l)}</option>`).join('')}${value && !known ? `<option selected>${esc(value)}</option>` : ''}</select>`;
}

/** Casillas de transporte: se pueden marcar varias. attr: atributo con el nombre del campo. */
export function transportPicker(value, attr) {
  const on = splitTransport(value);
  const all = [...Object.keys(TRANSPORT), ...on.filter((x) => !TRANSPORT[x])];
  return `<div class="tp" role="group" aria-label="Transporte" data-multi ${attr}>${all.map((k) => `<label class="tp-i"><input type="checkbox" value="${esc(k)}"${on.includes(k) ? ' checked' : ''}><span aria-hidden="true">${TRANSPORT[k]?.[0] || '🚐'}</span> <span>${esc(TRANSPORTS[k] || k)}</span></label>`).join('')}</div>`;
}
export const readMulti = (el) => [...el.querySelectorAll('input:checked')].map((x) => x.value).join(', ');

function profileSvg(track) {
  const pts = track.filter((p) => p[2] != null);
  if (pts.length < 10) return '';
  let km = 0; const xs = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dla = (b[0] - a[0]) * 111.2, dlo = (b[1] - a[1]) * 111.2 * Math.cos((a[0] * Math.PI) / 180);
    km += Math.hypot(dla, dlo); xs.push(km);
  }
  const es = pts.map((p) => p[2]);
  const lo = Math.min(...es), hi = Math.max(...es), W = 600, H = 110;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${((xs[i] / km) * W).toFixed(1)},${(H - 8 - ((p[2] - lo) / Math.max(1, hi - lo)) * (H - 20)).toFixed(1)}`).join('');
  return `<svg class="pf-prof" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Perfil de altitud de ${Math.round(hi)} a ${Math.round(lo)} m"><path d="${d}L${W},${H}L0,${H}Z" class="pf-prof-a"/><path d="${d}" class="pf-prof-l"/></svg>
  <p class="pf-prof-t"><span>${Math.round(es[0])} m</span><span>${km.toFixed(1)} km</span><span>${Math.round(es[es.length - 1])} m</span></p>`;
}

const fmtH = (h) => (h == null ? '–' : `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')} min`);

const sourcesHtml = (f) => sourceList(f).map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a></li>`).join('');

/** Pinta la ficha en root. Devuelve { get() → campos, set(campos), completeness() }. */
export function mountFicha(root, { fields = {}, stats = null, track = [], admin = false, onChange = () => {}, storyTitle = '📝 Texto original de quien aporta la ruta', storyPh = 'Cuéntanos la ruta con tus palabras: la IA puede convertirlo en la ficha. Esto no se publica tal cual.', changed = null, pick = false, center = null, ranges = [] } = {}) {
  const f = { ...fields };
  // Circular: lo que diga la ficha y, en una ruta nueva sin decirlo, lo que se ve en el GPX o en los puntos (menos de 300 m).
  const ends = [f.startLat, f.startLon, f.endLat, f.endLon].map((v) => (v ? Number(v) : NaN));
  const near = ends.every(Number.isFinite) && Math.hypot(ends[2] - ends[0], (ends[3] - ends[1]) * Math.cos((ends[0] * Math.PI) / 180)) * 111.2 < 0.3;
  const loop = f.loop ? f.loop === 's' : !changed && (stats ? !!stats.loop : near);
  const days = stats?.days?.length > 1 ? stats.days : null;
  root.innerHTML = `<article class="pf">
    <p class="pf-crumbs">${editable('country', countryLabel(f.country), 'País')} › ${editable('region', f.region, 'Región')} › ${editable('area', f.area, 'Zona o comarca')}</p>
    <h2 class="pf-title">${editable('river', f.river, 'Río')} <span class="pf-dot">·</span> ${editable('section', f.section, 'Embarque – Desembarque')}</h2>
    <div class="pf-facts">
      <label><span>Dificultad</span>${select('difficulty', f.difficulty, GRADES, 'Elige…')}</label>
      <label><span>Distancia</span><span class="pf-num">${editable('km', f.km, 'km')} km</span></label>
      <div class="pf-fact"><span>Recorrido</span><label class="pf-loop"><input type="checkbox" data-f="loop"${loop ? ' checked data-was' : ''}> <span>↻ Ruta circular</span></label><small>Empieza y acaba casi en el mismo sitio.</small></div>
      <label><span>Duración</span>${editable('duration', f.duration, 'p. ej. 3 h o 3 días')}</label>
      <div class="pf-fact pf-wide"><span>Lanzadera / logística</span><small>Puedes marcar varios</small>${transportPicker(f.transport, 'data-f="transport"')}</div>
      ${CHARACTER_KEYS.map((k) => `<div class="pf-fact pf-wide"><span>${CHARACTER[k].label}</span><small>Puedes marcar varios</small>${tagPicker(k, f[k], `data-f="${k}"`)}</div>`).join('')}
      <label><span>Agua</span>${select('water', f.water || 'river', WATER, 'Elige…')}</label>
      ${admin && !changed ? `<label><span>Fecha del descenso</span><input class="pf-in" type="${/^\d{4}(-\d{2})?$/.test(f.date || '') ? 'text' : 'date'}" data-f="date" value="${esc(f.date || '')}"></label>` : ''}
      <div class="pf-fact" role="group" aria-label="Aguas bravas"><span>Aguas bravas</span><span class="pf-stars" data-stars="ratingWW">${stars(Number(f.ratingWW) || 0)}</span></div>
      <div class="pf-fact" role="group" aria-label="Paisaje"><span>Paisaje</span><span class="pf-stars" data-stars="ratingScenery">${stars(Number(f.ratingScenery) || 0)}</span></div>
    </div>
    <div class="pf-mapwrap">${pick ? '<div id="pf-pick"></div>' : '<div class="pf-map" id="pf-map"></div>'}${profileSvg(track)}</div>
    ${stats ? `<p class="pf-calc">Calculado del GPX: <b>${stats.km} km</b>${stats.ele ? ` · de ${stats.ele.start ?? '–'} m a ${stats.ele.end ?? '–'} m` : ''}${stats.drop != null && !stats.loop ? ` · desnivel ${stats.drop} m` : ''}${stats.gradient != null ? ` · pendiente media ${stats.gradient} m/km` : ''}${stats.movingHours ? ` · ${fmtH(stats.movingHours)} en movimiento` : ''}${stats.speed ? ` · ${stats.speed} km/h` : ''}${stats.loop ? ' · <b>ruta circular</b>' : ''}</p>` : ''}
    <div class="pf-points">
      <div><b>🟢 Embarque</b>${editable('putIn', f.putIn, 'Nombre del embarque')}<small data-coords="start">${esc(f.startLat || '')}${f.startLat ? ', ' : ''}${esc(f.startLon || '')}</small></div>
      <div><b>🔴 Desembarque</b>${editable('takeOut', f.takeOut, 'Nombre del desembarque')}<small data-coords="end">${esc(f.endLat || '')}${f.endLat ? ', ' : ''}${esc(f.endLon || '')}</small></div>
    </div>
    ${days ? `<section class="pf-block"><h3>🗓️ Etapas (del GPX)</h3><table class="pf-days"><thead><tr><th>Día</th><th>Fecha</th><th>Km</th><th>En movimiento</th><th>Total</th></tr></thead><tbody>${days.map((d, i) => `<tr><td>${i + 1}</td><td>${esc(d.date)}</td><td>${d.km}</td><td>${fmtH(d.movingHours)}</td><td>${fmtH(d.hours)}</td></tr>`).join('')}</tbody></table></section>` : ''}
    ${BLOCKS.map(([k, t, ph]) => `<section class="pf-block"><h3>${t}</h3>${editable(k, f[k], ph, { tag: 'div', multi: true })}</section>`).join('')}
    <section class="pf-block"><h3>💧 Caudal</h3><div class="pf-grid">
      <label><span>Medidor o estación</span>${editable('gauge', f.gauge, 'Nombre o enlace de la estación de aforo')}</label></div></section>
    <section class="pf-block" id="rango" style="scroll-margin-top:70px"><h3>🌊 Rango de caudal</h3>
      <p class="pf-calc">Con cuánta agua se baja, según ese medidor. Rellena los cuatro valores y di de dónde salen. En m³/s o, si el medidor da el nivel, con «m» o «cm».</p>
      ${ranges.length ? `<p class="pf-calc"><span>Ya hay rangos de otras fuentes. El tuyo no los borra: se guarda aparte.</span>${ranges.map((r) => `<br><b>${esc(r.src)}</b>: <span>${esc(rangeText(r))}</span>`).join('')}</p>` : ''}<div class="pf-grid">
      <label><span>Mínimo</span>${editable('flowMin', f.flowMin, 'm³/s')}</label>
      <label><span>Ideal desde</span>${editable('flowGoodMin', f.flowGoodMin, 'm³/s')}</label>
      <label><span>Ideal hasta</span>${editable('flowGoodMax', f.flowGoodMax, 'm³/s')}</label>
      <label><span>Máximo</span>${editable('flowMax', f.flowMax, 'm³/s')}</label>
      <label><span>De dónde sale</span>${editable('flowSource', f.flowSource, 'Tu experiencia, una guía o una web')}</label></div></section>
    <section class="pf-block"><h3>🔗 Enlaces</h3><div class="pf-grid">${LINKS.map(([k, l]) => `<label><span>${l}</span>${editable(k, f[k], 'https://…')}</label>`).join('')}</div></section>
    <section class="pf-block" id="pf-sources"${f.sources ? '' : ' hidden'}><h3>📚 Fuentes</h3><ul class="pf-src">${sourcesHtml(f)}</ul></section>
    ${stats?.wpts?.length ? `<section class="pf-block"><h3>📍 Puntos del GPX</h3><p class="pf-wpts">${stats.wpts.map((w) => esc(w.name)).join(' · ')}</p></section>` : ''}
    <section class="pf-block pf-story"><h3>${esc(storyTitle)}</h3>${editable('story', f.story, storyPh, { tag: 'div', multi: true })}</section>
    ${admin ? `<section class="pf-block pf-private"><h3>🔒 Notas privadas (no se publican)</h3>${editable('privateNotes', f.privateNotes, 'Notas solo para el equipo')}</section>` : ''}
  </article>`;

  const read = () => {
    root.querySelectorAll('[data-f]').forEach((el) => {
      // «n» solo si se ha quitado: sin marcar y sin haberlo estado, no se dice nada.
      const v = el.type === 'checkbox' ? (el.checked ? 's' : 'was' in el.dataset ? 'n' : '') : 'multi' in el.dataset ? readMulti(el) : el.matches('input, select') ? el.value : el.textContent.replace(/\u00a0/g, ' ').trim();
      if (v) f[el.dataset.f] = el.dataset.f === 'country' ? canonicalCountry(v) : v; else delete f[el.dataset.f];
    });
    return f;
  };
  const mark = () => {
    if (!changed) return;
    root.querySelectorAll('[data-f]').forEach((el) => { const box = el.closest('label, .pf-block, .pf-points > div') || el; box.classList.toggle('pf-changed', changed(el.dataset.f, f)); });
    root.querySelectorAll('[data-stars]').forEach((el) => el.closest('.pf-fact')?.classList.toggle('pf-changed', changed(el.dataset.stars, f)));
  };
  // Las estrellas no van dentro de un <label> ni se vuelven a crear al pulsar: en Safari (iPhone) el toque pasaba a la primera.
  const paintStars = (box) => box.querySelectorAll('.pf-star').forEach((b) => b.classList.toggle('on', Number(b.dataset.star) <= (Number(f[box.dataset.stars]) || 0)));
  root.addEventListener('input', () => { read(); mark(); onChange(f); });
  root.addEventListener('change', () => { read(); mark(); onChange(f); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.pf-star');
    if (!b) return;
    const box = b.closest('[data-stars]');
    const n = Number(b.dataset.star);
    const cur = Number(f[box.dataset.stars]) || 0;
    const v = cur === n ? 0 : n;
    if (v) f[box.dataset.stars] = String(v); else delete f[box.dataset.stars];
    paintStars(box);
    mark();
    onChange(f);
  });

  countryPicker(root.querySelector('[data-f="country"]'));
  const pointOf = (k) => (f[`${k}Lat`] && f[`${k}Lon`] && Number.isFinite(+f[`${k}Lat`]) && Number.isFinite(+f[`${k}Lon`]) ? [+f[`${k}Lat`], +f[`${k}Lon`]] : null);
  const showCoords = () => { for (const k of ['start', 'end']) { const el = root.querySelector(`[data-coords="${k}"]`); if (el) el.textContent = (pointOf(k) || []).join(', '); } };
  let picker = null;
  if (pick) {
    picker = mountPicker(root.querySelector('#pf-pick'), { start: pointOf('start'), end: pointOf('end'), track, wpts: stats?.wpts || [], center,
      onChange: (p) => {
        for (const k of ['start', 'end']) if (p[k]) { f[`${k}Lat`] = String(p[k][0]); f[`${k}Lon`] = String(p[k][1]); }
        showCoords(); mark(); onChange(f);
      } });
  } else if (window.L && track.length) { // Mapa con el track y los puntos de embarque y desembarque.
    const map = L.map(root.querySelector('#pf-map'), { scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap, SRTM | OpenTopoMap' }).addTo(map);
    const line = L.polyline(track.map((p) => [p[0], p[1]]), { color: '#1565c0', weight: 4 }).addTo(map);
    map.fitBounds(line.getBounds(), { padding: [20, 20] });
    const mk = (lat, lon, color, kl, kn) => {
      if (!Number.isFinite(+lat)) return;
      const m = L.circleMarker([+lat, +lon], { radius: 8, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 }).addTo(map);
      m.bindTooltip(kl === 'startLat' ? 'Embarque' : 'Desembarque');
      return m;
    };
    mk(f.startLat, f.startLon, '#2e7d32', 'startLat');
    mk(f.endLat, f.endLon, '#c62828', 'endLat');
    for (const w of stats?.wpts || []) L.circleMarker([w.lat, w.lon], { radius: 4, color: '#f9a825' }).bindTooltip(w.name).addTo(map);
    setTimeout(() => map.invalidateSize(), 50);
  }
  setTimeout(mark, 0);
  return {
    get: read,
    set(nf) { Object.assign(f, nf); for (const [k, v] of Object.entries(nf)) { const el = root.querySelector(`[data-f="${k}"]`); if (!el) continue; if (el.type === 'checkbox') { el.checked = v === 's'; if (v) el.dataset.was = ''; } else if (CHARACTER[k]) { el.outerHTML = tagPicker(k, v, `data-f="${k}"`); f[k] = cleanTags(k, v); } else if ('multi' in el.dataset) { el.outerHTML = transportPicker(v, `data-f="${k}"`); f[k] = splitTransport(v).join(', '); } else if (el.matches('input, select')) { if (el.tagName === 'SELECT' && v && ![...el.options].some((o) => o.value === v)) el.add(new Option(v, v)); el.value = v; } else el.textContent = k === 'country' ? countryLabel(v) : v; }
      root.querySelectorAll('[data-stars]').forEach((box) => { if (box.dataset.stars in nf) paintStars(box); });
      if ('sources' in nf) { const b = root.querySelector('#pf-sources'); b.hidden = !nf.sources; b.querySelector('ul').innerHTML = sourcesHtml(f); }
      if (['startLat', 'startLon', 'endLat', 'endLon'].some((k) => k in nf)) { showCoords(); picker?.set({ start: pointOf('start'), end: pointOf('end') }); }
      mark(); onChange(f); },
    lookAt: (p) => picker?.lookAt(p),
    access: (l) => picker?.access(l),
    completeness() {
      const need = ['river', 'section', 'country', 'region', 'difficulty', 'km', 'transport', 'putIn', 'takeOut', 'description', 'highlights']
        .filter((k) => k !== 'transport' || !(f.loop === 's' && ['lake', 'sea'].includes(f.water))); // una vuelta por el agua no lleva lanzadera
      const ok = need.filter((k) => f[k]);
      return { ok: ok.length, total: need.length, missing: need.filter((k) => !f[k]) };
    },
  };
}

/** Campos iniciales a partir de lo calculado del GPX. */
export function fieldsFromStats(stats, extra = {}) {
  const days = stats.days?.length || 0;
  return {
    km: String(stats.km).replace('.', ','),
    startLat: String(stats.start[0]), startLon: String(stats.start[1]), endLat: String(stats.end[0]), endLon: String(stats.end[1]),
    date: stats.dateStart || '',
    duration: days > 1 ? `${days} días` : durationText(stats.movingHours),
    transport: days > 1 ? 'Packraft MultiDay' : '',
    days: days > 1 ? String(days) : '',
    ...extra,
  };
}

/** Nombres legibles de los campos (para avisos de lo que falta). */
export const LABELS = { riverType: 'tipo de río', boatType: 'tipo de kayak', supply: 'suministro del río', park: 'furgo', localContact: 'contacto local', lodging: 'dónde dormir', food: 'dónde comer', activities: 'actividades', gauge: 'medidor', flowMin: 'caudal mínimo', flowGoodMin: 'caudal ideal desde', flowGoodMax: 'caudal ideal hasta', pointsFrom: 'origen de los puntos', sources: 'fuentes', flowMax: 'caudal máximo', flowSource: 'fuente del rango', wikilocUrl: 'Wikiloc', photosUrl: 'fotos', videoUrl: 'vídeo', blogUrl: 'blog', duration: 'duración', basin: 'cuenca', area: 'zona', ratingWW: 'aguas bravas', ratingScenery: 'paisaje', water: 'agua', startLat: 'latitud del embarque', startLon: 'longitud del embarque', endLat: 'latitud del desembarque', endLon: 'longitud del desembarque', loop: 'ruta circular', river: 'río', section: 'nombre del tramo', country: 'país', region: 'región', difficulty: 'dificultad', km: 'distancia', category: 'tipo de ruta', transport: 'logística', putIn: 'embarque', takeOut: 'desembarque', description: 'descripción', highlights: 'rápidos y peligros' };

/** Rangos de las demás fuentes, para enseñarlos junto al formulario. */
export const otherRanges = (s) => (s?.flow?.ranges || []).filter((r) => r !== ownRange(s.flow));

/** Campos editables a partir de la ficha publicada (/data/sections/<id>.json). */
export function sectionToFields(s) {
  const ex = s.extra || {}, l = s.links || {}, fl = s.flow || {};
  const num = (v) => (v == null || v === '' ? '' : String(v).replace('.', ','));
  const f = {
    river: s.river, section: s.section, country: s.country, region: s.region, area: s.area, basin: s.basin,
    putIn: s.putIn, takeOut: s.takeOut, km: num(s.km), duration: s.duration, difficulty: s.grade, category: s.category, transport: s.transport, riverType: s.riverType, boatType: s.boatType, supply: s.supply,
    water: s.kind === 'lake' ? 'lake' : s.kind === 'sea' ? 'sea' : 'river',
    ratingWW: s.ratingWW ? String(Math.round(s.ratingWW)) : '', ratingScenery: s.ratingScenery ? String(Math.round(s.ratingScenery)) : '',
    description: s.description, highlights: s.highlights,
    lodging: ex.stay, food: ex.eat, activities: ex.do, park: ex.park, localContact: ex.contact,
    gauge: fl.gauge, ...ownFields(fl),
    wikilocUrl: l.wikiloc, photosUrl: l.photos, videoUrl: (s.videos || [])[0]?.url || l.video, blogUrl: l.blog,
    startLat: s.start?.[0] != null ? String(s.start[0]) : '', startLon: s.start?.[1] != null ? String(s.start[1]) : '',
    loop: s.track?.loop ? 's' : '',
    endLat: s.end?.[0] != null ? String(s.end[0]) : '', endLon: s.end?.[1] != null ? String(s.end[1]) : '',
  };
  for (const k of Object.keys(f)) if (f[k] == null || f[k] === '' || typeof f[k] === 'object') delete f[k];
  return f;
}

/** Cabecera de la pestaña «Rutas» que corresponde a cada campo (para pasar los cambios a la hoja). */
export const FIELD_HEADERS = {
  river: 'Río', section: 'Tramo', country: 'País', region: 'Región 1', area: 'Región 2', basin: 'Cuenca Hidrográfica',
  putIn: 'Inicio', takeOut: 'Fin', loop: 'Circular', place: 'Ubicación', km: 'km', duration: 'Duración', difficulty: 'river_class', category: 'Categoría',
  transport: 'Transporte', ...Object.fromEntries(CHARACTER_KEYS.map((k) => [k, CHARACTER[k].header])), ratingWW: 'WW', ratingScenery: 'Paisaje', highlights: 'Rapidos, peligros o otros sitios de interés principal',
  description: 'Descripción', lodging: 'Alojamiento recomendado', food: 'Donde comer?', activities: 'Actividades complementarias',
  park: 'Park4Night', localContact: 'Club o contacto local o posibles guías', gauge: 'Medidor', flowMin: 'Caudal Min', flowGoodMin: 'Caudal Ideal Min', flowGoodMax: 'Caudal Ideal Max', flowMax: 'Caudal Max',
  wikilocUrl: 'wikilocUrl', photosUrl: 'photosUrl', videoUrl: 'videoUrl', blogUrl: 'blogURL',
  startLat: 'Latitud_inicio', startLon: 'Longitud_inicio', endLat: 'LatitudFin', endLon: 'LongitudFin',
};

/** Valor tal como va en la hoja (estrellas como ⭐, agua como Riu/Lake/Mar). */
export function sheetValue(k, v) {
  if (k === 'ratingWW' || k === 'ratingScenery') return '⭐'.repeat(Math.max(0, Math.min(5, Number(v) || 0)));
  return v ?? '';
}

/** Campos que cambian entre dos versiones (texto normalizado). */
export function diffFields(before, after, keys = Object.keys(FIELD_HEADERS).concat(['water'])) {
  const n = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const out = {};
  for (const k of keys) if (n(before[k]) !== n(after[k])) out[k] = after[k] ?? '';
  return out;
}
