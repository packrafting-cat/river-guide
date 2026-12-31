// Portada de administración: enseña las herramientas que incluye el papel de cada persona (session.js).
import { can, gate, me } from '/admin/session.js?v=1';
import { mountTeamPush } from '/admin/avisos-equipo.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SHEET = 'https://docs.google.com/spreadsheets/d/1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E/edit';
const REPO = 'https://github.com/packrafting-cat/river-guide';

const SECTIONS = [
  ['Herramientas de la River Guide', [
    { href: '/admin/backlog/', t: 'Backlog', d: 'Tareas del equipo: qué está pendiente, bloqueado o en curso, y quién lo lleva', k: 'backlog', a: 'backlog' },
    { href: '/admin/mensajes/', t: 'Mensajes destacados', d: 'Novedades y avisos que salen flotando al entrar en la web', a: 'mensajes' },
    { href: '/admin/redes/', t: 'Publicar en redes', d: 'Escribir y programar publicaciones e historias de Instagram y Facebook', a: 'redes' },
    { href: '/admin/regalos/', t: 'Regalos y canjes', d: 'Qué se puede conseguir con gotas, cuánto cuesta y qué hay que entregar' },
    { href: '/admin/compras/', t: 'Compras conjuntas', d: 'Proveedores, pedidos del grupo y el enlace para que cada uno añada lo suyo', k: 'compras', a: 'compras' },
    { href: '/admin/galeria/', t: 'Fotos subidas', d: 'Revisar las fotos que suben con la guía, la cuenta de Google donde se guardan y pruebas de subida', a: 'fotos' },
    { href: '/admin/socios/', t: 'Socios e invitaciones', d: 'Invitar a los socios por email, ver antes lo que recibirán y quién ha aceptado', a: 'accesos' },
    { href: '/admin/reconocimientos/', t: 'Reconocimientos', d: 'Marcar quién es socio y conceder Pionero y Socio de honor' },
    { href: '/admin/revision/', t: 'Bandeja de revisión', d: 'Todo lo que envía la comunidad, lo más importante primero', k: 'revision', a: 'comunidad' },
    { href: '/admin/fotos/', t: 'Asistente de fotos', d: 'Elegir imagen destacada y galería de cada tramo', k: 'fotos', a: 'fotos' },
    { href: '/admin/calendario/', t: 'Calendario en papel', d: 'Montar las láminas de 2027 con foto y pie, y sacar el PDF de imprenta', a: 'calendario' },
    { href: '/admin/favoritas/', t: 'Fotos favoritas', d: 'Repasar las fotos de cada año: favoritas, top, candidatas a los calendarios y quién sale', a: 'calendario' },
    { href: '/admin/calendario/explorar/', t: 'Fotos por descensos', d: 'Elegir las fotos del calendario mirando los descensos de cada mes', a: 'calendario' },
    { href: '/admin/calendario/candidatas/', t: 'Candidatas del calendario', d: 'Revisar las fotos de los socios, ver los votos y llevar los pedidos', a: 'calendario' },
    { href: '/admin/gpx/', t: 'GPX de Wikiloc', d: 'Abrir la siguiente descarga y arrastrar los GPX', k: 'gpx', a: 'gpx' },
    { href: '/admin/propuestas/', t: 'Rutas propuestas', d: 'Validar las rutas que aportan colaboradores (GPX + ficha) y pasarlas a la hoja', k: 'propuestas', a: 'propuestas' },
    { href: '/admin/comunidad/', t: 'Comunidad', d: 'Moderar comentarios y revisar correcciones', k: 'comunidad', a: 'comunidad' },
    { href: '/admin/hoja/', t: 'Errores de la hoja', d: 'Filas que no salen en la web o tienen datos por corregir, con propuestas', k: 'hoja', a: 'hoja' },
    { href: '/admin/trazados/', t: 'Trazados y coordenadas', d: 'Tramos sin recorrido y embarques que no cuadran con el GPX', k: 'trazados', a: 'trazados' },
    { href: '/admin/tipos/', t: 'Tipo de río y suministro', d: 'Confirmar cómo es cada río y de dónde viene el agua, donde la ficha no lo dice', k: 'tipos', a: 'hoja' },
    { href: '/admin/medidores/', t: 'Medidores de caudal', d: 'Estaciones por tramo, enlaces genéricos y estaciones propuestas (Hub\'Eau)', k: 'medidores', a: 'hoja' },
    { href: '/admin/fuentes/', t: 'Fuentes externas', d: 'Eaux-Vives, whitewater.guide…: ríos que faltan y enlaces propuestos', k: 'externos', a: 'hoja' },
    { href: '/admin/wwguide/', t: 'Tramos de whitewater.guide', d: 'Qué tienen ellos que nos falte, en todo el mundo, y cuáles queremos', k: 'wwguide', a: 'hoja' },
    { href: '/admin/rivermap/', t: 'Tramos de RiverMap', d: 'Validar en lote los tramos de RiverMap, con semáforo de fiabilidad', k: 'rivermap', a: 'hoja' },
    { href: '/admin/companeros/', t: 'Compañeros de ruta', d: 'Lista de compañeros, quién fue en cada descenso, quién sale en la web y avatares', a: 'companeros' },
    { href: '/admin/estadisticas/', t: 'Estadísticas de visitas', d: 'Visitas, páginas y tramos más vistos, países y procedencia', k: 'stats', a: 'estadisticas' },
    { href: '/admin/accesos/', t: 'Accesos y dispositivos', d: 'Tus dispositivos y, si eres responsable, quién entra y con qué papel' },
  ]],
  ['Páginas públicas para revisar', [
    { href: '/', t: 'Mapa' }, { href: '/tramos/', t: 'Índice de tramos' }, { href: '/rios/', t: 'Ríos A–Z' },
    { href: '/calendario/', t: 'Calendario' }, { href: '/expediciones/', t: 'Expediciones' }, { href: '/companeros/', t: 'Compañeros' }, { href: '/borradores/', t: 'Vota los próximos artículos' },
  ]],
  ['Datos', [
    { href: SHEET + '#gid=198795228', t: 'Hoja de rutas · pestaña Rutas', d: 'La base de datos de la guía', ext: 1 },
    { href: SHEET, t: 'Hoja de rutas · pestaña Expediciones', d: 'Busca la pestaña «Expediciones»', ext: 1 },
    { href: '/data/meta.json', t: 'Estado de la última sincronización', d: 'meta.json', k: 'meta' },
  ], 'hoja'],
  ['Sincronización y publicación', [
    { href: `${REPO}/actions/workflows/sync-data.yml`, t: 'GitHub Actions · sincronizar hoja', d: 'Lanzar a mano con «Run workflow» (force, tracks_max…)', ext: 1 },
    { href: REPO, t: 'Repositorio en GitHub', d: 'packrafting-cat/river-guide', ext: 1 },
    { href: 'https://dash.cloudflare.com/', t: 'Cloudflare Pages', d: 'Despliegues, variables (ADMIN_TOKEN) y base de datos D1', ext: 1 },
  ], 'hoja'],
  ['Blog y otros', [
    { href: 'https://packrafting.exposure.co', t: 'Exposure · administración del blog', d: 'blog.packrafting.cat', ext: 1 },
    { href: 'https://es.wikiloc.com/wikiloc/user.do?id=82727', t: 'Wikiloc · Packrafting.cat', d: 'Perfil con las rutas', ext: 1 },
    { href: 'https://buymeacoffee.com/packrafting', t: 'Buy Me a Coffee', d: 'buymeacoffee.com/packrafting', ext: 1 },
  ], 'hoja'],
];

