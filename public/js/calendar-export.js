// Eventos → calendarios personales (Google Calendar y .ics). Lo usan el navegador (/calendario/) y la
// sincronización (/data/eventos.ics, el calendario al que se suscriben iPhone, Mac y Outlook).
export const FEED = '/data/eventos.ics';
const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const NOTE = { estimated: 'fecha estimada', pending: 'por confirmar', cancelled: 'cancelado' };
const compact = (d) => d.replace(/-/g, '');
// Los eventos son de día completo: en Google Calendar y en iCalendar el fin es el día siguiente (exclusivo).
const nextDay = (d) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

/** Con días concretos (los periodos orientativos no se pueden apuntar en un calendario). */
export const hasDates = (e) => Boolean(e.start) && e.status !== 'window' && e.status !== 'postponed';
export const isAddable = (e) => hasDates(e) && e.status !== 'cancelled';

function fields(e, country) {
  const note = NOTE[e.status];
  const link = e.registration || e.info || e.url;
  return {
    title: e.name + (note ? ` (${note})` : ''),
    place: country || '',
    link,
    details: [
      e.description,
      e.org && `Organiza: ${e.org}`,
      e.endApprox && 'La fecha de fin es orientativa.',
      e.status !== 'confirmed' && e.status !== 'cancelled' && 'Fecha sin confirmar: compruébala con el organizador.',
      link,
      `Calendario de The River Guide by Packrafting.cat: ${SITE}/calendario/`,
    ].filter(Boolean).join('\n'),
  };
}

export function googleUrl(e, country) {
  const f = fields(e, country);
  return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
    action: 'TEMPLATE', text: f.title, dates: `${compact(e.start)}/${compact(nextDay(e.end || e.start))}`, details: f.details, ...(f.place ? { location: f.place } : {}),
  });
}

const text = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** RFC 5545: líneas de 75 octetos como máximo, sin partir caracteres. */
function fold(line) {
  const enc = new TextEncoder();
  let out = '', n = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > 75) { out += '\r\n '; n = 1; }
    out += ch; n += b;
  }
  return out;
}

export function toIcs(events, countryOf = () => '') {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Packrafting.cat//The River Guide//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Packraft y kayak · Packrafting.cat', 'X-WR-CALDESC:Encuentros\\, festivales\\, cursos y expediciones de packraft y kayak',
    'REFRESH-INTERVAL;VALUE=DURATION:PT12H', 'X-PUBLISHED-TTL:PT12H'];
  for (const e of events.filter(hasDates)) {
    const f = fields(e, countryOf(e));
    lines.push('BEGIN:VEVENT', `UID:${e.id}@packrafting.cat`,
      'DTSTAMP:20260101T000000Z', // fijo: el fichero solo cambia si cambian los eventos
      `DTSTART;VALUE=DATE:${compact(e.start)}`, `DTEND;VALUE=DATE:${compact(nextDay(e.end || e.start))}`,
      `SUMMARY:${text(f.title)}`, `DESCRIPTION:${text(f.details)}`);
    if (f.place) lines.push(`LOCATION:${text(f.place)}`);
    if (f.link) lines.push(`URL:${f.link}`);
    lines.push(`STATUS:${e.status === 'confirmed' ? 'CONFIRMED' : e.status === 'cancelled' ? 'CANCELLED' : 'TENTATIVE'}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Expediciones propias con fecha que no están en la hoja de eventos (igual en la web y en el .ics). */
export function expeditionEvents(exps, events) {
  const used = new Set(events.map((e) => e.expeditionId).filter(Boolean));
  return exps.filter((x) => x.status === 'futura' && x.start && !used.has(x.id)).map((x) => ({
    id: 'exp-' + x.id, name: x.name, start: x.start, end: x.end || x.start, endApprox: !x.end, status: 'confirmed', own: true, featured: true,
    type: 'expedicion', discipline: 'packraft', org: 'Packrafting.cat', image: x.image, description: x.description, info: x.blog, expeditionId: x.id, expedition: x,
  }));
}
