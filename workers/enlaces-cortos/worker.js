// go.packrafting.cat/<nombre>: enlaces cortos. La lista la publica la guía; el Worker no hay que tocarlo para añadir enlaces.
const GUIDE = 'https://kayak-whitewater-river-guide.packrafting.cat';
// La misma lista en dos sitios, y vale la primera que conteste: la guía está en la misma zona de Cloudflare que `go`,
// y una petición de un Worker a su propia zona puede fallar aunque desde fuera cargue bien.
const LISTS = [
  GUIDE + '/data/enlaces-cortos.json',
  'https://raw.githubusercontent.com/packrafting-cat/river-guide/main/public/data/enlaces-cortos.json',
];
const FRESH = 5 * 60 * 1000;

let saved = null; // última lista buena { links, at }

const keyOf = (pathname) => {
  let s = pathname.replace(/^\/+|\/+$/g, '');
  try { s = decodeURIComponent(s); } catch { /* dirección mal codificada: se busca tal cual */ }
  return s.normalize('NFC').toLowerCase();
};

async function readList(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(3000), cf: { cacheTtl: 300, cacheEverything: true } });
  if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
  return new Map(Object.entries((await r.json()).links));
}

async function loadLinks(now) {
  if (saved && now - saved.at < FRESH) return saved.links;
  try {
    saved = { links: await Promise.any(LISTS.map(readList)), at: now };
  } catch (e) {
    console.error('enlaces-cortos: no se ha podido leer la lista:', (e.errors || [e]).map((x) => x.message).join(' · '));
  }
  return saved ? saved.links : new Map();
}

const go = (url, status = 302) => new Response(null, { status, headers: { location: url, 'cache-control': 'no-cache' } });

const withQuery = (target, search) => {
  if (!search) return target;
  const u = new URL(target);
  for (const [k, v] of new URLSearchParams(search)) if (!u.searchParams.has(k)) u.searchParams.append(k, v);
  return u.toString();
};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const key = keyOf(url.pathname);
    if (!key) return go(GUIDE + '/');

    const target = (await loadLinks(Date.now())).get(key);
    if (target) return go(withQuery(target, url.search));

    // Red de seguridad: lo que aún no está en la lista se pregunta a Rebrandly, el origen de siempre de go.packrafting.cat.
    try {
      const r = await fetch(request, { redirect: 'manual', signal: AbortSignal.timeout(4000) });
      const to = r.headers.get('location');
      if (to && r.status >= 300 && r.status < 400 && !to.includes('rebrandly.com/broken-links')) {
        console.log('enlaces-cortos: solo en Rebrandly:', key);
        return go(to);
      }
    } catch { /* Rebrandly no contesta: a la búsqueda de la guía */ }

    return go(GUIDE + '/?' + new URLSearchParams({ q: key.replace(/[-_+]+/g, ' ') }));
  },
};
