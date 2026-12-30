/**
 * La API de la guía, para llamarla por dentro desde el conector de Claude (functions/mcp.js).
 * No están: auth (accesos y cuentas), conector, humano (comprueba que hay una persona delante), socios-import (solo el workflow), y lluvia, resumen y stats/hit, que son de la web.
 * Una API nueva se añade aquí; lo vigila scripts/conector.test.mjs.
 */
import { onRequest as actividad } from '../api/actividad/[[path]].js';
import { onRequest as backlog } from '../api/backlog/[[path]].js';
import { onRequest as calfotos } from '../api/calfotos/[[path]].js';
import { onRequest as community } from '../api/community/[[path]].js';
import { onRequest as companions } from '../api/companions/[[path]].js';
import { onRequest as compras } from '../api/compras/[[path]].js';
import { onRequest as coords } from '../api/coords/[[path]].js';
import { onRequest as flow } from '../api/flow/[[path]].js';
import { onRequest as fotos } from '../api/fotos/[[path]].js';
import { onRequest as gpx } from '../api/gpx/[[path]].js';
import { onRequest as guardado } from '../api/guardado/[[path]].js';
import { onRequest as hoja } from '../api/hoja/[[path]].js';
import { onRequest as laminas } from '../api/laminas/[[path]].js';
import { onRequest as mensajes } from '../api/mensajes/[[path]].js';
import { onRequest as patos } from '../api/patos/[[path]].js';
import { onRequest as picks } from '../api/picks/[[path]].js';
import { onRequest as preferidos } from '../api/preferidos/[[path]].js';
import { onRequest as preguntas } from '../api/preguntas/[[path]].js';
import { onRequest as propuestas } from '../api/propuestas/[[path]].js';
import { onRequest as push } from '../api/push/[[path]].js';
import { onRequest as quedadas } from '../api/quedadas/[[path]].js';
import { onRequest as redes } from '../api/redes/[[path]].js';
import { onRequest as referencias } from '../api/referencias/[[path]].js';
import { onRequest as regalos } from '../api/regalos/[[path]].js';
import { onRequest as rio } from '../api/rio/[[path]].js';
import { onRequest as rivermap } from '../api/rivermap/[[path]].js';
import { onRequest as stats } from '../api/stats/[[path]].js';
import { onRequest as tipos } from '../api/tipos/[[path]].js';
import { onRequest as wwguide } from '../api/wwguide/[[path]].js';
import { onRequestGet as album } from '../api/album.js';
import { onRequestGet as pendiente } from '../api/pendiente.js';
import { onRequestGet as puntos } from '../api/puntos.js';
import { onRequestGet as uso } from '../api/uso.js';

export const ROUTES = { actividad, backlog, calfotos, community, companions, compras, coords, flow, fotos, gpx, guardado, hoja, laminas, mensajes, patos, picks, preferidos, preguntas, propuestas, push, quedadas, redes, referencias, regalos, rio, rivermap, stats, tipos, wwguide };
/** Solo se consultan. */
export const READ_ONLY = { album, pendiente, puntos, uso };
