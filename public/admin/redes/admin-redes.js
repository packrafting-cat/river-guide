// Publicar y programar en Instagram y Facebook. La cola la lleva la API (functions/api/redes/).
import { api as request, gate } from '/admin/session.js?v=1';
import { draw } from '/admin/mensajes/redes.js?v=4';
import { pack } from '/js/a-redes.js?v=1';
import { KINDS, MAX, NETS, STATUS, STEPS, sectionText, sizeOf } from './redes-modelo.js?v=1';

const $ = (s) => document.querySelector(s), form = $('#form'), f = form.elements;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const btn = (cls, text, onclick) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; };
const src = (id) => `/api/redes/imagen/${id}.jpg`;
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
let data = { posts: [] }, editing = null, pics = [], busy = 0, index = null;

function say(text, err) { const m = $('#msg'); m.textContent = text || ''; m.className = `msg${err ? ' err' : ''}`; m.hidden = !text; }
const fail = (t) => { $('#err').textContent = t || ''; $('#err').hidden = !t; };
async function api(path = '', method = 'GET', body) {
  let r;
  const jpeg = body instanceof Blob;
  try { r = await request(`/api/redes${path}`, { method, headers: body ? { 'content-type': jpeg ? 'image/jpeg' : 'application/json' } : {}, body: body && (jpeg ? body : JSON.stringify(body)) }); } catch { throw Error('Sin conexión. Vuelve a intentarlo.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(r.status === 401 ? 'La sesión había terminado. Repite el cambio.' : j.error || `Error ${r.status}`);
  return j;
}
/** Botones que llaman a la API: se apagan mientras tanto y enseñan el error arriba. */
const act = (cls, text, fn) => btn(cls, text, async (ev) => { const b = ev.currentTarget; b.disabled = true; say(''); try { await fn(); } catch (e) { say(e.message, true); } finally { b.disabled = false; } });
const plus = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const when = (at) => { if (!at) return ''; const [d, h] = at.split('T'), t = data.now.slice(0, 10), name = d === t ? 'hoy' : d === plus(t, 1) ? 'mañana' : new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' }); return `${name} a las ${h}`; };

// ---------------------------------------------------------------- cuenta de Meta
function paintAccount() {
  const box = $('#link'), a = data.account; box.replaceChildren(); box.hidden = !!a;
  $('#who').replaceChildren();
  if (a) {
    $('#who').append(`Conectada: ${[a.page, a.instagram && `@${a.instagram}`].filter(Boolean).join(' y ')}${a.instagram ? '' : ' (sin Instagram)'}. `, act('soft', 'Desconectar', async () => {
      if (!confirm('¿Desconectar la cuenta? Lo programado no saldrá hasta que la vuelvas a conectar.')) return;
      await api('/conexion', 'DELETE'); await load(); say('Cuenta desconectada.');
    }));
    return;
  }
  if (data.choose.length) {
    box.append(el('h2', '', '¿Qué página es la de la asociación?'));
    const acts = el('div', 'acts'); acts.append(...data.choose.map((p) => act('', `${p.name}${p.instagram ? ` · @${p.instagram}` : ' · sin Instagram'}`, async () => { await api('/elegir', 'POST', { page: p.id }); await load(); say('Cuenta conectada.'); })));
    box.append(acts); return;
  }
  box.append(el('h2', '', 'Falta conectar Instagram y Facebook'), el('p', 'hint', data.configured ? 'Hasta entonces puedes guardar borradores, pero no se publica nada.' : 'Falta crear la app de Meta y poner META_APP_ID y META_APP_SECRET en Cloudflare. Hasta entonces puedes guardar borradores, pero no se publica nada.'));
  if (data.configured) box.append(act('ok', 'Conectar con Facebook', async () => { location.href = (await api('/conectar', 'POST', {})).url; }));
}
/** Al volver de Meta. El código solo sirve una vez: se quita de la dirección. */
async function back() {
  const q = new URLSearchParams(location.search);
  if (!q.has('state')) return;
  history.replaceState(null, '', location.pathname);
  if (!q.get('code')) { say('No se ha conectado: en Meta no se ha dado permiso.', true); return; }
  say('Conectando…');
  try { const r = await api('/vuelta', 'POST', { code: q.get('code'), state: q.get('state') }); say(r.account ? 'Cuenta conectada.' : ''); } catch (e) { say(e.message, true); }
}

// ---------------------------------------------------------------- lista
const ORDER = ['sending', 'error', 'late', 'scheduled', 'draft', 'done'];
function item(p) {
  const card = el('article', `card item ${p.status}`), pic = p.imgs[0] ? Object.assign(el('img'), { src: src(p.imgs[0]), alt: '', loading: 'lazy' }) : el('i'), acts = el('div', 'acts'), many = p.kind === 'story' && p.imgs.length > 1;
  pic.onerror = () => pic.replaceWith(el('i')); // las imágenes de lo publicado se borran al cabo de un mes
  const head = el('div'), title = el('b', '', `${STATUS[p.status]}${p.at && p.status !== 'draft' ? ` · ${when(p.at)}` : ''}`), nets = p.nets.map((n) => NETS[n]).join(' y ');
  head.append(title, el('p', 'hint', `${KINDS[p.kind]}${p.imgs.length > 1 ? ` de ${p.imgs.length} fotos` : ''}${nets ? ` · ${nets}` : ''}`));
  if (p.text) head.append(el('p', 'txt', p.text));
  const lines = el('div');
  if (['sending', 'error', 'done'].includes(p.status)) for (const s of p.sends) {
    const row = el('p', s.status === 'error' || s.status === 'check' ? 'bad' : 'hint', `${NETS[s.net]}${many ? ` ${s.idx + 1}` : ''}: ${s.error || STEPS[s.status]}`);
    if (s.url) { const a = el('a', '', 'Verla'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; row.append(' · ', a); }
    if (s.status === 'check') row.append(' ', act('soft', 'Sí ha salido', () => clear(p, s, true)), act('soft', 'No ha salido', () => clear(p, s, false)));
    lines.append(row);
  }
  const started = p.sends.some((s) => ['publishing', 'done', 'check'].includes(s.status));
  if (['draft', 'scheduled', 'late', 'error'].includes(p.status) && !started) acts.append(btn('', 'Editar', () => open(p)));
  if (p.status === 'scheduled') acts.append(act('soft', 'Cancelar', async () => { await api(`/${p.id}/cancelar`, 'POST', {}); await load(); say('Cancelada. Queda como borrador.'); }));
  if (p.status === 'error' && !p.sends.some((s) => s.status === 'check')) acts.append(act('', 'Volver a intentarlo', async () => { await api(`/${p.id}/reintentar`, 'POST', {}); await push(p.id); }));
  if (!['sending', 'scheduled'].includes(p.status)) acts.append(act('no', p.status === 'done' ? 'Quitar de la lista' : 'Borrar', async () => { if (!confirm(p.sends.some((s) => s.status === 'done') ? '¿Quitarla de esta lista? En Instagram y Facebook sigue publicada.' : '¿Borrarla? No se puede deshacer.')) return; await api(`/${p.id}`, 'DELETE'); if (editing === p.id) close(); await load(); }));
  card.append(pic, head, lines, acts); return card;
}
const clear = async (p, s, out) => { await api(`/${p.id}/aclarar`, 'POST', { net: s.net, idx: s.idx, out }); await load(); };
function render() {
  const posts = [...data.posts].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (a.status === 'scheduled' ? a.at.localeCompare(b.at) : b.updated.localeCompare(a.updated)));
  $('#list').replaceChildren(...(posts.length ? posts.map(item) : [el('p', 'hint', 'Todavía no hay publicaciones.')]));
}
async function load() { data = await api(); $('#panel').hidden = false; paintAccount(); render(); }
/** Da los pasos ahora, sin esperar a la próxima pasada automática. Si se cierra la página, sigue sola. */
async function push(id) {
  say('Publicando… Puedes cerrar esta página: sigue sola.');
  for (let i = 0; i < 40; i++) {
    const { pending } = await api('/enviar', 'POST', { id });
    await load();
    const p = data.posts.find((x) => x.id === id);
    if (p?.status === 'done') { say('Publicada.'); return; }
    if (p?.status !== 'sending' && p?.status !== 'scheduled') { say('No ha salido del todo. Abajo tienes el motivo.', true); return; }
    await new Promise((ok) => setTimeout(ok, pending ? 1200 : 3000));
  }
  say('Está tardando. Sigue sola: vuelve en unos minutos.');
}

// ---------------------------------------------------------------- formulario
const kind = () => f.kind.value;
function paint() {
  const story = kind() === 'story', n = f.text.value.trim().length;
  $('#pics').replaceChildren(...pics.map((p, i) => {
    const d = el('div', 'pic'), img = Object.assign(el('img'), { src: src(p), alt: `Foto ${i + 1}` }), del = btn('del', '×', () => { pics.splice(i, 1); paint(); });
    del.setAttribute('aria-label', `Quitar la foto ${i + 1}`); d.append(img, del);
    if (i) { const a = btn('first', '←', () => { pics.splice(i - 1, 0, pics.splice(i, 1)[0]); paint(); }); a.setAttribute('aria-label', `Adelantar la foto ${i + 1}`); d.append(a); }
    return d;
  }));
  $('#words').hidden = story; $('#count').textContent = `${n} / ${MAX.text}`; $('#count').className = n > MAX.text ? 'bad' : '';
  $('#pichint').textContent = busy ? 'Preparando las fotos…' : pics.length ? `¿Se reconoce a alguien? Pídele permiso.${story && pics.length > 1 ? ' Cada foto sale como una historia, por orden.' : ''}${story ? ' Las historias programadas no llevan el adhesivo «Enlace».' : ''}` : story ? 'Cada foto sale como una historia.' : `Hasta ${MAX.imgs} fotos. La primera marca la forma de todas.`;
  form.querySelectorAll('.acts button[value]').forEach((b) => { b.disabled = busy > 0 || (b.value !== 'draft' && !data.account); });
}
function open(p) {
  editing = p?.id || null; pics = [...(p?.imgs || [])];
  const t = data.now.slice(0, 10), [day, hour] = (p?.at && p.at > data.now ? p.at : data.now.slice(11) < '19:30' ? `${t}T20:00` : `${plus(t, 1)}T20:00`).split('T');
  f.kind.value = p?.kind || 'post'; f.text.value = p?.text || ''; f.link.value = p?.link || ''; f.day.value = day; f.day.min = t; f.hour.value = hour;
  for (const c of form.querySelectorAll('[name=net]')) c.checked = (p ? p.nets : Object.keys(NETS)).includes(c.value);
  fail(''); $('#finder').hidden = true; $('#bysection').setAttribute('aria-expanded', 'false'); form.hidden = false; $('#new').hidden = $('#from').hidden = true; paint(); form.scrollIntoView({ block: 'start' });
}
function close() { form.hidden = true; $('#new').hidden = $('#from').hidden = false; editing = null; pics = []; history.replaceState(null, '', location.pathname); }

const loadImg = (url) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = url; });
/** Sube un lienzo y lo añade. */
async function add(cv) { const { id } = await api('/imagen', 'POST', await pack(cv)); if (!pics.includes(id)) pics.push(id); }
/** Rellena w × h con la foto, centrada. */
async function addPhoto(img) {
  // En un carrusel, Instagram recorta todas a la forma de la primera.
  const first = kind() === 'post' && pics[0] && await loadImg(src(pics[0])), [w, h] = first ? sizeOf('post', first.naturalWidth, first.naturalHeight) : sizeOf(kind(), img.naturalWidth, img.naturalHeight);
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), k = Math.max(w / img.naturalWidth, h / img.naturalHeight), x = cv.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(img, (w - img.naturalWidth * k) / 2, (h - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
  await add(cv);
}
async function work(fn) { busy++; fail(''); paint(); try { await fn(); } catch (e) { fail(e.message); } finally { busy--; paint(); } }
$('#files').onchange = (ev) => {
  const files = [...ev.target.files]; ev.target.value = '';
  work(async () => {
    for (const file of files) {
      if (pics.length >= MAX.imgs) { fail(`Caben ${MAX.imgs} fotos.`); break; }
      const url = URL.createObjectURL(file), img = await loadImg(url);
      if (img) await addPhoto(img); else fail(`No se ha podido abrir «${file.name}». Prueba con JPG o PNG.`);
      URL.revokeObjectURL(url);
    }
  });
};

// ---- desde un tramo: su foto con el nombre escrito, y el texto con sus datos
$('#bysection').onclick = async (ev) => {
  const box = $('#finder'); box.hidden = !box.hidden; ev.currentTarget.setAttribute('aria-expanded', String(!box.hidden));
  if (box.hidden) return;
  $('#q').focus();
  try { index ||= await fetch('/data/index.json').then((r) => r.json()); } catch { fail('No se han podido cargar los tramos.'); }
};
$('#q').oninput = () => {
  const words = plain($('#q').value).split(/\s+/).filter(Boolean);
  $('#found').replaceChildren(...(words.length && index ? index.filter((s) => { const t = plain(`${s.r} ${s.s} ${s.rg}`); return words.every((w) => t.includes(w)); }).slice(0, 6) : []).map((s) => { const li = el('li'); li.append(btn('', `${s.r} · ${s.s}`, () => useSection(s.id))); return li; }));
};
$('#q').onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
const useSection = (id) => work(async () => {
  if (pics.length >= MAX.imgs) throw Error(`Caben ${MAX.imgs} fotos.`);
  const s = await fetch(`/data/sections/${id}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!s) throw Error('No se ha podido cargar el tramo.');
  const photo = /^https:\/\/lh3\.googleusercontent\.com\//.test(s.image || '') ? await loadImg(`/api/resumen/foto?${new URLSearchParams({ u: s.image })}`) : null, cv = document.createElement('canvas');
  draw(cv, { photo, focus: { x: 0.5, y: 0.5 }, move: { x: 0, y: 0, z: 1 }, shape: kind(), title: `${s.river}: ${s.section}` });
  await add(cv);
  if (!f.text.value.trim()) f.text.value = sectionText(s);
  if (!f.link.value.trim()) f.link.value = `/t/${s.id}/`;
  $('#finder').hidden = true; $('#bysection').setAttribute('aria-expanded', 'false'); $('#q').value = ''; $('#found').replaceChildren();
  if (!photo) fail('Este tramo no tiene una foto que se pueda usar: la imagen sale sin ella.');
});

form.addEventListener('input', (e) => { if (e.target.id !== 'q') paint(); });
form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const action = ev.submitter?.value;
  if (!action || busy) return;
  const nets = [...form.querySelectorAll('[name=net]:checked')].map((c) => c.value);
  if (action === 'now' && !confirm(`¿Publicar ahora en ${nets.map((n) => NETS[n]).join(' y ') || 'redes'}?`)) return;
  await work(async () => {
    const at = f.day.value && f.hour.value ? `${f.day.value}T${f.hour.value.slice(0, 5)}` : '';
    const { post } = await api(editing ? `/${editing}` : '', editing ? 'PUT' : 'POST', { kind: kind(), nets, text: f.text.value, link: f.link.value, imgs: pics, at, action });
    close(); await load();
    if (action === 'now') push(post.id).catch((e) => say(e.message, true));
    else say(action === 'draft' ? 'Borrador guardado.' : `Programada para ${when(post.at)}. Sale con unos minutos de margen.`);
  });
});
$('#new').onclick = () => open();
$('#cancel').onclick = close;

gate('redes', async () => {
  const id = Number(new URLSearchParams(location.search).get('id'));
  await back();
  try { await load(); } catch (e) { say(e.message, true); return; }
  const p = id && data.posts.find((x) => x.id === id);
  if (p?.status === 'draft') open(p);
  if (data.posts.some((x) => x.status === 'sending')) setInterval(() => { if (form.hidden && !document.hidden) load().catch(() => {}); }, 20000);
});