function render(stats) {
  $('#panel').innerHTML = SECTIONS.map(([h, items, zone]) => [h, !zone || can(zone) ? items.filter((it) => !it.a || can(it.a)) : []]).filter(([, items]) => items.length).map(([h, items]) => `<h2>${esc(h)}</h2><div class="grid">${items.map((it) => {
    const s = it.k ? stats[it.k] : null;
    return `<a class="card${it.ext ? ' ext' : ''}" href="${esc(it.href)}"${it.ext ? ' target="_blank" rel="noopener"' : ''}>${s ? `<span class="n${s.alert ? ' alert' : ''}">${esc(s.n)}</span>` : ''}<b>${esc(it.t)}</b>${it.d ? `<small>${esc(it.d)}</small>` : ''}${s?.sub ? `<br><small>${esc(s.sub)}</small>` : ''}</a>`;
  }).join('')}</div>`).join('');
}

async function load() {
  $('#panel').hidden = false;
  $('#second').hidden = !(me.user.id ? me.user.devices < me.user.max : true);
  if (!me.user.id) $('#second').innerHTML = '<b>Has entrado con el acceso de emergencia.</b> Dura una hora. <a href="/admin/accesos/">Crea o recupera tu passkey</a>';
  render({});
  mountTeamPush($('#push'));
  const j = (u, o) => fetch(u, o).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [com, gpx, wl, picks, meta, fotos, aud, st] = await Promise.all([
    can('comunidad') && j('/api/community/admin'), j('/api/gpx'), j('/data/wikiloc.json', { cache: 'no-store' }),
    j('/api/picks'), j('/data/meta.json', { cache: 'no-store' }), j('/data/fotos.json', { cache: 'no-store' }), j('/data/auditoria.json', { cache: 'no-store' }),
    can('estadisticas') && j('/api/stats?days=7'),
  ]);
  const props = can('propuestas') && await j('/api/propuestas');
  if (me.user.role === 'owner') j('/api/actividad/admin').then((d) => { // solo lo ve el responsable
    if (!d?.totals) return;
    const { today, week, joined } = d.totals, n = (x, one, many) => `<b>${x}</b> ${x === 1 ? one : many}`;
    $('#act').innerHTML = `<span>📊 <b>Actividad</b></span><span>${n(today, 'cuenta activa', 'cuentas activas')} hoy</span><span>${n(week, 'activa', 'activas')} en 7 días</span><span>${n(joined, 'alta nueva', 'altas nuevas')} en 7 días</span><a href="/admin/estadisticas/#account-activity">Ver el detalle</a><a href="/admin/revision/">Últimas aportaciones</a>`;
    $('#act').hidden = false;
  });
  const hoja = can('hoja') && await j('/api/hoja/summary');
  const [tp, dudas] = can('hoja') ? await Promise.all([j('/api/tipos'), j('/admin/tipos/dudas.json', { cache: 'no-store' })]) : [];
  const back = can('backlog') && await j('/api/backlog');
  const buys = can('compras') && await j('/api/compras/admin');
  const stats = {};
  if (buys) {
    const live = buys.buys.filter((b) => b.status === 'open'), wait = buys.buys.filter((b) => b.organizer === buys.me.id).reduce((n, b) => n + b.pending, 0), ask = buys.buys.filter((b) => b.status === 'proposed').length;
    stats.compras = { n: live.length, alert: wait + ask > 0, sub: `${ask ? `${ask} por validar · ` : ''}${live.length === 1 ? '1 abierta' : `${live.length} abiertas`}${wait ? ` · ${wait} piden acceso` : ''}` };
  }
  if (tp && dudas) { const n = dudas.filter((x) => !tp.tipos[x.id]).length; stats.tipos = { n, sub: n ? `${n} tramos por revisar` : 'todo revisado' }; }
  if (back) {
    const c = (st) => back.tasks.filter((t) => t.status === st).length;
    stats.backlog = { n: back.tasks.length - c('done'), sub: `${c('doing')} en curso · ${c('todo')} pendientes · ${c('blocked')} bloqueadas` };
  }
  if (hoja?.total != null) stats.hoja = { n: hoja.total, sub: `${hoja.auto ? `${hoja.auto} corregidas solas · ` : ''}${(hoja.counts['sin-inicio'] || 0) + (hoja.counts['inicio-roto'] || 0)} sin embarque (no salen en la web) · ${hoja.counts['sin-fin'] || 0} sin desembarque` };
  if (com) {
    const fix = (com.correctionsAccepted || []).length, p = com.comments.length + (com.notes || []).length + com.corrections.length + fix + (com.descents || []).length;
    stats.comunidad = { n: p, alert: p > 0, sub: `${com.comments.length + (com.notes || []).length} comentarios y ${com.corrections.length} correcciones${fix ? ` (y ${fix} por aplicar)` : ''} y ${(com.descents || []).length} descensos pendientes · ${com.totals.ratings} valoraciones · ${com.totals.votes} votos` };
  }
  if (props) {
    const by = (st) => props.proposals.filter((x) => x.status === st).length;
    stats.propuestas = { n: by('pending'), alert: by('pending') > 0, sub: `${by('pending')} por revisar · ${by('approved')} aprobadas sin pasar a la hoja · ${by('imported')} en la hoja` };
  }
  if (com && props) {
    const n = (com.hazards || []).length + com.comments.length + (com.notes || []).length + com.corrections.length + (com.correctionsAccepted || []).length + (com.descents || []).length + props.proposals.filter((x) => x.status === 'pending').length;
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
  const wg = can('hoja') && await j('/api/wwguide/summary');
  if (wg?.counts) stats.wwguide = { n: wg.counts.add || 0, sub: `${wg.counts.add || 0} elegidos · ${wg.counts.later || 0} para más tarde · ${wg.counts.discard || 0} descartados` };
  const rm = can('hoja') && await j('/api/rivermap/summary');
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

gate(null, load);
