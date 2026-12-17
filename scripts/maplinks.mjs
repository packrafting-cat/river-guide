/**
 * Coordenadas de los enlaces de Google Maps de las columnas «Inicio» y «Fin» de la hoja (sitios de
 * Google Maps cerca del embarque y del desembarque: el propio embarque, un aparcamiento, un puente…).
 *
 * Casi todos son enlaces cortos (maps.app.goo.gl/…): se pide el enlace sin seguir la redirección y se
 * lee la dirección larga de la cabecera Location, que lleva las coordenadas (!3d<lat>!4d<lon> o @lat,lon).
 * Cada enlace se resuelve una sola vez: caché en data-cache/maplinks.json ({ url: [lat, lon] | null }).
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const MAX_PER_RUN = 1500;  // enlaces nuevos por sincronización (el resto, en la siguiente)
const CONCURRENCY = 8;

/** Coordenadas dentro de una URL larga de Google Maps (o null). */
export function coordsFromUrl(u) {
  if (!u) return null;
  let s;
  try { s = decodeURIComponent(u); } catch { s = u; }
  const ok = (la, lo) => (Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0)
    ? [Math.round(la * 1e6) / 1e6, Math.round(lo * 1e6) / 1e6] : null);
  // Pin del sitio: el último !3d…!4d… es el del lugar (los anteriores pueden ser de la búsqueda).
  const pins = [...s.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
  if (pins.length) return ok(Number(pins.at(-1)[1]), Number(pins.at(-1)[2]));
  const q = s.match(/[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (q) return ok(Number(q[1]), Number(q[2]));
  const at = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (at) return ok(Number(at[1]), Number(at[2]));
  const place = s.match(/\/place\/(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (place) return ok(Number(place[1]), Number(place[2]));
  return null;
}

async function resolve(url) {
  const direct = coordsFromUrl(url);
  if (direct) return direct;
  if (!/^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|maps\.google\.|www\.google\.[a-z.]+\/maps)/.test(url)) return null;
  let u = url;
  for (let hop = 0; hop < 5; hop++) {
    const r = await fetch(u, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (River Guide sync)', 'accept-language': 'es' } });
    const loc = r.headers.get('location');
    if (!loc) {
      // Algunas respuestas traen la dirección en el propio HTML (meta refresh / og:url).
      const t = r.status === 200 ? await r.text() : '';
      return coordsFromUrl((t.match(/https:\/\/www\.google\.[a-z.]+\/maps\/[^"'\s<>]+/) || [])[0] || '');
    }
    u = new URL(loc, u).href;
    const c = coordsFromUrl(u);
    if (c) return c;
  }
  return null;
}

/**
 * Devuelve { url: [lat, lon] | null } para todas las URL, resolviendo las nuevas (como mucho MAX_PER_RUN).
 * Las que fallan por red no se guardan (se reintentan); las que no tienen coordenadas se guardan como null.
 */
export async function resolveMapLinks(urls, cacheFile) {
  let cache = {};
  try { cache = JSON.parse(await readFile(cacheFile, 'utf8')); } catch { /* primera vez */ }
  const todo = [...new Set(urls.filter(Boolean))].filter((u) => !(u in cache)).slice(0, MAX_PER_RUN);
  let done = 0, failed = 0;
  for (let i = 0; i < todo.length; i += CONCURRENCY) {
    await Promise.all(todo.slice(i, i + CONCURRENCY).map(async (u) => {
      try { cache[u] = await resolve(u); done++; } catch { failed++; }
    }));
  }
  if (todo.length) {
    await mkdir(path.dirname(cacheFile), { recursive: true });
    const sorted = Object.fromEntries(Object.keys(cache).sort().map((k) => [k, cache[k]]));
    await writeFile(cacheFile, JSON.stringify(sorted, null, 1) + '\n');
    console.log(`Enlaces de Google Maps (Inicio/Fin): ${done} resueltos, ${failed} con error, ${Object.keys(cache).length} en caché.`);
  }
  return cache;
}
