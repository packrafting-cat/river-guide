/** Compras conjuntas: textos que comparten el servidor, el panel y la página de invitados. Sin DOM. */
export const STATUS = { proposed: 'Pendiente de validar', rejected: 'No aprobada', draft: 'Borrador', open: 'Abierta', closed: 'Cerrada: preparando el pedido', ordered: 'Pedida al proveedor', shipped: 'Envío confirmado por el proveedor', received: 'Envío recibido', done: 'Entregada a todos', cancelled: 'Cancelada' };
/** Recorrido normal de una compra, para enseñar por dónde va. */
export const STEPS = ['open', 'closed', 'ordered', 'shipped', 'received', 'done'];
export const PAYMENTS = { deposit: 'Ingreso en la asociación', bizum: 'Bizum a la asociación', organizer: 'Bizum a quien organiza la compra' };
export const PICKUP = 'Las compras conjuntas se recogen según se haya pactado con quien organiza la compra. Si no podéis quedar y hay que enviar algún producto con urgencia, el envío lo paga quien lo recibe, no quien organiza. Se intentará usar el sistema de envío más barato.';
export const SHIPPING = 'Los portes se dividen entre las personas que hacen el pedido.';
export const DISCOUNT = 'Aún no sabemos el descuento. El proveedor suele concretarlo al hacer el pedido, según la cantidad y los productos.';
export const DONATE = 'Packrafting.cat es una asociación sin ánimo de lucro que llevamos entre voluntarios. Con tu descuento nos ayudas a seguir organizando actividades y manteniendo esta guía.';
/** Participante especial: lo que se compra para la asociación. Solo lo añade quien administra la guía. */
export const CLUB = '@asociacion', CLUB_NAME = 'Packrafting.cat';
export const HIDDEN = 'Alguien del grupo';

/** '59,99', '1.299 €' → céntimos. '' → null. Si no se entiende, NaN. */
export function cents(v) {
  let s = String(v ?? '').replace(/[\s€]/g, '');
  if (!s) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '');
  return /^\d{1,5}([.,]\d{1,2})?$/.test(s) ? Math.round(Number(s.replace(',', '.')) * 100) : NaN;
}
export const euros = (c) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
/** Para volver a ponerlo en un formulario. */
export const plainEuros = (c) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','));
export const percent = (d) => `${String(d).replace('.', ',')} %`;
export const shippingText = (b) => b.shipping || (b.ship_cents == null ? SHIPPING : `Los portes cuestan ${euros(b.ship_cents)} y se dividen entre las personas que hacen el pedido.`);
export const discountText = (b) => b.discount || (b.disc == null ? DISCOUNT : `El proveedor nos hace un ${percent(b.disc)} de descuento.`);
/**
 * Cuentas de una compra, en céntimos. Los portes se reparten a partes iguales entre las personas que piden algo, sin perder
 * céntimos. La asociación no paga portes, salvo que sea la única que pide.
 * items: [{ member, qty, price }] · donors: quienes donan su descuento, que lo pagan igual · club: participante de la asociación.
 * → { people, units, missing, sum, discount, shipping, total, donated, each: { [member]: { sum, discount, shipping, total, missing } } }
 */
export function accounts(items, { ship_cents: ship = null, disc = null } = {}, donors = new Set(), club = null) {
  const each = {};
  for (const x of items) {
    const e = each[x.member] ??= { sum: 0, missing: 0 };
    if (x.price == null) e.missing += x.qty; else e.sum += x.price * x.qty;
  }
  const ids = Object.keys(each), out = { people: ids.length, units: items.reduce((n, x) => n + x.qty, 0), missing: 0, sum: 0, discount: disc == null ? null : 0, shipping: ship, donated: 0 };
  const payers = ids.filter((id) => Number(id) !== club), split = payers.length ? payers : ids;
  ids.forEach((id) => {
    const i = split.indexOf(id);
    const e = each[id], off = Math.round((e.sum * (disc || 0)) / 100), gives = donors.has(Number(id));
    e.shipping = ship == null ? null : i < 0 ? 0 : Math.floor(ship / split.length) + (i < ship % split.length ? 1 : 0);
    e.off = disc == null ? null : off; // lo que donaría o dona
    e.discount = disc == null ? null : gives ? 0 : off;
    e.total = e.sum - (e.discount || 0) + (e.shipping || 0);
    out.sum += e.sum; out.missing += e.missing; if (disc != null) out.discount += off; if (gives) out.donated += off;
  });
  out.total = out.sum - (out.discount || 0) + (ids.length ? ship || 0 : 0);
  return { ...out, each };
}

