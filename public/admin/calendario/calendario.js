// Montar los calendarios comunes (editor.js), con sus versiones (versiones.js), y darlos por acabados para que los socios los descarguen y los personalicen.
import { api, gate } from '/admin/session.js?v=1';
import { MESES, conPais } from './modelo.js';
import { montarEditor } from './editor.js';
import { montarVersiones } from './versiones.js';
import { montarOpciones } from './opciones.js';
import { montarPie } from './pie-pantalla.js';
import { largo, tipoDe } from '/js/calendario-fotos-modelo.js';
import { ANYOS, esAlbum, faltas, leerPagina } from './paginas.js';

const ANYO = ANYOS.at(-1), $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let datos = { eventos: [], festivos: {} }, descensos = [], editor = null, pie = null;
const versiones = montarVersiones($('#versiones'), { clave: () => editor.tipo, abrir: (c, nueva) => editor.abrir(c, nueva), antes: () => editor.guardar(), cambia: () => pintarAcabado(editor.tipo) });
const opciones = montarOpciones($('#opciones'), { clave: () => editor.tipo, mes: () => editor.mes, opcion: () => editor.extra, abrir: (o, nueva) => editor.abrirOpcion(o, nueva), antes: () => editor.guardar(), falta: () => editor.falta() });
const nombreDe = (c) => largo(versiones.de(c), versiones.lista());
const poner = (body) => ({ method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Los álbumes de las bajadas de ese mes (de cualquier año) y los que ya se han usado en estos calendarios. */
function albumes({ mes: m, usados }) {
  const vistos = new Set(), delMes = descensos.filter((d) => esAlbum(d.f) && (!m || Number(d.d.slice(5, 7)) === m) && !vistos.has(d.f) && vistos.add(d.f));
  const op = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`, de = (u) => { const d = descensos.find((x) => x.f === u); return d ? `${d.r} · ${d.d.slice(0, 4)}` : `…${u.slice(-8)}`; };
  return `${usados.length ? `<optgroup label="Ya usados en el calendario">${usados.map((u) => op(u, de(u))).join('')}</optgroup>` : ''}
    <optgroup label="${m ? `Bajadas de ${MESES[m - 1].toLowerCase()}` : 'Todas las bajadas'}">${delMes.map((d) => op(d.f, `${d.r}${d.s ? ` · ${d.s}` : ''} · ${d.d.slice(0, 4)}`)).join('')}</optgroup>`;
}
function pintarAcabado(t) {
  const a = versiones.de(t).acabado;
  $('#acabar').textContent = a ? 'Volver a darlo por acabado' : 'Dar por acabado';
  $('#abrir-otra').hidden = !a;
  $('#acabado').textContent = a ? `Los socios ven ${nombreDe(t)} tal como estaba el ${new Date(a).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. Lo que cambies después no les llega hasta que lo vuelvas a dar por acabado.` : `Al dar ${nombreDe(t)} por acabado, los socios pueden escogerlo, descargarlo y hacerse el suyo a partir de él.${versiones.lista().filter((v) => v.clave.split('~')[0] === t.split('~')[0]).length > 1 ? ' Cada versión se da por acabada por separado.' : ''}`;
}
async function cerrar(si) {
  const t = editor.tipo, di = (x) => { $('#acabado').textContent = x; };
  await editor.guardar();
  const falta = si ? editor.pendiente() : [];
  if (falta.length) { di(`Todavía no se puede. Falta algo en: ${falta.map(([m]) => (m ? MESES[m - 1].toLowerCase() : 'portada')).join(', ')}.`); return; }
  try {
    const r = await api(`/api/calfotos/acabado/${t}`, si ? poner({ paginas: editor.paginas(), ...datos }) : { method: 'DELETE' }), j = await r.json();
    if (!r.ok) throw new Error(j.error);
    versiones.acabado(t, j.at || null); pintarAcabado(t);
  } catch (e) { di(`No ha salido: ${e.message}`); }
}
$('#acabar').onclick = () => cerrar(true);
$('#abrir-otra').onclick = () => cerrar(false);

gate('calendario', async () => {
  const leer = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`no se ha podido leer ${u}`); return r.json(); };
  const [ev, festivos, bajadas, gente] = await Promise.all([leer('/data/eventos.json'), leer(`/admin/calendario/festivos-${ANYO}.json`), leer('/data/calendar.json'), leer('/data/companeros.json').catch(() => []), versiones.leer(), opciones.leer(), document.fonts.load('400 20px "Open Sans"'), document.fonts.load('700 20px "Open Sans"')]);
  datos = { eventos: conPais(ev), festivos };
  descensos = bajadas.flatMap((d) => [d.f || []].flat().map((f, i, l) => ({ ...d, f, s: [d.s, l.length > 1 && `álbum ${i + 1}`].filter(Boolean).join(' · ') })));
  // Lo que ya se sabe de una foto: las candidatas y, si la hay, la lista Top del equipo.
  const pedir = async (u) => { const r = await api(u); return r.ok ? (await r.json()).fotos || [] : []; };
  pie = montarPie($('#propuesta'), { rows: bajadas, nombres: new Map(gente.map((g) => [g.id, g.name])),
    sabidas: async () => (await Promise.all(['equipo', 'foton'].map((x) => pedir(`/api/calfotos/${x}`).catch(() => [])))).flat(),
    poner: (t) => editor.cambiar((p) => { p.pie = t; }) });
  const [, t0, m0, o0] = location.hash.match(/^#((?:paisajes|packrafters)(?:~\d)?)-(\d|1[0-2])(?:_(\d))?$/) || []; // desde «Fotos por descensos»
  let vista = '', lugar = ''; // la tira de versiones solo se rehace al cambiar de versión
  editor = montarEditor({ mes: Number(m0 || 0),
    datos: () => datos, titulo: () => `ASOCIACIÓN PACKRAFTING.CAT ${ANYO}`, faltas, albumes, alPintar: (m, t) => { pintarAcabado(t); if (editor) pie.mirar(editor.pagina); if (t !== vista) { vista = t; versiones.pintar(); } const x = `${t}-${m}-${editor?.extra}`; if (editor && x !== lugar) { lugar = x; opciones.pintar(); } $('.fin').hidden = !!editor?.extra; }, nombre: nombreDe,
    async cargar(t) { const r = await api(`/api/laminas/${ANYO}/${t}`), j = await r.json(); if (!r.ok) throw new Error(j.error); return Object.fromEntries(Object.entries(j.paginas).map(([m, { v, ...p }]) => [m, { p, v }])); },
    async guardar(t, m, h) { const r = await api(`/api/laminas/${ANYO}/${t}/${m}`, poner({ pagina: leerPagina(h.p).pagina, v: h.v })), j = await r.json().catch(() => ({})); if (r.status === 409) return { choque: true }; if (!r.ok) throw new Error(j.error || `error ${r.status}`); return j; },
    candidatas: async () => { pie.olvidar(); const r = await api('/api/calfotos/equipo'); return r.ok ? (await r.json()).fotos : []; },
    fotoUrl: (u, w) => `/api/laminas/foto?u=${encodeURIComponent(u)}&w=${w}`,
  });
  $('#pie').addEventListener('input', () => pie.mirar(editor.pagina));
  $('main').hidden = false; await editor.abrir(versiones.existe(t0) ? t0 : 'paisajes');
  const o = `${tipoDe(editor.tipo)}_${o0}`; if (o0 && opciones.existe(o, editor.mes)) await editor.abrirOpcion(o);
});
