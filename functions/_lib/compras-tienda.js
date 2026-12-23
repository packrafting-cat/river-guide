/**
 * Lee de la tienda del proveedor qué producto es un enlace: nombre, variantes, referencia y precio.
 * Solo se consulta la web del proveedor de esa compra, y solo tiendas Shopify, que publican cada ficha en JSON.
 */
const bare = (h) => h.toLowerCase().replace(/^www\./, '');

/** { api, page, variant } o null si el enlace no es de un producto de esa tienda. */
export function productLink(url, shop) {
  let u, s;
  try { u = new URL(url); s = new URL(shop); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.port || bare(u.hostname) !== bare(s.hostname)) return null;
  const handle = (u.pathname.match(/\/products\/([\w%-]{1,200})\/?$/) || [])[1];
  if (!handle) return null;
  const variant = u.searchParams.get('variant');
  return { api: `https://${u.hostname}/products/${handle}.json`, page: `https://${u.hostname}${u.pathname}`, variant: /^\d{1,20}$/.test(variant || '') ? variant : '' };
}

const text = (v, n = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
/**
 * → { title, page, variant, variants: [{ id, name, sku, price }] } con el precio en céntimos (null si no es en euros)
 * false: no es un producto que se pueda leer · null: la tienda no ha contestado, se puede volver a intentar
 */
export async function readProduct(url, shop) {
  const l = productLink(url, shop);
  if (!l) return false;
  try {
    const r = await fetch(l.api, { redirect: 'manual', signal: AbortSignal.timeout(4000), headers: { accept: 'application/json' }, cf: { cacheTtl: 3600, cacheEverything: true } });
    if (r.status === 404) return false;
    if (!r.ok) return null;
    const p = (await r.json())?.product;
    if (!p?.title || !Array.isArray(p.variants) || !p.variants.length) return false;
    const variants = p.variants.slice(0, 100).map((v) => ({
      id: String(v.id), name: v.title === 'Default Title' ? '' : text(v.title), sku: text(v.sku, 60),
      price: v.price_currency === 'EUR' && /^\d+(\.\d+)?$/.test(v.price) ? Math.round(Number(v.price) * 100) : null,
    }));
    return { title: text(p.title), page: l.page, variant: variants.some((v) => v.id === l.variant) ? l.variant : variants.length === 1 ? variants[0].id : '', variants };
  } catch { return null; }
}

/** Lo que se guarda con el pedido: '' si no se reconoce, null si hay que volver a mirarlo, o { title, name, sku } en JSON. */
export async function reference(url, shop) {
  if (!url) return '';
  const p = await readProduct(url, shop);
  if (!p) return p === false ? '' : null;
  const v = p.variants.find((x) => x.id === p.variant);
  return JSON.stringify({ title: p.title, name: v?.name || '', sku: v?.sku || '' });
}
