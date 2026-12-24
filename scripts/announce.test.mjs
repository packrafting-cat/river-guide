import test from 'node:test';
import assert from 'node:assert/strict';
import { announcementMessage } from './site-pages.mjs';
import { LANGS } from '../public/js/mensajes-modelo.js';

const s = (id, river) => ({ id, river, section: `T ${id}`, page: `/rios/x/${id}/` });
const known = [s('v', 'Éume')];
const url = (...f) => announcementMessage(f, known).url;

test('destino del aviso de tramos nuevos', () => {
  assert.equal(url(s('a', 'Sil')), '/rios/x/a/');
  assert.equal(url(s('a', 'Eume'), s('b', 'Eume')), '/tramos/');
  assert.equal(url(s('a', 'Sil'), s('b', 'Eume')), '/tramos/');
  assert.equal(url(s('a', 'Sil'), s('b', 'Lor')), '/rios/');
  assert.equal(announcementMessage([s('a', 'Sil'), s('b', 'Sil')], known).title, 'Nuevo río: Sil');
  assert.equal(announcementMessage([s('a', 'Sil'), s('b', 'Lor')]).url, '/tramos/');
});

test('el aviso sale en todos los idiomas, con los nombres de la guía', () => {
  const many = announcementMessage(['a', 'b', 'c', 'd', 'e'].map((x) => s(x, 'Sil')), [s('v', 'Sil')]);
  for (const m of [many, announcementMessage([s('a', 'Sil')], known), announcementMessage([s('a', 'Sil'), s('b', 'Sil')], known), announcementMessage([s('a', 'Sil'), s('b', 'Lor')], known)]) {
    assert.deepEqual(Object.keys(m.tr).sort(), [...LANGS].sort());
    for (const l of LANGS) { assert.ok(m.tr[l].title && m.tr[l].body, l); assert.notEqual(m.tr[l].title, m.title, l); assert.match(m.tr[l].title + m.tr[l].body, /Sil/, l); }
  }
  assert.deepEqual(many.tr.pl, { title: '5 nowych odcinków w The River Guide', body: 'Sil · T a, Sil · T b, Sil · T c i jeszcze 2' });
  assert.deepEqual(announcementMessage([s('a', 'Sil'), s('b', 'Sil')], known).tr.pl, { title: 'Nowa rzeka: Sil', body: '2 odcinki: T a, T b' });
});
test('un solo tramo: la ficha se traduce y una descripción sin traducir no sale a medias', () => {
  const one = announcementMessage([{ ...s('a', 'Sil'), grade: 'III', km: 12, country: 'España', description: 'Texto nuevo que nadie ha traducido todavía.' }], known);
  assert.match(one.body, /Texto nuevo/);
  assert.equal(one.tr.pl.body, 'Stopień III · 12 km · Hiszpania');
  assert.doesNotMatch(one.tr.en.body, /Texto nuevo|España/);
});
