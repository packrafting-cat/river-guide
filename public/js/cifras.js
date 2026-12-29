// Cifras de Estadísticas y del calendario de descensos (/data/calendar.json) y lo que se ve mientras llegan.
// Las cuentas no usan el DOM: también las hace la compilación (scripts/build.mjs) para dejarlas escritas en la página.
const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const nOf = (e) => (e.v ? 0 : e.n ?? 1); // descensos de la fila; una visita no suma
export const kmOf = (e) => (e.v ? 0 : e.kp ?? e.k ?? 0);
/**
 * El calendario para contar lo de cada persona. En una fila marcada «Remado por compañeros» (cp), quien lleva el registro no remó
 * (para él es una visita), pero quienes iban sí: cuenta un descenso y los km del tramo, como uno de la comunidad en el que él no iba.
 */
export const forCrew = (cal) => cal.map((e) => (e.v && e.cp ? { ...e, v: 0, n: 1, kp: e.k ?? 0, cm: 1 } : e));
export const isDay = (d) => d.length === 10;
/** En un río frontera, «España-Portugal» no es un tercer país: cuentan España y Portugal. */
export const countriesOf = (e) => (e.cs ? e.cs.filter((c) => !e.cs.some((x) => x !== c && c.split(/\s*[-–\/]\s*/).includes(x))) : String(e.c || '').split(/\s*,\s*/).filter(Boolean));
const fmt = (k, d = 0) => (Math.round(k * 10 ** d) / 10 ** d).toLocaleString('es-ES', { maximumFractionDigits: d });
const riversOf = (done) => new Set(done.filter(nOf).map((e) => norm(e.r))).size;

export function summary(list) {
  const done = list.filter((e) => !e.v);
  return {
    km: done.reduce((a, e) => a + kmOf(e), 0),
    n: done.reduce((a, e) => a + nOf(e), 0),
    days: new Set(done.map((e) => e.d).filter(isDay)).size,
    rivers: riversOf(done),
    countries: new Set(done.filter(nOf).flatMap(countriesOf).filter(Boolean)).size,
  };
}
/** Cabecera de /estadisticas/, ya con formato. */
export const statsFigures = (list) => Object.fromEntries(Object.entries(summary(list)).map(([k, v]) => [k, fmt(v)]));
/** Cabecera del calendario: los descensos y visitas de un año. */
export function yearFigures(inYear) {
  const s = summary(inYear);
  return { days: s.days, n: s.n, km: fmt(s.km, 1), rivers: s.rivers, vis: inYear.filter((e) => e.v).length };
}
export const yearsOf = (list) => [...new Set(list.map((e) => Number(e.d.slice(0, 4))))].sort((a, b) => a - b);

/** Compilación: escribe las cifras sin filtros en el HTML (null si falta algún hueco). Con filtros en la dirección, la página vuelve sola a la silueta. */
function fill(html, slots) {
  for (const [re, v] of slots) {
    if (!re.test(html)) return null;
    html = html.replace(re, (_, a, z) => `${a}<span>${v}</span>${z}`);
  }
  return html.replace(/(<dl [^>]*id="(?:st-head|cal-stats)")[^>]*>/, '$1>');
}
const dds = (figures) => Object.entries(figures).map(([k, v]) => [new RegExp(`(<dd data-k="${k}">).*?(</dd>)`), v]);
export const fillStats = (html, list) => fill(html, dds(statsFigures(list)));
export function fillCalendar(html, list) {
  const year = yearsOf(list).pop();
  return year ? fill(html, [...dds(yearFigures(list.filter((e) => e.d.startsWith(`${year}-`)))), [/(<h2 id="cal-title">).*?(<\/h2>)/, year]]) : null;
}

// ---- En el navegador
/** Han llegado: fuera el aviso y la espera. */
export function figuresReady(box) { box.nextElementSibling?.matches('.stats-error') && box.nextElementSibling.remove(); box.removeAttribute('aria-busy'); }
/** No han llegado: la silueta se queda quieta y sale «Reintentar». Si las cifras venían escritas, siguen valiendo y no hay aviso. */
export function figuresFailed(box, retry) {
  figuresReady(box);
  if (!box.querySelector('.sk')) return;
  const p = Object.assign(document.createElement('p'), { className: 'stats-error' });
  p.setAttribute('role', 'alert');
  const again = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Reintentar' });
  again.addEventListener('click', () => { figuresReady(box); box.setAttribute('aria-busy', 'true'); retry(); });
  p.append(Object.assign(document.createElement('span'), { textContent: 'No se han podido cargar las cifras.' }), ' ', again);
  box.after(p);
}
