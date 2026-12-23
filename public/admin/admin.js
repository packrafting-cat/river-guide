// Portada de administración: solo se muestra con la clave de administración (la misma de /admin/fotos/).
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'rg-fotos-v2';
let token = (() => { try { return JSON.parse(localStorage.getItem(KEY))?.token || ''; } catch { return ''; } })();
const saveToken = (t) => { try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); s.token = t; localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* nada */ } };
const auth = () => ({ authorization: `Bearer ${token}` });
const SHEET = 'https://docs.google.com/spreadsheets/d/1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E/edit';
const REPO = 'https://github.com/packrafting-cat/river-guide';

const SECTIONS = [
  ['Herramientas de la River Guide', [
    { href: '/admin/backlog/', t: 'Backlog', d: 'Tareas del equipo: qué está pendiente, bloqueado o en curso, y quién lo lleva', k: 'backlog' },
    { href: '/admin/revision/', t: 'Bandeja de revisión', d: 'Todo lo que envía la comunidad, lo más importante primero', k: 'revision' },
    { href: '/admin/fotos/', t: 'Asistente de fotos', d: 'Elegir imagen destacada y galería de cada tramo', k: 'fotos' },
    { href: '/admin/gpx/', t: 'GPX de Wikiloc', d: 'Abrir la siguiente descarga y arrastrar los GPX', k: 'gpx' },
    { href: '/admin/propuestas/', t: 'Rutas propuestas', d: 'Validar las rutas que aportan colaboradores (GPX + ficha) y pasarlas a la hoja', k: 'propuestas' },
    { href: '/admin/comunidad/', t: 'Comunidad', d: 'Moderar comentarios y revisar correcciones', k: 'comunidad' },
    { href: '/admin/hoja/', t: 'Errores de la hoja', d: 'Filas que no salen en la web o tienen datos por corregir, con propuestas', k: 'hoja' },
    { href: '/admin/trazados/', t: 'Trazados y coordenadas', d: 'Tramos sin recorrido y embarques que no cuadran con el GPX', k: 'trazados' },
    { href: '/admin/medidores/', t: 'Medidores de caudal', d: 'Estaciones por tramo, enlaces genéricos y estaciones propuestas (Hub\'Eau)', k: 'medidores' },
    { href: '/admin/fuentes/', t: 'Fuentes externas', d: 'Eaux-Vives, whitewater.guide…: ríos que faltan y enlaces propuestos', k: 'externos' },
    { href: '/admin/rivermap/', t: 'Tramos de RiverMap', d: 'Validar en lote los tramos de RiverMap, con semáforo de fiabilidad', k: 'rivermap' },
    { href: '/admin/companeros/', t: 'Compañeros de ruta', d: 'Lista de compañeros, quién fue en cada descenso, quién sale en la web y avatares' },
    { href: '/admin/estadisticas/', t: 'Estadísticas de visitas', d: 'Visitas, páginas y tramos más vistos, países y procedencia', k: 'stats' },
  ]],
  ['Páginas públicas para revisar', [
    { href: '/', t: 'Mapa' }, { href: '/tramos/', t: 'Índice de tramos' }, { href: '/rios/', t: 'Ríos A–Z' },
    { href: '/calendario/', t: 'Calendario' }, { href: '/expediciones/', t: 'Expediciones' }, { href: '/companeros/', t: 'Compañeros' }, { href: '/borradores/', t: 'Vota los próximos artículos' },
  ]],
  ['Datos', [
    { href: SHEET + '#gid=198795228', t: 'Hoja de rutas · pestaña Rutas', d: 'La base de datos de la guía', ext: 1 },
    { href: SHEET, t: 'Hoja de rutas · pestaña Expediciones', d: 'Busca la pestaña «Expediciones»', ext: 1 },
    { href: '/data/meta.json', t: 'Estado de la última sincronización', d: 'meta.json', k: 'meta' },
  ]],
  ['Sincronización y publicación', [
    { href: `${REPO}/actions/workflows/sync-data.yml`, t: 'GitHub Actions · sincronizar hoja', d: 'Lanzar a mano con «Run workflow» (force, tracks_max…)', ext: 1 },
    { href: REPO, t: 'Repositorio en GitHub', d: 'packrafting-cat/river-guide', ext: 1 },
    { href: 'https://dash.cloudflare.com/', t: 'Cloudflare Pages', d: 'Despliegues, variables (ADMIN_TOKEN) y base de datos D1', ext: 1 },
  ]],
  ['Blog y otros', [
    { href: 'https://packrafting.exposure.co', t: 'Exposure · administración del blog', d: 'blog.packrafting.cat', ext: 1 },
    { href: 'https://es.wikiloc.com/wikiloc/user.do?id=82727', t: 'Wikiloc · Packrafting.cat', d: 'Perfil con las rutas', ext: 1 },
    { href: 'https://buymeacoffee.com/packrafting', t: 'Buy Me a Coffee', d: 'buymeacoffee.com/packrafting', ext: 1 },
  ]],
];

