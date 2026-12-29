import test from 'node:test';
import assert from 'node:assert/strict';
import { leerRutas, rutas } from './gasto-functions.mjs';

test('reconoce qué direcciones pasan por functions/', () => {
  const p = rutas(['_lib/x.js', 'api/album.js', 'api/flow/[[path]].js', 'api/lluvia/[file].js', 'quedadas/index.js', 'en/[[path]].js']);
  for (const u of ['/api/album', '/api/flow', '/api/flow/a/b', '/api/lluvia/x.png', '/quedadas/', '/en/', '/en/rios/x/']) assert.ok(p(u), u);
  for (const u of ['/', '/api/albumes', '/api/lluvia/a/b', '/quedadas/x', '/english/', '/_lib/x']) assert.ok(!p(u), u);
  assert.ok(rutas(['_middleware.js'])('/cualquiera/'), 'un _middleware en la raíz lo atiende todo');
});

test('lo que se descarga en cada visita no pasa por functions/', async () => {
  const p = await leerRutas();
  for (const u of ['/', '/b/map-AAAA.js', '/js/map.js', '/css/map.css', '/data/index.json', '/i18n/en.json', '/img/x.webp', '/vendor/x.js', '/fonts/x.woff2', '/rios/tara/', '/sw.js']) assert.ok(!p(u), `${u} gastaría el límite diario de Cloudflare`);
});
