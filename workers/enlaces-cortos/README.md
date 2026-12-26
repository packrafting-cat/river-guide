# Enlaces cortos (go.packrafting.cat)

Worker de Cloudflare que sustituye a Rebrandly. `go.packrafting.cat/<nombre>` lleva al destino que dice
`public/data/enlaces-cortos.json`. Esa lista la genera la sincronización de la hoja (`scripts/enlaces-cortos.mjs`) desde
la pestaña «Enlaces cortos» (Nombre · Destino). Para añadir o cambiar un enlace se edita la pestaña, no el Worker.
Los ríos de la guía (también los de RiverMap) que no están en la pestaña tienen enlace solos: `go.packrafting.cat/<río>` abre `/rios/<río>/`.

1. Si el nombre está en la lista, redirige (302, para poder cambiar el destino después). No distingue mayúsculas y conserva los parámetros.
2. Si no está, pregunta a Rebrandly, que sigue siendo el origen de `go` en el DNS.
3. Si tampoco existe allí, abre la búsqueda de la guía con ese nombre.

**Fusionar esto en `main` no lo activa.** Se activa en Cloudflare: Worker `enlaces-cortos`, ruta `go.packrafting.cat/*`
y el registro DNS `go` en «Proxied». Para volver atrás, se pone el registro en «DNS only»: contesta Rebrandly como antes.

Rebrandly no garantiza funcionar detrás del proxy de Cloudflare, así que el paso 2 es una ayuda temporal:
antes de activar, la lista tiene que incluir todos los enlaces que ya existen.

Pruebas: `node --test workers/enlaces-cortos/worker.test.mjs`
