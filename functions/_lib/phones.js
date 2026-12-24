/** Teléfono de los socios, para escribirles por WhatsApp. Se guarda cifrado con la misma clave que los emails (EMAIL_SECRET), ligado a su fila. */
import { open, seal } from './emails.js';
export { phone } from '../../public/js/telefono.js';

const tied = (id) => `tel:${id}`;
export const sealPhone = (env, tel, id) => seal(env, tel, tied(id));
export const openPhone = (env, sealed, id) => open(env, sealed, tied(id));
