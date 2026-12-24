import test from 'node:test';
import assert from 'node:assert/strict';
import { thumb, bloggerItems, rssItems, latestOf, updateBlogs } from './blog-feeds.mjs';
import { AUTHORS } from './cronicas.mjs';
import { latestHtml, chroniclesHtml } from '../public/js/cronicas.js';

const [carlos, curro] = AUTHORS;
const entry = (title, d, path, extra = {}) => ({ title: { $t: title }, published: { $t: `${d}T10:00:00` }, link: [{ rel: 'alternate', href: `http://lavidaessilbar.blogspot.com${path}` }], content: { $t: '' }, ...extra });
const item = (t, u, img) => `<item><title><![CDATA[${t}]]></title><link>${u}</link><pubDate>Fri, 12 Jul 2024 18:10:03 +0000</pubDate><media:thumbnail url="${img}" /></item>`;

test('miniaturas: tamaño fijo y solo de servidores conocidos', () => {
  assert.equal(thumb('https://blogger.googleusercontent.com/img/b/R2/AVv/s72-c/IMG.JPG'), 'https://blogger.googleusercontent.com/img/b/R2/AVv/w320-h200-c/IMG.JPG');
  assert.equal(thumb('https://img.youtube.com/vi/abc/default.jpg'), 'https://img.youtube.com/vi/abc/mqdefault.jpg');
  assert.equal(thumb('https://sobreescalada.com/wp-content/a.jpg?w=99'), 'https://sobreescalada.com/wp-content/a.jpg?w=320&h=200&crop=1');
  for (const u of ['https://malo.com/a.jpg', 'javascript:alert(1)', '', null]) assert.equal(thumb(u), null);
});

test('Blogger: solo lo de río, y la primera foto si no hay miniatura', () => {
  const l = bloggerItems({ feed: { entry: [
    entry('El arte de dibujar croquis de escalada', '2026-06-25', '/2026/06/a.html'),
    entry('Packraft en Utrecht', '2026-10-15', '/2026/10/b.html', { content: { $t: '<img src="https://1.bp.blogspot.com/x/s640/p.jpg">' } }),
    entry('Rambla de la Viuda: el río imposible', '2026-03-21', '/2026/03/c.html')] } });
  const r = latestOf(carlos, l);
  assert.deepEqual(r.map((x) => x.title), ['Packraft en Utrecht', 'Rambla de la Viuda: el río imposible']);
  assert.equal(r[0].img, 'https://1.bp.blogspot.com/x/w320-h200-c/p.jpg');
  assert.ok(!('text' in r[0]));
});

test('RSS: título, fecha y entidades', () => {
  const [x] = rssItems(item('Tara &amp; Soca', 'https://sobreescalada.com/2024/07/12/x/', 'https://sobreescalada.com/a.jpg'));
  assert.deepEqual([x.title, x.d], ['Tara & Soca', '2024-07-12']);
});

test('si un blog falla se conserva lo anterior', async () => {
  const prev = { latest: [{ a: 'curro', url: 'u', title: 't', d: '2024-01-01' }], items: { z: { img: 'i' } }, own: { o: { title: 'x' } } };
  const { data, log } = await updateBlogs(prev, [], async () => { throw Error('caído'); });
  assert.deepEqual(data, prev);
  assert.equal(log.length, 3);
});

test('crónicas: miniatura del feed de su blog', async () => {
  const u = 'https://sobreescalada.com/2023/07/10/packraft-en-el-rio-soca-eslovenia/';
  const { data } = await updateBlogs({}, [u], async (q) => { if (q === curro.feed) return item('Soca', u, 'https://sobreescalada.com/s.jpg'); throw Error('no'); });
  assert.match(data.items[u].img, /s\.jpg\?w=320/);
  assert.match(chroniclesHtml([{ url: u, title: 'Soca' }], { thumbs: data.items }), /s\.jpg\?w=320&amp;h=200/);
});

test('widget vacío si no hay nada', () => { assert.equal(latestHtml([]), ''); assert.match(latestHtml([{ url: 'https://a.es', title: 'A', d: '2026-10-15', n: 'Ana' }]), /oct 2026/); });
