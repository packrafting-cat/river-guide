// /ajustes/: preferencias de cada usuario (en este navegador).
import { getSettings, setSettings, exportData, importData, clearData, DEFAULTS } from './settings.js?v=3';
import { currentZone, zonesOf } from './zonas.js';
import { casillasWait } from './silueta.js?v=1';
import { pushSettings, pushState, setFollow } from './push.js?v=3';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const box = $('#ajustes');
let index = [];

const radio = (name, value, options, cur) => options.map(([v, l]) => `<label class="aj-opt"><input type="radio" name="${name}" value="${v}"${String(cur) === String(v) ? ' checked' : ''}> ${l}</label>`).join('');
const check = (name, label, on, hint = '') => `<label class="aj-opt"><input type="checkbox" name="${name}"${on ? ' checked' : ''}> ${label}${hint ? ` <small>${hint}</small>` : ''}</label>`;

/** Países y regiones de la guía. El elegido sale siempre, aunque la lista de tramos no haya llegado: si no, al guardar se perdería. */
function placeOptions({ place }) {
  const list = (all, cur) => [...new Set([cur, ...all].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')).map((x) => `<option${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('');
  return { pais: list(index.map((x) => x.c), place.pais), region: list(index.filter((x) => x.c === place.pais || (x.cs || []).includes(place.pais)).flatMap(zonesOf), currentZone(place.region, place.pais)) };
}

function render() {
  const s = getSettings();
  box.innerHTML = `
  <form id="aj-form">
    <section class="aj-card"><h2>🗺️ Mapa</h2>
      <h3>Tipo de mapa</h3><div class="aj-row">${radio('base', '', [['topo', 'Topográfico'], ['esri', 'Topográfico claro (Esri)'], ['osm', 'Callejero'], ['sat', 'Satélite']], s.base)}</div>
      <h3>Capas que se ven al abrir</h3><div class="aj-row">${check('layer-puntos', 'Puntos de inicio', s.layers.includes('puntos'))}${check('layer-trazados', 'Trazados (GPS o cauce)', s.layers.includes('trazados'))}${check('layer-caudales', 'Caudal actual en el cauce', s.layers.includes('caudales'))}${check('layer-vueltas', '↻ Vueltas de las rutas circulares', s.layers.includes('vueltas'))}${check('slalom', 'Canales de slalom', s.slalom)}</div>
      <h3>Con el mapa alejado</h3><div class="aj-row aj-col">${check('cluster', 'Agrupar tramos cercanos en un número', s.cluster)}</div>
      <h3>Vista al abrir el mapa</h3><div class="aj-row">${radio('view', '', [['default', 'La de siempre (Europa)'], ['last', 'La última que miré'], ['location', 'Mi ubicación'], ['place', 'Un país o región']], s.view)}</div>
      <div class="aj-row aj-place"${s.view === 'place' ? '' : ' hidden'}>
        <label>País <select name="pais"><option value="">—</option>${placeOptions(s).pais}</select></label>
        <label>Región <select name="region"><option value="">Todo el país</option>${placeOptions(s).region}</select></label>
      </div>
      <h3>Filtros fijos</h3><div class="aj-row aj-col">
        <label class="aj-opt">Dificultad máxima <select name="maxGrade"><option value="0"${s.maxGrade == 0 ? ' selected' : ''}>Todas</option><option value="4"${s.maxGrade == 4 ? ' selected' : ''}>Hasta grado IV (ocultar V o más)</option><option value="3"${s.maxGrade == 3 ? ' selected' : ''}>Hasta grado III</option><option value="2"${s.maxGrade == 2 ? ' selected' : ''}>Hasta grado II</option></select></label>
        ${check('onlyAT', 'Ver solo aguas tranquilas (AT)', s.onlyAT)}
        ${check('showUnverified', 'Mostrar también los tramos sin verificar', s.showUnverified)}
      </div>
    </section>

    <section class="aj-card"><h2>📄 Fichas</h2>
      <h3>Al pulsar un tramo en el mapa</h3><div class="aj-row">${radio('click', '', [['panel', 'Abrir el panel lateral'], ['page', 'Ir a la ficha completa']], s.click)}</div>
      <h3>Previsión meteorológica</h3><div class="aj-row">${radio('weather', '', [['openmeteo', 'Open-Meteo <small>(tabla de 7 días)</small>'], ['windy', 'Windy <small>(mapa de lluvia y viento)</small>']], s.weather)}</div>
      <h3>Ocultar estos bloques</h3><div class="aj-row">${check('hide-meteo', 'Meteo', s.hide.meteo)}${check('hide-perfil', 'Perfil altimétrico', s.hide.perfil)}${check('hide-galeria', 'Galería', s.hide.galeria)}${check('hide-comunidad', 'Valoraciones', s.hide.comunidad)}${check('hide-apoyo', '«¿Te ha sido útil?»', s.hide.apoyo)}</div>
    </section>

    <section class="aj-card"><h2>📏 Unidades e idioma</h2>
      <h3>Distancias</h3><div class="aj-row">${radio('dist', '', [['km', 'Kilómetros'], ['mi', 'Millas']], s.units.dist)}</div>
      <h3>Temperatura</h3><div class="aj-row">${radio('temp', '', [['c', '°C'], ['f', '°F']], s.units.temp)}</div>
      <h3>Caudal</h3><div class="aj-row">${radio('flow', '', [['m3', 'm³/s'], ['cfs', 'cfs (pies³/s)']], s.units.flow)}</div>
      <h3>Idioma</h3><div class="aj-row"><select disabled><option>Castellano</option></select> <small>Inglés, catalán, francés e italiano, próximamente.</small></div>
      <h3>Tema</h3><div class="aj-row">${radio('theme', '', [['light', 'Claro'], ['dark', 'Oscuro'], ['auto', 'Automático (según el sistema)']], s.theme)}</div>
    </section>

    <section class="aj-card"><h2>💬 Comunidad</h2>
      <label class="aj-opt aj-col">Nombre o alias para tus valoraciones <input name="alias" maxlength="60" value="${esc(s.alias)}" placeholder="Opcional"></label>
      <h3 id="mis-packrafts">🛶 Mis packrafts</h3><div class="aj-row aj-boats" id="aj-boats">${casillasWait()}</div>
      <small>Solo se guarda en este navegador. <a href="/material/#packrafts">Ver los modelos</a> · ¿Falta el tuyo? <a href="mailto:info@packrafting.cat?subject=${encodeURIComponent('The River Guide · falta mi packraft')}">Avísanos</a>.</small>
    </section>
  </form>

  <section class="aj-card"><h2>🔔 Avisos</h2><div id="aj-push">${casillasWait()}</div></section>

  <section class="aj-card"><h2>💾 Tus datos</h2>
    <p>${hasAccount() ? 'Tus ajustes, favoritos y tramos seguidos están en tu cuenta: los tendrás en cualquier dispositivo en el que entres.' : 'Todo (ajustes, favoritos, valoraciones y votos) se guarda solo en este navegador. Con una cuenta, tus ajustes y favoritos te siguen en todos tus dispositivos. Sin ella, copia tu código y pégalo en el otro.'}</p>
    <div class="aj-row"><button type="button" class="btn" id="aj-export">Copiar mi código</button> <button type="button" class="btn" id="aj-import">Pegar un código</button> <button type="button" class="btn" id="aj-reset">Restablecer ajustes</button> <button type="button" class="btn danger" id="aj-clear">Borrar todo</button></div>
    <p class="aj-msg" id="aj-msg" role="status"></p>
  </section>`;
  bind();
  renderPush();
  renderBoats(s.boats || []);
}

// Una casilla por modelo, con el icono de la marca si lo tiene. Los destacados (columna «Orden» de la hoja)
// ocupan toda la línea y llevan enlace al producto y, si lo hay, al artículo del blog.
function boatOption(b, on) {
  const icon = b.icon ? `<img src="${esc(b.icon)}" alt="" width="20" height="20" style="object-fit:contain;border-radius:4px" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
  const label = `<label class="aj-opt"><input type="checkbox" name="boat" value="${esc(b.id)}"${on ? ' checked' : ''}> ${icon}${esc(b.name)}</label>`;
  if (b.order == null) return label;
  const link = (href, text) => (href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${text}</a>` : '');
  const links = [link(b.web, 'Web'), link(b.blog, 'Blog')].filter(Boolean).join(' · ');
  return `<div style="flex:1 0 100%;display:flex;flex-wrap:wrap;gap:2px 12px;align-items:center">${label}${links ? `<small>${links}</small>` : ''}</div>`;
}

// «Mis packrafts»: casillas con los modelos de /data/material.json (pestaña «Packrafts» de la hoja).
async function renderBoats(mine) {
  const box = $('#aj-boats');
  if (!box) return;
  try {
    const { boats = [] } = await (await fetch('/data/material.json')).json();
    box.innerHTML = boats.length
      ? boats.map((b) => boatOption(b, mine.includes(b.id))).join('')
      : 'Todavía no hay modelos en la lista.';
  } catch { box.textContent = 'No se pudo cargar la lista de packrafts.'; }
}

function read(f) {
  const s = getSettings();
  const fd = new FormData(f);
  const layers = ['puntos', 'trazados', 'caudales', 'vueltas'].filter((l) => f[`layer-${l}`].checked);
  return {
    base: fd.get('base') || s.base,
    layers: layers.length ? layers : ['puntos'],
    view: fd.get('view') || 'default',
    place: { pais: fd.get('pais') || '', region: fd.get('region') || '' },
    maxGrade: Number(fd.get('maxGrade') || 0),
    onlyAT: f.onlyAT.checked, showUnverified: f.showUnverified.checked, cluster: f.cluster.checked, slalom: f.slalom.checked,
    click: fd.get('click') || 'panel',
    weather: fd.get('weather') || 'openmeteo',
    hide: { meteo: f['hide-meteo'].checked, perfil: f['hide-perfil'].checked, galeria: f['hide-galeria'].checked, comunidad: f['hide-comunidad'].checked, apoyo: f['hide-apoyo'].checked },
    units: { dist: fd.get('dist') || 'km', temp: fd.get('temp') || 'c', flow: fd.get('flow') || 'm3' },
    theme: fd.get('theme') || 'light',
    alias: (fd.get('alias') || '').toString().trim(),
    boats: f.querySelector('[name=boat]') ? fd.getAll('boat') : (s.boats || []),
  };
}

const hasAccount = () => { try { return !!localStorage.getItem('rg-con-cuenta'); } catch { return false; } };
function msg(t) { $('#aj-msg').textContent = t; }
function flash() { const n = $('#aj-saved'); n.hidden = false; clearTimeout(flash.t); flash.t = setTimeout(() => { n.hidden = true; }, 1500); }

function bind() {
  const f = $('#aj-form');
  f.addEventListener('change', (e) => {
    const prevPais = getSettings().place.pais;
    const s = setSettings(read(f));
    // Las capas del mapa también se recuerdan aparte: se actualizan para que el mapa las use ya.
    try { localStorage.setItem('rg-capa', s.layers.join(',')); } catch { /* nada */ }
    flash();
    if (e.target.name === 'view' || (e.target.name === 'pais' && s.place.pais !== prevPais)) render();
  });
  f.addEventListener('input', (e) => { if (e.target.name === 'alias') { setSettings(read(f)); flash(); } });
  $('#aj-export').onclick = async () => {
    const code = exportData();
    try { await navigator.clipboard.writeText(code); msg('Código copiado. Pégalo en /ajustes/ del otro dispositivo («Pegar un código»).'); } catch { prompt('Copia este código:', code); }
  };
  $('#aj-import').onclick = () => {
    const code = prompt('Pega aquí tu código:');
    if (!code) return;
    try { const n = importData(code); msg(`Importados ${n} datos. Recargando…`); setTimeout(() => location.reload(), 800); } catch { msg('El código no es válido.'); }
  };
  $('#aj-reset').onclick = () => { setSettings(DEFAULTS); try { localStorage.removeItem('rg-capa'); localStorage.removeItem('rg-view'); } catch { /* nada */ } render(); msg('Ajustes restablecidos.'); };
  $('#aj-clear').onclick = () => {
    if (hasAccount()) { msg('Lo que ves está en tu cuenta. Para borrarlo solo de aquí, cierra antes la sesión en el menú de tu cuenta.'); return; }
    if (!confirm('¿Borrar todos tus datos de The River Guide en este navegador (ajustes, favoritos, valoraciones guardadas y votos)? No se puede deshacer.')) return;
    const n = clearData(); render(); msg(`Borrados ${n} datos de este navegador.`);
  };
}

async function renderPush() {
  const el = $('#aj-push');
  const [st] = await Promise.all([pushState().catch(() => ({ follows: [] })), indexReady]);
  const name = (id) => { const x = index.find((s) => s.id === id); return x ? `${x.r} · ${x.s}` : id; };
  el.innerHTML = `
    <div id="aj-topics"></div>
    <h3>Tramos que sigo ${st.follows?.length ? `<small>(${st.follows.length})</small>` : ''}</h3>
    ${st.follows?.length ? `<ul class="aj-follows">${st.follows.map((id) => `<li><a href="/?t=${encodeURIComponent(id)}">${esc(name(id))}</a> <button type="button" class="btn-link" data-unfollow="${esc(id)}">Dejar de seguir</button></li>`).join('')}</ul>` : '<p class="muted">No sigues ningún tramo. Pulsa «🔔 Seguir» en la ficha de un tramo para recibir un aviso cuando cambie.</p>'}`;
  await pushSettings($('#aj-topics'));
  el.querySelectorAll('[data-unfollow]').forEach((b) => { b.onclick = async () => { b.disabled = true; await setFollow(b.dataset.unfollow, false).catch(() => {}); location.reload(); }; });
}

// Los ajustes están en el navegador: se pintan sin esperar. La lista de tramos solo hace falta para los países y para los nombres de los que sigues.
const indexReady = fetch('/data/index.json').then((r) => r.json()).then((l) => {
  index = l;
  const f = $('#aj-form'), o = placeOptions(getSettings());
  for (const k of ['pais', 'region']) { const [first] = f[k].options; f[k].innerHTML = first.outerHTML + o[k]; }
}).catch(() => {});
render();
