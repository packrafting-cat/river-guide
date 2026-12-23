/** Compras conjuntas: textos que comparten el servidor, el panel y la página de invitados. Sin DOM. */
export const STATUS = { proposed: 'Pendiente de validar', rejected: 'No aprobada', draft: 'Borrador', open: 'Abierta', closed: 'Cerrada: preparando el pedido', ordered: 'Pedida al proveedor', shipped: 'Envío confirmado por el proveedor', received: 'Envío recibido', done: 'Entregada a todos', cancelled: 'Cancelada' };
/** Recorrido normal de una compra, para enseñar por dónde va. */
export const STEPS = ['open', 'closed', 'ordered', 'shipped', 'received', 'done'];
export const PAYMENTS = { deposit: 'Ingreso en la asociación', bizum: 'Bizum a la asociación', organizer: 'Bizum a quien organiza la compra' };
export const PICKUP = 'Las compras conjuntas se recogen según se haya pactado con quien organiza la compra. Si no podéis quedar y hay que enviar algún producto con urgencia, el envío lo paga quien lo recibe, no quien organiza. Se intentará usar el sistema de envío más barato.';
export const SHIPPING = 'Los portes se dividen entre las personas que hacen el pedido.';
export const DISCOUNT = 'Aún no sabemos el descuento. El proveedor suele concretarlo al hacer el pedido, según la cantidad y los productos.';
export const DONATE = 'Es voluntario y solo lo ve quien organiza la compra.';
export const HIDDEN = 'Alguien del grupo';

export const longDay = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : '');
export const linkOf = (origin, token) => `${origin}/compra/#${token}`;

/** Presentación que se propone al crear la compra. */
export const introFor = ({ title, supplier }) => `Hacemos un pedido conjunto a ${supplier || 'un proveedor'}${title ? `: ${title}` : ''}. Al pedir juntos compartimos los portes y podemos conseguir mejor precio.

Mira lo que ya se ha pedido y añade lo tuyo: cuántas unidades, qué producto y, si hace falta, la talla o el color. Puedes cambiarlo mientras la compra esté abierta.`;

/** Mensajes de WhatsApp para el grupo. */
export function groupMessage(kind, { title, supplier, deadline, link }) {
  const until = deadline ? `📅 Hasta el ${longDay(deadline)}.` : '';
  const body = {
    open: [`🛶 *Compra conjunta: ${title}*`, `Abrimos un pedido conjunto a ${supplier}. Compartimos portes y pedimos precio de grupo.`, `Esta vez lo hacemos con nuestra app, The River Guide: abre el enlace, di quién eres y añade lo que quieres. También verás lo que piden los demás.\n👉 ${link}`, until],
    remind: [`⏰ *Últimos días: ${title}*`, `Si quieres algo de ${supplier}, añádelo aquí:\n👉 ${link}`, until],
    closed: [`✅ *Compra cerrada: ${title}*`, `Ya no se pueden añadir cosas. Enviamos la lista a ${supplier} y os contamos el precio final.`, `Tu pedido:\n👉 ${link}`],
    ordered: [`🧾 *Pedido hecho: ${title}*`, `Ya hemos hecho el pedido a ${supplier}. Os avisaremos cuando confirme el envío.`, `Tu pedido:\n👉 ${link}`],
    shipped: [`🚚 *En camino: ${title}*`, `${supplier} ha confirmado el envío. Os avisaremos cuando llegue.`, `Tu pedido:\n👉 ${link}`],
    received: [`📦 *Ya ha llegado: ${title}*`, PICKUP, `Tu pedido:\n👉 ${link}`],
  }[kind];
  return body.filter(Boolean).join('\n\n');
}

const norm = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Junta lo que es igual (producto, variante, enlace y comentario) y suma las cantidades. Sin nombres. */
export function grouped(items) {
  const by = new Map();
  for (const x of items) {
    const k = JSON.stringify([norm(x.what), norm(x.variant), x.url || '', norm(x.note)]);
    if (by.has(k)) by.get(k).qty += x.qty; else by.set(k, { what: x.what, variant: x.variant, url: x.url, note: x.note, qty: x.qty });
  }
  return [...by.values()].sort((a, b) => a.what.localeCompare(b.what, 'es') || String(a.variant).localeCompare(String(b.variant), 'es', { numeric: true }));
}
const ORDER = {
  es: ['Hola:', 'Este es nuestro pedido conjunto:', 'Total de unidades', '¿Nos podéis pasar el precio con descuento, los portes a España en un solo envío y el plazo de entrega?', 'Gracias,'],
  en: ['Hello,', 'This is our group order:', 'Total units', 'Could you send us the discounted price, the shipping cost to Spain in one parcel and the delivery time?', 'Thank you,'],
  fr: ['Bonjour,', 'Voici notre commande groupée :', 'Total des unités', 'Pouvez-vous nous indiquer le prix remisé, les frais de port vers l’Espagne en un seul envoi et le délai de livraison ?', 'Merci,'],
};
export function supplierOrder(items, lang = 'es') {
  const t = ORDER[lang] || ORDER.es, list = grouped(items);
  return `${t[0]}\n\n${t[1]}\n\n${list.map((x) => `- ${x.qty} × ${x.what}${x.variant ? ` (${x.variant})` : ''}${x.note ? ` · ${x.note}` : ''}${x.url ? `\n  ${x.url}` : ''}`).join('\n')}\n\n${t[2]}: ${list.reduce((n, x) => n + x.qty, 0)}\n\n${t[3]}\n\n${t[4]}\nPackrafting.cat`;
}
