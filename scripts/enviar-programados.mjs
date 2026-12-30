#!/usr/bin/env node
/** Envía por push lo programado que ya toca (mensajes-programados.yml). La guía decide qué: aquí solo se pide hasta que no queda nada. */
import { fileURLToPath } from 'node:url';
import { avisar, pedir } from './guia-api.mjs';

/** Repetir es seguro: la guía guarda por dónde va antes de enviar cada lote. */
export async function enviar(site, { max = 100, pausa = 1000, ...opts } = {}) {
  for (let i = 0; i < max; i++) {
    const r = await pedir(`${site}/api/mensajes/enviar`, { method: 'POST', ...opts });
    console.log(JSON.stringify(r));
    if (r.pending !== true) return;
    await new Promise((f) => setTimeout(f, pausa));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await enviar(process.env.SITE).catch((e) => { avisar('Mensajes programados', `${e.message}. Lo pendiente sale en la siguiente ejecución o con la primera visita.`); process.exit(1); });
}
