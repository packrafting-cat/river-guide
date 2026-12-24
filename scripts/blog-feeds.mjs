/**
 * Miniaturas y últimas entradas de los blogs (/data/blogs.json), a partir de sus feeds públicos.
 *  - latest: lo último de río de cada compañero (título, enlace, fecha y miniatura). Filtro en scripts/cronicas.json.
 *  - items: miniatura de cada crónica enlazada en la hoja · own: título y portada de nuestros artículos.
 * Se guardan direcciones, no fotos ni textos. Si un blog no responde, se conserva lo que había.
 * Lo ejecuta la sincronización antes de generar las páginas. Pruebas: node --test scripts/blog-feeds.test.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AUTHORS, chronicle, cleanUrl } from './cronicas.mjs';

const OWN_FEED = 'https://blog.packrafting.cat/feed.rss';
const PER_AUTHOR = 6, MISSING_PER_RUN = 20;
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => String(s || '').replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, x, n) => (d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : ENT[n.toLowerCase()] ?? m));
const plain = (s) => decode(decode(String(s || '').replace(/<[^>]+>/g, ' '))).replace(/\s+/g, ' ').trim();

/** Miniatura de 320 × 200 en el propio servidor del blog. Solo de servidores conocidos. */
export function thumb(value) {
  let u;
  try { u = new URL(decode(value)); } catch { return null; }
  if (u.protocol === 'http:') u.protocol = 'https:';
  if (u.protocol !== 'https:' || u.username) return null;
  if (/^(blogger|lh\d)\.googleusercontent\.com$|\.bp\.blogspot\.com$/.test(u.host)) {
    return /\/[swh]\d+[^/]*\/[^/]*$/.test(u.pathname) ? u.href.replace(/\/[swh]\d+[^/]*\/([^/]*)$/, '/w320-h200-c/$1') : u.href.replace(/=[^/=]*$/, '') + '=w320-h200-c';
  }
  if (/^(img\.youtube|i\.ytimg)\.com$/.test(u.host)) return u.href.replace(/\/[^/]+\.jpg.*$/, '/mqdefault.jpg');
  if (u.host === 'sobreescalada.com' || /\.files\.wordpress\.com$/.test(u.host)) return `https://${u.host}${u.pathname}?w=320&h=200&crop=1`;
  if (u.host === 'exposure.accelerator.net') return u.href.replace(/resize\(\d+/, 'resize(600');
  return null;
}

/** Entradas de un feed de Blogger (JSON). */
export const bloggerItems = (json) => (json?.feed?.entry || []).map((e) => {
  const html = (e.content || e.summary || {}).$t || '';
  return {
    url: cleanUrl(e.link?.find((l) => l.rel === 'alternate')?.href), title: plain(e.title?.$t), d: String(e.published?.$t || '').slice(0, 10),
    img: thumb(e.media$thumbnail?.url) || thumb((html.match(/<img[^>]+src=["']([^"']+)/i) || [])[1]), text: plain(html).slice(0, 200),
  };
}).filter((x) => x.url && x.title);

/** Entradas de un feed RSS (WordPress y Exposure). */
export const rssItems = (xml) => [...String(xml || '').matchAll(/<item\b[\s\S]*?<\/item>/g)].map(([x]) => {
  const tag = (n) => (x.match(new RegExp(`<${n}\\b[^>]*>(?:\\s*<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>\\s*)?</${n}>`)) || [])[1];
  const att = (n) => (x.match(new RegExp(`<${n}\\b[^>]*\\burl=["']([^"']+)`)) || [])[1];
  const t = Date.parse(tag('pubDate') || '');
  return { url: cleanUrl(decode(tag('link'))), title: plain(tag('title')), d: t ? new Date(t).toISOString().slice(0, 10) : '', img: thumb(att('media:thumbnail')) || thumb(att('enclosure')) || thumb(att('media:content')), text: '' };
}).filter((x) => x.url && x.title);

/** Lo último de río: sin filtro si el feed ya viene por categoría. */
export function latestOf(author, items) {
  const re = author.filtro && new RegExp(author.filtro, 'iu'), no = author.excluye && new RegExp(author.excluye, 'iu');
  return items.filter((x) => (!re || re.test(x.title) || re.test(x.text)) && !(no && no.test(x.title)))
    .sort((a, b) => b.d.localeCompare(a.d)).slice(0, PER_AUTHOR)
    .map(({ url, title, d, img }) => ({ a: author.id, n: author.nombre, url, title, d, ...(img ? { img } : {}) }));
}

async function get(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'River Guide (kayak-whitewater-river-guide.packrafting.cat)' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw Error(`${r.status} en ${url}`);
  return r.text();
}

export async function updateBlogs(prev, chronicles, read = get) {
  const out = { latest: [], items: { ...prev.items }, own: { ...prev.own } }, log = [];
  for (const a of AUTHORS) {
    const urls = [...new Set(chronicles.map(chronicle).filter((c) => c?.a === a.id && !c.q).map((c) => c.url))];
    const keep = (l) => { for (const x of l) if (x.img && urls.includes(x.url)) out.items[x.url] = { img: x.img }; };
    const parse = (t) => (a.tipo === 'blogger' ? bloggerItems(JSON.parse(t)) : rssItems(t));
    try {
      const list = parse(await read(a.feed));
      keep(list);
      const last = latestOf(a, list);
      if (!last.length) throw Error('feed sin entradas de río');
      out.latest.push(...last);
    } catch (e) { log.push(`${a.blog}: ${e.message}`); out.latest.push(...(prev.latest || []).filter((x) => x.a === a.id)); }
    // Crónicas antiguas: Blogger, una a una; WordPress, pasando páginas de la categoría.
    let n = 0;
    for (let p = 2; a.tipo === 'wordpress' && p <= 5 && urls.some((u) => !out.items[u]); p++) {
      try { const l = parse(await read(`${a.feed}?paged=${p}`)); keep(l); if (!l.length) break; } catch { break; }
    }
    for (const u of a.tipo === 'blogger' ? urls.filter((x) => !out.items[x]) : []) {
      if (n++ >= MISSING_PER_RUN) break;
      try { keep(parse(await read(`https://${a.dominio}/feeds/posts/default?alt=json&path=${encodeURIComponent(new URL(u).pathname)}`))); } catch (e) { log.push(e.message); }
    }
  }
  try {
    const list = rssItems(await read(OWN_FEED));
    if (!list.length) throw Error('feed vacío');
    for (const x of list) out.own[x.url.replace(/\/+$/, '')] = { title: x.title, ...(x.img ? { img: x.img } : {}) };
  } catch (e) { log.push(`Blog propio: ${e.message}`); }
  return { data: out, log };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
  const json = async (f, d) => { try { return JSON.parse(await readFile(path.join(dir, f), 'utf8')); } catch { return d; } };
  const prev = await json('blogs.json', { latest: [], items: {}, own: {} });
  const { data, log } = await updateBlogs(prev, ((await json('cronicas.json', {})).items || []).map((c) => c.url));
  const text = JSON.stringify(data, null, 1) + '\n';
  if (text !== JSON.stringify(prev, null, 1) + '\n') await writeFile(path.join(dir, 'blogs.json'), text);
  console.log(`Blogs: ${data.latest.length} últimas, ${Object.keys(data.items).length} miniaturas de crónicas, ${Object.keys(data.own).length} artículos propios.${log.length ? `\n - ${log.join('\n - ')}` : ''}`);
}
