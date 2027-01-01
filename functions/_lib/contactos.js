/**
 * Cómo se puede preguntar a quien «Juega en casa»: Instagram, otra red o web, WhatsApp y teléfono, todos voluntarios.
 * Se guarda en un solo texto, una línea por contacto: los enlaces tal cual, porque se publican, y «x:…» con los teléfonos cifrados
 * (misma clave que los emails). '' = a través de Packrafting.cat. Los teléfonos solo se dan a quien ha entrado en su cuenta.
 */
import { open, seal } from './emails.js';
import { cleanContact } from './references.js';
import { phone } from '../../public/js/telefono.js';

const TIED = 'juega-en-casa', INSTAGRAM = /^https:\/\/www\.instagram\.com\//;
const lines = (raw) => String(raw || '').split('\n').filter(Boolean);
const links = (raw) => lines(raw).filter((x) => !x.startsWith('x:'));
/** Lo que ve todo el mundo: el primer enlace, los demás si los hay y si además tiene teléfono. */
export function publicContact(raw) {
  const [contact = '', ...more] = links(raw);
  return { contact, ...(more.length ? { more } : {}), ...(lines(raw).length > links(raw).length ? { phone: true } : {}) };
}
/** Todo, para la propia persona o para quien ha entrado. → { instagram, web, wa, tel } */
export async function openContact(env, raw) {
  const l = links(raw), x = lines(raw).find((s) => s.startsWith('x:')), tel = x ? JSON.parse(await open(env, x.slice(2), TIED)) : {};
  return { instagram: l.find((u) => INSTAGRAM.test(u)) || '', web: l.find((u) => !INSTAGRAM.test(u)) || '', wa: tel.wa || '', tel: tel.tel || '' };
}
/** Lo que envía el formulario: { via: true }, { contacts: { instagram, web, wa, tel } } o, como antes, { contact }. → { contact } para guardar, o { error } */
export async function packContact(env, b) {
  if (b?.via === true) return { contact: '' };
  const c = b?.contacts && typeof b.contacts === 'object' ? b.contacts : { web: b?.contact }, has = (k) => String(c[k] ?? '').trim(), out = [], nums = {};
  for (const k of ['instagram', 'web']) if (has(k)) {
    const u = cleanContact(has(k));
    if (!u || (k === 'instagram' && !INSTAGRAM.test(u))) return { error: k === 'instagram' ? 'Revisa tu usuario de Instagram.' : 'Revisa la dirección de tu red o tu web. Ahí no van emails ni teléfonos.' };
    if (!out.includes(u)) out.push(u);
  }
  for (const k of ['wa', 'tel']) if (has(k)) {
    nums[k] = phone(has(k));
    if (!nums[k]) return { error: 'Revisa el número de teléfono. Si no es de España, ponlo con su prefijo.' };
  }
  if (Object.keys(nums).length) out.push(`x:${await seal(env, JSON.stringify(nums), TIED)}`);
  return out.length ? { contact: out.join('\n') } : { error: 'Pon al menos una forma de contacto o elige Packrafting.cat.' };
}
