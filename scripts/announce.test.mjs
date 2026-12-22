import test from 'node:test';
import assert from 'node:assert/strict';
import { announcementMessage } from './site-pages.mjs';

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
