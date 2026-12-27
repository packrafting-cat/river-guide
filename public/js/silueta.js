// Siluetas (skeleton): lo que se ve mientras llegan los datos, con la forma y el tamaño de lo que viene después.
// Usan las mismas clases que el contenido de verdad: si cambia su diseño, la silueta cambia con él.
// Sin DOM: también las escribe la sincronización en las páginas (scripts/index-pages.mjs), para que salgan antes que el JavaScript.
// Estilos: «.sk…» en css/app.css. El único texto es «Cargando…», para lectores de pantalla.

const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
/** Palabra de n letras, dentro de una línea. */
const word = (n) => `<span class="sk sk-word">${'0'.repeat(n)}</span>`;
/** Líneas de texto, una por ancho. */
const lines = (...widths) => widths.map((w) => `<span class="sk sk-line" style="width:${w}%">&nbsp;</span>`).join('');
/** Bloque: foto, campo, botón, gráfico… */
const block = (style, cls = '') => `<span class="sk sk-block${cls && ` ${cls}`}" style="${style}"></span>`;
const buttons = (...px) => `<span class="sk-row">${px.map((w) => block(`width:${w}px;height:44px`)).join('')}</span>`;
const kpis = (n, cls = 'cp-kpis') => `<dl class="${cls}">${times(n, () => `<div><dt>${word(7)}</dt><dd>${word(3)}</dd></div>`)}</dl>`;
const title = (n, tag = 'h2') => `<${tag}>${word(n)}</${tag}>`;

/** page: reserva una pantalla de alto, para que el pie no se vea bajar de golpe. */
const wait = (html, page = false) => `<div class="sk-wait${page ? ' sk-page' : ''}" role="status"><span class="sk-say">Cargando…</span><div aria-hidden="true">${html}</div></div>`;

// ------------------------------------------------------------------ páginas enteras
const row = (a, b) => `<li><span class="sk-grow">${lines(a)}</span>${word(b)}</li>`;
export const retoWait = () => wait(`<section class="sect"><p class="gt-total"><b>${word(2)}</b> ${word(12)}</p>${block('height:8px;margin:6px 0')}<p>${lines(48)}</p></section>
  <section class="sect">${title(11)}${lines(70, 92, 84)}<p>${lines(96, 60)}</p></section>
  <section class="sect">${title(15)}${block('height:46px;margin:30px 0 16px')}<ul class="rt-list">${times(5, (i) => row(70 - i * 6, 13))}</ul></section>`, true);

export const podiosWait = () => wait(`<div class="sk-field">${lines(12)}${block('width:92px;height:44px')}</div><p>${lines(58)}</p>
  <div class="pd-grid">${times(6, () => `<section>${title(10)}<ol>${times(3, (i) => row(62 - i * 9, 2))}</ol></section>`)}</div>`, true);

const ajCard = (n) => `<section class="aj-card">${title(8)}${times(n, (i) => `<h3>${word(18 - i * 2)}</h3><div class="aj-row">${times(3, (j) => `<span class="aj-opt">${word(12 + ((i + j) % 3) * 4)}</span>`)}</div>`)}</section>`;
export const wrappedWait = () => wait(`${block('height:44px;max-width:460px')}${block('aspect-ratio:9/16;max-width:400px;margin:16px auto;border-radius:18px')}`);
export const ajustesWait = () => wait(ajCard(5) + ajCard(3) + ajCard(4), true);

const miItem = () => `<li class="mi-item">${block('width:60px;height:45px;flex:none')}<div class="mi-body sk-grow">${lines(72, 44)}</div></li>`;
export const miWait = () => wait(`<section class="mi-me">${title(12)}${lines(96, 64)}${buttons(170, 130)}</section>
  <section class="mi-me">${title(22)}${lines(92, 78)}${block('height:42px;max-width:360px;margin:12px 0')}</section>
  <section class="mi-sec">${title(15)}<ul class="mi-list">${times(4, miItem)}</ul></section>`, true);

const person = () => `<span class="cp-card">${block('width:64px;height:64px;flex:none', 'sk-round')}<span class="cp-card-body sk-grow">${lines(66, 88, 74)}</span></span>`;
export const companerosWait = () => wait(`${kpis(4, 'cp-kpis cp-kpis-dir')}<section class="cr-latest">${title(16)}<div class="sk-row sk-clip">${times(4, () => `${block('width:88px;height:56px')}<span style="width:130px;flex:none">${lines(100, 70)}</span>`)}</div></section>
  <div class="cp-directory">${lines(14)}${block('height:44px;margin:4px 0 14px')}${buttons(84, 104, 92)}<div class="cp-pick cp-cards sk-gap">${times(8, person)}</div></div>`, true);