export const longDay = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : '');
export const linkOf = (origin, token) => `${origin}/compra/#${token}`;

/** Presentación que se propone al crear la compra. */
export const introFor = ({ title, supplier }) => `Hacemos un pedido conjunto a ${supplier || 'un proveedor'}${title ? `: ${title}` : ''}. Al pedir juntos compartimos los portes y podemos conseguir mejor precio.

Mira lo que ya se ha pedido y añade lo tuyo: cuántas unidades, qué producto y, si hace falta, la talla o el color. Puedes cambiarlo mientras la compra esté abierta.`;

/** Mensajes de WhatsApp para el grupo. */
export function groupMessage(kind, { title, supplier, deadline, link }) {
  const until = deadline ? `📅 Hasta el ${longDay(deadline)}.` : '';
  const body = {
    open: [`🛶 *Compra conjunta: ${title}*`, `Abrimos un pedido conjunto a ${supplier}. Compartimos portes y pedimos precio de grupo.`, `Esta vez lo hacemos con nuestra app, The River Guide: abre el enlace, di quién eres y añade lo que quieres. También verás lo que piden los demás.\n👉 ${link}`, until, '💚 Y si te apetece echar una mano, al apuntarte puedes donar tu descuento a la asociación.'],
    remind: [`⏰ *Últimos días: ${title}*`, `Si quieres algo de ${supplier}, añádelo aquí:\n👉 ${link}`, until],
    closed: [`✅ *Compra cerrada: ${title}*`, `Ya no se pueden añadir cosas. Enviamos la lista a ${supplier} y os contamos el precio final.`, `Tu pedido:\n👉 ${link}`],
    ordered: [`🧾 *Pedido hecho: ${title}*`, `Ya hemos hecho el pedido a ${supplier}. Os avisaremos cuando confirme el envío.`, `Tu pedido:\n👉 ${link}`],
    shipped: [`🚚 *En camino: ${title}*`, `${supplier} ha confirmado el envío. Os avisaremos cuando llegue.`, `Tu pedido:\n👉 ${link}`],
    received: [`📦 *Ya ha llegado: ${title}*`, PICKUP, `Tu pedido:\n👉 ${link}`],
  }[kind];
  return body.filter(Boolean).join('\n\n');
}

/** Lo que le puede faltar a alguien, en pocas palabras. */
export const NEEDS = { join: 'No ha entrado', order: 'Ha entrado y no ha pedido', price: 'Falta el precio de algún producto', pay: 'No ha pagado', pick: 'No ha recogido su pedido' };
/** ¿Se sabe ya lo que paga cada persona? Sin portes o descuento no se reclama ningún pago. */
export const priced = (buy) => buy.ship_cents != null && buy.disc != null;
/**
 * Quién falta y qué le falta, según el estado. buy: con open (sigue admitiendo pedidos) · people: con linked (ha entrado).
 * → [{ id, name, needs: [...], total }] total: lo que le toca pagar, en céntimos, si le falta el pago
 */
