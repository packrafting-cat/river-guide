/** Toda la API: apunta una muestra de quién la usa (functions/_lib/uso.js) y sigue. */
import { note } from '../_lib/uso.js';
export function onRequest(ctx) {
  note(ctx);
  return ctx.next();
}