function render(stats) {
  $('#panel').innerHTML = SECTIONS.map(([h, items]) => `<h2>${esc(h)}</h2><div class="grid">${items.map((it) => {
    const s = it.k ? stats[it.k] : null;
    return `<a class="card${it.ext ? ' ext' : ''}" href="${esc(it.href)}"${it.ext ? ' target="_blank" rel="noopener"' : ''}>${s ? `<span class="n${s.alert ? ' alert' : ''}">${esc(s.n)}</span>` : ''}<b>${esc(it.t)}</b>${it.d ? `<small>${esc(it.d)}</small>` : ''}${s?.sub ? `<br><small>${esc(s.sub)}</small>` : ''}</a>`;
  }).join('')}</div>`).join('');
}

async function load() {
  const ok = token && (await fetch('/api/picks/auth', { headers: auth() }).then((r) => r.ok).catch(() => false));
  $('#conn').className = ok ? 'on' : 'off';
  $('#conn').textContent = ok ? '● Conectado' : '○ Sin conectar';
  $('#lock').hidden = !!ok;
  $('#panel').hidden = !ok;
  $('#keyhint').hidden = !ok;
  if (!ok) { if (token) $('#err').textContent = 'La clave no es correcta.'; return; }
  render({});
  const j = (u, o) => fetch(u, o).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [com, gpx, wl, picks, meta, fotos, aud, st] = await Promise.all([
    j('/api/community/admin', { headers: auth() }), j('/api/gpx'), j('/data/wikiloc.json', { cache: 'no-store' }),
    j('/api/picks'), j('/data/meta.json', { cache: 'no-store' }), j('/data/fotos.json', { cache: 'no-store' }), j('/data/auditoria.json', { cache: 'no-store' }),
    j('/api/stats?days=7', { headers: auth() }),
  ]);
  const props = await j('/api/propuestas', { headers: auth() });
  const hoja = await j('/api/hoja/summary', { headers: auth() });
  const back = await j('/api/backlog', { headers: auth() });
  const stats = {};
  if (back) {
    const c = (st) => back.tasks.filter((t) => t.status === st).length;
    stats.backlog = { n: back.tasks.length - c('done'), sub: `${c('doing')} en curso · ${c('todo')} pendientes · ${c('blocked')} bloqueadas` };
  }
  if (hoja?.total != null) stats.hoja = { n: hoja.total, sub: `${hoja.auto ? `${hoja.auto} corregidas solas · ` : ''}${(hoja.counts['sin-inicio'] || 0) + (hoja.counts['inicio-roto'] || 0)} sin embarque (no salen en la web) · ${hoja.counts['sin-fin'] || 0} sin desembarque` };
  if (com) {
    const p = com.comments.length + com.corrections.length + (com.descents || []).length;
    stats.comunidad = { n: p, alert: p > 0, sub: `${com.comments.length} comentarios y ${com.corrections.length} correcciones y ${(com.descents || []).length} descensos pendientes · ${com.totals.ratings} valoraciones · ${com.totals.votes} votos` };
  }
  if (props) {
    const by = (st) => props.proposals.filter((x) => x.status === st).length;
    stats.propuestas = { n: by('pending'), alert: by('pending') > 0, sub: `${by('pending')} por revisar · ${by('approved')} aprobadas sin pasar a la hoja · ${by('imported')} en la hoja` };
  }
  if (com && props) {
    const n = com.comments.length + com.corrections.length + (com.descents || []).length + props.proposals.filter((x) => x.status === 'pending').length;
    stats.revision = { n, alert: n > 0, sub: n ? 'por revisar' : 'todo revisado' };
  }
  if (gpx && wl) {
    const saved = Object.keys(gpx.gpx || {});
    const left = wl.filter((x) => !saved.includes(x.w)).length;
    stats.gpx = { n: left, sub: `${saved.length} GPX guardados · ${left} rutas pendientes` };
  }
  if (picks) {
    const n = Object.keys(picks.picks || {}).length;
    // Igual que el asistente: los tramos «saltados» solo se guardan en este navegador (localStorage).
    let local = {};
    try { local = JSON.parse(localStorage.getItem('rg-fotos-v2')) || {}; } catch { /* sin almacenamiento */ }
    const key = (f) => f.id || `fila-${f.row}`;
    const open = Array.isArray(fotos) ? fotos.filter((f) => !picks.picks[key(f)] && !local.picks?.[key(f)]) : null;
    const skipped = open ? open.filter((f) => local.skipped?.[key(f)]).length : 0;
    const pend = open ? open.length - skipped : null;
    stats.fotos = { n: pend ?? n, sub: `${n} tramos con fotos elegidas${pend != null ? ` · ${pend} por elegir` : ''}${skipped ? ` · ${skipped} saltados (en este navegador)` : ''}` };
  }
  const ext = await j('/data/externos.json', { cache: 'no-store' });
  if (ext?.at) stats.externos = { n: (ext.eauxvives?.proposals?.length || 0) + (ext.wwguide?.proposals?.length || 0), sub: `Eaux-Vives: ${ext.eauxvives?.missing?.length ?? '–'} ríos sin alta · ${ext.eauxvives?.proposals?.length ?? '–'} recorridos propuestos · whitewater.guide: ${ext.wwguide?.proposals?.length ?? '–'} propuestas` };
  const rm = await j('/api/rivermap/summary', { headers: auth() });
  if (rm) {
    const c = rm.counts, ok = (c.add || 0) + (c.same || 0) + (c.variant || 0);
    stats.rivermap = { n: ok, sub: `${ok} validados · ${rm.pending} esperando a la hoja · ${c.later || 0} para más tarde · ${c.discard || 0} descartados` };
  }
  if (aud?.gauges) stats.medidores = { n: aud.gauges.missing, sub: `${aud.gauges.withGauge} con medidor · ${aud.gauges.missing} sin medidor · ${(aud.gauges.generic?.length || 0) + (aud.gauges.unknown?.length || 0)} sin estación concreta` };
  if (aud) stats.trazados = { n: aud.counts.missing, sub: `${aud.counts.track} con trazado (${aud.counts.gps} GPS) · ${aud.counts.missing} sin trazado · ${aud.counts.issues} no cuadran` };
  if (st) {
    const v = st.web?.totals?.visits;
    stats.stats = { n: v ?? st.tramos?.total ?? '', sub: `Últimos 7 días: ${v != null ? `${v} visitas · ` : 'Web Analytics sin conectar · '}${st.tramos?.total ?? 0} fichas abiertas` };
  }
  if (meta) stats.meta = { n: meta.counts?.sections ?? '', sub: `Generado: ${new Date(meta.generatedAt).toLocaleString('es-ES')} · hoja modificada: ${meta.sourceModified ? new Date(meta.sourceModified).toLocaleString('es-ES') : '–'}` };
  render(stats);
}

$('#unlock').addEventListener('click', () => {
  const t = prompt('Clave de administración (la variable ADMIN_TOKEN de Cloudflare):', token || '');
  if (t == null) return;
  token = t.trim(); saveToken(token); load();
});
$('#conn').addEventListener('click', () => $('#unlock').click());
load();
