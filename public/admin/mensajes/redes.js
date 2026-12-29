// «Preparar para redes»: el texto y la imagen de un mensaje, listos para publicar a mano en cada red.
import { inLang } from '/js/mensajes-modelo.js?v=4';
import { cropRect } from './recorte-modelo.js?v=1';
import { can } from '/admin/session.js?v=1';
import { toNets } from '/js/a-redes.js?v=1';
import { NETS, SIZES, TONGUES, coverRect, lengthOf, netText, netUrl, tongues } from './redes-modelo.js?v=1';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const btn = (cls, text, onclick) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; };
const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const font = (w, px) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
const fromSaved = (r) => (r ? { text: r.text || null, langs: r.langs, words: r.words, move: { ...r.move } } : {});
const slug = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'mensaje';

function wrap(g, text, width) {
  const lines = [];
  for (const w of text.split(/\s+/)) { const next = lines.length ? `${lines.at(-1)} ${w}` : w; if (lines.length && g.measureText(next).width <= width) lines[lines.length - 1] = next; else lines.push(w); }
  return lines;
}
/** La imagen de la red. En la historia, el título deja libres los bordes que tapa Instagram. */
export function draw(canvas, { photo, focus, move, shape, title }) {
  const [W, H] = SIZES[shape], g = canvas.getContext('2d'); canvas.width = W; canvas.height = H;
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0b2230'); bg.addColorStop(0.6, '#0d4f6c'); bg.addColorStop(1, '#0d6f6a');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (photo) { const c = coverRect(photo.width, photo.height, W, H, focus, move); g.drawImage(photo, c.sx, c.sy, c.sw, c.sh, 0, 0, W, H); }
  if (!title) return;
  const pad = 72, base = H - (shape === 'story' ? 400 : shape === 'wide' ? 64 : 84);
  let px = shape === 'wide' ? 60 : 84, lines;
  do { px -= 4; g.font = font(800, px); lines = wrap(g, title, W - pad * 2); } while (px > 44 && lines.length > (shape === 'wide' ? 2 : 4));
  const lh = px * 1.16, top = base - 56 - lines.length * lh;
  if (photo) { const v = g.createLinearGradient(0, Math.max(0, top - 260), 0, base); v.addColorStop(0, 'rgba(6,20,30,0)'); v.addColorStop(0.55, 'rgba(6,20,30,.72)'); v.addColorStop(1, 'rgba(6,20,30,.88)'); g.fillStyle = v; g.fillRect(0, 0, W, H); }
  g.fillStyle = '#fff'; lines.forEach((l, i) => g.fillText(l, pad, top + px + i * lh));
  g.fillStyle = '#9fe3dc'; g.font = font(700, 30); g.fillText('The River Guide · packrafting.cat', pad, base);
}

