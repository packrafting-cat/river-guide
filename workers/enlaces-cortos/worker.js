// go.packrafting.cat/<nombre>: enlaces cortos. La lista la publica la guía; el Worker no hay que tocarlo para añadir enlaces.
const GUIDE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const LIST = GUIDE + '/data/enlaces-cortos.json';
const FRESH = 5 * 60 * 1000;

let saved = null; // última lista buena { links, at }

const keyOf = (pathname) => {
  let s = pathname.replace(/^\/+|\/+$/g, '');
  try { s = decodeURIComponent(s); } catch { /* dirección mal codificada: se busca tal cual */ }
  return s.normalize('NFC').toLowerCase();
};

async function loadLinks(now) {
  if (saved && now - saved.at < FRESH) return saved.links;
  try {
    const r = await fetch(LIST, { signal: AbortSignal.timeout(3000), cf: { cacheTtl: 300, cacheEverything: true } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    saved = { links: new Map(Object.entries((await r.json()).links)), at: now };
  } catch (e) {
    console.error('enlaces-cortos: no se ha podido leer la lista:', e.message);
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
