// Modelo del mes: semanas, festivos y barras de eventos. Sin página ni ficheros: vale para el navegador y para Node.
const DAY = 864e5;
export const utc = (s) => Date.parse(s + 'T00:00:00Z');
export const iso = (t) => new Date(t).toISOString().slice(0, 10);
export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
/** Semana ISO 8601: la 1 es la que tiene el primer jueves del año. */
export function semanaIso(t) {
  const jueves = t + (3 - (new Date(t).getUTCDay() + 6) % 7) * DAY, y = new Date(jueves).getUTCFullYear();
  return 1 + Math.floor((jueves - Date.UTC(y, 0, 1)) / DAY / 7);
}
const fin = (e) => e.end || e.start;
/** Cercanía a España: 0 aquí y vecinos inmediatos · 1 Francia · 2 resto de Europa · 9 fuera de Europa. */
const EUROPA = 'AL AT BA BE BG BY CH CY CZ DE DK EE FI FO GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL RO RS SE SI SK SM UA VA XK'.split(' ');
// Sin país en la hoja (pasan por varios): se mira el nombre.
const AQUI = /galicia|portugal|pirine|españa|catalu/i;
/** País que falta en la hoja de eventos (Sergi, 24/12/2026): la organizan en Polonia. Quitar cuando esté puesto allí. */
const PAIS = { EV078: 'PL' };
export const conPais = (eventos) => eventos.map((e) => (e.country || !PAIS[e.id] ? e : { ...e, country: PAIS[e.id] }));
export const cerca = (e) => (['ES', 'AD', 'PT'].includes(e.country) || (!e.country && AQUI.test(e.name)) ? 0 : e.country === 'FR' ? 1 : EUROPA.includes(e.country) ? 2 : 9);
/**
 * Papel (Sergi, 24/12/2026): nada de fuera de Europa y primero lo más cercano. Los propios van siempre.
 * De España, Portugal, Andorra y Francia, todo menos los cursos no destacados; del resto de Europa, solo lo destacado.
 */
export const enPapel = (e) => !['cancelled', 'postponed'].includes(e.status) && (e.own || (cerca(e) < 9 && (e.featured || (cerca(e) < 2 && e.type !== 'curso'))));
/** Con raya discontinua: fecha estimada y, si son de aquí, también las que están por confirmar (Sergi, 24/12/2026). */
export const discontinua = (e) => e.status === 'estimated' || (e.status === 'pending' && cerca(e) === 0);
export const conBarra = (e) => e.status === 'confirmed' || discontinua(e);
/** Para los meses con un evento o ninguno (Sergi, 24/12/2026): de fuera de Europa, solo encuentros y citas propias de packraft. */
export const relleno = (e) => cerca(e) === 9 && conBarra(e) && e.type !== 'curso' && (e.discipline === 'packraft' || /packraft|meetup/i.test(e.name));
/** Quién elige sitio primero: propios, cercanía, confirmados y destacados. */
const orden = (e) => (e.own ? 0 : 1000) + cerca(e) * 100 + (e.status === 'confirmed' ? 0 : 10) + (e.featured ? 0 : 1);

/** Los trozos de evento que caen en una semana, en orden de prioridad. El sitio lo reparte la lámina. */
export function barras(eventos, lunes) {
  const dom = lunes + 6 * DAY;
  return eventos.filter((e) => utc(e.start) <= dom && utc(fin(e)) >= lunes)
    .sort((a, b) => orden(a) - orden(b) || a.start.localeCompare(b.start) || a.name.localeCompare(b.name))
    .map((e) => ({ e, a: Math.max(0, (utc(e.start) - lunes) / DAY), b: Math.min(6, (utc(fin(e)) - lunes) / DAY), viene: utc(e.start) < lunes, sigue: utc(fin(e)) > dom }));
}
export function mes(anyo, m, eventos, festivos) {
  const ini = Date.UTC(anyo, m - 1, 1), ult = Date.UTC(anyo, m, 0);
  const toca = (e) => utc(e.start) <= ult && utc(fin(e)) >= ini, semanas = [];
  let papel = eventos.filter(enPapel);
  if (papel.filter((e) => conBarra(e) && toca(e) && !e.mio).length < 2) papel = [...papel, ...eventos.filter((e) => relleno(e) && toca(e))];
  for (let l = ini - (new Date(ini).getUTCDay() + 6) % 7 * DAY; l <= ult; l += 7 * DAY) {
    const dias = DIAS.map((_, i) => {
      const t = l + i * DAY, f = iso(t);
      return { fecha: f, n: new Date(t).getUTCDate(), dentro: t >= ini && t <= ult, festivos: festivos[f] || [] };
    });
    // Las barras se cortan en el mes: cada lámina enseña solo sus días.
    const enMes = papel.filter(conBarra).filter((e) => utc(e.start) <= ult && utc(fin(e)) >= ini)
      .map((e) => ({ ...e, _s: e.start, _e: fin(e), start: iso(Math.max(utc(e.start), ini)), end: iso(Math.min(utc(fin(e)), ult)) }));
    semanas.push({ n: semanaIso(l), dias, barras: barras(enMes, l) });
  }
  const pie = papel.filter((e) => !conBarra(e) && utc(e.start) <= ult && utc(fin(e)) >= ini);
  return { anyo, m, nombre: `${MESES[m - 1]} ${anyo}`, semanas, pie };
}
