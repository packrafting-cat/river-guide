// Compartir una salida (/compartir/): textos y horarios. Solo cuentas, sin DOM: lo prueba scripts/compartir.test.mjs.
import { AND, LOCALE, PREFIX, T } from './idioma.js';

const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const num = (n) => (Math.round(n * 10) / 10).toLocaleString(LOCALE);
export const day = (d, o = {}) => new Date(`${d}T12:00:00Z`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC', ...o });

/** Formatos: medidas, láminas y para qué son. */
export const FORMATS = {
  story: { name: 'Historia', hint: 'Instagram y estado de WhatsApp', w: 1080, h: 1920, slides: ['portada', 'foto', 'datos', 'cierre'], photos: 3 },
  reel: { name: 'Reel', hint: 'Vídeo con música', w: 1080, h: 1920, slides: ['portada', 'foto', 'datos', 'cierre'], photos: 8, video: true },
  post: { name: 'Post', hint: 'Carrusel de Instagram', w: 1080, h: 1350, slides: ['portada', 'foto', 'datos'], photos: 8 },
  whatsapp: { name: 'WhatsApp', hint: 'Fotos con texto para el grupo', photos: 9 },
};
export const link = (o) => (o.sections?.[0] ? `${SITE}${PREFIX}/t/${o.sections[0].id}/` : `${SITE}${PREFIX}/remanso/`);
const tag = (s) => `#${plain(s).toLowerCase().replace(/[^a-z0-9]/g, '')}`;
export const title = (o) => o.rivers.join(` ${AND} `);
export const where = (o) => [...new Set([o.rg, o.c].filter(Boolean))].map((x) => T(x)).join(', ');

/** WhatsApp entiende *negrita*. Una línea por dato y el enlace al final, que es de donde saca la vista previa. */
export function whatsappText(o, note = '') {
  const s = o.sections?.[0]?.s;
  return [`🛶 *${title(o)}*${where(o) ? ` · ${where(o)}` : ''}`, s && o.sections.length === 1 ? `_${s}_` : '', note, '', `📅 ${day(o.d)}`, [o.km ? `📏 ${num(o.km)} km` : '', o.grade ? `🌊 ${o.grade}` : ''].filter(Boolean).join('   '), o.crew?.length ? `👥 ${o.others ? T('{a} y {n} más', { a: o.crew.join(', '), n: o.others }) : o.crew.join(', ')}` : '', '', o.sections?.length ? T('El tramo, con accesos y caudal: {a}', { a: link(o) }) : ''].filter((l, i, a) => l || (i && a[i - 1])).join('\n').trim();
}
export function instagramText(o, note = '') {
  const tags = [...new Set(['#packraft', '#packrafting', '#aguasbravas', ...o.rivers.map(tag), ...(o.rg ? [tag(o.rg)] : []), tag(o.c), '#packraftingcat'])].filter((t) => t.length > 2).slice(0, 10);
  return [`${title(o)}${where(o) ? `, ${where(o)}` : ''} 🛶`, note, [o.km ? `${num(o.km)} km` : '', o.grade ? T('grado {a}', { a: o.grade }) : '', o.crew?.length ? T('con {a}', { a: o.crew.map((n) => n.split(' ')[0]).join(', ') }) : ''].filter(Boolean).join(' · '), T('El tramo completo, en app.packrafting.cat'), '@packrafting_cat', tags.join(' ')].filter(Boolean).join('\n\n');
}

/** Cuándo publicarlo. Son horas orientativas de más gente conectada, no una promesa: las de cada cuenta están en sus estadísticas. */
export function slots(now = new Date()) {
  const at = (add, h, m) => { const d = new Date(now); d.setDate(d.getDate() + add); d.setHours(h, m, 0, 0); return d; }, label = (d) => { const n = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5); return T('{a} a las {b}', { a: n === 0 ? T('Hoy') : n === 1 ? T('Mañana') : d.toLocaleDateString(LOCALE, { weekday: 'long' }).replace(/^./, (c) => c.toUpperCase()), b: `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` }); };
  const all = []; for (let i = 0; i < 7; i++) for (const [h, m] of [[13, 30], [20, 0]]) { const d = at(i, h, m); if (d - now > 30 * 6e4) all.push(d); }
  return { late: now.getHours() >= 22 || now.getHours() < 8, list: all.slice(0, 3).map((d) => ({ at: d, label: label(d) })) };
}
const stamp = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
/** Aviso en el calendario, con el enlace para volver a lo que se dejó hecho. */
export function reminder(o, when, back) {
  const text = T('Publicar: {a}', { a: title(o) }), details = T('Lo tienes preparado aquí: {a}', { a: back }), end = new Date(when.getTime() + 15 * 6e4), esc = (s) => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
  return { google: `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text, details, dates: `${stamp(when)}/${stamp(end)}` })}`,
    ics: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Packrafting.cat//Compartir//ES', 'BEGIN:VEVENT', `UID:${stamp(when)}-${tag(title(o)).slice(1)}@packrafting.cat`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(when)}`, `DTEND:${stamp(end)}`, `SUMMARY:${esc(text)}`, `DESCRIPTION:${esc(details)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', `DESCRIPTION:${esc(text)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n') };
}
/** Salidas recientes de una persona (o de todos): las de los últimos `days` días. */
export const recent = (posts, me, today, days = 21) => posts.filter((p) => (!me || p.who.includes(me)) && Date.parse(today) - Date.parse(p.d) <= days * 864e5);
