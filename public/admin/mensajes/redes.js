// «Preparar para redes»: el texto y la imagen de un mensaje, listos para publicar a mano en cada red.
import { inLang } from '/js/mensajes-modelo.js?v=4';
import { cropRect } from './recorte-modelo.js?v=1';
import { NETS, SIZES, TONGUES, coverRect, lengthOf, netText, netUrl, tongues } from './redes-modelo.js?v=1';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const btn = (cls, text, onclick) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; };
const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const font = (w, px) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
const slug = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'mensaje';

function wrap(g, text, width) {
  const lines = [];
  for (const w of text.split(/\s+/)) { const next = lines.length ? `${lines.at(-1)} ${w}` : w; if (lines.length && g.measureText(next).width <= width) lines[lines.length - 1] = next; else lines.push(w); }
  return lines;
}
/** La imagen de la red. En la historia, el título deja libres los bordes que tapa Instagram. */
function draw(canvas, { photo, focus, move, shape, title }) {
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

/** save(net, done) → apunta en qué red se ha publicado y devuelve el mensaje. */
export async function openNets(m, { save, day }) {
  const d = el('dialog', 'rd'), head = el('div', 'rd-head'), tabs = el('div', 'rd-tabs'), canvas = el('canvas'), info = el('p', 'hint'), msg = el('p', 'rd-msg');
  const area = el('textarea'), count = el('small'), langs = el('div', 'rd-langs'), side = el('div', 'rd-text'), link = el('p', 'rd-link'), acts = el('div', 'acts'), done = el('p', 'rd-done');
  const has = tongues(m), state = Object.fromEntries(Object.entries(NETS).map(([k, n]) => [k, { langs: has.filter((l) => ['es', 'ca', 'en'].includes(l)), text: null, words: n.words, move: { x: 0, y: 0, z: 1 } }]));
  let net = 'instagram', photo = null, focus, file = null, turn = 0;
  d.setAttribute('aria-labelledby', 'rd-t'); msg.setAttribute('role', 'status'); canvas.setAttribute('role', 'img'); area.rows = 9; area.setAttribute('aria-label', 'Texto de la publicación');
  const h = el('h2', '', 'Preparar para redes'); h.id = 'rd-t';
  const x = btn('rd-x', '×', () => d.close()); x.setAttribute('aria-label', 'Cerrar'); head.append(h, x);
  tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Red social');
  const words = el('label', 'check'), wordsIn = el('input'); wordsIn.type = 'checkbox'; words.append(wordsIn, ' Título escrito en la imagen');
  const frame = el('details'), sliders = {}; frame.append(el('summary', '', 'Ajustar el encuadre'));
  for (const [k, name, min, max] of [['z', 'Zoom', 100, 300], ['x', 'Izquierda – derecha', -100, 100], ['y', 'Arriba – abajo', -100, 100]]) {
    const l = el('label', '', name), i = el('input'); Object.assign(i, { type: 'range', min, max }); i.oninput = () => { state[net].move[k] = i.value / 100; image(); }; l.append(i); frame.append(l); sliders[k] = i;
  }
  const say = (t) => { msg.textContent = t; };
  const copy = async (t, ok) => { try { await navigator.clipboard.writeText(t); say(ok); } catch { area.select(); say('No se ha podido copiar: selecciona el texto y cópialo a mano.'); } };
  const short = () => inLang(m, state[net].langs[0]).title;

  function image() {
    const s = state[net], n = ++turn; file = null; share.disabled = down.disabled = true;
    canvas.setAttribute('aria-label', `Imagen para ${NETS[net].name}`);
    draw(canvas, { photo, focus, move: s.move, shape: NETS[net].shape, title: s.words || !photo ? short() : '' });
    canvas.toBlob((b) => { if (n !== turn || !b) return; file = new File([b], `${slug(short())}-${net}.jpg`, { type: 'image/jpeg' }); down.disabled = false; share.disabled = false; share.hidden = !navigator.canShare?.({ files: [file] }); down.className = share.hidden ? 'ok' : ''; }, 'image/jpeg', 0.9);
  }
  function counter() {
    const n = lengthOf(net, area.value), max = NETS[net].max; count.textContent = `${n} de ${max} caracteres`; count.className = n > max ? 'bad' : '';
  }
  function text() { const s = state[net]; s.text ??= netText(m, net, s.langs); area.value = s.text; counter(); }
  function paint() {
    const s = state[net], story = net === 'historia', one = net === 'x' || story;
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.net === net));
    langs.replaceChildren(...has.map((l) => {
      const lab = el('label', 'check'), i = el('input'); i.type = one ? 'radio' : 'checkbox'; i.name = 'rd-lang'; i.checked = one ? s.langs[0] === l : s.langs.includes(l);
      i.onchange = () => { const next = one ? [l] : has.filter((k) => (k === l ? i.checked : s.langs.includes(k))); if (!next.length) { i.checked = true; return; } s.langs = next; s.text = null; paint(); };
      lab.append(i, ` ${TONGUES[l]}`); return lab;
    }));
    langs.hidden = has.length < 2;
    side.hidden = story; if (!story) text();
    info.textContent = { instagram: 'Al compartir, el texto queda copiado: pégalo en Instagram. Pon el enlace en la biografía.', historia: 'Comparte la imagen como historia y añade el adhesivo «Enlace», mejor en la parte de arriba: la dirección queda copiada.', facebook: 'Al compartir, el texto queda copiado: pégalo en Facebook.', x: 'En X va un solo idioma y una idea.' }[net];
    link.textContent = net === 'instagram' || story ? netUrl(m, net, s.langs[0]) : ''; link.hidden = !link.textContent; copyLink.hidden = link.hidden; copyText.hidden = story;
    wordsIn.checked = s.words; words.hidden = frame.hidden = !photo;
    for (const k of ['x', 'y', 'z']) sliders[k].value = s.move[k] * 100;
    const at = m.redes?.[net]; done.textContent = at ? `✅ Publicado el ${day(at)}` : ''; mark.textContent = at ? 'Quitar la marca de publicado' : 'Marcar como publicado';
    say(''); image();
  }
  const share = btn('ok', 'Compartir', () => {
    if (!file) return;
    // Sin esperar: el navegador solo deja compartir justo después de pulsar.
    navigator.clipboard?.writeText(net === 'historia' ? netUrl(m, net, state[net].langs[0]) : area.value).then(() => say(net === 'historia' ? 'Enlace copiado.' : 'Texto copiado: pégalo en la publicación.'), () => {});
    navigator.share({ files: [file] }).catch((e) => { if (e.name !== 'AbortError') say('No se ha podido compartir: descarga la imagen y copia el texto.'); });
  });
  const down = btn('', 'Descargar imagen', () => { if (!file) return; const a = el('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
  const copyText = btn('', 'Copiar texto', () => copy(area.value, 'Texto copiado.')), copyLink = btn('', 'Copiar enlace', () => copy(link.textContent, 'Enlace copiado.'));
  const mark = btn('rd-mark', '', async () => { mark.disabled = true; try { m = { ...m, redes: (await save(net, !m.redes?.[net])).redes }; paint(); } catch (e) { say(e.message); } finally { mark.disabled = false; } });
  share.hidden = true;
  for (const [k, n] of Object.entries(NETS)) { const b = btn('', n.name, () => { net = k; paint(); }); b.dataset.net = k; tabs.append(b); }
  area.oninput = () => { state[net].text = area.value; counter(); };
  wordsIn.onchange = () => { state[net].words = wordsIn.checked; image(); };
  acts.append(share, down, copyText, copyLink); side.append(area, count);
  const pic = el('div', 'rd-pic'), rest = el('div', 'rd-rest'), cols = el('div', 'rd-cols');
  pic.append(canvas, words, frame); rest.append(info, langs, side, link, acts, msg, done, mark); cols.append(pic, rest);
  if (m.img) rest.append(el('p', 'hint', 'Si se reconoce a alguien en la foto, pídele permiso antes de publicarla en redes.'));
  d.append(head, tabs, cols); d.onclose = () => d.remove(); document.body.append(d); d.showModal();
  if (m.img) try {
    photo = await loadImg(`/api/mensajes/imagen/${m.img_src}`);
    const c = cropRect(photo.width, photo.height, m.crop); focus = { x: (c.sx + c.sw / 2) / photo.width, y: (c.sy + c.sh / 2) / photo.height };
  } catch { photo = null; }
  paint(); if (m.img && !photo) say('No se ha podido cargar la foto: la imagen sale sin ella.');
}
