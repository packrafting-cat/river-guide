// «Copia en papel o PDF» de «Mis descensos» (/mi/): una lista completa para imprimir o guardar, sin fotos. La hoja solo existe al imprimir (.cpp en mi.css).
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n) => (Math.round(n * 10) / 10).toLocaleString('es-ES');
const fecha = (d) => String(d || '').slice(0, 10).split('-').reverse().join('/');
const km = (e) => e.kp ?? e.k ?? 0;
const ST = { ok: 'publicado', open: 'pendiente de revisar', pending: 'pendiente de revisar', rejected: 'no publicado' };
const FEEL = { low: 'caudal bajo', ok: 'buen caudal', high: 'caudal alto' };

/** Junta el paddle log con lo que escribió la persona al enviarlo (mismo tramo y día). Lo enviado que no está en el log va aparte. */
export function juntar(log, sent) {
  const free = new Set(sent), rows = log.map((e) => { const own = sent.find((x) => free.has(x) && x.sid === e.id && x.day === e.d); if (own) free.delete(own); return { ...e, own }; });
  return { rows: rows.sort((a, b) => b.d.localeCompare(a.d)), rest: [...free].sort((a, b) => String(b.day || '').localeCompare(String(a.day || ''))) };
}

const line = (label, v) => (v ? `<p><b>${label}</b> <span translate="no">${esc(v)}</span></p>` : '');
/** Lo que escribió la persona: compañeros, caudal, porteos, obstáculos, notas y enlaces. */
function own(x) {
  if (!x) return '';
  const e = x.extra || {}, h = e.minutes ? `${Math.floor(e.minutes / 60)} h ${String(e.minutes % 60).padStart(2, '0')} min` : '';
  const flow = Number.isFinite(e.flow?.v) ? `${e.flow.v.toLocaleString('es-ES')} ${e.flow.on === 'h' ? 'm' : 'm³/s'}` : '';
  return `${line('Con', (x.companions || []).join(', '))}${line('Hora', e.time)}${line('Duración', h)}${line('Caudal', flow)}${e.feel ? `<p>${FEEL[e.feel] || ''}</p>` : ''}${e.portage === 'yes' ? line('Porteos', e.portages || 'sí') : ''}${line('Embarcación', (e.craft || []).join(', '))}${line('Obstáculos', e.hazards)}${line('Notas', e.notes)}${line('Enlaces', (x.albums || []).join(' '))}`;
}
const item = (when, title, sub, side, more) => `<li><time translate="no">${when}</time><div><p class="cpp-t" translate="no"><b>${esc(title[0])}</b>${title[1] ? ` · ${esc(title[1])}` : ''}</p>${sub}${more}</div><span class="cpp-k" translate="no">${side}</span></li>`;

/** @param people Map id → compañero. @param index Map id → tramo. */
export function copiaHtml({ name, me, log, sent, people, index, today }) {
  const { rows, rest } = juntar(log, sent), years = [...new Set(rows.map((e) => e.d.slice(0, 4)))];
  const place = (e) => `<p class="cpp-s" translate="no">${esc([e.rg, e.c].filter(Boolean).join(', '))}</p>`, side = (g, k) => [g, k ? `${num(k)} km` : ''].filter(Boolean).map(esc).join(' · ');
  const row = (e) => {
    const x = e.x || {}, mates = (e.p || []).filter((o) => o !== me).map((o) => people.get(o)?.name).filter(Boolean);
    // Si la persona escribió con quién iba, vale su lista; las fotos del día y las suyas no se repiten.
    const mine = e.own && { ...e.own, albums: (e.own.albums || []).filter((u) => !(e.f || []).includes(u)) };
    return item(fecha(e.d), [e.r, x.nm || e.s], place(e), side(x.g || e.g, km(e)),
      `${mine?.companions?.length ? '' : line('Con', mates.join(', '))}${line('Embarque', x.a)}${line('Desembarque', x.b)}${own(mine)}${line('Notas', [x.x, x.o, x.p].filter((t) => t && t !== mine?.extra?.notes).join(' · '))}${line('Enlaces', [...(e.f || []), x.w].filter(Boolean).join(' '))}`);
  };
  const extra = (x) => { const s = index.get(x.sid); return item(fecha(x.day) || '—', s ? [s.r, s.s] : [x.sid], s ? place(s) : '', s ? side(s.g, s.k) : '', `<p>${ST[x.status] || ''}</p>${own(x)}`); };
  const total = rows.reduce((t, e) => t + km(e), 0);
  return `<h1>Mis descensos</h1><p class="cpp-h">${name ? `<b translate="no">${esc(name)}</b> · ` : ''}<span>Copia del ${fecha(today)}</span></p>
    ${rows.length ? `<p class="cpp-h"><span>${rows.length} descensos</span> · <span translate="no">${num(total)} km</span></p>` : ''}
    ${years.map((y) => { const l = rows.filter((e) => e.d.startsWith(y)); return `<h2 translate="no">${y} <small>${l.length} · ${num(l.reduce((t, e) => t + km(e), 0))} km</small></h2><ol>${l.map(row).join('')}</ol>`; }).join('')}
    ${rest.length ? `<h2>${rows.length ? 'Enviados que no están en la lista' : 'Mis descensos aportados'} <small translate="no">${rest.length}</small></h2><ol>${rest.map(extra).join('')}</ol>` : ''}
    <p class="cpp-f" translate="no">The River Guide · Packrafting.cat · kayak-whitewater-river-guide.packrafting.cat</p>`;
}

/** Abre la ventana de impresión del dispositivo, que también guarda en PDF. */
export async function imprimirCopia(data) {
  document.querySelector('.cpp')?.remove();
  const el = document.createElement('div'), root = document.documentElement, title = document.title;
  el.className = 'cpp'; el.innerHTML = copiaHtml(data); document.body.append(el); root.classList.add('cpp-on');
  await new Promise((ok) => { setTimeout(ok, 300); }); // i18n-runtime.js traduce lo recién añadido
  document.title = [el.querySelector('h1').textContent, data.name, data.today].filter(Boolean).join(' - '); // nombre del PDF
  // En iPhone, print() vuelve antes de dibujar la hoja: se retira al volver a tocar la página, no al acabar.
  addEventListener('pointerdown', () => { el.remove(); root.classList.remove('cpp-on'); document.title = title; }, { once: true });
  print();
}
