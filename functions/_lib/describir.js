/**
 * Describe con IA (Workers AI, plan gratis) lo que se ve en una foto candidata del calendario. Es un apunte para el equipo: ayuda a escribir el pie.
 * Nunca dice quién sale ni qué río es: eso lo pone una persona.
 */
import { traerFoto } from './laminas.js';
import { MAX, texto } from '../../public/js/calendario-fotos-modelo.js';

const MODELO = '@cf/google/gemma-4-26b-a4b-it';
const PIDE = `Describe la foto en castellano, en una sola frase de 160 caracteres como mucho, para ayudar a escribir el pie de un calendario de packraft y kayak.
Di solo lo que se ve con claridad: cuántas personas y qué hacen (remar, saltar, esperar en la orilla, llevar el barco a cuestas), la embarcación y su color, si llevan bicis, el agua (rápido, salto, remanso, lago) y algún detalle concreto del paisaje. Cuenta también los barcos vacíos y a quien está al fondo.
Las embarcaciones son casi siempre packrafts: balsas hinchables cortas, anchas, de tubos redondos y gruesos, a menudo con cubrebañeras. Escribe «packraft» aunque se parezca a un kayak o esté en tierra. Escribe «kayak» solo si es claramente de plástico rígido, estrecho y con aristas; nunca «balsa».
Escribe siempre «persona» o «personas», nunca hombre ni mujer. Si se ve claramente algún niño, dilo. No digas nombres, ni qué río o lugar puede ser, ni la edad, el origen o el aspecto físico de nadie, y no leas marcas.
Frase natural y directa: sin valoraciones («espectacular», «impresionante»), sin relleno («en un entorno de», «rodeado de vegetación») y sin empezar por «La foto» o «En la imagen».
Responde solo con la frase.`;

/** Respuesta del modelo → una frase limpia, o ''. */
export function leerFrase(r) {
  const t = texto(r?.choices?.[0]?.message?.content ?? r?.response, 2000).replace(/^["«“*\s]+|["»”*\s]+$/g, '');
  if (t.length <= MAX.vista) return t;
  const corta = t.slice(0, MAX.vista), fin = corta.lastIndexOf('. ');
  return fin > 60 ? corta.slice(0, fin + 1) : `${corta.slice(0, corta.lastIndexOf(' ', MAX.vista - 1)).replace(/[,;:]$/, '')}…`;
}

/** otra: true para cambiar la que ya hay; si no, lo escrito por una persona no se pisa. → { vista } o { error, status } */
export async function describir(env, db, id, otra) {
  if (!env.AI) return { error: 'La descripción con IA no está disponible aquí.', status: 501 };
  const f = Number.isInteger(id) ? await db.prepare('SELECT src, vista FROM cal_fotos WHERE id = ?').bind(id).first() : null;
  if (!f) return { error: 'Esta foto ya no está.', status: 404 };
  if (f.vista && !otra) return { vista: f.vista };
  const foto = await traerFoto(f.src, 1024);
  if (foto.error) return foto;
  const u = new Uint8Array(await new Response(foto.body).arrayBuffer());
  let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  let vista;
  try {
    vista = leerFrase(await env.AI.run(MODELO, { messages: [{ role: 'user', content: [{ type: 'text', text: PIDE }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${btoa(s)}` } }] }], max_completion_tokens: 200, temperature: 0.2, chat_template_kwargs: { enable_thinking: false } }));
  } catch (e) {
    console.error('describir', e?.message || e);
    return { error: 'La IA no ha podido responder. Puede que se haya acabado el cupo gratis de hoy.', status: 502 };
  }
  if (!vista) return { error: 'La IA no ha sabido describirla.', status: 502 };
  const r = await db.prepare('UPDATE cal_fotos SET vista = ? WHERE id = ? AND vista = ?').bind(vista, id, f.vista).run();
  return r.meta.changes ? { vista } : { error: 'Alguien la acaba de cambiar. Recarga la página.', status: 409 };
}