export const companeroWait = () => wait(`<div class="cp-others">${block('height:44px')}</div>
  <section class="cp-profile"><div class="cp-profile-av">${block('width:128px;height:128px', 'sk-round')}</div>
    <div class="cp-profile-main"><h2>${word(12)}</h2>${lines(90, 60)}${buttons(150, 110, 130)}</div>${kpis(6)}</section>
  <section class="sect">${title(17)}<div class="cp-hl">${times(6, () => `<div class="cp-hl-item">${block('height:58px;grid-column:1/-1')}</div>`)}</div></section>`, true);

const option = (a, b) => `<span class="sk-card sk-option">${block('width:34px;height:34px;flex:none')}<span class="sk-grow">${lines(a, b)}</span></span>`;
export const proponerWait = () => wait(`<section class="pp-step">${title(20)}<h3 class="pp-kind">${word(11)}</h3>${lines(84)}${option(40, 90)}<h3 class="pp-kind">${word(14)}</h3>${lines(98, 66)}${option(46, 86)}${option(38, 78)}${option(50, 70)}</section>`, true);
export const descensoWait = () => wait(`<section class="pp-step">${title(19)}${lines(92)}<p>${lines(22)}${block('height:46px;margin:6px 0 18px')}</p>${buttons(90)}</section>`, true);
export const editarWait = () => wait(`<div class="pp-msg">${lines(96, 88, 40)}</div><div class="pp-msg">${lines(90, 34)}</div>
  <section class="pp-step">${title(18)}${lines(52)}${block('height:210px;margin:12px 0')}<dl class="sk-pairs">${times(6, (i) => `<div>${lines(40)}${lines(82 - i * 6)}</div>`)}</dl></section>`, true);

// ------------------------------------------------------------------ Participa: un hueco por apartado
export const participaWait = {
  hoy: () => wait(`<h3>${word(18)}</h3><p>${lines(94, 62)}</p>${lines(44)}${block('height:46px;margin:4px 0 18px')}${buttons(100)}`),
  tu: () => wait(`<p>${lines(94, 40)}</p>${buttons(180, 150)}`),
  elige: () => wait(`${lines(22)}${block('height:44px;margin:4px 0 10px')}<div class="pa-two"><div>${title(8, 'h3')}<p>${lines(92, 40)}</p>${buttons(180)}</div></div>`),
  cifras: () => times(4, () => `<div aria-hidden="true">${lines(50, 80)}</div>`),
  rio: () => wait(`${title(16)}${lines(94, 58)}${block('height:12px;margin:14px 0')}`),
  articulos: () => wait(`<ol class="sections">${times(4, () => `<li><a class="card">${block('width:76px;height:76px;flex:none')}<span class="cb">${lines(74, 46)}</span></a></li>`)}</ol>`),
};
export const topWait = () => wait(`<p>${lines(70)}</p><p>${lines(42)}</p>`);

// ------------------------------------------------------------------ calendario y estadísticas
const table = (n) => `<div class="sk-card">${times(n, (i) => `<div class="sk-tr">${lines(38 - (i % 4) * 5)}${lines(100)}${lines(100)}${lines(100)}</div>`)}</div>`;
export const estadisticasWait = () => wait(`<section class="sect st-goal">${title(22)}${block('height:30px;border-radius:99px')}<p>${lines(52)}</p></section><section class="sect">${title(9)}${table(12)}</section>`, true);
export const mesesWait = () => times(12, () => `<div class="cal-month" aria-hidden="true"><span class="cal-mname">${word(8)}</span>${block('aspect-ratio:7/6;margin-top:6px')}</div>`);
export const descensosWait = () => wait(`<h3 class="cal-mhead">${word(16)}</h3><ol class="cal-items">${times(8, (i) => `<li><time>${word(6)}</time><span class="cal-item">${block('width:56px;height:56px;flex:none')}<span class="sk-grow">${lines(70 - (i % 3) * 9, 44)}</span></span></li>`)}</ol>`, true);

/** Las tres próximas aventuras, encima de la agenda. */
export const aventurasWait = () => wait(`<h2>${word(33)}</h2><div class="event-cards">${times(3, () => `<div class="event-card">${block('aspect-ratio:2/1;width:100%;border-radius:0')}<div class="event-card-body">${lines(66, 84, 96, 90, 48)}${buttons(150, 110)}</div></div>`)}</div>`, true);
export const eventosWait = () => wait(`${lines(24)}<section class="event-month">${title(17, 'h3')}<ul>${times(6, (i) => `<li class="event-row"><time>${lines(80)}</time>${block('aspect-ratio:4/3;width:100%')}<div>${lines(78 - (i % 3) * 10, 40, 22)}</div>${word(9)}</li>`)}</ul></section>`, true);
export const mesWait = () => wait(`<div class="event-month-head">${block('width:42px;height:40px')}<h3>${word(17)}</h3>${block('width:42px;height:40px')}</div><div class="event-month-grid">${times(7, () => `<span class="event-weekday">${word(1)}</span>`)}${times(35, () => block('height:44px'))}</div>`);