/** save(net, done) → apunta en qué red se ha publicado · keep(net, datos, imagen) → lo deja listo. Las dos devuelven el mensaje. */
export async function openNets(m, { save, keep, day }) {
  const has = tongues(m), state = Object.fromEntries(Object.entries(NETS).map(([k, n]) => [k, { langs: has.filter((l) => ['es', 'ca', 'en'].includes(l)), text: null, words: n.words, move: { x: 0, y: 0, z: 1 }, ...fromSaved(m.listas?.[k]) }]));
  let net = 'instagram', photo = null, focus, file = null, turn = 0;
  const d = el('dialog', 'rd'), h = el('h2', '', 'Preparar para redes'), msg = el('p', 'rd-msg'), canvas = el('canvas');
  h.id = 'rd-t'; d.setAttribute('aria-labelledby', 'rd-t'); msg.setAttribute('role', 'status'); canvas.setAttribute('role', 'img');
  const group = (cls, label) => { const g = el('div', cls); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label); return g; };
  const tabs = group('rd-tabs', 'Red social'), langs = group('rd-chips', 'Idiomas'), look = group('rd-chips', 'Imagen');
  const area = el('textarea'), count = el('span'), under = el('p', 'rd-under'), story = el('p', 'rd-story'), text = el('div', 'rd-text');
  area.rows = 10; area.setAttribute('aria-label', 'Texto de la publicación'); under.append(count); text.append(area, under, story);
  const x = btn('rd-x', '×', () => d.close()); x.setAttribute('aria-label', 'Cerrar');

  // Lo guardado y lo que hay en pantalla, para saber si queda algo por guardar.
  const mix = (s) => JSON.stringify([net === 'historia' ? '' : s.text, s.langs, s.words, s.move.x, s.move.y, s.move.z]), clean = () => !!m.listas?.[net] && mix(state[net]) === mix(fromSaved(m.listas[net]));
  const say = (t) => { msg.textContent = t; };
  const copy = async (t, ok) => { try { await navigator.clipboard.writeText(t); say(ok); } catch { area.select(); say('No se ha podido copiar: selecciona el texto y cópialo a mano.'); } };
  const main = () => state[net].langs[0], url = () => netUrl(m, net, main());

  // ---- imagen
  const words = btn('', 'Título', () => { state[net].words = !state[net].words; paint(); }); words.title = 'Escribir el título en la imagen';
  const frame = el('div', 'rd-frame'), sliders = {}, framing = btn('', 'Encuadre', () => { frame.hidden = !frame.hidden; framing.setAttribute('aria-expanded', String(!frame.hidden)); });
  frame.hidden = true; framing.setAttribute('aria-expanded', 'false');
  for (const [k, name, min, max] of [['z', 'Zoom', 100, 300], ['x', 'Horizontal', -100, 100], ['y', 'Vertical', -100, 100]]) {
    const l = el('label', '', name), i = el('input'); Object.assign(i, { type: 'range', min, max }); i.oninput = () => { state[net].move[k] = i.value / 100; image(); }; l.append(i); frame.append(l); sliders[k] = i;
  }
  look.append(words, framing);
  function image() {
    const s = state[net], n = ++turn, title = inLang(m, main()).title; file = null; go.disabled = down.disabled = true; status();
    canvas.setAttribute('aria-label', `Imagen para ${NETS[net].name}`);
    draw(canvas, { photo, focus, move: s.move, shape: NETS[net].shape, title: s.words || !photo ? title : '' });
    // La guía admite 900 KB por imagen: si no cabe, un poco más comprimida.
    const pack = (q) => canvas.toBlob((b) => { if (n !== turn || !b) return; if (b.size > 880e3 && q > 0.5) { pack(q - 0.12); return; } file = new File([b], `${slug(title)}-${net}.jpg`, { type: 'image/jpeg' }); go.disabled = down.disabled = false; status(); }, 'image/jpeg', q);
    pack(0.9);
  }

  // ---- acciones: una principal; las demás, como enlace
  const canShare = !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'a.jpg', { type: 'image/jpeg' })] });
  const download = () => { if (!file) return; const a = el('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const toCopy = () => (net === 'historia' ? url() : area.value);
  const go = btn('ok rd-main', canShare ? 'Compartir' : 'Descargar imagen', () => {
    if (!file) return;
    if (!canShare) { download(); return; }
    // Sin esperar: el navegador solo deja compartir justo después de pulsar.
    navigator.clipboard?.writeText(toCopy()).then(() => say(net === 'historia' ? 'Enlace copiado: pégalo en el adhesivo.' : 'Texto copiado: pégalo en la publicación.'), () => {});
    navigator.share({ files: [file] }).catch((e) => { if (e.name !== 'AbortError') say('No se ha podido compartir: descarga la imagen y copia el texto.'); });
  });
  const down = btn('rd-soft', 'Descargar', download); down.hidden = !canShare;
  const copyText = btn('rd-soft', 'Copiar texto', () => copy(area.value, 'Texto copiado.')), copyLink = btn('rd-soft', 'Copiar enlace', () => copy(url(), 'Enlace copiado.'));
  const ready = btn('', '', async () => {
    const s = state[net], at = net, blob = file; if (!blob) return;
    ready.disabled = true; say('Guardando…');
    try { m = { ...m, listas: (await keep(at, { text: at === 'historia' ? '' : s.text, langs: s.langs, words: s.words, move: s.move }, blob)).listas }; if (net === at) say('Guardado: ya se puede programar en Metricool.'); }
    catch (e) { say(e.message); } finally { status(); }
  });
  const plan = btn('rd-soft', 'Programar en redes', async () => {
    if (!file) return;
    plan.disabled = true; say('Preparando el borrador…');
    try { await toNets({ kind: net === 'historia' ? 'story' : 'post', text: net === 'historia' ? '' : area.value, link: net === 'instagram' ? m.url : '', files: [file], nets: [net === 'historia' ? 'instagram' : net] }); } catch (e) { say(e.message); plan.disabled = false; }
  });
  /** «Dejar lista» solo está activo si hay algo que guardar. */
  function status() { const was = !!m.listas?.[net], ok = clean(); ready.textContent = ok ? '✓ Lista' : was ? 'Guardar cambios' : 'Dejar lista'; ready.disabled = ok || !file; plan.disabled = !file; plan.hidden = net === 'x' || !can('redes'); }
  const mark = btn('rd-soft rd-mark', '', async () => { mark.disabled = true; try { m = { ...m, redes: (await save(net, !m.redes?.[net])).redes }; paint(); } catch (e) { say(e.message); } finally { mark.disabled = false; } });

  function counter() { const n = lengthOf(net, area.value), max = NETS[net].max; count.textContent = `${n} / ${max}`; count.setAttribute('aria-label', `${n} de ${max} caracteres`); count.className = n > max ? 'bad' : ''; }
  function paint() {
    const s = state[net], isStory = net === 'historia', one = net === 'x' || isStory;
    d.dataset.shape = NETS[net].shape;
    for (const b of tabs.children) { b.setAttribute('aria-pressed', String(b.dataset.net === net)); b.textContent = `${NETS[b.dataset.net].name}${m.redes?.[b.dataset.net] ? ' ✓' : ''}`; }
    langs.replaceChildren(...has.map((l) => {
      const on = one ? s.langs[0] === l : s.langs.includes(l), b = btn('', TONGUES[l], () => {
        const next = one ? [l] : has.filter((k) => (k === l ? !on : s.langs.includes(k)));
        if (next.length) { s.langs = next; s.text = null; paint(); langs.querySelector(`[lang=${l}]`).focus(); }
      });
      b.lang = l; b.setAttribute('aria-pressed', String(on)); return b;
    }));
    langs.hidden = has.length < 2;
    area.hidden = under.hidden = copyText.hidden = isStory; story.hidden = !isStory; copyLink.hidden = net === 'facebook' || net === 'x';
    if (isStory) story.replaceChildren(el('b', '', 'Falta el adhesivo «Enlace»'), 'Ponlo tú en Instagram, mejor en la parte de arriba. ', copyLink);
    else { under.insertBefore(copyLink, count); s.text ??= netText(m, net, s.langs); area.value = s.text; counter(); }
    words.setAttribute('aria-pressed', String(s.words)); look.hidden = !photo; if (!photo) frame.hidden = true;
    for (const k of ['x', 'y', 'z']) sliders[k].value = s.move[k] * 100;
    const at = m.redes?.[net]; mark.textContent = at ? `✓ Publicado el ${day(at)}` : 'Marcar publicado'; mark.setAttribute('aria-pressed', String(!!at));
    const old = m.listas?.[net] && m.updated > m.listas[net].updated; say(old && !at ? 'El mensaje ha cambiado después de dejar esto listo: repasa el texto.' : ''); image();
  }
  for (const k of Object.keys(NETS)) { const b = btn('', '', () => { net = k; paint(); }); b.dataset.net = k; tabs.append(b); }
  area.oninput = () => { state[net].text = area.value; counter(); status(); };

  const head = el('div', 'rd-head'), cols = el('div', 'rd-cols'), pic = el('div', 'rd-pic'), opts = el('div', 'rd-opts'), foot = el('div', 'rd-foot'), row = el('div');
  head.append(h, x); pic.append(canvas); if (m.img) pic.append(el('p', '', '¿Se reconoce a alguien? Pídele permiso.'));
  opts.append(langs, look, frame); cols.append(pic, opts, text); under.prepend(copyText); row.append(go, ready, plan, down, mark); foot.append(msg, row);
  d.append(head, tabs, cols, foot); d.onclose = () => d.remove(); document.body.append(d); d.showModal();
  if (m.img) try {
    photo = await loadImg(`/api/mensajes/imagen/${m.img_src}`);
    const c = cropRect(photo.width, photo.height, m.crop); focus = { x: (c.sx + c.sw / 2) / photo.width, y: (c.sy + c.sh / 2) / photo.height };
  } catch { photo = null; }
  paint(); if (m.img && !photo) say('No se ha podido cargar la foto: la imagen sale sin ella.');
}
