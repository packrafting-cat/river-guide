// Montar los calendarios comunes (editor.js), con sus versiones (versiones.js), y darlos por acabados para que los socios los descarguen y los personalicen.
import { api, can, gate } from '/admin/session.js?v=1';
import { MESES, conPais } from './modelo.js';
import { montarEditor } from './editor.js';
import { montarVersiones } from './versiones.js';
import { montarOpciones } from './opciones.js';
import { montarElegir } from './elegir.js';
import { filas } from './explorar/explorar-modelo.js';
import { montarPie } from './pie-pantalla.js';
import { largo, tipoDe } from '/js/calendario-fotos-modelo.js';
import { ANYOS, faltas, leerPagina, visibles } from './paginas.js';

const ANYO = ANYOS.at(-1), $ = (s) => document.querySelector(s);
let datos = { eventos: [], festivos: {} }, editor = null, pie = null, elegir = null;
const versiones = montarVersiones($('#versiones'), { clave: () => editor.tipo, abrir: (c, nueva) => editor.abrir(c, nueva), antes: () => editor.guardar(), cambia: () => pintarAcabado(editor.tipo) });
const opciones = montarOpciones($('#opciones'), { clave: () => editor.tipo, mes: () => editor.mes, opcion: () => editor.extra, abrir: (o, nueva) => editor.abrirOpcion(o, nueva), antes: () => editor.guardar(), falta: () => editor.falta() });
const nombreDe = (c) => largo(versiones.de(c), versiones.lista());
const fotoUrl = (u, w) => `/api/laminas/foto?u=${encodeURIComponent(u)}&w=${w}`;
const poner = (body) => ({ method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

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
  // Lo que ya se sabe de una foto: las candidatas y lo elegido en «Fotos favoritas», con quién sale.
  const pedir = async (u) => { const r = await api(u); return r.ok ? (await r.json()).fotos || [] : []; };
  pie = montarPie($('#propuesta'), { rows: bajadas, nombres: new Map(gente.map((g) => [g.id, g.name])),
    sabidas: async () => (await Promise.all(['equipo', 'seleccion'].map((x) => pedir(`/api/calfotos/${x}`).catch(() => [])))).flat(),
    poner: (t) => editor.cambiar((p) => { p.pie = t; }) });
  elegir = montarElegir($('#escoger'), { anyo: ANYO - 1,
    filas: async () => { const p = can('companeros') ? await api('/api/companions/data').then((r) => (r.ok ? r.json() : null)).catch(() => null) : null; return filas(bajadas, p?.rows); },
    top: async () => { const [g, fotos] = await Promise.all([api('/api/calfotos/galeria').then((r) => (r.ok ? r.json() : {})), pedir('/api/calfotos/foton')]); return { u: g.u || '', fotos }; },
    candidatas: () => { pie.olvidar(); return pedir('/api/calfotos/equipo'); },
    lugar: () => { const l = visibles(editor.pagina); return { mes: editor.mes, tipo: tipoDe(editor.tipo), hueco: editor.hueco, huecos: l.length, foto: l[editor.hueco] || null }; },
    cabe: (f) => editor.cabe(f), fotoUrl,
    poner: (f) => editor.ponerFoto(f && { src: f.src, w: f.w, h: f.h, album: f.album || '', ...(f.fz ? { fx: f.fx, fy: f.fy, fz: f.fz } : {}) }, f?.id ? f : null),
    cerrado: () => { $('#vista').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); $('#elegir').focus({ preventScroll: true }); } });
  const [, t0, m0, o0] = location.hash.match(/^#((?:paisajes|packrafters)(?:~\d)?)-(\d|1[0-2])(?:_(\d))?$/) || []; // desde «Fotos por descensos»
  let vista = '', lugar = ''; // la tira de versiones solo se rehace al cambiar de versión
  editor = montarEditor({ mes: Number(m0 || 0),
    datos: () => datos, titulo: () => `ASOCIACIÓN PACKRAFTING.CAT ${ANYO}`, faltas, alPintar: (m, t) => { pintarAcabado(t); if (editor) { pie.mirar(editor.pagina); elegir.mirar(); } if (t !== vista) { vista = t; versiones.pintar(); } const x = `${t}-${m}-${editor?.extra}`; if (editor && x !== lugar) { lugar = x; opciones.pintar(); } $('.fin').hidden = !!editor?.extra; }, nombre: nombreDe,
    async cargar(t) { const r = await api(`/api/laminas/${ANYO}/${t}`), j = await r.json(); if (!r.ok) throw new Error(j.error); return Object.fromEntries(Object.entries(j.paginas).map(([m, { v, ...p }]) => [m, { p, v }])); },
    async guardar(t, m, h) { const r = await api(`/api/laminas/${ANYO}/${t}/${m}`, poner({ pagina: leerPagina(h.p).pagina, v: h.v })), j = await r.json().catch(() => ({})); if (r.status === 409) return { choque: true }; if (!r.ok) throw new Error(j.error || `error ${r.status}`); return j; },
    elegir: () => elegir.abrir(),
    fotoUrl,
  });
  $('#pie').addEventListener('input', () => pie.mirar(editor.pagina));
  $('main').hidden = false; await editor.abrir(versiones.existe(t0) ? t0 : 'paisajes');
  const o = `${tipoDe(editor.tipo)}_${o0}`; if (o0 && opciones.existe(o, editor.mes)) await editor.abrirOpcion(o);
});