const dashCard = () => `<div class="dash-card">${lines(56)}<strong class="dash-number">${word(4)}</strong>${lines(88, 60)}</div>`;
const dashPanel = () => `<div class="dash-panel">${title(20)}${lines(84)}${times(6, (i) => `<p>${lines(92 - i * 8)}</p>`)}</div>`;
export const globalesWait = () => wait(`${title(8)}<p>${lines(68)}</p><div class="dash-cards">${times(6, dashCard)}</div>${title(20)}<p>${lines(80)}</p><div class="dash-cards">${times(6, dashCard)}</div><div class="dash-columns">${times(3, dashPanel)}</div>`, true);

/** Tres tarjetas de «Últimas novedades» en los índices de ríos y tramos. */
export const novedadesWait = () => wait(`<ol class="sections idx-recent-grid">${times(3, () => `<li><a class="card">${block('width:76px;height:76px;flex:none')}<span class="cb">${lines(82, 58, 70)}</span></a></li>`)}</ol>`);

// ------------------------------------------------------------------ ficha de un tramo
/** Ficha del mapa. head: lo que ya sabe el mapa (nombre, grado, km), con su mismo HTML. photo: si es probable que tenga foto; si no, el alto del logo de relleno. */
export const fichaWait = (head, photo) => `<div class="sk-ficha">${block(`height:${photo ? 'calc(min(100vw,400px)*.5625)' : '120px'};border-radius:0`)}
  <div class="detail-pad">${head}${wait(`${block('height:46px;margin:0 0 12px')}<p class="to-page-row">${buttons(140, 84, 104)}</p>${buttons(96, 96, 84)}
    <dl class="facts">${times(5, (i) => `<div><dt>${word(9)}</dt><dd>${lines(74 - i * 9)}</dd></div>`)}</dl>
    <section class="block">${title(22, 'h3')}<p>${lines(92, 70)}</p><p>${lines(88, 70)}</p></section>`)}</div></div>`;

/** Caudal de ahora. mini: la línea sola de la ficha del mapa. */
export const estadoWait = (mini) => (mini
  ? `<div class="fs-row fs-mini none" role="status"><span class="sk-say">Consultando el caudal…</span><span class="fs-dot none" aria-hidden="true"></span><div class="fs-line" aria-hidden="true"><b class="fs-val">${word(7)}</b><span class="fs-lims">${word(9)}</span></div></div>`
  : `<div class="fs-row none" role="status"><span class="sk-say">Consultando el caudal…</span><span class="fs-dot none" aria-hidden="true"></span><div class="fs-main" aria-hidden="true"><div class="fs-top"><b class="fs-state">${word(10)}</b><span class="fs-val">${word(6)}</span></div>${block('height:8px;margin:10px 0 8px')}<small>${lines(72)}</small><small>${lines(88)}</small><small>${lines(60)}</small></div></div>`);

/** Bloque «Caudal»: valor, periodos y gráfico (alto: el del gráfico de flow-live.js). */
export const caudalWait = (alto) => wait(`<div class="fl-now"><div class="fl-val"><strong>${word(7)}</strong><small>${lines(60)}</small></div></div><div class="fl-tools">${block('width:min(260px,100%);height:28px')}</div>${block(`height:${alto}px;margin:8px 0`)}<p class="fl-foot">${lines(96, 74)}</p>`);
export const tiempoWait = () => wait(`<ol class="tr-days">${times(7, () => `<li><b>${word(4)}</b><span class="wi">${word(2)}</span><span class="wl">${word(7)}</span><span class="tt">${word(5)}</span><span class="pp">${word(9)}</span><span class="ww">${word(7)}</span></li>`)}</ol>`);
export const perfilWait = () => wait(`${lines(58)}${block('aspect-ratio:900/220;width:100%;margin:8px 0')}`);
export const filasWait = () => wait(times(2, () => `<p class="sk-fila">${lines(46, 72)}</p>`));
export const lineaWait = () => `<span role="status"><span class="sk-say">Cargando…</span><span class="sk" aria-hidden="true">${'0'.repeat(26)}</span></span>`;
export const casillasWait = () => wait(`<div class="aj-row">${times(8, (i) => `<span class="aj-opt">${word(14 + (i % 3) * 5)}</span>`)}</div>`);
