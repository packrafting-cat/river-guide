/** Ficha publicada de un tramo por su id: de la guía, de RiverMap («rm-…») o de whitewater.guide («ww-…», repartidas por las dos primeras cifras). */
export async function sectionFile(env, request, sid) {
  if (!/^[a-z0-9-]{1,140}$/.test(sid || '')) return null;
  const ww = /^ww-[0-9a-f-]{36}$/.test(sid);
  const file = ww ? `ww/${sid.slice(3, 5)}` : `${/^rm-\d+$/.test(sid) ? 'rivermap' : 'sections'}/${sid}`;
  const r = await env.ASSETS.fetch(new URL(`/data/${file}.json`, request.url)).catch(() => null);
  const d = r?.ok ? await r.json().catch(() => null) : null;
  return (ww ? d?.[sid] : d) || null;
}