export function missing({ buy, people, items }) {
  const club = people.find((p) => p.companion === CLUB)?.id, sum = accounts(items, buy, new Set(people.filter((p) => p.donate).map((p) => p.id)), club).each;
  const open = buy.status === 'open' && buy.open, later = ['closed', 'ordered', 'shipped', 'received', 'done'].includes(buy.status), here = ['received', 'done'].includes(buy.status);
  return people.filter((p) => p.id !== club && ['invited', 'joined'].includes(p.status)).map((p) => {
    const e = sum[p.id], needs = [];
    if (open && !e) needs.push(p.linked ? 'order' : 'join');
    if (open && e?.missing) needs.push('price');
    if (later && e && !p.paid && priced(buy) && !e.missing) needs.push('pay');
    if (here && e && !p.delivered_at) needs.push('pick');
    return { id: p.id, name: p.name, needs, total: needs.includes('pay') ? e.total : null };
  }).filter((x) => x.needs.length);
}
/** Aviso dentro de la guía. Sin importes: puede salir en la pantalla del móvil. */
export function nudgeText(needs, { title, deadline }) {
  const until = deadline ? ` Hasta el ${longDay(deadline)}.` : '';
  if (needs.includes('pay')) return { title: `💶 Falta tu pago: ${title}`, body: `${needs.includes('pick') ? 'Tu pedido ya ha llegado. ' : ''}Abre la compra para ver cuánto es y cómo pagar. Si ya has pagado, avisa a quien la organiza.` };
  if (needs.includes('pick')) return { title: `📦 Tu pedido te espera: ${title}`, body: 'Ya ha llegado. Queda con quien organiza la compra para recogerlo.' };
  if (needs.includes('price')) return { title: `🛒 Falta un precio: ${title}`, body: `Añade el precio de lo que has pedido y calcularemos bien el total.${until}` };
  if (needs.includes('order')) return { title: `🛒 Aún no has pedido nada: ${title}`, body: `Si quieres algo, añádelo a la lista.${until}` };
  return { title: `🛶 Compra conjunta: ${title}`, body: `Estás en la lista. Mira si te interesa algo y añádelo.${until}` };
}
/** Mensaje de WhatsApp para una sola persona. */
export function personMessage({ name, needs, total }, { title, supplier, deadline, link, payinfo }) {
  const has = (k) => needs.includes(k), until = deadline ? `📅 Hasta el ${longDay(deadline)}.` : '';
  const first = name.split(' ')[0], out = [`Hola, ${first.charAt(0).toUpperCase()}${first.slice(1)} 👋`];
  if (has('join')) out.push(`Estamos haciendo una compra conjunta a ${supplier}: *${title}*. Te he puesto en la lista por si quieres algo. Abre el enlace, elige tu nombre y añade lo tuyo:\n👉 ${link}`, until, 'Si esta vez no te interesa, no tienes que hacer nada.');
  if (has('order')) out.push(`Has entrado en la compra conjunta *${title}*, pero todavía no has pedido nada. Si quieres algo, añádelo aquí:\n👉 ${link}`, until);
  if (has('price')) out.push(`En tu pedido de *${title}* falta el precio de algún producto. ¿Lo puedes añadir? Así calculamos bien el total:\n👉 ${link}`, until);
  if (has('pick')) out.push(`Ya ha llegado tu pedido de *${title}* 📦 ¿Cuándo te va bien recogerlo?`);
  if (has('pay')) out.push(`${has('pick') ? 'También falta tu pago' : `Falta tu pago de la compra conjunta *${title}*`}: *${euros(total)}*.`, payinfo ? `Cómo pagar: ${payinfo}` : '', `Tu pedido:\n👉 ${link}`, 'Si ya lo has pagado, dímelo y lo apunto. ¡Gracias!');
  return out.filter(Boolean).join('\n\n');
}

const norm = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
/**
 * Junta lo que es igual y suma las cantidades. Sin nombres ni precios. Si la tienda reconoce el enlace (ref), manda su
 * nombre, su variante y su referencia; si no, sale lo que escribió cada persona.
 */
