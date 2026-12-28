/**
 * /quedadas/?q=<id>: la vista previa del enlace en WhatsApp y Facebook dice qué río y qué día. Solo cambia las etiquetas:
 * lleva lo mismo que se ve sin cuenta (río, tramo, día y nivel).
 */
import { GRADES, longDay, titleOf, todayIn } from '../../public/js/quedadas-modelo.js';
import { ensureMeets, meetById } from '../_lib/quedadas.js';

export async function onRequestGet({ request, env, next }) {
  const url = new URL(request.url), id = url.searchParams.get('q') || '', res = await next();
  if (!env.DB || !/^\d{1,9}$/.test(id) || !(res.headers.get('content-type') || '').includes('text/html')) return res;
  let m = null;
  try { await ensureMeets(env.DB); m = await meetById(env.DB, Number(id)); } catch (e) { console.error('vista previa de quedada:', e?.message); }
  if (!m) return res;
  const title = m.status === 'cancelled' ? `Cancelada: ${m.river}, ${longDay(m.day)}` : titleOf(m, todayIn());
  const text = [m.section, longDay(m.day), m.level ? `nivel mínimo ${GRADES[m.level]}` : '', ['open', 'sure'].includes(m.status) && m.day >= todayIn() ? '¿Te apuntas?' : ''].filter(Boolean).join(' · ');
  const s = await env.ASSETS.fetch(new URL(`/data/${/^rm-\d+$/.test(m.sid) ? 'rivermap' : 'sections'}/${m.sid}.json`, url)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const image = /^https:\/\/lh3\.googleusercontent\.com\/[^=]+$/.test(s?.image || '') ? `${s.image}=w1200-h630-c` : '';
  const set = (value) => ({ element(e) { if (value) e.setAttribute('content', value); } });
  const out = new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(`${title} · The River Guide`); } })
    .on('meta[property="og:title"], meta[name="twitter:title"]', set(title))
    .on('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]', set(text))
    .on('meta[property="og:url"]', set(`${url.origin}/quedadas/?q=${m.id}`))
    .on('meta[property="og:image"], meta[name="twitter:image"]', set(image))
    .transform(res);
  const h = new Headers(out.headers); h.set('cache-control', 'no-store'); h.delete('etag');
  return new Response(out.body, { status: out.status, headers: h });
}
