# Calendario en papel

El motor de láminas A3 está en `public/admin/calendario/` y lo comparten la pantalla de administración y este script. Lo normal es usar la pantalla (`/admin/calendario/`); el script sirve para sacar una muestra con fotos sueltas:

```
node scripts/calendario-papel/hacer.mjs          # deja el PDF en scripts/calendario-papel/salida/
node --test scripts/calendario-papel.test.mjs
```

- **Motor:** `modelo.js` (semanas, festivos y qué eventos entran), `lamina.js` (posición de todo, en mm), y tres salidas de la misma lista: `svg.js` (pantalla), `pdf.js` (imprenta, con 3 mm de sangrado) y `lienzo.js` (JPG a 300 ppp).
- **Fotos y pies:** en la D1 (tabla `laminas`), desde la pantalla. Para el script, en `fotos/` con `fotos/fotos.json` (`{ "1": { "fotos": ["enero.jpg"], "pie": "…" } }`; la portada es `"0"`). Este repositorio es público: **ni las fotos ni `salida/` se suben**.
- **Eventos:** `public/data/eventos.json`. Entran los de Europa y los propios; los de fuera, solo si el mes tiene un evento o ninguno y son de packraft.
- **Letra:** la más grande con la que cabe todo, de 12,5 a 7,8 pt (`LETRAS`). Lo que no cabe va al pie.
- **Festivos:** `festivos-2027.json`. Sin `donde`, sale como nacional; así van también los de cinco comunidades o más. **Contrastar con el BOE antes de imprimir** (BOE-A-2026-21254).

## Participación de los socios

`/calendario-2027/` (solo socios y equipo): votar, proponer fotos desde un álbum de Google Fotos, escribir pies y decir cómo se quiere el calendario. `/admin/calendario/candidatas/`: revisar las fotos, ver los votos y, con la zona «compras», llevar los pedidos y la forma de pago. API: `functions/api/calfotos/`; reglas y plazos: `public/js/calendario-fotos-modelo.js`; pruebas: `node --test scripts/calendario-fotos.test.mjs`. Las fotos, los nombres, la forma de pago y las láminas de otros años (`/api/calfotos/anteriores`) están solo en la D1.

## Acabado y personalizado

En `/admin/calendario/`, «Dar por acabado» guarda una copia (láminas, eventos y festivos) que los socios pueden descargar y personalizar en `/calendario-2027/mio/`: fotos, título y fechas propias. El editor es el mismo para los dos (`public/admin/calendario/editor.js`). De cada personalizado solo se guarda lo que cambia, y solo lo ve su dueño. Si un socio retira una foto que ya estaba en un calendario acabado, ese calendario deja de ofrecerse hasta que el equipo la cambie.

## Varias versiones de cada calendario

De Packrafters y de Paisajes puede haber hasta seis versiones, y cada socio escoge la suya. Se crean, se nombran y se borran en la tira de arriba de `/admin/calendario/` y `/admin/calendario/explorar/` (`versiones.js`), copiando las láminas de otra o vacías.

- **Clave:** la primera es el tipo (`paisajes`) y las demás llevan un número (`paisajes~2`). Va donde antes iba el tipo: `laminas.tipo`, `acabado:<clave>` en `cal_ajustes` y `tipo` en `cal_mio`. Los nombres, en `cal_versiones`. Las fotos candidatas y los votos son del calendario, comunes a todas sus versiones.
- **Qué ven los socios:** solo las que se dan por acabadas, cada una por separado. Salen con su portada en `/calendario-2027/` y con los doce meses en `/calendario-2027/mio/`. Quien ya tiene el suyo puede pasarlo a otra versión sin perder título, fechas ni láminas cambiadas.
- **Pedido de papel:** con dos o más versiones acabadas de un calendario, hay que decir cuál (`cal_pedidos.versiones`). El panel suma los de cada una.
- **Borrar:** no se puede si los socios la ven o si alguien ya la ha escogido.

## Escoger mes a mes

Además de las versiones, cada mes (y la portada) de Packrafters y de Paisajes puede tener hasta cinco láminas más, con la clave `paisajes_2`…`paisajes_6` en `laminas` (`opciones.js`, la tira de debajo de los meses). Son del calendario, no de una versión, y se ofrecen a los socios de una en una; la copia que ven está en `cal_ajustes` (`opcion:<clave>:<mes>`).

En `/calendario-2027/mio/`, el socio escoge la lámina de cada mes entre las de todas las versiones acabadas, de los dos calendarios, y las ofrecidas sueltas. Hace falta al menos una versión acabada de la que partir. Lo que escoge se copia en el suyo: no cambia aunque el equipo la retire después. Esas mezclas son para descargar; el pedido conjunto va por versiones enteras.