export function grouped(items) {
  const by = new Map();
  for (const x of items) {
    const known = x.ref?.name || x.ref?.sku, g = known ? { what: x.ref.title, variant: x.ref.name, sku: x.ref.sku, url: '', note: x.note || '' } : { what: x.what, variant: x.variant || '', sku: '', url: x.url || '', note: x.note || '' };
    const k = JSON.stringify([norm(g.what), norm(g.variant), g.sku, g.url, norm(g.note)]);
    if (by.has(k)) by.get(k).qty += x.qty; else by.set(k, { ...g, qty: x.qty });
  }
  return [...by.values()].sort((a, b) => a.what.localeCompare(b.what, 'es') || a.variant.localeCompare(b.variant, 'es', { numeric: true }));
}
const ORDER = {
  es: { hi: 'Hola', quote: 'Este es nuestro pedido conjunto:', order: 'Confirmamos nuestro pedido conjunto, con las condiciones acordadas:', total: 'Total de unidades', ref: 'ref.', note: 'nota', bye: 'Gracias,',
    ask: ['¿Nos podéis enviar vuestra oferta con el descuento, los portes a España en un solo envío y el plazo de entrega? Decidnos también si algo no está disponible.'], ship: ['Dirección de envío:', '[escribe aquí la dirección]', '', 'Avisadnos cuando salga el envío, con el número de seguimiento, y mandadnos la factura.'] },
  ca: { hi: 'Hola', quote: 'Aquesta és la nostra comanda conjunta:', order: 'Confirmem la nostra comanda conjunta, amb les condicions acordades:', total: 'Total d’unitats', ref: 'ref.', note: 'nota', bye: 'Gràcies,',
    ask: ['Ens podeu enviar la vostra oferta amb el descompte, els ports a Espanya en un sol enviament i el termini de lliurament? Digueu-nos també si algun producte no està disponible.'], ship: ['Adreça d’enviament:', '[escribe aquí la dirección]', '', 'Aviseu-nos quan surti l’enviament, amb el número de seguiment, i envieu-nos la factura.'] },
  en: { hi: 'Hello', quote: 'This is our group order:', order: 'We confirm our group order, on the terms we agreed:', total: 'Total units', ref: 'ref.', note: 'note', bye: 'Thank you,',
    ask: ['Could you please send us your offer with the discount, the shipping cost to Spain in one single parcel and the delivery time? Please also tell us if anything is not available.'], ship: ['Shipping address:', '[escribe aquí la dirección]', '', 'Please let us know when it ships, with the tracking number, and send us the invoice.'] },
  fr: { hi: 'Bonjour', quote: 'Voici notre commande groupée :', order: 'Nous confirmons notre commande groupée, aux conditions convenues :', total: 'Total des unités', ref: 'réf.', note: 'note', bye: 'Merci,',
    ask: ['Pouvez-vous nous envoyer votre offre avec la remise, les frais de port vers l’Espagne en un seul envoi et le délai de livraison ? Dites-nous aussi si un article n’est pas disponible.'], ship: ['Adresse de livraison :', '[escribe aquí la dirección]', '', 'Merci de nous prévenir lors de l’expédition, avec le numéro de suivi, et de nous envoyer la facture.'] },
};
/** kind: 'quote' pide oferta · 'order' confirma el pedido. Nunca lleva precios. */
export function supplierOrder(items, { lang = 'es', kind = 'quote', contact = '', from = '' } = {}) {
  const t = ORDER[lang] || ORDER.es, list = grouped(items), out = [`${t.hi}${contact ? ` ${contact.split(' ')[0]}` : ''},`, '', t[kind], ''];
  let last = null;
  for (const x of list) {
    if (x.sku || !x.url) { if (x.what !== last) { if (last !== null) out.push(''); out.push(x.what); last = x.what; } } else if (last !== null) { out.push(''); last = null; }
    const name = x.sku || !x.url ? x.variant || x.what : `${x.what}${x.variant ? ` (${x.variant})` : ''}`;
    out.push(`- ${x.qty} × ${name}${x.sku ? ` (${t.ref} ${x.sku})` : ''}${x.note ? ` · ${t.note}: ${x.note}` : ''}`);
    if (x.url) out.push(`  ${x.url}`);
  }
  return [...out, '', `${t.total}: ${list.reduce((n, x) => n + x.qty, 0)}`, '', ...(kind === 'order' ? t.ship : t.ask), '', t.bye, `${from ? `${from} · ` : ''}Packrafting.cat`].join('\n');
}
