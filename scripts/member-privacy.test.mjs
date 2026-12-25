import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SECTIONS, UPDATED, privacyMain } from './privacy-page.mjs';
import translations from '../i18n/privacidad.mjs';

test('la política de socios describe la sincronización y coincide con la página publicada', () => {
  const section = SECTIONS.find(([title]) => title === 'Socios de la asociación');
  assert.ok(section);
  const text = section[1].join(' ');
  for (const phrase of ['hoja privada de altas', 'estado de pago', 'no solicita ni copia el DNI', 'GitHub Actions', 'copia cifrada', 'pasados siete días', 'no concede accesos ni envía invitaciones automáticamente', 'puedes oponerte']) assert.ok(text.includes(phrase), phrase);
  const html = readFileSync(new URL('../public/privacidad/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes(privacyMain().trim()), 'la página generada no coincide con la fuente');
  assert.ok(html.includes(UPDATED));
  for (const [i, lang] of ['en','ca','fr','it','pl'].entries()) {
    const dict = JSON.parse(readFileSync(new URL('../public/i18n/'+lang+'.json', import.meta.url), 'utf8'));
    for (const key of [section[0], ...section[1]]) {
      const row = translations.find(r => r[0] === key);
      assert.ok(row?.[i+1], lang + ': ' + key);
      assert.equal(dict[key], row[i+1]);
    }
  }
});
