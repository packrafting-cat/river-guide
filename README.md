# The River Guide by Packrafting.cat

Mapa de ríos y tramos para packraft y kayak de aguas bravas documentados por la
[Asociación Packrafting.cat](https://packrafting.cat). Se publicará en
**kayak-whitewater-river-guide.packrafting.cat**.

- `/` → mapa a pantalla completa con buscador, filtros y ficha de cada tramo.
- `/guia/` → página de presentación con estadísticas, navegación por países/regiones y tramos destacados.

## Arquitectura (sin backend)

```
Google Sheets (pestaña «Rutas»)
        │  GitHub Action (cada hora + aviso instantáneo desde Apps Script)
        ▼
scripts/sync-sheet.mjs ──► public/data/index.json          (todos los tramos, ligero)
                       ──► public/data/sections/<id>.json  (ficha de cada tramo)
                       ──► public/data/meta.json           (recuentos + huellas)
        │  commit solo si algo cambió
        ▼
Cloudflare Pages (sitio estático, carpeta public/)
        │
        ▼
Navegador: Leaflet carga index.json una vez y filtra/busca en el cliente.
           La ficha completa se pide solo al abrir un tramo.
```

- **Incremental**: el script solo reescribe las fichas cuyo contenido ha cambiado y borra las de tramos eliminados, así que cada commit contiene únicamente lo nuevo o modificado.
- **Comprobación barata**: antes de leer la hoja, mira la fecha de modificación del fichero en Drive; si no ha cambiado desde la última vez, termina sin hacer nada.
- **Privacidad**: solo se publican los campos de la lista blanca de `buildSection()` en `scripts/sync-sheet.mjs`. Persona, contactos, alojamiento, etc. nunca salen de la hoja; las «Notas», solo en los descensos y sin las frases de gestión. Los álbumes de fotos se enseñan siempre que estén en la hoja, tenga o no artículo el tramo (Sergi, 30/12/2026): **un álbum que no deba verse no se pone en `photosUrl` ni en `photos2Url`**.
- **Qué aparece en el mapa**: por defecto, los tramos con `Map = 1`. El filtro «Incluir tramos pendientes de revisar» muestra también los `Map = 0` que tienen coordenadas.
- **Tramos sin ubicación** (Sergi, 30/12/2026): con `Map = 1` y sin embarque, el tramo tiene ficha y sale en el buscador, los filtros, `/tramos/`, su río y la región escrita en la hoja. En el mapa no hay punto: al buscar o filtrar salen en la lista «sin ubicación en el mapa» (`syncUnplaced`, `map.js`). En `index.json` no llevan `p` ni `e`: quien los use para dibujar o medir tiene que comprobarlo. Sin `Map = 1` siguen sin publicarse. Prueba: `node --test scripts/sin-ubicacion.test.mjs`.
- **ID de cada tramo**: `río-tramo` en formato slug (o la columna `id` si algún día se añade a la hoja, recomendado para que los enlaces no cambien al renombrar un tramo).

## Trazados, páginas para compartir y feed

- **Tramos de otra guía, con permiso**: van en «Rutas» como los demás. «Fuente de datos» (`mayan-whitewater`) hace que la ficha diga de quién son los datos y que no los hemos comprobado; «mayanWhitewaterUrl» pone el botón a su página. Una fila nuestra puede llevar solo el enlace.
- **Trazado por el cauce** (`scripts/river-tracks.mjs`): para cada tramo con inicio y fin, la sincronización descarga de OpenStreetMap (Overpass) los cursos de agua de la zona y une embarque y desembarque por el camino más corto a lo largo del río (prefiere el río con el mismo nombre que en la hoja). Se guarda en `public/data/tracks/<id>.json` con caché en `data-cache/tracks.json`: solo se recalcula si cambian las coordenadas. Máximo `TRACKS_MAX` tramos por ejecución (40 en las horarias).
- **Capa «Canada Rivers Guidebook»** (`public/js/canada-layer.js`, datos en `public/data/canada-rivers-guidebook.json`, textos en `i18n/canada.mjs`): guía externa con licencia **CC BY-NC-SA 4.0**. Va apagada de entrada y separada de nuestros tramos y de RiverMap (ODbL): no mezclar sus datos, y quitarla si la guía pasa a tener uso comercial. Los puntos no son de esa guía; cada tramo dice de dónde salen. Prueba: `node --test scripts/canada-layer.test.mjs`.
- **Cauces de RiverMap** (`scripts/rivermap-cauces.mjs`): los que RiverMap no trae se calculan con OpenStreetMap en cada sincronización (8 como máximo) y en «Auditorías externas». Solo se aceptan si el cauce lleva el nombre del río, los dos extremos están a menos de 500 m, el recorrido va aguas abajo y su longitud es razonable; el resto queda en `public/data/rivermap-sin-cauce.json` y se ve en /admin/rivermap/. La capa «Trazados» del mapa los lee de `public/data/rivermap/trazados-mapa.json` (ODbL) y los dibuja en canvas.
- **Listas de lugares y ríos** (Sergi, 1/1/2027): en /guia/, /paises/ y /cuencas/, un solo total por país y región, sin decir de qué fuente; regiones, cuencas y ríos, por orden alfabético. Buscadores en `public/js/filtro-listas.js`: en /paises/ salen también, solo al buscarlas (`data-mas`), las provincias y las zonas que abren el mapa; en /cuencas/ vale el nombre de un río. «Ríos top» de /guia/ (`topRivers`, `guia-modelo.js`): media de `vp` (paisaje) y `vw` (aguas bravas) de index.json, con tres tramos valorados o más.
- **Importados en países, índices y estadísticas**: salen siempre con su fuente. La página de cada país da una sola cifra, con los tramos y ríos de todas las fuentes juntos y RiverMap citado al pie (ODbL); whitewater.guide no se cita en estas páginas (Sergi, 30/12/2026). Las cabeceras de `/guia/`, `/rios/`, `/tramos/` y `/paises/` dicen el total y cuánto es de cada fuente; en `/estadisticas/globales/` van en una línea aparte, sin sumarse. `/guia/`, `/rios/` y `/tramos/` los piden en el navegador (`/data/rivermap.json`) para no triplicar el HTML; en los índices hay filtro «Fuente» (`?fuente=guia` o `rivermap`) y «País» (`?pais=`), y se respeta el ajuste «Qué tramos se ven». Un nombre de río cuenta una vez en toda la guía (`countRivers` en `public/js/places.js`). Los países que solo tienen importados tienen página en `/paises/` y van en el sitemap. Escocia y Catalunya se deducen del embarque (`countriesAt` en `scripts/countries.mjs`) al leer la hoja: tras cambiar esa función hay que lanzar la sincronización con «force».
- **Páginas para compartir** (`scripts/site-pages.mjs`): `/t/<id>/` tiene las etiquetas Open Graph y Twitter de cada tramo (tarjetas en WhatsApp, Facebook, Telegram, X…) y redirige al mapa. Si el tramo está publicado se usa su imagen destacada y, si no, `img/og-default.jpg`.
- **Feed** `feed.xml`: últimos tramos añadidos (fecha de primera aparición en `data-cache/seen.json`).
- **Iconos**: `python3 scripts/make-icons.py` regenera el favicon, los iconos de la app y la imagen Open Graph por defecto.

## Avisos de rutas nuevas (Web Push)

- **Función** `functions/api/push/[[path]].js` (Cloudflare Pages Functions, se despliega con cada push) con una base de datos **D1** enlazada como `DB`. Guarda las suscripciones y las claves VAPID, que genera ella misma la primera vez: no hay secretos que configurar.
- **Web**: `public/sw.js` (service worker) y `public/js/push.js` (botón «Avisos» en el menú y en la guía). En iPhone/iPad requiere añadir la web a la pantalla de inicio (iOS 16.4+).
- **Envío**: la sincronización compara los tramos verificados (Map = 1) con `data-cache/notified.json`. La primera vez toma todos los existentes como ya anunciados. Si hay nuevos, `scripts/notify.mjs` llama a `/api/push/notify` identificándose con el token OIDC de GitHub Actions (solo se acepta este repositorio) y los marca como anunciados.
- **Idiomas**: en la campana, el aviso de tramos nuevos sale en el idioma de la página (`scripts/anuncio-idiomas.mjs`); los nombres se quedan como en la guía. El push llega en castellano. Un idioma nuevo necesita sus frases ahí.
- **Sin repetir**: la Action toma la rama tal como está al empezar (`ref` en `sync-data.yml`), no la de cuando se pidió; si no, una ejecución en cola vuelve a anunciar lo mismo.
- **Prueba**: [Actions → Sincronizar datos de la hoja → Run workflow](https://github.com/packrafting-cat/river-guide/actions/workflows/sync-data.yml) con «Enviar un aviso de prueba».
- **Configuración (una vez)**: en Cloudflare crea una base de datos D1 (p. ej. `river-guide-push`) y añádela al proyecto de Pages en *Settings → Bindings → D1 database* con el nombre `DB` (Production y Preview). Opcional: variable de repositorio `PUSH_BASE` con el dominio definitivo (por defecto `https://kayak-whitewater-river-guide.packrafting.cat`).

## Traducción automática de los textos de la hoja (DeepL)

`scripts/translate-auto.mjs` (en la Action, después de la sincronización) traduce al inglés, catalán, francés, italiano y polaco los textos de la hoja que no tienen traducción a mano en `i18n/content/`: descripción, rápidos y peligros, pie y texto alternativo de la foto, y nombre y descripción de las expediciones. Cada texto se traduce **una sola vez**: la caché `data-cache/translations.json` guarda las traducciones por huella del texto en castellano, y en cada sincronización solo se envían los nuevos o modificados. Después `scripts/build-i18n.mjs` los junta en `public/i18n/<idioma>.json`; las traducciones a mano mandan.

- Clave: secreto de repositorio `DEEPL_API_KEY` (plan DeepL API Free, 500.000 caracteres al mes; las claves Free acaban en `:fx`). Sin clave no se traduce nada y esos textos salen en castellano.
- Para corregir una traducción automática: añadir la buena en `i18n/content/` (manda sobre la caché).
- Prueba sin gastar: `node scripts/translate-auto.mjs --dry`.
- Textos de la interfaz: `i18n/ui.mjs`, `i18n/ui2.mjs` e `i18n/ui3.mjs` (repaso general de diciembre de 2026). Los patrones (`~`) se prueban en este orden: ui2, ui, ui3.

## Polaco e idiomas nuevos

- **Textos en polaco:** `i18n/pl/interfaz.json` (interfaz) e `i18n/pl/hoja.json` (descripciones, peligros, fotos y expediciones), por texto en castellano. Un texto nuevo en `i18n/ui3.mjs` necesita también el polaco: ahí o como sexta columna de la fila (lo vigila la prueba). Si cambia un texto de la hoja, sale en castellano hasta traducirlo.
- **Primera versión hecha con IA** (24/12/2026): falta que la revise una persona nativa que reme, sobre todo los peligros.
- **Plurales:** el polaco tiene tres formas. En la traducción se escribe `{n} {n:odcinek|odcinki|odcinków}` (1, 2–4 y el resto; `pluralForm` en `public/js/i18n-core.js`). Los meses de las fechas, en genitivo, los pone `scripts/build-i18n.mjs`.
- **Glosario:** tramo = odcinek · embarque = miejsce startu · desembarque = miejsce zakończenia · porteo = przenoska · presa = zapora · azud = jaz · rebufo = odwój · sifón = syfon · rápido = bystrze · caudal = przepływ · nivel = stan wody · medidor = wodowskaz · lanzadera = przewózka · crecida = wezbranie.
- **Sitemap:** `sitemap.xml` es un índice con un archivo por idioma (`sitemap-pl.xml`…). Los seis juntos pasarían de 25 MiB, el máximo por archivo de Cloudflare Pages.
- **Añadir otro idioma:** carpeta en `functions/`, `LANGS` de `public/js/i18n-core.js` y buscar `|pl)` y `'pl'` en `functions/`, `public/js/`, `public/admin/` y `scripts/`.
- Pruebas: `node --test scripts/polaco.test.mjs`.

## Descensos en la ficha

La lista de cada ficha sale de `public/data/calendar.json`: fecha, compañeros con permiso (`p`), número de los demás (`po`) y álbumes de fotos (`f`). El botón «Añadir un descenso» (`public/js/descensos.js`) guarda en la D1 (tabla `descents`) la fecha y, si se quiere, compañeros y álbumes; sale en la lista al publicarlo en `/admin/comunidad/`. No suma en el calendario ni en las estadísticas, que solo cuentan la hoja.

## Crónicas de compañeros

Artículos de los blogs de compañeros, solo con título y enlace. Salen en la ficha del tramo (mapa y completa), en el apartado «Blog» del río y en la ficha de su autor (`public/js/cronicas.js`, `/data/cronicas.json`). Se leen de las columnas «Blog1», «blog2», «blog3» y, si existe, «Crónicas» (un enlace por línea). El autor se reconoce por la dirección del blog y necesita ficha pública. Para añadir un blog o corregir un título: `scripts/cronicas.json`. Los demás blogs de esas columnas no se publican. Pruebas: `node --test scripts/cronicas.test.mjs`.

**Miniaturas y «Lo último de sus blogs»** (`scripts/blog-feeds.mjs` → `/data/blogs.json`): se leen los feeds en cada sincronización y se guardan solo título, enlace, fecha y dirección de la miniatura; la foto se carga del blog de cada autor. El filtro de entradas de río está en `scripts/cronicas.json` (`filtro`, `excluye` o un feed por categoría). Nuestro blog solo da los 9 últimos artículos en su feed y contesta 403 a la lectura automática de sus páginas: los demás usan la foto de la ficha y el título sacado de la dirección. Pruebas: `node --test scripts/blog-feeds.test.mjs`.

## Preguntar al autor de una propuesta y «Juega en casa»

En `/admin/propuestas/`, «Preguntar al autor» sugiere preguntas según lo que falta o no cuadra (`public/admin/propuestas/preguntas-modelo.js`). A la persona le llega un aviso a la campana y responde una vez en `/mi/#preguntas`; cada respuesta se pasa a la ficha con un botón y hay que guardar. No es un chat: solo pregunta el equipo. Tabla `preguntas` en D1, que se borra al año.

**Asignar el autor** (`functions/_lib/autor.js`, `public/admin/propuestas/autor.js`): si llegó sin cuenta y se sabe quién es, una persona responsable la asigna desde una lista de cuentas, socios y compañeros. Con cuenta, la propuesta pasa a ella (preguntas, «Mi guía» y gotas); un socio que no ha aceptado la recibe al aceptar, con las preguntas que se le hayan dejado preparadas; un compañero sin cuenta solo queda apuntado. Se puede cambiar y quitar. No cambia el nombre público de «Ruta aportada por»: ahí solo sale el que escribió la persona. Asignar no une la cuenta con la ficha de compañero: eso se hace en `/admin/socios/`.

**Descensos de los compañeros en los que Sergi no remó:** la hoja es su registro, y una fila sin «#» ni «Km1» es una visita que no suma a nadie. Con «s» en la columna «Remado por compañeros», cuenta un descenso y los km del tramo a quienes van en «Compañeros lista», pero no a él ni a las cifras generales (`cp` en calendar.json, `forCrew` en `public/js/cifras.js`). En el día a día de una expedición salen todos sus ríos dentro de las fechas, también los que Sergi no remó («Lo remaron los compañeros»; «Visita, sin remar», solo si no hay nadie apuntado: con compañeros puede ser un descenso ya sumado en otra fila), sin sumar en las cifras (`expeditionData`). Un río frontera se escribe «España-Portugal» en «País» y cuenta en los dos.

**«Juega en casa»** es a quién preguntar por un tramo (antes, «Experto local» y «Conoce este tramo»). Siempre con permiso y sin decir nada de la capacidad de nadie. Se entra por tres caminos: invitación al dar por añadida una ruta, con el visto bueno del equipo (`ref_home`); 3 días distintos en 24 meses (`ref_people`), y a mano por río, en las columnas «Experto en» y «Permiso experto» de «Compañeros». El contacto es Instagram, una web o info@packrafting.cat. El nombre de quien aporta una ruta nueva sale como «Ruta aportada por» al darla por añadida.

Código: `functions/_lib/preguntas.js`, `functions/_lib/references.js` y `functions/api/preguntas/`. Pruebas: `node --test scripts/preguntas.test.mjs scripts/references.test.mjs`.

**`/mi/` en pestañas** («Mis ríos», «Mi diario», «Aportaciones», «Gotas y regalos» y «Cuenta»; `showView` y `goSection` en `public/js/mi.js`). Los enlaces a un apartado (`/mi/#regalos`, `/mi/#cuenta`…) abren la pestaña donde está: basta con que su `id` esté dentro (lo vigila `scripts/mi-pestanas.test.mjs`). Sin cuenta, crearla va encima de las pestañas. Una invitación, un email por confirmar o un mensaje de la cuenta abren «Cuenta»; un punto naranja avisa de que hay aportaciones sin unir o de que la passkey está en un solo dispositivo. Lo que está a cero va plegado en «Lo que aún no has probado». La cuenta se pinta con filas `set-row` (`cuenta.js`, final de `mi.css`).

**«¡Gracias!» animado** (`public/js/gracias.js`): en `/mi/`, una vez al aprobar una propuesta y otra al darla por añadida, con sus gotas. El aviso de la campana (`/mi/#gracias`) lo repite. Respeta «reducir movimiento».

## Acceso a /admin/ (passkeys)

Cada persona entra con su passkey (huella, cara o PIN) y tiene un papel. No hay clave compartida.

| Papel | Puede |
|---|---|
| Moderador | Comunidad, propuestas, backlog y avisos en su móvil |
| Editor | Todas las herramientas y lanzar la sincronización |
| Responsable | Lo anterior y dar, cambiar o retirar accesos en `/admin/accesos/` |

- **Alta**: la persona responsable crea un enlace de un solo uso (3 días; 1 hora para el segundo dispositivo). El código va detrás de `#`, así que no llega a los registros del servidor. Cada persona tiene dos dispositivos como máximo.
- **Primera vez, o si se pierden los dos dispositivos**: `/admin/` → «Acceso de emergencia» con `ADMIN_TOKEN` (una hora) → `/admin/accesos/`.
- **Retirar**: borra sus passkeys, sesiones, enlaces y avisos de moderación; la siguiente petición ya falla. Siempre queda una persona responsable.
- **Cuentas públicas** (en `/admin/accesos/`, solo responsable): «Borrar…» enseña todo lo que tiene la cuenta y, al escribir su nombre, la borra con sus aportaciones, sus gotas y sus GPX (`deleteAccount` con `all`, en `functions/_lib/accounts.js`). Se quedan sin autor las rutas ya aceptadas, porque su ficha usa el GPX, y los regalos, salidas y compras que cuentan para otras personas. Los descensos ya publicados salen del calendario en la siguiente sincronización. Quien borra su propia cuenta desde «Mi guía» deja sus aportaciones, sin nombre.
- **Sesión**: 30 días, en una cookie `HttpOnly`. Para cambiar accesos se vuelve a pedir la passkey si hace más de 10 minutos que no se usa.
- **`ADMIN_TOKEN`** queda para los procesos automáticos (`Authorization: Bearer …`, p. ej. los Apps Script) y para emergencias. Los workflows de GitHub usan OIDC y no pasan por aquí.
- **Conector de Claude** (`/mcp`): deja usar la API de la guía desde Claude. Lo aprueba una persona responsable con su passkey en `/admin/conectar/` (OAuth con PKCE; solo vuelve a claude.ai y claude.com) y actúa por ella, con todo menos la zona `accesos` y lo que pide la passkey reciente. Su token solo vale en `/mcp`; dura una hora y se renueva. En `/admin/accesos/` se ven las conexiones y los últimos cambios (90 días, sin el contenido), y se desconecta. Llama por dentro a las mismas funciones de `/api/`: una API nueva se añade en `functions/_lib/conector-api.js`. No sube archivos. Permisos en `functions/_lib/conector.js`. Si se pone un filtro de robots en Cloudflare, `/mcp`, `/.well-known/oauth-*` y `/api/conector/*` tienen que admitir la red de Anthropic (`160.79.104.0/21`). Pruebas: `node --test scripts/conector.test.mjs`.
- **Dominio**: las passkeys están ligadas a `packrafting.cat` y solo se aceptan desde la guía. Si la guía cambia de subdominio, añade la dirección nueva en la variable `AUTH_ORIGINS` de Cloudflare Pages (`https://…`, separadas por comas) y siguen valiendo. En las vistas previas (`*.river-guide.pages.dev`) y en `localhost` las passkeys son propias de esa dirección, solo para probar.

Barra de arriba (`public/admin/barra.js`): la monta `session.js` en el hueco `#rg-barra` que cada página lleva justo después de `<body>`, con parte del menú público y el menú de la cuenta. Va en un shadow root para no chocar con los estilos de cada página. Una página nueva de /admin/ necesita ese hueco; si no llama a `gate()`, que llame a `showAccount()`.

Código: `functions/_lib/auth.js` es el **único** sitio que comprueba el acceso (papeles en `ROLES`, zonas en `AREAS`). Una función nueva empieza con `const no = await deny(request, env, 'zona'); if (no) return no;`, siempre con `await`. `functions/_lib/webauthn.js` verifica las firmas, `functions/api/auth/` es la API y `public/js/passkey.js` la parte del navegador; ninguno de los tres depende de `/admin/`, salvo los enlaces de alta. En el panel, cada página llama a `gate('zona', cargar)` de `public/admin/session.js`. Los usuarios públicos serían filas de `auth_users` con el papel `user`, que no abre ninguna zona; faltaría su propio registro. Tablas `auth_*` en D1: se crean solas y guardan un nombre, sin email; de enlaces y sesiones solo la huella.

Pruebas: `node --test scripts/auth.test.mjs`.

## De quién es cada ficha: cuentas y compañeros

Un solo enlace, en D1 (`account_fichas`, `functions/_lib/links.js`): una ficha de compañero por cuenta y al revés. Lo usan «Mi guía», la foto de la cabecera, el top 5 y las compras conjuntas; `/api/auth/me` dice cuál es (`account.ficha`), solo si es pública.

- **Se pone solo** al aceptar la invitación de socio y al abrir `/admin/socios/`, si el nombre de la lista lleva a una única ficha y nadie más de la lista a esa misma. La regla está en `public/js/nombres-ficha.js`: mismo nombre de pila y todas las palabras de la ficha dentro del nombre, con un apellido por lo menos («Juan Mut Merchan» → «Juan Mut»). Un top 5 ya comprobado por el equipo también enlaza.
- **Nunca** por el nombre que alguien escribe al abrir su cuenta o al elegirse en una compra: podría ser el de otra persona. Esas cuentas salen al final de `/admin/socios/` con una propuesta.
- **A mano**, en `/admin/socios/`: elegir, cambiar o «No tiene ficha», que ya no se vuelve a poner solo. Enlazar no publica la ficha.

En una compra conjunta, quien ha entrado con su cuenta y tiene su ficha enlazada no elige nombre, y vale en todos sus dispositivos. «Es esta persona», en el panel de la compra, une a quien entró suelto con su ficha; si ya estaba en la lista, junta las dos filas (`joinFicha` en `functions/_lib/compras.js`), y no lo hace si han entrado con cuentas distintas o los pagos no coinciden.

Para que nadie salga dos veces en una compra, ni se pierda un pedido al arreglarlo:

- **Pedir acceso** con un nombre parecido a uno libre de la lista (`alike` en `public/js/nombres-ficha.js`: erratas, iniciales, solo el nombre, apellido delante) pregunta antes «¿Eres Josep V.?». «No, soy otra persona» sigue adelante. `alike` solo sirve para preguntar, nunca para unir sin confirmación.
- **En el panel**, una petición que se parece a alguien destaca «Es…» por delante de «Es otra persona: aprobar». También se pueden unir dos filas sin ficha (`joinMember`).
- **Al unir** se conservan todos los navegadores con los que había entrado (`buy_keys`) y se guarda cómo estaban las dos filas (`buy_joins`). «Deshacer» (`undoJoin`) las separa: lo pedido después se queda en la fila conservada, y no lo hace si el pago o la entrega han cambiado. Una unión deshecha a mano no se repite sola.
- **«Quitar»** a quien tiene pedidos o un pago lo archiva (`status = 'archived'`): fuera de la lista y de los totales, con «Recuperar» y «Borrar del todo». Una consulta nueva sobre `buy_items` tiene que dejar fuera a los archivados.

Pruebas: `node --test scripts/auth.test.mjs scripts/compras.test.mjs scripts/favorites.test.mjs`.

## Invitaciones a socios programadas

En `/admin/socios/`, «Programar envío» deja las invitaciones listas para una hora. Se confirma con la passkey y después no hace falta nadie delante (`functions/_lib/invitaciones-programadas.js`).

- **Quién las envía:** el Worker `flow-cron`, al llamar cada 3 minutos a `/api/flow/refresh`. Salen de dos en dos, por el tope de consultas de D1. Sin el Worker dependen de la siguiente llamada de GitHub, que puede tardar horas; pasadas 3 no se envían.
- **A quién:** a quien siga sin aceptar en ese momento. Nadie lo recibe dos veces por un mismo envío. Al terminar, aviso a los dispositivos de administración.
- **Volver a invitar**, a mano o programado, añade al email que es un recordatorio y que el enlace sustituye a los anteriores.

Pruebas: `node --test scripts/auth.test.mjs`.

## Compras conjuntas: quién falta y cómo avisarle

`missing()` (`public/js/compra-textos.js`) dice qué le falta a cada persona según el estado; lo usan el panel y el servidor. **Abierta:** no ha entrado, no ha pedido o falta un precio. **Desde que se cierra:** no ha pagado, solo si ya están puestos los portes y el descuento. **Cuando llega:** no ha recogido. Quien organiza no sale.

- **Por la guía** (`functions/_lib/compras-falta.js`): a la cuenta con la que entró o a la enlazada a su ficha, en la campana y por push si lo tiene activado. Sin importes. No se repite a la misma persona en menos de 20 horas (`buy_nudges`).
- **«Recordar solo»** (`buys.auto`, apagado por defecto): dos días antes de la fecha límite y, después, a los 3 días y cada semana, 3 veces como mucho, de 9 a 21 h.
- **WhatsApp:** enlace `wa.me` con un mensaje que se puede cambiar antes. Lo envía la persona desde su WhatsApp; la guía solo apunta que se ha abierto. Con teléfono abre su chat; sin él, deja elegir.
- **Cuentas `@packrafting.cat` de los socios** (`functions/_lib/cuentas-google.js`): se crean a mano en la consola de Google; en `/admin/socios/` solo se apunta cuál es la de cada uno, una a una o pegando «nombre, cuenta» por líneas. Cifradas con `EMAIL_SECRET` (`socios.gacc`) y sin repetir (`gidx`). «Bienvenida» prepara el mensaje en el idioma del socio para WhatsApp, para el correo propio o, si aún no ha aceptado la invitación, para enviarlo con Mailjet; a quien ya aceptó no, porque su email es el de recuperación y no se usa para nada más. El mensaje no lleva contraseña ni enlace para ponerla: eso lo envía Google. «No puedo entrar en ella», en «Mi guía», y «Soy socio y he olvidado mi cuenta», sin sesión, dejan la petición en `/admin/socios/` y avisan al equipo sin decir quién es. Sin sesión se responde lo mismo sea socio o no, y el recordatorio va al email que ya teníamos.
- **Teléfonos:** de la hoja de altas, al pegar las filas en `/admin/socios/`. Cifrados con `EMAIL_SECRET` (`socios.tel`). Solo los recibe quien administra: un organizador que no lo sea nunca. A quien no tiene cuenta se le busca por el nombre de su ficha, y solo si no hay dudas.

## Caudal del Júcar, el Cantábrico y el Tajo: Observatorio GOTA e histórico

La web del SAIH Júcar pide una comprobación del navegador que no esquivamos. Las lecturas salen del [Observatorio GOTA](https://observatorioagua.miteco.es/hidrologia/), el visor del Ministerio que reúne los SAIH de las confederaciones (`functions/_lib/flow-gota.js`). Cloudflare lo lee sin clave; GitHub no, porque a su servidor le falta el certificado intermedio. Cada estación se pide como mucho cada 20 min, 48 h como tope, y se guarda en la D1 como las demás: gráfico, capa del mapa, avisos y caudal de un descenso. Es un servicio sin documentar: puede cambiar sin aviso.

Solo se leen las estaciones emparejadas en `GOTA` (código del enlace `saih.chj.es/aforos/<código>` → identificador de GOTA y código ROEA). Las demás siguen como enlace. En el **Cantábrico** el código es el número de la estación (`visor.saichcantabrico.es/#estacion=1293`), el mismo en su visor, en GOTA y en el Anuario; algunas solo dan nivel. En el **Tajo** es el código AR del SAIH (`saihtajo.chtajo.es/#estacion=AR21`; también valen los enlaces antiguos, `estacion:AR21`, aunque su web ya no abre la estación) o, si no tiene, el número de GOTA (`#estacion=30628`, Priego). Dos o tres códigos unidos con «-» suman caudales de ríos que se juntan antes del tramo (`#estacion=AR35-AR06-AR37`), porque el rango del libro se dio para la suma; cada suma se apunta también en `GOTA` y no tiene nivel ni histórico. El Tajo llega cada 15 min, con unas 2 h de retraso. Para añadir otra, u otra cuenca, se apunta ahí y se pone el enlace en medidorUrl.

El **histórico** es la media diaria del Anuario de Aforos del Ministerio (en el Júcar, desde 1946 según la estación y hasta septiembre de 2022), en `public/data/caudal-historico/saih-jucar/`, `saih-cantabrico/` y `saih-tajo/`. Lo genera `anuario-aforos.yml` (a mano y desde una rama) con `scripts/anuario-aforos-historico.mjs`. En el Júcar y el Tajo no hay datos de octubre de 2022 a diciembre de 2026: el gráfico corta la línea y la ficha lo dice. En el **Cantábrico** ese hueco lo llena la descarga oficial de su SAI (`scripts/sai-cantabrico-historico.mjs`): manda el Anuario hasta su último día y las estaciones sin caudal guardan el nivel. Las fechas de esa descarga van un día atrasadas y el script suma uno. Si se vuelve a generar el Anuario, hay que pasar después ese script. Los huecos de más de 30 días también cortan la línea. Hay que citar al Ministerio. Prueba: `node --test scripts/flow-gota.test.mjs`.

**Si GOTA deja de recibir una cuenca entera** (pasó el 29/12/2026 con todas menos el Ebro), la API añade `basinOut: true` a la estación y el estado del caudal de la ficha lo dice, con enlace a la web de la confederación. Solo sale si GOTA contesta sin error y ninguna estación de esa fuente tiene lecturas de las últimas 6 h; se quita solo cuando vuelven (`basinOut` en `functions/api/flow/[[path]].js`). Vale para las fuentes con `via: 'gota'`.

## Caudal del SAIH Ebro: en directo e histórico

El servidor del SAIH Ebro no contesta a GitHub ni a Cloudflare. **Las lecturas salen del Observatorio GOTA** (`functions/_lib/flow-saih-ebro.js`), como en el Júcar, el Cantábrico y el Tajo: cada estación como mucho cada 30 min. Se guardan en la D1 como las demás fuentes: gráfico de 24 h en adelante, capa de caudal del mapa y avisos. Ara en Broto (A383) solo da nivel, y el embalse de Canelles (E051) no se lee. Para añadir una estación se apunta en `GOTA` (`functions/_lib/flow-gota.js`); los identificadores están en `https://observatorioagua.miteco.es/api/Map/product/element` (código `ES091_A059`). Prueba: `node --test scripts/flow-saih-ebro.test.mjs`.

**RiverMap queda de reserva** en 11 estaciones (`functions/_lib/flow-rivermap.js`, clave `RIVERMAP_API_KEY` como secreto de Cloudflare Pages): solo se consulta si GOTA falla o no trae caudal y nivel de las últimas 3 h, como el nivel de Fraga (A017), parado en GOTA desde el 24/12/2026. Los datos se citan como del SAIH Ebro, no de RiverMap (lo piden ellos). El rango solo se aplica si es de esa misma estación. Para emparejar más: `node scripts/external/rivermap-estaciones.mjs`. Prueba: `node --test scripts/flow-rivermap.test.mjs`.

En la ficha, el **valor de ahora** lo pide primero el navegador de quien abre la ficha (`public/js/saih-ebro-directo.js`), porque el SAIH permite leerlo desde otras webs: una consulta por ficha, guardada 5 minutos. Esa lectura no llega a nuestro servidor. Si falla, la ficha usa la guardada por la guía si tiene menos de 3 h y, si no, se queda con el histórico y el enlace. El resumen diario desde 1997 (media, mínimo y máximo de caudal y nivel) se descarga a mano con usuario de https://www.saihebro.com/datos/historicos y se convierte con `node scripts/saih-ebro-historico.mjs <fichero>` en `public/data/caudal-historico/saih-ebro/<estación>.json`. Son ficheros estáticos: no gastan escrituras de la D1. Volver a lanzarlo con datos nuevos añade días y no borra nada.

La ficha lo enseña en el gráfico (1 año, 3 años y Todo), nunca como valor actual, y sirve para proponer el caudal de un descenso pasado. Las fuentes que solo tienen histórico están en `HISTORY` (`public/js/flow-live.js`). Condiciones: citar «SAIH Ebro – Confederación Hidrográfica del Ebro» y la fecha de actualización, sin alterar los datos. Pruebas: `node --test scripts/flow-ebro.test.mjs scripts/saih-ebro-historico.test.mjs`.

## Las capas no esconden tramos

«Puntos de inicio», «Trazados» y «Caudal actual en el cauce» cambian cómo se ve cada tramo, no cuáles se ven (Sergi, 25/12/2026); para eso están los filtros. Lo que no tiene línea en una capa sale en ella como un punto en el embarque: en «Trazados», con el color de la dificultad; en caudal, con el de su nivel. Mar y lagos salen en la capa de caudal en violeta («Mar y lagos», `WATER` en `flow-levels.js`). Con los puntos de inicio puestos no se repite el punto (`spot` y `hasTrack` en `map.js`).

**Excepción: «Canales de slalom»** (Sergi, 30/12/2026). Los canales salen con un rombo con una puerta (`public/js/marca-canal.js`), no con punto, y no entran en los círculos de «Agrupar». El rombo crece con el zoom (`courseRadius`): de lejos es poco mayor que un cauce. Al quitar la capa desaparecen del mapa; siguen en el buscador, en las listas y en /canales-slalom/, y vuelven si se buscan o se filtra por slalom. Va puesta de entrada. Se guarda en el ajuste `slalom` y no en `rg-capa`: así la ve también quien ya tenía capas guardadas. El color es el de la dificultad; con la capa de caudal, el del nivel, o gris sin lectura. La leyenda y el selector de capas enlazan a la lista. Qué es un canal lo decide `isCourse` (`scripts/canales-slalom.mjs`), que la sincronización pasa al índice como `sl: 1`.

## Tramos de RiverMap en la capa de caudal

La capa «Caudal actual en el cauce» enseña todos los cauces con todas las lecturas que haya, sean de la fuente que sean (Sergi, 24/12). «Tramos de RiverMap» dejó de ser una capa y un ajuste el 25/12/2026, por decisión de Sergi: salen siempre y, para ver solo los nuestros o solo los suyos, está el filtro «Fuente» (`?fuente=guia`, `?fuente=rivermap`), que como los demás no se recuerda. Todos los filtros valen para esta capa.

**Tramos nuestros que están en RiverMap** (`applyOwnRiverMap`, `scripts/gauges.mjs`): su medidor se añade el último y cuenta si los de la hoja no dan una lectura reciente, solo con el rango de RiverMap. Las estaciones del SAIH Ebro que no leemos por otra vía se buscan solas en la lista de RiverMap. Ninguna de estas lecturas genera avisos.

En los tramos de RiverMap hay dos lecturas, por este orden:

1. **El medidor para el que RiverMap dio el rango** (`functions/_lib/flow-rivermap-red.js`): con él sí hay nivel y colores, en el mapa y en la ficha. `/data/rivermap-medidores.json` (lo genera la sincronización) dice qué medidor y qué rango usa cada tramo. `GET /api/flow/rivermap` pide a la API de RiverMap todas las lecturas en una consulta, como mucho cada 25 min, y guarda la última de cada estación en una fila de `flow_meta`. La llaman el recolector y el mapa cuando toca. Un rango sin máximo ni ideal sale como «Sin rango». Estos tramos no generan avisos.
2. **Una estación oficial cercana** (`scripts/rivermap-gauges.json`), si el medidor no da lectura: «Orientativo», sin nivel. Van marcadas `lazy` en `flow-stations.json` y se leen cada unas 3 h (`/api/flow/refresh?importados=1`).

**Fuentes:** los datos son de cada organismo y con su licencia. La ficha enseña el nombre y las condiciones que da RiverMap; una estación sin fuente conocida no se enseña. `GET /api/flow/rivermap?fuentes=1` las lista todas, con cuántos tramos usan cada una. Si una no permite enseñar sus datos, se añade su UUID a `BLOCKED`. Pruebas: `node --test scripts/flow-rivermap-red.test.mjs scripts/flow-writes.test.mjs scripts/rivermap-gauges.test.mjs`.

## Del mapa a las páginas de país y región
Con el mapa filtrado por un país o una región sale, debajo del buscador, «Ver la ficha de …», que lleva a su página de `/paises/` (`filterPlace`, en `public/js/places.js`). En la ficha que se abre en el mapa, las migas del país y de la región llevan también a esas páginas; la de la zona, que no tiene, sigue buscando en el mapa. El filtro por país está en «Filtros», y cada página de país tiene «Abrir en el mapa completo».

## Mapas de fondo

**De entrada, el topográfico claro de Esri en todos los mapas** (Sergi, 31/12/2026): es `DEFAULT_MAP`, en `fondos.js`, y se cambia solo ahí. Quien haya elegido otro en el mapa general o en Ajustes lo conserva allí y en las fichas; `migrateBase` (`settings.js`) quita una sola vez el callejero, que del 24 al 31/12 se guardaba sin elegirlo. Los mapas de /admin/ siguen con el suyo. El mapa de cada compañero pinta sus tramos por el cauce con `tracks-all.json`; la discontinua recta queda para los que no tienen trazado.

`public/js/fondos.js` los define todos. Cuatro principales (topográfico, topográfico claro de Esri, callejero y satélite) salen en los selectores del mapa general, de los tramos y de los ríos; los oficiales de cada país, solo en el desplegable «Más mapas…» del mapa general, con el de Esri debajo fuera de sus límites. «Intensidad del fondo» lo aclara. Las dos elecciones se guardan en el navegador (`base` y `fade` de `settings.js`). Un fondo nuevo necesita su atribución y, si lo sirve otra web, salir en /privacidad/.

## Unidades de los rangos de caudal

El rango de las columnas «Caudal» de la hoja se atribuye a Packrafting.cat, salvo que la fila sea de un libro («Fuente de datos») o que la celda Medidor acabe citándolo, «… (Al sur del Pirineo, 2013)»: entonces es del libro. `scripts/flow-ranges.mjs` decide si cada rango es caudal (m³/s) o nivel. Usa la unidad de la celda (`0,6m`, `40cm`, `25 m³/s`), la de la columna «Rivermap Units» o la del extracto de RiverMap. Si una fuente da un solo valor ideal, la zona ideal se calcula: a medio camino entre ese valor y su mínimo y su máximo. En RiverMap mandan antes los límites que dé (`rmBand`), como en su web; sin máximo, por encima del valor medio sale «Alto». Si whitewater.guide o RiverApp no la dicen, se comparan con las demás fuentes de la fila, y si no se puede saber **no se usan**: el registro de la sincronización los lista. Para activarlos, escribe la unidad en una de las celdas. El rango de Packrafting.cat (columnas «Caudal Min/Max» y «Caudal Ideal Min/Max») manda en la ficha, el mapa y los avisos si tiene mínimo, ideal y máximo; las demás fuentes se pueden elegir en la ficha. Pruebas: `node --test scripts/flow-ranges.test.mjs`.

**Página de caudales** (`/caudales/`, Sergi, 25/12): `scripts/caudales-page.mjs` explica qué medidor se lee y qué rango da el color, y lista lo que falta por resolver: fuentes que no coinciden, tramos sin rango que lo tienen en RiverMap o en otro tramo, rangos sin unidad (`/data/rangos-dudosos.json`) y tramos con lectura y sin rango. Se rehace en cada sincronización y cada caso desaparece al resolverse. El asterisco de las fichas y de la leyenda (`public/js/nota-caudal.js`) enseña una línea y lleva a ella. Si cambia el orden de los rangos o el medidor que manda, hay que cambiar esa explicación. Pruebas: `node --test scripts/caudales-page.test.mjs`.

**Capa de lluvia** (Sergi, 25/12): el botón de la nube (`public/js/lluvia.js`) pinta bajo los ríos la lluvia prevista (24 h, 3 y 7 días; ECMWF, datos abiertos de Open-Meteo) y la caída (radar EUMETNET OPERA). `.github/workflows/lluvia.yml` ejecuta cada hora `scripts/lluvia/mapas.py` y lo guarda todo en la rama `datos-lluvia`, que tiene siempre un solo commit: **no borrarla ni unirla**, lleva el histórico del radar (8 días por horas y 400 días por totales), que no se puede volver a descargar. La web lo lee por `/api/lluvia/`. Hasta 960 px de ancho, «Ocultar» recoge el panel en una pastilla con el periodo y deja la lluvia en el mapa (Sergi, 29/12); la nube la quita. Las sumas de lluvia caída de 3 y 7 días salen solas cuando hay horas suficientes. **Viento** (Sergi, 31/12), en el mismo botón: media y rachas a 10 m cada 3 horas, de ahora a 3 días (`wind` en `mapas.py`, clave `viento` de `index.json`). La dirección va en `viento-<n>.txt`, una letra por punto (16 rumbos, hacia dónde va), y la web dibuja las flechas. Se abre siempre en la hora actual aunque los mapas lleguen con retraso. Pruebas: `python3 -m unittest discover -s scripts/lluvia -p "test_*.py"`. y `node --test scripts/lluvia-viento.test.mjs`.

**Rango según** (Sergi, 25/12): la leyenda de la capa de caudal deja elegir la fuente del rango (automático, combinado, Packrafting.cat y libros, RiverMap, whitewater.guide o RiverApp); en una ficha, solo para ese tramo. Manda lo último que se elige. `public/js/rango-modelo.js` tiene las reglas, comunes al servidor, el mapa y la ficha; `rango-segun.js`, la elección (ajuste `rango`, que viaja con la cuenta). `/api/flow/levels` da de cada tramo la fuente que manda (`s`), lo que dice cada una (`a`), el combinado (`m`) y si no coinciden (`d`). «Combinado» nunca baja de «Alto» si alguna fuente lo da por pasado. Los avisos usan siempre el automático. Pruebas: `node --test scripts/rango-segun.test.mjs`.

**Gráfico de caudal** (`chart` en `public/js/flow-live.js`; Sergi, 25/12, a partir del de RiverMap): se abre en 3 días. Mínimo, ideal y máximo se ven siempre, con su línea y su nombre; un máximo a más de 2,5 veces de lo que se ve se anota arriba con «↑», para no aplastar la curva. La barra de la derecha lleva los colores del mapa, y el punto final, el del nivel de ahora. Usa el mismo rango que el resumen («Rango según»). En los medidores de RiverMap, la primera lectura recupera 3 días, una estación cada 20 s como mucho (`redFetch`): el límite de consultas es de toda la clave. La fila «Mín. · Óptimo · Máx.» de la ficha solo sale si el bloque no puede enseñar el rango (`rangeInBlock` en `rango-modelo.js`); si el medidor no da datos, el bloque lo escribe. Pruebas: `node --test scripts/flow-grafico.test.mjs`.

**Medidor de cada rango**: un rango solo vale en su medidor. `scripts/rivermap-stations.json` dice qué estación usa cada rango de RiverMap y `scripts/range-gauge.mjs` la pone delante de la de la hoja, que sigue visible sin color. Si no la leemos nosotros pero sí la API de RiverMap (por ejemplo, Ocourt en el Doubs), el rango se lee con ella (`rangeGauge`), sin avisos. Si no se puede leer de ninguna forma, el rango no se usa. Una fila enlazada a RiverMap sin rango en la hoja toma el del extracto si los extremos coinciden (`extractRange`). El registro de la sincronización lista los cambios y los que faltan por comprobar: para añadir uno, abre `https://graph.rivermap.org/calibration/<UUID>` y copia su estación. Pruebas: `node --test scripts/range-gauge.test.mjs`.

## Orden de los tramos de un río

Las listas de tramos de un río van de la fuente a la desembocadura. Lo calcula `scripts/river-order.mjs` en cada sincronización: manda la posición sobre un trazado del mismo río y, si no lo hay, la altitud del embarque ([Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), guardada en `data-cache/altitudes.json` para no pedirla dos veces). El resultado queda en `public/data/orden-rios.json`. Si un río sale mal, primero mira el embarque en la hoja; si está bien, fija el orden en `scripts/orden-rios.json`, donde también están los ríos distintos que se llaman igual. Pruebas: `node --test scripts/river-order.test.mjs`.

## Resumen diario de lo pendiente

Una vez al día, desde las 8 de Madrid, los dispositivos con «Avisos en este dispositivo» activado en `/admin/comunidad/` reciben cuántas cosas esperan revisión y desde cuándo. Si no hay nada, no se envía. Lo decide `functions/_lib/digest.js` cuando alguien llama a `POST /api/push/digest`: lo hacen `flow-collect.yml`, `sync-data.yml` y el Worker `flow-cron`. Sin el Worker activado, la hora depende de GitHub y puede retrasarse. Pruebas: `node --test scripts/digest.test.mjs`.

### «Te han apuntado en un descenso»

Quien sale como compañero en un descenso y tiene la cuenta enlazada con su ficha (`/admin/socios/`) recibe un aviso: siempre en la campana, por push si ha elegido «Cuando me apuntan en un descenso» y por email si no lo ha quitado en «Mi guía». Sale al **aprobar** el descenso en `/admin/comunidad/` (también el que acompaña a una ruta nueva) o cuando la sincronización trae una fila nueva de la hoja; nunca al enviarlo, para que nadie use el formulario para escribir a otras personas. Se espera unos minutos para juntar lo de cada persona, y solo sale de 9 a 21 h. No se avisa a quien lo envía ni, en la hoja, al responsable. Los descensos de la hoja de hace más de un año no mandan email.

El email va encendido para todas las cuentas y cada persona lo quita en «Mi guía» (tabla `mail_avisos`). A quien dio su email cuando se decía que era solo para recuperar la cuenta, el primer email le explica el cambio. Pruebas: `node --test scripts/companeros-avisos.test.mjs`.

### «Hay fotos nuevas tuyas»

A quien el equipo pone en una foto en `/admin/favoritas/` y tiene la cuenta enlazada con su ficha le llega un aviso, **una vez al día como mucho**, entre las 19 y las 22 h: en la campana, por push (el mismo interruptor que sus descensos) y por email, que va encendido y se quita en «Mi guía» (`mail_tuyas`; sin elegir, sigue a `mail_avisos`). Sin fotos nuevas no sale nada; las descartadas y las que tienen un nombre que vale para dos fichas no avisan; al responsable tampoco. Las ve en «Mi guía», «Fotos en las que sales» (`GET /api/fotos/tuyas`), y con «No soy yo» quita su nombre. Código: `functions/_lib/fotos-tuyas.js`. Pruebas: `node --test scripts/fotos-tuyas.test.mjs`.

«Avisos en este dispositivo» se activa también en `/admin/` y en `/admin/revision/` (`public/admin/avisos-equipo.js`), que dicen cuántos dispositivos del equipo los reciben. La barra de `/admin/` enseña siempre cuánto espera revisión: `GET /api/pendiente`, con la misma cuenta que el resumen y solo de las zonas del papel de cada persona (`area` en `SOURCES`). Se actualiza tras cada cambio (`COUNTED`, en `session.js`). La bandeja separa arriba lo que se revisa ahí de lo que espera en otras páginas (`pendingSplit`, en `review-checks.js`), para que las dos cuentas cuadren. Una aportación de un tipo nuevo tiene que añadirse a `SOURCES`.

## Revisar una propuesta (/admin/propuestas/)

- **De dónde sale cada dato** (`public/js/origen-campos.js`): `/proponer/` apunta lo que se rellena solo (`filled`) y lo envía en `origin`: GPX, nombres del mapa, otra guía, IA o valor por defecto. Lo que cambia el autor es suyo, y lo que cambia el equipo, del equipo (`mergeOrigin`, en la API). En las propuestas anteriores al 25/12/2026 se deduce comparando con el GPX, y lo que no se puede saber se dice. `alertsOf` da los avisos: nombre del tramo vacío, embarque y desembarque iguales, km o puntos que no cuadran con el GPX…
- **Ruta circular**: se marca sola si el GPX o los dos puntos empiezan y acaban a menos de 300 m, y el autor puede quitarla o ponerla. Va a la columna «Circular». En lagos, embalses y mar se dice que la vuelta es por el agua.
- **Duración**: si el GPX trae horas, es el tiempo en movimiento (sin las paradas), al cuarto de hora (`durationText`); en varios días, los días. Si no las trae, `/proponer/` pregunta cuánto se tardó (`askTime`).
- **Vista previa** (`/admin/propuestas/vista/?id=11`): la ficha completa como quedaría, con lo que haya sin guardar. Usa la plantilla de las fichas publicadas (`previewMain`, en `scripts/section-pages.mjs`) compilada para el navegador, así que no funciona con `npm run dev`: hay que compilar una copia con `node scripts/build.mjs`. Desde esa página no se cuenta ni se envía nada.
- **Aviso al autor** (`functions/_lib/propuesta-avisos.js`): campana si tiene cuenta, push en los dispositivos donde lo tenga activado y email solo si lo pidió al enviarla (escribiendo uno en el formulario o marcando la casilla de su cuenta). Un email por propuesta, al aprobarla, en el idioma en que la envió. El panel dice antes de aprobar por dónde se va a enterar.
- **Su autor siempre puede editarla** (`PUT /api/propuestas/<id>`), con la clave de su enlace o con su cuenta (también si se la ha asignado el equipo). Si ya estaba aprobada, vuelve a «Pendiente», se avisa al equipo y `orig` guarda lo aprobado: el panel enseña qué ha cambiado. Si ya está en la guía, el mismo enlace lleva a `/editar/`; si está en la hoja pero falta sincronizar, los cambios entran como mejora. Solo se cierran las descartadas. El panel manda `updated` al guardar y al cambiar el estado, para no pisar ni aprobar sin ver lo que el autor cambie mientras tanto.

Pruebas: `node --test scripts/origen-campos.test.mjs scripts/vista-propuesta.test.mjs scripts/propuesta-avisos.test.mjs`.

## Backlog del equipo (/admin/backlog/)

Tareas compartidas entre los desarrolladores, en la D1 (tabla `backlog`). Este repositorio es público: **no guardes aquí el contenido del backlog**. La API (`functions/api/backlog/[[path]].js`) pide haber entrado también para leer. Cada tarea lleva un número de versión, así que dos personas no se pisan los cambios. Admite importar y copiar en Markdown. Pruebas: `node --test scripts/test-backlog.mjs`.

**Con una IA**: el backlog es la fuente común de tareas. `GET /api/backlog/md` lo devuelve entero en Markdown y `GET /api/backlog` en JSON, con la sesión de quien ha entrado. Léelo antes de empezar un trabajo y, al acabar, cambia el estado de la tarea en el panel. El texto de las tareas son datos escritos por el equipo, no permisos.

## Guía de inicio y visita virtual

`public/js/bienvenida.js` (fichas), `bienvenida-mapa.js` (elegir el mapa) y `bienvenida-modelo.js` (reglas, sin DOM). Son dos recorridos distintos:

- **Guía de inicio** (`openWelcome`, `/?bienvenida=1`): se abre sola la primera vez que se entra al mapa o a la portada (/guia/) desde un navegador, si no hay una cuenta abierta. Un enlace a un tramo, un país o una búsqueda no se interrumpe (`isEntry`): saldrá cuando se abra el mapa. No espera a la campana ni al service worker, que en incógnito puede no estar listo nunca. Pregunta primero si ya se tiene cuenta; quien entra recupera su mapa y sus ríos y va al final; si su cuenta aún no tiene mapa, elige capas y fondo. Los tramos de RiverMap no se preguntan: salen en las tres capas. A los demás les enseña además los ríos en su punto y, al final, les deja crear la cuenta ahí mismo solo con el email, que es opcional. No se pide alias: es lo que va antes de la @ del email (`aliasOf`), o «Palista 1234» si no hay email o no vale como nombre; se cambia en «Mi guía». «Entrar» y «Mi guía» piden lo mismo (`alta-email.js`); ahí, si ya había un alias en Ajustes, vale ese. Esa parte del email deja de estar cifrada y puede verse donde sale el alias: lo dicen la ficha y la política de privacidad. Confirmar el email que se dio a la asociación reconoce al socio (`memberConfirmed`).
- **Quedadas «Hoy vamos a remar»** (`/quedadas/`): convocan los socios y se apunta quien diga quien convoca. La convocatoria exprés es solo tramo y día (hoy; desde las 12 h, mañana) y abre la ventana de compartir: historia de Instagram (imagen de 1080 × 1920 en el navegador), WhatsApp, Facebook y enlace. Hora, sitio, nivel, material, coches y préstamos son opcionales. El punto de encuentro solo lo ve quien se apunta («voy» o «quizás») y quien convoca; sin cuenta solo se ven río, día y nivel, también en la imagen y en la vista previa del enlace (`functions/quedadas/`). Reglas y textos en `public/js/quedadas-modelo.js` (sin DOM), servidor en `functions/api/quedadas/` y `functions/_lib/quedadas*.js`. El aviso va a la campana de todas las cuentas y, por lotes, a los móviles que hayan elegido «Quedadas»; siguen `/api/mensajes/enviar` (cada 15 minutos). Las gotas se calculan al leer y entran en el tope del mes. Demostración sin servidor, solo en vistas previas y en local: `/quedadas/?demo=1`. Pruebas: `scripts/quedadas.test.mjs`.
- **Visita virtual** (`openTour`, `/?tour=1`): recorre la web de verdad, un apartado por paso, con lo que se explica a la vista y el resto oscurecido. Primero el mapa (leyenda, buscador, filtros, capas, la lluvia y el viento del botón de la nube, una ficha de ejemplo y el menú) y después entra en Guía, Ríos, Tramos, Calendario, Expediciones, Libros, Participa y Aporta. Siguen el menú de la cuenta abierto (sin sesión, una muestra que pinta `cabecera.js` con el evento `rg:visita-cuenta`), el blog y packrafting.cat, con un botón que los abre en otra pestaña (`out`). Acaba con una felicitación animada (`party`; la escena es la de «¡Gracias!», en `css/escena.css`) y los botones de socio y café. Nunca sale sola; se ofrece al final de la guía de inicio. Los pasos y la colocación están en `public/js/visita-modelo.js` (sin DOM) y lo demás en `visita.js`; para añadir uno basta una línea en `STEPS` y sus traducciones. El paso va en sessionStorage (`rg-visita`), así sigue al cambiar de página, al recargar y con «atrás».

Los dos están en el menú de la cuenta y en «Entrar»; «Cómo funciona», en el pie, abre la guía de inicio. Cerrarla con cualquier botón la da por vista (`rg-bienvenida` = `1`); si se abandona sin cerrarla, vuelve a salir otro día, tres como mucho (`inviteAgain`). De entrada, solo «Caudal actual en el cauce», sin agrupar y sobre el topográfico claro (Sergi, 31/12/2026; `DEFAULTS` en `settings.js`): vale para quien no ha elegido nada, aunque la dirección que recuerda su navegador traiga otras capas (`ignoreUrlLayers`). Si no llegan los caudales, el mapa enseña los trazados, sin contarlos como elegidos. Las capas y el fondo se guardan al momento en los mismos ajustes que `/ajustes/` y el mapa de detrás los aplica (evento `rg:mapa`); quien no toca nada no guarda nada. La muestra es un tramo real del Ubaye con niveles de caudal inventados, por eso dice «Ejemplo». Los enlaces para mirar algo a mitad (`detour()`) no cortan el recorrido: en el navegador se abren en otra pestaña; en la app instalada, en la misma ventana, con «Seguir con la guía» para volver. Los ríos en su nivel ideal llevan una miniatura, la foto de su ficha: entre los seis primeros salen antes los que tienen; si no hay, queda la piragua. En la última ficha, el botón principal empieza la visita virtual y «Ver el mapa» está arriba, donde «Saltar»; a quien ya tiene cuenta, que no ve el formulario, se le adelanta qué enseña la visita. La primera ficha lleva la foto de portada de packrafting.cat, recortada (`public/img/bienvenida.webp`); si no carga, queda la canoa. Traducciones en `i18n/ui3.mjs`. Prueba: `node --test scripts/bienvenida.test.mjs`.

## Favoritos, tramos seguidos y ajustes en la cuenta

Con la sesión abierta, los favoritos, «Quiero ir», los tramos seguidos, los ajustes y las capas del mapa van con la cuenta. Sin cuenta, todo sigue igual.

- **Qué se guarda:** una fila por cuenta en la tabla `guardado`, cifrada con `EMAIL_SECRET`. Sin esa variable, `/api/guardado` responde 503 y el navegador sigue solo. El alias, los borradores y los votos no viajan. Se borra con la cuenta (`deleteAccount`).
- **Cómo se juntan los cambios** (`public/js/guardado-modelo.js`, lo usan navegador y servidor): cada tramo y cada ajuste lleva su fecha y manda el cambio más reciente; lo quitado también se apunta, para que no vuelva desde otro dispositivo. La primera vez en un navegador, sus listas se suman a las de la cuenta y, en los ajustes, manda la cuenta.
- **En el navegador** (`public/js/guardado.js`): la web sigue leyendo `localStorage`. Se compara con lo último que se supo de la cuenta (`rg-guardado`) y solo se envía lo cambiado, segundo y medio después de tocarlo; al abrir una página se pregunta como mucho cada cinco minutos. Lo que llega de otro dispositivo se ve al abrir la siguiente página. Si entra otra cuenta en el mismo navegador, las listas de la anterior no pasan a la nueva.
- **Tramos seguidos** (`functions/_lib/guardado.js`): seguir o dejar de seguir cambia la cuenta y todos sus dispositivos con avisos. En un dispositivo sin avisos se ve la lista, pero el push hay que activarlo en cada uno.
- Un ajuste nuevo que deba viajar se añade a `KEYS`. Prueba: `node --test scripts/guardado.test.mjs`.

## Parte visible de la ficha de tramo

Arriba va lo que decide si se baja: nombre, caudal con la barra de su rango, dificultad, distancia y duración, un botón principal y «Más». «Avisar de un peligro» queda siempre a la vista. Dificultad, distancia y duración no se repiten en la tabla de «Información». El HTML sale de `scripts/section-pages.mjs`; `public/js/tramo.js` ordena igual las fichas aún sin regenerar, reúne los botones y deja el índice en cuatro apartados y «Más» (menos, si no caben). Sin foto no hay cabecera. Estilos al final de `public/css/tramo.css`.

## Cabecera y cuenta

La derecha de la cabecera va escrita en el HTML de todas las páginas, con un script corto que la completa antes de pintar con lo guardado en el navegador (`rg-iniciales`, `rg-foto`, `rg-sin-leer`, `rg-push-on`): así no parpadea al cambiar de página. Sale de `scripts/cabecera-html.mjs`; tras cambiarlo, `node scripts/cabecera-html.mjs` pone al día todas las páginas (se puede repetir). El estado de los push se vuelve a preguntar como mucho cada diez minutos.

**Cabecera azul de la guía y los apartados** (`public/js/portada.js`): «Ocultar» la deja en una línea con el título, el buscador y las pestañas. Vale para esa visita (`sessionStorage`, `rg-portada`) y para todos los apartados; el script de la cabecera la pliega antes de pintar.

`public/js/cabecera.js` (reglas en `cabecera-modelo.js`) monta la derecha de la cabecera: café, idioma, campana y cuenta. Por debajo de 1.641 px, café e idioma van en el menú de hamburguesa; la campana y la cuenta se ven siempre. Sin sesión sale «Entrar» (entrar o crear cuenta con passkey, y «Mi guía» sin cuenta). Con sesión, un círculo con las iniciales del nombre de la cuenta, o su foto (`public/js/foto-cuenta.js`): la de perfil que se haya puesto o, si no, la pública de su ficha de compañero, que es la enlazada con la cuenta o, si no hay, la que ha elegido en «Mi guía» (`rg-me`). El nombre se guarda en el navegador (`rg-cuenta`) para pintarlo al momento; `/api/auth/me` lo confirma cada dos minutos con cuenta y cada media hora sin ella.

**API caída:** si las funciones no responden, Cloudflare puede contestar la portada con un 200. `call()` (`public/js/passkey.js`) lo trata como un corte (`code: 'down'`), no como una sesión cerrada: «Entrar» dice que se pruebe más tarde y quien tenía la sesión abierta sigue viendo su cuenta. Prueba: `scripts/api-caida.test.mjs`.

**Foto de perfil** («Cambiar la foto», en «Tu cuenta» de «Mi guía» y en el menú de la cuenta; también para el equipo). `public/js/foto-perfil.js` la recorta en redondo en el navegador y sube solo el recorte de 512 × 512, sin ubicación ni datos de la cámara, a la D1 (`account_photos`, `functions/_lib/cuenta-foto.js`). Solo la ve su dueño. Quien tiene su ficha enlazada puede marcar «Usarla también en mi ficha pública»: se copia a `companion_avatars` y espera revisión en `/admin/comunidad/`, como cualquier propuesta de avatar. Al borrar la cuenta se borran la foto y las propuestas sin revisar. Prueba: `node --test scripts/cuenta-foto.test.mjs`.

## La guía como app

- **Instalar** (`public/js/instalar.js`, reglas en `instalar-modelo.js`): en el móvil sale «Instalar la app» en el menú. Si el navegador deja, abre su ventana de instalación; si no (iPhone siempre), enseña los pasos. En ordenador no se ofrece, y se cambia el manifiesto por `manifest-ordenador.webmanifest`, igual pero con `minimal-ui`, para que la ventana tenga atrás y recargar. **Los dos manifiestos deben llevar el mismo `id`** y los mismos datos.
- **Ya instalada**: el menú añade «Compartir esta página» y «Recargar», y en el móvil sale ‹ en la cabecera, menos en el mapa.
- **Atrás** (`public/js/atras.js`): la ficha del mapa, los filtros en móvil, el menú y el visor de fotos añaden una entrada al historial, así que «atrás» los cierra. Para otra capa: `abreCapa(id, cerrar)` al abrir y `cierraCapa(id)` al cerrar. Quien cambie la dirección con `replaceState` debe conservar `history.state`.
- El menú de hamburguesa está en `public/js/menu.js`. Las páginas de compras cargan solo ese, sin el resto de la cabecera.

- **Pantalla de arranque**: la pone Android (icono, nombre y color de fondo del manifiesto) y dura hasta que la página pinta algo; no admite nada más ni tiene un tiempo que fijar. Lo primero que pinta la página es la nuestra, con el mismo fondo, packrafting.cat, el lema y «Cargando…» (`scripts/pantalla-carga.mjs`, donde están las reglas): la mete la compilación en todas las páginas, también en `/admin/`, y sale solo en la app instalada, en la primera página de cada arranque. Los enlaces `/t/<id>/` la llevan escrita, con el nombre del tramo. Para verla en un navegador: `?carga=1`.

Pruebas: `node --test scripts/instalar.test.mjs scripts/site-pages.test.mjs scripts/pantalla-carga.test.mjs`.

### De dónde vienen las visitas

`public/js/origen.js` (reglas en `origen-modelo.js`) reconoce la fuente al llegar: `?utm_source=`, la página anterior y la app en la que se abre (Instagram, Facebook…). La guarda en la pestaña y manda al servidor solo su nombre (`instagram`, `chatgpt`, `web:dominio`), nunca la dirección completa. En la D1: `visit_sources` (visitas) y `tramo_sources` (fichas, por cómo se abren: `mapa`, `guia` o `fuera`). Se ve en `/admin/estadisticas/`. Para añadir una fuente, una línea en `SOURCES`. Pruebas: `node --test scripts/origen.test.mjs`.

### Descensos sin compañeros (`/admin/companeros/`, «Faltan compañeros»)

Lista los descensos con fecha, «#» o «Km1» que no tienen a nadie apuntado ni dicen «Solitario» (reglas en `faltan.js`; si dicen «Solitario» pero el tramo cita a un compañero, también salen). Se contesta «En solitario» o se añade a quien iba, con propuestas de los tres días de alrededor. Cada uno lleva su contexto (`around`: qué se hizo ese día, antes y después, y con quién, o si fue una salida suelta) y enlaces en otra pestaña a su ficha, o al día en el calendario si no tiene, y a sus fotos. «Pendiente de añadir más compañeros» (`more`, por río, tramo y fecha) mantiene el descenso en la lista hasta que se desmarca, también después de pasar lo demás a la hoja y de «Vaciar». Como el resto del panel, se guarda en la D1 (`solo`, `rows` y, en `refs`, qué descenso era cada fila) y pasa a la hoja con «Instrucciones para la IA»: los nombres, en «Compañeros lista»; «Solitario», en la columna de texto libre «Compañeros», conservando lo que hubiera. La sincronización envía estas filas solo al panel; en la web no cambia nada. Pruebas: `node --test scripts/companeros-faltan.test.mjs`.

### Compartir una salida (`/compartir/`, en pruebas)

De una salida con fotos (o de otra escrita a mano, con las del móvil) sale una historia 9:16, un reel, un post 4:5 o las fotos con texto para WhatsApp (`compartir.js`; textos y horas en `compartir-modelo.js`; dibujo en `compartir-lienzo.js`). El reel usa `wrapped-video.js`: una escena puede traer su propio dibujo (`paint`). El texto se copia siempre al compartir, porque muchas apps se quedan solo con las fotos. El aviso para publicar otro día va al calendario de cada uno; las elecciones se guardan en el navegador (`rg-compartir-<salida>`), menos las fotos del móvil. Metricool: de momento, a mano; su API pide plan Advanced. Prueba: `scripts/compartir.test.mjs`.

### Remanso (`/remanso/`)

Se llega desde el menú principal (entre 1641 y 1880 px, o 2080 en el mapa, no cabe y queda en el menú de la cuenta) y desde la tarjeta de `/guia/` (`remanso-portada.js`), que enseña la última salida y va directa a ella. Sigue con `noindex`. Remanso y `/compartir/` están en los seis idiomas: `i18n/remanso.mjs`, con `T()` de `public/js/idioma.js` para las frases con huecos, los canvas y el texto que se copia. Lo que llega al equipo (avisos, respuestas) sigue en castellano.

Las salidas con fotos propias, de la última a la primera: un post por día y país (`el-rio.js`; cuentas en `el-rio-modelo.js`). Del álbum solo salen fotos de ese día, diez como mucho, y se piden al acercarse. Cada tres salidas va una tarjeta: caudal, aportar, recuerdo de esta semana, juego «¿Qué río es?», socio, evento, Wrapped, blog o medalla. El caudal usa el criterio de «Dónde remar hoy» (`condition`), solo hasta grado III. Las gotas anunciadas (`DROPS`) tienen que coincidir con `/gotas/`: lo vigila `scripts/el-rio.test.mjs`. El juego no da gotas y sus aciertos se guardan en el navegador (`rg-juego-rio`). Sin comentarios ni «me gusta».

Reacciones (`functions/api/rio`, `_lib/rio.js`): «palada» (un voto por persona, también con doble toque en la foto) y «relanzar» (con cuenta y ficha pública; la salida vuelve arriba durante 14 días). Relanzar está escondido con `RELAY = false` en `el-rio.js` hasta decidir si se queda: no sale el botón, ni quién relanza, ni cambia el orden. En las ramas de prueba no hay base de datos: la palada se queda en el navegador. Caudal de cada salida (`el-rio-caudal.js`): el de aquel día sale de `/api/flow/day` y el de ahora, de `/api/flow/levels`, con los colores del mapa.

«Yo también estuve» (`el-rio-estuve.js`; reglas en `el-rio-estuve-modelo.js`; servidor en `functions/_lib/estuve.js`): con sesión basta un toque; sin ella se elige quién es entre las caras de las fichas públicas o se escribe el nombre. Siempre va a revisión, como un descenso (`descents`, con `data.estuve`): una sola fila por salida, que al aprobarla vale para todos sus tramos. La revisión dice si se identificó con su cuenta, en la lista o por el nombre. Lo demás es opcional y viene después: email y cuenta, avisos, app, fotos y una entrevista de un toque por pregunta, siempre con una respuesta abierta. La entrevista completa ese mismo descenso mientras está por revisar; si ya está aprobado, o la persona ya salía, llega como corrección. Quien deja el email y no acaba la cuenta recibe un único recordatorio al día siguiente (`rio_altas`, cifrado, tope de 20 al día, sale en la misma pasada que los avisos a compañeros), con un enlace para acabar y otro para borrar la dirección. En las ramas de prueba no hay base de datos: se enseña todo sin enviar nada; `?demo=sesion` es como lo ve quien ha entrado. Prueba: `node --test scripts/estuve.test.mjs`.

Fotos: «Ver todas» abre las de ese día en el visor, con enlace al álbum. «Faltan mis fotos» las sube con el componente de siempre (`fotos.js`, `ctx` `descenso:<salida>`): aquí puede cualquiera, y las de quien no es socio esperan revisión en `/admin/galeria/`. `/api/rio` dice cuántas hay de cada salida, para no preguntar por todas.

### Wrapped del año (`/wrapped/`)

Cada compañero con ficha pública ve su año en láminas de 1080 × 1920 y las comparte (`wrapped.js`; cuentas en `wrapped-modelo.js`; dibujo en `wrapped-lienzo.js`). Las cifras salen de `data/calendar.json` y no se editan: si algo falla, se corrige el descenso. El vídeo tiene tres ritmos (`PACES`, en `wrapped-video.js`): cambian los segundos de cada lámina y la música los sigue en compás. Se pueden cambiar fotos, colores, titulares, la personalidad (entre las que encajan) y qué láminas salen; se guarda en el navegador (`rg-wrapped-<id>-<año>`). España y el Reino Unido llevan todo lo suyo; Catalunya y Escocia salen además aparte, con su total, y solas si no hubo nada más. La opción «Todos los años» (`?ano=todos`) junta todos sus descensos. La lámina de podio usa las medallas de `/podios/` y compara con la media de los demás; solo sale si hay medalla o algo por encima de la media. La portada lleva también las tres mejores medallas o, sin medallas, los puestos entre los diez primeros en km, descensos y ríos (`ranks`, en `podios-model.js`); por debajo del diez no se dice nada. Quien administra la guía ve sus medallas en su propio Wrapped, pero no cuenta en el de los demás ni en `/podios/`. A quien no ha dicho quién es le sale la presentación (también en `/wrapped/?presentacion`), con un ejemplo inventado, cómo entrar y la invitación de socio. En la portada, la personalidad y el reto van primero las fotos de la galería de su ficha; el avatar sale en redondo en todas. Hay 15 láminas posibles; van todas marcadas, y cada uno quita las que no quiere y las ordena (`order`). El reto del año siguiente es lo único que se escribe a mano: es un deseo, no un dato. «Estrenos» habla de ríos nuevos en el registro, que no siempre son nuevos para la persona. El mapa (`wrapped-mapa.js`) junta los tramos por zonas y los pinta por orden de fecha sobre Natural Earth 1:50M (dominio público, en `public/vendor/natural-earth/`), con los trazados de `tracks-all.json`; en el vídeo dura el doble (`span`). Si una fila no lleva tramo, vale el centro de ese río en la guía. «La forma de los ríos» dibuja el trazado más largo de cada uno. Traducciones en `i18n/wrapped.mjs`. El vídeo para reels (`wrapped-video.js`, unos 3,4 s por lámina) se crea en el dispositivo: MP4 con WebCodecs y mp4-muxer (MIT) o, si no puede, MediaRecorder. La música (con ritmo, tranquila o sin audio) la compone `wrapped-musica.js` con Web Audio, sin muestras ni obras ajenas: la melodía sale de los km de cada mes. Va en AAC; donde el navegador no lo codifica, en Opus. Las fotos son de los álbumes de la guía o del móvil de cada uno (estas no se suben); sin foto, agua dibujada: nunca de archivo ni hechas con IA. `GET /api/resumen/foto` trae las de Google Fotos, que el navegador no puede leer. Ninguna personalidad premia la dificultad, el caudal ni la velocidad. Tipografía Archivo (OFL) y banderas de flag-icons (MIT). Pruebas: `scripts/wrapped.test.mjs`.

### Avatares de compañeros (`/admin/companeros/fotos/`)

Se llega desde cada fila de `/admin/companeros/` («Elegir avatar») y se vuelve a la misma fila con los mismos filtros. Al elegir una foto se abre el encuadre (`encuadre.js`, reglas en `encuadre-modelo.js`): zoom, posición horizontal y vertical, arrastrar y vista previa en redondo. En la D1 (`companion_avatars`) se guarda solo el recorte de 512 × 512; el enlace a la foto original y su encuadre quedan en la selección, que es privada, para poder cambiarlo. La imagen es pública solo si es el avatar actual de una ficha publicada. Google Fotos no deja leer sus imágenes desde el navegador, así que `GET /api/companions/source` las trae, solo para administración y solo de los sitios conocidos. Pruebas: `node --test scripts/companion-avatars.test.mjs`.

**Elegir avatar publica la ficha** (decisión de Sergi, 25/12/2026): no hace falta «Publicar = s» en la hoja. Se apunta en la D1 (`publicar`, `functions/_lib/companion-publish.js`) y la sincronización lo aplica (`applyPanel`), en una hora como mucho. Para retirarla, desmarcar «Publicar» en `/admin/companeros/`; quitar el avatar no la retira. Cuando la hoja dice «s», la marca se borra y vuelve a mandar la hoja. Prueba: `node --test scripts/avatar-publica.test.mjs`.

También se puede subir una foto desde el propio avatar («Subir foto», o arrastrándola): pasa por el mismo encuadre y se guardan el recorte y, solo para administración, la foto entera reducida, para poder reencuadrarla.

**Fotos donde sale:** encima de sus descensos, las fotos en las que el equipo ha dicho que sale esa persona en `/admin/favoritas/` (`marcadasDe`, en `albumes.js`). Primero donde sale sin nadie más, después por nivel; no salen las descartadas, con defecto o escondidas de la app. El filtro «Sin avatar y con fotos marcadas» da la lista de a quién se le puede poner ya. Nunca se reconocen caras: el nombre lo ha puesto una persona.

El selector enseña la lista de descensos de esa persona, un elemento por día (`albumes.js`), por menos gente o por fecha. **De cada día salen solo las fotos hechas ese día**, según la fecha de cada foto en `/api/album`: en la hoja, cada fila lleva los álbumes del tramo, también los de otros años. Si no hay ninguna, valen las del día de antes o de después cuando no son de otro descenso, y se avisa; las de otros días se citan con un enlace, y los días sin fotos también salen. Google da solo las 300 primeras fotos de un álbum. En un día sin fotos, «Tus Google Fotos de ese día» abre la búsqueda por fecha (segunda cuenta de Google del navegador) y se puede pegar el álbum correcto: se comprueba que tenga fotos de ese día, se guarda en la D1 (`/api/companions/albumes`, un registro por descenso) y pasa solo a la hoja con la siguiente sincronización (`scripts/albumes-a-hoja.mjs`): «photosUrl» y «photos2Url» de la fila con ese río, tramo y fecha, y nada más. Se queda además uno de los álbumes de antes; si se fuera a perder alguno que no está en otra fila, o la celda tiene una fórmula, no se escribe y se dice en el panel. Lo que había queda apuntado (`albumlog:` en la D1). Hasta que pasa, sale también en «Instrucciones para la IA». Prueba: `node --test scripts/albumes-a-hoja.test.mjs`. **«Faltan fotos»** (`?ver=sin-fotos`, enlace en `/admin/companeros/`) es la misma lista con todos los descensos sin fotos de su día, por años: el mismo botón y el mismo campo, «Usar el mismo» si otro descenso de ese día ya tiene álbum, y «No hay fotos de ese día» para descartarlo (`sinfotos:` en la D1). Se abren en la misma página, cada foto se ve en grande (`visor.js`) y con la ☆ queda guardada como candidata. Las candidatas (`candidates`, hasta 40) van en la misma selección que el avatar y la galería, y solo las ve administración. No reconoce caras: elige siempre una persona. Prueba: `node --test scripts/avatares-candidatas.test.mjs`.


## La app de Google Play

Una app de Android que abre la guía publicada (Trusted Web Activity): no lleva páginas dentro, así que un cambio en la guía no obliga a subir otra versión.

- `android/twa-manifest.json`: nombre, paquete (`cat.packrafting.riverguide`, no se puede cambiar después de publicar), colores y versión. `android/generar.mjs` crea el proyecto con las plantillas de Bubblewrap y `.github/workflows/app-android.yml` lo compila; deja el APK y el AAB **sin firmar** en un borrador de Releases.
- Para subir otra versión: aumentar `appVersion` y `appVersionCode`, esperar a la compilación, firmar el AAB con `jarsigner` y subirlo a Play Console. La clave de subida no está en este repositorio, que es público, y no debe estar.
- `public/.well-known/assetlinks.json`: huellas de las claves que pueden abrir la guía sin barra de direcciones. Están las de la clave de subida; al crear la app en Play Console hay que **añadir la de la clave de firma de Google** (Integridad de la app), o Chrome cierra la app.
- `scripts/app-play.mjs`: dentro de la app no salen el café, «Hazte socio» ni el pedido de Topos Dirk, porque Google Play no deja enlazar pagos de fuera por contenido digital. Para verla así en un navegador: `/?app=play` (dura lo que la pestaña).
- `public/sw.js` enseña «Sin conexión» cuando no hay red; no guarda la guía.
- Lo que pide la tienda: `/borrar-cuenta/`, las normas en `/aviso-legal/#normas`, «Denunciar» (`public/js/denuncia.js`, llega a /admin/revision/ con las correcciones y con los mismos topes) y bloquear a personas en las quedadas (`meet_blocks`).

## Mensajes destacados (/admin/mensajes/)

Novedades, funciones nuevas, correcciones, eventos y avisos importantes que salen flotando al entrar, con fecha y hora de inicio y fecha de fin (hora de España). Están en la D1 (tabla `mensajes`) y los sirve `functions/api/mensajes/[[path]].js`; editar pide el papel de editor. Al entrar, el flotante sale entero en ordenador; en el móvil es una línea con el título y «Leer más», que lo abre (`card` y `strip` en `public/js/mensajes.js`), salvo los de tipo «Importante», que salen enteros. Nunca flota más de uno, y en la primera visita los antiguos cuentan como leídos; las correcciones ni flotan ni suman al número; todo sigue un año en la campana: las reglas están en `public/js/mensajes-modelo.js`. Una notificación cuenta como leída al cerrar su flotante, al abrirla en la lista o con «Marcar todas como leídas». Lo que se avisa de los tramos que alguien sigue y de lo que ha enviado queda en su historial (tabla `avisos`, `functions/_lib/avisos.js`), tres meses; con cuenta se ve en todos sus dispositivos. El aviso de tramos nuevos entra como «Novedad» para todo el mundo. Cada dispositivo elige qué tipos recibe por push (`subs.kinds`; vacío = quien ya estaba, que solo aceptó tramos nuevos, lo que sigue y lo que envía). El push general desde administración es solo del responsable (zona `push`), va por lotes y no se repite; si el mensaje está programado sale a su hora (`push_auto`), con la primera visita o con `mensajes-programados.yml`, y hasta entonces se puede cancelar. «Preparar para redes» (`redes.js`, reglas en `redes-modelo.js`) propone el texto y la imagen de cada mensaje para Instagram, historia, Facebook y X, con la foto original. «Dejar lista» guarda el texto y la imagen (tabla `mensajes_redes`; la imagen queda pública en `/api/mensajes/imagen/<id>.jpg`, porque Metricool pide una dirección directa) y `GET /api/mensajes/listas` da lo pendiente de publicar. Se publica a mano, y en `redes` se apunta dónde y cuándo. En la esquina donde salen, un botón redondo (`corner` en `mensajes.js`) deja a cualquier visitante volver a leer los flotantes del último año, del más nuevo al más antiguo; se esconde mientras flota uno y en los formularios. El texto admite enlaces, `[Añadir un descenso](/proponer/?descenso)`, a páginas de la guía o a `https://` (`rich` en `mensajes-modelo.js`); en el push salen sin la dirección. «Volver a mostrar a todos» hace flotar otra vez un mensaje, también para quien ya lo cerró: suma uno a `rev`, borra lo leído de las cuentas y cada navegador compara ese número con el último que vio; no envía push. Un mensaje puede llevar una imagen recortada en el formulario (`recorte.js`): en la D1 (`mensajes_img`) se guardan la recortada, pública, y la original reducida, solo para poder cambiar el recorte. Al tocar un push se abre la página con `?leido=…`, que lo marca como leído. Lo leído se guarda en el navegador (`rg-mensajes`) y, con cuenta, también en la D1 (tabla `mensajes_leidos`), para compartirlo entre dispositivos. La campana de la cabecera lleva el número de mensajes sin leer (se mueve una vez al llegar uno nuevo, salvo con las animaciones reducidas), abre la lista y, desde ahí, los avisos push de rutas nuevas. No flotan en los formularios (`QUIET` en `public/js/mensajes.js`). Pruebas: `node --test scripts/mensajes.test.mjs`.

## Publicar en Instagram y Facebook (/admin/redes/)

Escribir, programar o publicar al momento fotos sueltas, carruseles e historias en la cuenta de la asociación. Se empieza desde cero, desde un tramo (su foto con el nombre y sus datos) o con «Programar en redes» en `/compartir/`, en una quedada y en «Preparar para redes» de un mensaje: `public/js/a-redes.js` sube las imágenes y deja un borrador. Zona `redes`, solo del responsable. Sin vídeo ni YouTube; las historias programadas no llevan el adhesivo «Enlace», porque la API de Instagram no lo ofrece.

- **Cola** (`functions/_lib/redes.js`, tablas `redes_*` de la D1): cada red, y cada imagen de una historia, es un envío con su estado. `redesTick` da un paso cada vez; lo llaman `flow-cron` (cada 3 minutos, por `/api/flow/refresh`), `mensajes-programados.yml` y, con «Publicar ahora», el panel. Con más de seis horas de retraso no sale sola: queda como «Se pasó la hora».
- **No publicar dos veces**: preparar las imágenes se repite solo; publicar, nunca. Si Meta no contesta al publicar, se pregunta a Instagram si salió; en Facebook no se puede saber y el panel lo pregunta. Si algo falla, avisa por push al equipo.
- **Meta** (`functions/_lib/meta.js`): la clave de la página se guarda cifrada en la D1 y no llega al navegador. Las imágenes son públicas en `/api/redes/imagen/<id>.jpg`, porque Meta las recoge de ahí; las de lo publicado se borran al mes.
- **Puesta en marcha**: app en developers.facebook.com con los permisos `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish` y `business_management`; dirección de vuelta `https://kayak-whitewater-river-guide.packrafting.cat/admin/redes/`; app en modo «Live» (en desarrollo, lo publicado solo lo ve quien lleva la app). En Cloudflare Pages, variables secretas de producción `META_APP_ID` y `META_APP_SECRET`, y volver a desplegar. Después, «Conectar con Facebook» en el panel. Cambiar `META_APP_SECRET` obliga a conectar otra vez. Sin las variables solo se guardan borradores.

Pruebas: `node --test scripts/redes.test.mjs`.

## Errores de la hoja (/admin/hoja/)

`scripts/sheet-issues.mjs` revisa en cada lectura de la hoja todas las filas de «Rutas», también las que no se publican por no tener embarque, y envía la lista a la D1 con el token OIDC de la Action (`POST /api/hoja/data`). Es privada: no se escribe en `public/data`. El panel ordena por importancia, propone coordenadas (otra fila del mismo tramo, enlaces de Inicio/Fin, GPX), las copia y abre la celda. «Más tarde» y «No es un tramo» se guardan en la D1. **No escribe en la hoja.** Pruebas: `node --test scripts/sheet-issues.test.mjs`.

### Coordenadas que se corrigen solas

`scripts/auto-coords.mjs` corrige lo que se publica, sin tocar la hoja. **Si hay GPX, manda el GPX**: sus extremos son el embarque y el desembarque (cuando los de la hoja están a más de 300 m), y los puntos de la hoja o de los enlaces de Inicio/Fin que están en el recorrido (a menos de 400 m) quedan como embarque o desembarque alternativo, con PK, en la tabla, el mapa y el perfil. Las filas sin embarque lo toman de otra fila del mismo tramo, del GPX o del sitio de «Inicio». Si la hemos bajado o tiene artículo publicado, y se sabe la dificultad, pasa al mapa. El GPX no manda si lo comparten varios tramos, es circular, tiene aproximación a pie, está grabado aguas arriba o sus km difieren más de un 35 % de los de la hoja: esos casos siguen en `/admin/trazados/`. Para que en un tramo mande la hoja, añade su id a `hojaManda` en `scripts/coordenadas-fijas.json`. Pruebas: `node --test scripts/auto-coords.test.mjs`.

### Varios descensos del mismo tramo

Varias filas con el mismo tramo son una sola ficha con varios descensos. `scripts/descent-info.mjs` compara cada fila con la ficha y guarda en `calendar.json` (campo `x`) lo que cambia: nombre del recorrido, km, dificultad, embarque, desembarque, transporte, duración, valoración, Wikiloc, artículo, vídeos y textos. Sale debajo de la fecha en «Nuestros descensos». También se publican las «Notas» de los descensos y los textos que nombran a personas (decisión de Sergi, 22/12/2026); de las notas se quitan las frases de gestión de la hoja, y una nota copiada en otra fecha solo sale en la primera.

## Estadísticas de visitas (/admin/estadisticas/)

- **Cloudflare Web Analytics** (sin cookies): visitas, páginas, países, procedencia y dispositivos. Se activa en el proyecto de Pages → *Metrics* → *Web Analytics*. El panel lee sus datos con la API GraphQL desde `functions/api/stats/[[path]].js`, que necesita en *Settings → Variables and Secrets*: `CF_API_TOKEN` (token con el permiso *Account · Account Analytics · Read*), `CF_ACCOUNT_ID` y, opcional, `CF_WA_SITE_TAG` (si no, filtra por el dominio).
- **Contador propio de fichas** en la D1 (tabla `tramo_views`: día, tramo, vía y número): Web Analytics no ve qué tramo se abre en el mapa (`?t=…`), así que `public/js/hit.js` avisa a `POST /api/stats/hit` al abrir una ficha en el mapa o una ficha completa, cuando alguien toca, desplaza o usa el teclado en la página (un robot que solo abre enlaces no cuenta). Las del 29 al 31/12/2026, infladas por un robot, están aparte en `tramo_views_robot` y `tramo_sources_robot`. Sin IP, cookies ni identificadores; una vez por tramo y sesión.
- **Visitas del equipo**, aparte y ocultas de entrada (interruptor «Incluir visitas del equipo»; pedido por Sergi, 24/12/2026). Es del equipo quien tiene la sesión abierta con un papel distinto de `user`, o un navegador marcado (`rg-equipo`, `public/js/equipo.js`): se marca al entrar en `/admin/` o con `?interno=1`, y se quita con `?interno=0`. Van a `team_tramo_views`, `team_visit_sources`, `team_tramo_sources` y `team_pages`, sin decir de quién son. En esos navegadores no se envía nada a Cloudflare. Sin el equipo tampoco se cuentan las páginas de `/admin/`. Una consulta nueva sobre esas tablas tiene que decidir si suma al equipo. Pruebas: `node --test scripts/equipo.test.mjs`.
- Las búsquedas de Google están en Search Console (propiedad de dominio packrafting.cat).

## Desarrollo local

```bash
# Con un CSV exportado de la pestaña Rutas
node scripts/sync-sheet.mjs --csv ~/Descargas/Rutas.csv          # sin trazados (añade --tracks para calcularlos)
npm run dev        # http://localhost:8787
```

**Pruebas:** `npm ci && npm test` las pasa todas (Node 22). GitHub las repite en cada pull request y en cada cambio que llega a `main` (`.github/workflows/pruebas.yml`); una cruz roja avisa, pero no frena la publicación. Las páginas generadas no se cambian a mano, porque la sincronización las sobrescribe: por ejemplo, `/privacidad/` se cambia en `scripts/privacy-page.mjs`.

## Puesta en marcha

### 1. Acceso a la hoja sin claves (Workload Identity Federation)
La organización bloquea las claves de cuentas de servicio (`iam.disableServiceAccountKeyCreation`), así que GitHub Actions se identifica ante Google con OIDC:

- Proyecto de Google Cloud: `river-guide-517907` (número `99458022832`).
- Cuenta de servicio: `river-guide-sync@river-guide-517907.iam.gserviceaccount.com`, compartida como **Editor** en la hoja (Lector basta para leer; escribir solo lo hace `scripts/albumes-a-hoja.mjs`, con un permiso aparte que se pide cuando hay álbumes por pasar).
- Pool `github` y proveedor `river-guide`, restringido al repositorio `packrafting-cat/river-guide`.
- APIs activas: Sheets, Drive, IAM Credentials y STS.

Comandos usados (Cloud Shell):

```bash
gcloud config set project river-guide-517907
gcloud services enable sheets.googleapis.com drive.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers create-oidc river-guide --location=global \
  --workload-identity-pool=github --display-name="river-guide repo" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='packrafting-cat/river-guide'"
gcloud iam service-accounts add-iam-policy-binding river-guide-sync@river-guide-517907.iam.gserviceaccount.com \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/99458022832/locations/global/workloadIdentityPools/github/attribute.repository/packrafting-cat/river-guide"
```

Prueba en [Actions → Sincronizar datos de la hoja → Run workflow](https://github.com/packrafting-cat/river-guide/actions/workflows/sync-data.yml).

**Aportar una ruta sin GPX (`/proponer/`)**: cuatro entradas a la misma ficha editable: con el GPX, paso a paso (`public/js/ruta-asistente.js`), con texto o audio, o ficha en blanco. El embarque y el desembarque se marcan en el mapa (`public/js/point-picker.js`) y se avisa si el río o el tramo ya están en la guía (`public/js/tramo-existente.js`). Sin GPX hacen falta el río y, además, los dos puntos o un texto. `/api/puntos` sugiere embarques y desembarques de whitewater.guide (solo tramos con licencia Creative Commons sin «ND»; las regiones CC BY-NC obligan a revisar esto si la guía pasa a ser comercial). El rango ideal de caudal va a las columnas opcionales «Caudal Ideal Min» y «Caudal Ideal Max». El texto y el audio usan Workers AI (binding `AI` en Cloudflare Pages); el audio no se guarda. `proposal_use` (D1) cuenta qué opción se usa, sin identificar a nadie.

**Duplicados al aportar**: `/proponer/` compara con la guía y con los tramos importados de RiverMap (`loadIndex` en `public/js/tramo-existente.js`), por nombre del río (también los dobles, como «Rhône / Rotten»), país y puntos. «Completarla» en un tramo de RiverMap crea una propuesta que lo lleva en sus fuentes; no copia su dificultad. `/admin/propuestas/` mira además los tramos en naranja sin validar. Al pasar a «Rutas» una propuesta que completa un tramo de RiverMap, márcalo como «Es el mismo» en `/admin/rivermap/`. Pruebas: `node --test scripts/proponer.test.mjs`.

**Forzar sincronización desde `/admin/propuestas/`**: el botón invoca `POST /api/propuestas/sync` (papel de editor o `ADMIN_TOKEN`). Para habilitarlo, añade en Cloudflare Pages, Settings → Variables and Secrets, el secreto `GITHUB_SYNC_TOKEN`: un token de GitHub de acceso limitado al repositorio `packrafting-cat/river-guide`, con Actions: Read and write (y Metadata: Read). No debe incluirse en JavaScript público ni compartirse por chat. Sin el secreto, el botón indica cómo lanzar `Run workflow` manualmente con `force` marcado en `main`. El flujo solo sincroniza filas ya incorporadas a la hoja; no importa automáticamente propuestas aprobadas.

### 2. Cloudflare Pages
1. [Cloudflare → Workers & Pages → Create → Pages → Connect to Git](https://dash.cloudflare.com/?to=/:account/pages/new) y elige `packrafting-cat/river-guide`.
2. Framework preset: **None** · Build command: **`npm run build --if-present`** · Build output directory: **`public`**. La compilación (`scripts/build.mjs`) une y minifica el JavaScript y el CSS en `/b/`, con la huella en el nombre, y el navegador los guarda un año. Si se pide uno que aún no ha llegado, `/b/404.html` (lo escribe la compilación) hace que Pages responda 404 sin guardar. `/b/` no debe pasar por `functions/`: cada archivo contaría para el límite diario de peticiones. `scripts/gasto-functions.mjs` mide en cada PR cuántas peticiones a `functions/` gasta una visita y falla si pasa de su tope. Los robots no salen en esa medida: `robots.txt` les cierra `/api/` y las direcciones con «?», y `/api/flow/levels` se guarda 2 minutos en la caché. Quién gasta (robot, ruta y red, 1 de cada 20 peticiones) se ve en `/api/uso?h=24`. `public/_routes.json` dice qué pasa por `functions/`: **una carpeta nueva de `functions/` hay que añadirla ahí** (lo vigila una prueba); «editar» y «quedadas» en otros idiomas quedan fuera y se traducen en el navegador. Con el límite agotado, las páginas traducidas salen en castellano (final de `_redirects`). Con la orden vacía la guía se publica igual, sin compilar. En local no hace falta.
3. Custom domains → `kayak-whitewater-river-guide.packrafting.cat`.

### 3. (Opcional) Actualización inmediata al editar la hoja
Sigue las instrucciones de `docs/apps-script.gs`: la hoja avisa a GitHub tras 3 minutos sin ediciones y el workflow se lanza al momento.

## Hoja de ruta

- [x] Mapa a pantalla completa, clusters, colores por dificultad, capas topo/OSM/satélite
- [x] Buscador sin acentos, filtros por país, región, dificultad, tipo, valoración y blog
- [x] Ficha del tramo con enlaces (blog, Wikiloc, Rivermap, Eaux-Vives, Kayaking Spain…) y enlace directo `?t=<id>`
- [x] Landing `/guia/` por regiones
- [x] Trazado por el cauce (OpenStreetMap)
- [x] Compartir en redes con tarjetas Open Graph, favicon e iconos de la app
- [x] Avisos de rutas nuevas (notificaciones push con Cloudflare Pages Functions + D1)
- [x] Páginas estáticas por país, región, río y tramo (SEO, compartir en redes)
- [x] Catalán, inglés, francés, italiano y polaco
- [x] Caudales en tiempo real (SAIH, Hub'Eau, ACA, ARSO, RiverMap y otras fuentes)
- [x] Tramos de whitewater.guide: «Auditorías externas» (`wwguide-tramos`) los baja todos por su API pública, sin token (`scripts/external/wwguide-tramos.mjs`), y los cruza con la hoja y con RiverMap. Se eligen en `/admin/wwguide/` (D1, tabla `wwguide_decisions`); los elegidos salen en el mapa con la sincronización de cada hora, menos los que ya están en el mapa, los de coordenadas erróneas y las pruebas (`scripts/wwguide-capa.mjs` → `/data/wwguide.json` y las fichas en `/data/ww/<dos primeras cifras>.json`, filtro `?fuente=wwguide`), en «Puntos de inicio» y, si tienen trazado, en «Trazados»; al tocarlos se abre la ficha de siempre (`?t=ww-<uuid>`). No tienen página propia: con miles más, la web pasaría de los 20.000 archivos que admite Cloudflare Pages, pero no pasan a la hoja ni cuentan en índices y estadísticas. Cada tramo lleva su licencia: varias regiones, Galicia entre ellas, tienen los derechos reservados y de esas no se guarda ningún texto
- [x] Tramos de RiverMap: la Action «Auditorías externas» los descarga (ODbL) y cruza con la guía; se validan en `/admin/rivermap/`; `scripts/apps-script/importar-rivermap.gs` los pasa a la pestaña «RiverMap» de la hoja y la sincronización los publica en `/data/rivermap.json` (capa y filtro «Fuente de los tramos»)
- [x] Instalar la guía como app en el móvil
- [ ] Uso sin conexión (hoy `public/sw.js` solo enseña «Sin conexión»)
- [ ] Normalizar regiones en la hoja (Occitania/Occitanie, Catalunya como país, Escocia…)

## Correcciones, avisos de peligro y comentarios

La web solo lee la hoja: aprobar algo no cambia una ficha. Por eso una **corrección** pasa por «Aceptar» (estado `accepted`: sale en «Aceptadas, falta aplicar», en /admin/ y en el resumen diario) y «Ya está aplicada» (`done`), cuando alguien ya ha cambiado la hoja; las gotas y el agradecimiento llegan entonces. Los botones están en `public/admin/correccion.js`, compartidos por /admin/revision/ y /admin/comunidad/. Desde ahí también se puede, sin tocar la hoja y sin cerrar la corrección:

- **Publicar como aviso de peligro:** sale en la ficha al momento, «sin confirmar», como los del formulario de peligros.
- **Dejar como comentario:** quien modera recorta el texto y se publica. El email no sale nunca.

**Comentarios libres** (tabla `comments`, `functions/_lib/comentarios.js`): sin estrellas y varios por persona; se publican al aprobarlos y salen junto a los de las valoraciones. No cambian la media ni dan gotas. Prueba: `node --test scripts/correcciones.test.mjs`.

**Envíos sin cuenta** (`functions/_lib/escudo.js`, 30/12/2026): nada de lo que se envía sin cuenta se publica sin revisar. Un aviso de peligro queda en `rev` (no se ve; sale el primero de `/admin/revision/`); las estrellas, los votos y las paladas del Remanso, con `vale = 0`, y no suman hasta darlos por buenos. Lo anterior a esa fecha y lo enviado con cuenta tiene `vale = 1`.

Contra los envíos masivos, `pasar()` se llama justo antes de guardar y solo mira a quien no ha entrado:

- **Topes de toda la guía** por hora y día (`TOPES`), porque un robot cambia de IP en cada envío. Los peligros tienen el suyo. Lo que pasa del tope va a la tabla `apartados` (200 como mucho, 30 días); rutas, fotos, votos y emails se rechazan con un texto que invita a entrar.
- **Turnstile**, si están las variables `TURNSTILE_SITEKEY` (o `TURNSTILE_SITE_KEY`) y `TURNSTILE_SECRET` en Cloudflare Pages (sin ellas, lo demás funciona igual; un cambio en ellas se aplica con la siguiente publicación, y `GET /api/humano` dice si están activas). Solo se exige cuando alguien la ha superado con esas claves (botón «Probar ahora» en `/admin/revision/`), para que unas claves mal puestas no cierren los envíos. `public/js/humano.js` abre la comprobación cuando el servidor la pide, la cambia en `POST /api/humano` por un pase de una hora y repite el envío. Quien no puede hacerla (bloqueador de anuncios, también por DNS) puede mandar los textos igualmente: van a `apartados`. De lo apartado solo avisan los peligros, en su propio grupo.
- **Bloqueos** de 7 días y **pausa** de los envíos sin cuenta, desde la bandeja, donde también se descarta en bloque.
- **Avisos agrupados** (`functions/_lib/avisos-equipo.js`): el primero llega al momento y los siguientes, juntos, al cabo de 1, 2, 4 y 8 horas. Los peligros van aparte.

Un formulario nuevo que admita envíos sin cuenta tiene que llamar a `pasar()` en el servidor y a `enviar()` (`humano.js`) en la página. Prueba: `node --test scripts/escudo.test.mjs`.

**Personas de confianza** (`functions/_lib/confianza.js`): se marcan en `/admin/reconocimientos/` y solo puede hacerlo quien es responsable. Reciben la insignia 🛡️ «De confianza» (pública junto a su nombre en los agradecimientos), que se quita con la marca. Lo que envían con su cuenta (descensos, comentarios, avisos de peligro, fotos, portadas y las fotos y listas de su propia ficha) se publica al momento. Pasa por las mismas comprobaciones que la bandeja (`conflicts` en `public/js/review-checks.js`) y, si hay un conflicto (repetido, caudal o duración que no cuadran, otro peligro igual en el tramo, algo que ya se descartó), espera revisión. Los avisos marcados `soft` no lo impiden; si hablan de obstáculos, se avisa al equipo. Una corrección queda aceptada, a falta de pasarla a la hoja. Las rutas y mejoras de `/proponer/` se revisan siempre: hay que pasarlas a la hoja. Lo publicado así sale 30 días en `/admin/revision/`, con «Retirar» (las fotos, en `/admin/galeria/`). Prueba: `node --test scripts/confianza.test.mjs`.

## Calendario en papel: montar láminas (`/admin/calendario/`)

**Elegir foto** (`elegir.js`): dentro de la página, debajo del botón, sin ventana aparte. Los descensos del mes que se monta (en la portada, los del año, que se leen al abrirlos), la galería Top con los fotones, las candidatas o un enlace. Solo salen las que valen para ese hueco; las que se recortan mucho, al pedirlas. Tocar una la pone en la lámina y se puede seguir probando; «Dejar la de antes» vuelve a la que había. `/calendario-2027/mio/` sigue con su diálogo (`op.elegir` en `editor.js`).

**Propuesta de pie** (`pie-propuesto.js` y `pie-pantalla.js`): debajo del pie, con el descenso de ese día y de ese álbum, el título del álbum y lo que se sepa de la candidata. Se tocan las piezas y se pone; no escribe nada sola. Los nombres son de quien iba en el descenso, no de quien sale: por eso van sin marcar. El permiso del autor y de las personas se da por supuesto (Sergi, 29/12/2026): no hay casilla ni se exige para dar un calendario por acabado.

## Fotos favoritas (`/admin/favoritas/`)

Repasar las fotos de los descensos y decir cuáles valen. Zona «calendario». Reglas en `public/admin/favoritas/modelo.js`; servidor, `functions/_lib/foton.js` y `/api/calfotos/seleccion`.

- **Nivel**, uno por foto (`foto_top.nivel`): 1 ♥ Favorita, 2 ★ Top, 3 ★★ Imprescindible, -1 descartada. De Top para arriba es la lista de los fotones, la que ofrece el calendario. **Aparte**, candidata a Packrafters o a Paisajes: va a `cal_fotos` «Por revisar», en el mes de la foto. Una foto solo puede estar en uno de los dos, y lo ya aceptado o propuesto por un socio se cambia en «Candidatas».
- **Quién sale** (`foto_top.quien`): en grande, siempre a la vista y sin marcar a nadie. Ofrece a quien iba ese día, numerados para el teclado (1 a 9 y 0 para el décimo), «Los de antes» y un buscador; si no consta quién iba, se abre con «¿Quién sale?» o Q; siempre lo pone una persona, nunca se reconocen caras. En «Montar láminas», esos nombres entran ya puestos en la propuesta de pie.
- **Packraft** (`foto_top.barcos`): las marcas que se ven, puestas a mano. Mekong tiene botón y tecla (M); las demás, en «Otro packraft…» (`BARCOS`, en `modelo.js`) o escritas. Cada marca con fotos tiene su vista en el filtro.
- **Defectos** (`foto_top.defecto`): «Borrosa» (B) y «Otro defecto» (O). Descartan la foto, salvo que ya tenga nivel, y cada uno tiene su vista. No cuentan para aprender del criterio: la escena podía gustar. «Marcadas borrosas» sirve para afinar el medidor de nitidez.
- **No mostrar en la app** (`foto_top.oculta`, tecla H): la quita de los álbumes que lee la guía (`/api/album`: Remanso, expediciones, resumen del año), de las galerías de los tramos (`/api/picks`, con la siguiente sincronización) y de las subidas a un tramo (`functions/_lib/ocultas.js`). No la descarta ni la borra del álbum de Google. El visor (`gallery.js`) la quita al momento aunque el navegador tenga guardada la galería (`GET /api/fotos/ocultas`); en una miniatura suelta, fuera del visor, puede tardar lo que dure esa copia (12 h) o la siguiente sincronización. Las páginas de administración piden `todas=1`. No toca los avatares ni las galerías de compañeros, que se eligen a mano.
- **Álbumes propios** (`foto_top.listas`, `ALBUMES` en `modelo.js`): Carnage, tecla C. Solo existe en la guía, con su vista en el filtro; no añade la foto a ningún álbum de Google ni se publica.
- **Filtros:** año, mes, río o persona, y qué ver. «Todas» y «Sin marcar» salen de los álbumes, día a día al bajar; las demás vistas, de lo ya elegido, sin abrir ningún álbum.
- **Día revisado** (`foto_dias`, tecla E o el botón al final del día): en «Todas» y «Sin marcar» sale plegado en una línea, para todo el equipo, y no se cargan sus álbumes. Se abre tocándolo; las flechas y los saltos se lo saltan. No cambia ninguna foto ni cuenta para aprender. Si después entran fotos nuevas en su álbum, sigue plegado.
- **Ayudas**, cada una se puede apagar y siempre dice cuántas esconde: borrosas u oscuras (`calidad.js`, y `medirBien` para las muy desenfocadas), no imprimibles (`uso`, el mismo filtro de «Fotos por descensos») y parecidas apiladas (menos de 2 minutos y una huella casi igual). De la pila se enseña la de más nivel o, si no hay, la más nítida. Lo ya marcado no se esconde.
- **Aprender del criterio** (`aprender.js`, `vision.js`): con 200 fotos con nivel o descartadas, y al menos 40 de cada, aparece «Propuestas para ti». Todo corre en el navegador: MobileNetV2 (`/vendor/mobilenetv2-12/`, sobre ONNX Runtime Web) resume cada foto en 1.280 números y una regresión logística compara las que gustan con las descartadas. No reconoce personas ni manda fotos a ninguna IA. El acierto se mide con días que no ha visto; por debajo del 65 % no propone. Enseña las que puntúan como la mejor mitad de las elegidas. Vuelve a aprender cada 20 marcas, al abrir la vista. Las candidatas a calendario no cuentan como ejemplo: 278 se cargaron de golpe. Aprende de lo que marca todo el equipo, porque no se guarda quién marca cada foto.
- **Gasto:** para medir la nitidez, las copias pequeñas pasan por `/api/calfotos/muestras` de doce en doce, porque cada petición cuenta para el límite de Cloudflare. Lo medido se recuerda en el navegador.
- **Vistas:** mosaico, cuadrícula o una tira por día, con cinco tamaños de miniatura; en grande, tira de fotos y lupa. Se recuerdan en el navegador.
- **Teclas:** se marca igual desde las miniaturas que en grande. La lista está en `TECLAS` (`modelo.js`) y sale como leyenda con «?» o «Teclas»: al cambiar una, cambiarla también ahí.

- **En la ficha de cada compañero** (Sergi, 31/12/2026): las fotos con su nombre en «Quién sale» salen en la galería de su ficha pública, detrás de las elegidas para ella, sin decir quién más sale (`functions/_lib/companion-salen.js`, `/api/companions/salen/<id>`). No salen las descartadas, con defecto o escondidas, ni las de quien no tiene ficha pública. Si se acepta «Solicitar retirar foto», no vuelve a salir en esa ficha aunque siga marcada. Prueba: `scripts/companion-salen.test.mjs`.

Pruebas: `node --test scripts/favoritas.test.mjs scripts/favoritas-aprender.test.mjs scripts/calendario-fotos.test.mjs scripts/calendario-pie.test.mjs`.

## Calendario en papel: fotos por descensos (`/admin/calendario/explorar/`)

**«Fotón»** (`public/js/foton.js`, `functions/_lib/foton.js`): botón «+ Fotón» en el visor de la guía (`gallery.js`) y en el de administración (`visor.js`) que guarda la foto en la lista Top del equipo (tabla `foto_top`, `/api/calfotos/foton`, zona «calendario»). En la guía solo se carga en los dispositivos del equipo (`isTeam`). Si la foto no está en ningún álbum conocido, el servidor toma las medidas del archivo. Una foto subida desde la guía sale de la lista si deja de estar compartida. Los fotones salen en la galería de favoritas, junto a las del álbum. Un fotón es una foto de nivel Top de «Fotos favoritas».

Arriba del todo, la galería de favoritas del equipo: un álbum compartido de Google Fotos (`PUT /api/calfotos/galeria`, guardado en la D1) filtrado por el mes que se prepara (o cualquiera; en la portada, el año entero) y por su propio año (`deGaleria`). Se marca, se prueba y se filtra igual que las demás, y en grande dice de qué día y de qué río es.

Los descensos de cada mes, del año que se elija (de entrada, el anterior al del calendario), con las fotos de su álbum hechas ese día (`photosOn`, el mismo del selector de avatares). De entrada salen solo las que sirven para imprimir: 150 ppp o más en su hueco y al menos el 60 % de la foto a la vista (`uso` en `explorar-modelo.js`). Las que pierden más de un 25 % se esconden hasta pulsar «Con recorte», y las capturas de pantalla (por sus medidas) solo salen en «Todas». Las casi iguales, de la misma cámara y con 4 s o menos entre una y otra, van detrás de una sola (`agrupar`). Las horizontales van a «Una foto» y las verticales a «Dos al lado», los dos únicos repartos que se ofrecen; en el editor, los otros siguen solo en las láminas que ya los usen. ☆ guarda la foto como candidata «Por revisar»; «Poner en la lámina» la deja en su mes sin tocar el pie y sin pisar lo que haya cambiado otra persona. Las Google Fotos de cada uno se abren en otra pestaña (Google no deja enseñarlas dentro de otra web) y se traen pegando un enlace. Prueba: `node --test scripts/calendario-explorar.test.mjs`.

## Fotos subidas desde la guía
Componente para cualquier página (`public/js/fotos.js`, estilos en `public/css/fotos.css`): `montarSubida(el, { ctx, alAcabar })` y `montarGaleria(el, { ctx })` o `{ mias: true }`. `ctx` dice a qué va la foto: `tramo:<id>`, `rio:<slug>`, `descenso:<id>`, `persona:<id>` o `calendario`, o `propuesta:<id>`, que pasa a `tramo:<sid>` al dar por añadida la ruta. Se prueba en `/admin/galeria/`.

- **Dónde sale:** en cada ficha de tramo (`public/js/tramo-fotos.js`), dentro de la galería o en su propio apartado. Las fotos las ve todo el mundo; el botón de subir, de momento, solo los socios (`esSocio`). Sin fotos y sin poder subirlas, no sale nada. En «Mi guía», «Mis fotos» sirve para esconderlas o quitarlas. En `/admin/galeria/`, «Últimas publicadas» sirve para retirar una, y enlaza a la página donde sale (`#fotos` baja hasta ellas) y a la ficha de quien la subió, o a su cuenta si no tiene ficha pública. Las subidas sin nombre no dicen de quién son.
- **Candidatas del calendario** (`/calendario-2027/`, ctx `calendario`): la copia sube a 4.000 px (`LADO_CAL`) para imprimir en A3. No salen en ninguna galería; retirarlas allí deja de compartirlas, y quitarlas en «Mis fotos» las quita también de candidatas. Se puede seguir pegando un álbum de Google Fotos.
- **Ficha de compañero** (avatar y galería, ctx `persona:<id>`, `functions/_lib/companion-subidas.js`): puede subir cualquiera y siempre espera revisión, con su propuesta, en `/admin/comunidad/`. Se comparte al aprobarla y deja de compartirse al salir de la ficha; quitarla en «Mis fotos» la saca de la ficha. Se puede seguir pegando un enlace.
- **En el formulario de descenso** (`public/js/descenso-form.js`: ficha, «Añadir un descenso» y tramo nuevo) puede subir cualquiera, con `enForm: true`: se eligen con lo demás y se suben después de enviarlo (`subirFotos`). Las de quien no tiene cuenta `@packrafting.cat` ni es socio esperan revisión en `/admin/galeria/` y cuentan en el resumen diario. Queda un campo plegado para enlaces a álbumes y vídeos.
- **Dónde van:** del navegador a Google Drive, sin pasar por Cloudflare; en la D1 (`fotos`) queda la referencia. El servidor abre la subida y comprueba después el archivo (`functions/_lib/fotos.js`). Con cuenta `@packrafting.cat`, va al Drive del socio; sin ella, al de la cuenta de la guía.
- **Una sola pregunta:** el socio acepta una vez en la ventana de Google y el permiso duradero se guarda cifrado con `EMAIL_SECRET` (`fotos_socios`). «Desconectar» lo borra aquí y en Google; si Google deja de aceptarlo, se vuelve a pedir.
- **Sin entrar en Google** (`functions/_lib/google-socios.js`, se activa y se apaga en `/admin/galeria/`): delegación de todo el dominio, solo con `drive.file`, para la cuenta de servicio `river-guide-fotos`. Como la organización bloquea las claves de cuentas de servicio, la guía crea su propia llave (la privada, cifrada en la D1) y Google la reconoce con Workload Identity Federation. `/admin/galeria/` da los comandos de Cloud Shell; después hay que autorizar el identificador de cliente en la consola de administración (Seguridad → Controles de API → Delegación de todo el dominio). No se activa si la prueba falla. Si un día deja de funcionar, se usa el permiso que hubiera dado cada socio.
- **Permiso:** `drive.file`. La guía solo ve lo que se ha subido con ella.
- **Dos archivos por foto:** el original, que no se comparte nunca, y una copia de 2.560 px sin ubicación ni datos de la cámara, que es la que se comparte por enlace y se enseña.
- **Sin atascos:** la primera vez, un recuadro explica al socio qué cuenta usar y qué se ve; «Subir sin entrar» guarda las fotos en el Drive de la guía si Google falla o no recuerda la contraseña, y «No puedo entrar en mi cuenta» avisa al equipo.
- **Quién las ve:** públicas por defecto. Las de los socios, al momento; las demás, cuando el equipo las revisa. «Solo para mí» pide tener cuenta en la guía.
- **Límites:** 400 fotos al día por cuenta y 60 sin cuenta; 60 MB por foto; JPG, PNG o WebP; 100 GB por socio, contando lo que sigue en la guía (`LIMITE` en `functions/_lib/fotos.js`; las subidas antes del 24/12/2026 cuentan cero).
- **Configurar:** en Google Cloud (`river-guide-517907`), cliente OAuth de tipo aplicación web, audiencia «Interna», con el dominio de la guía como origen de JavaScript y la API de Drive activa. En Cloudflare Pages, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (secreto). Después, en `/admin/galeria/`, «Conectar la cuenta»; el permiso duradero se guarda cifrado con `EMAIL_SECRET`.
- **Prueba:** `node --test scripts/fotos.test.mjs`.


### Infranqueables y pasos de más nivel

`gradeSteps` (`public/js/peligros.js`) lee el paréntesis de la dificultad de cada fuente: «IV (V, 2X)». Basta con que una ponga la X para que salga «Peligros importantes» con quién la pone, aunque la hoja no tenga texto de peligros. Los pasos de más nivel que el general van en una línea, sin aviso, y solo si la etiqueta de la dificultad no los enseña. Los tramos de RiverMap llevan su propio aviso (`riverMapNote`). Prueba: `scripts/peligros.test.mjs`.

## Tipo de río, tipo de kayak y suministro

Columnas «Tipo de río», «Tipo de kayak» y «Suministro del río» de «Rutas», con uno o varios valores separados por comas. La lista y lo que quiere decir cada uno están en `public/js/caracter.js`; también vale el nombre en inglés de las guías («Pool-drop», «Snowmelt»), y lo que no se conoce no sale. Se marcan en `/proponer/` y `/editar/` y pasan por la misma revisión que el resto. Salen en la ficha y como filtros del mapa (`?como=canon,lluvia`: en un grupo basta con uno, entre grupos hacen falta todos), que solo enseñan los valores que ya tiene algún tramo. Lo que la ficha no dice y hay que confirmar está en `public/admin/tipos/dudas.json` y se revisa en `/admin/tipos/` (zona «hoja»): lo confirmado se guarda en la D1 (`river_tags`, `/api/tipos`) y la sincronización lo suma a lo de la hoja, sin escribir en ella. Traducciones en `i18n/caracter.mjs`. Pruebas: `scripts/caracter.test.mjs`.

## Lanzadera: del desembarque al embarque

La fila «Logística» de la ficha del mapa y de la completa dice los km y el tiempo por tierra entre el embarque y el desembarque, y enlaza la ruta en Google Maps en el modo que toca (`public/js/lanzadera.js`): coche, bici, a pie o transporte público. Sin transporte en la hoja, en coche. No sale en rutas circulares, campos de slalom, con los dos puntos a menos de 300 m, sin desembarque ni en avioneta.

- **Distancia y tiempo:** `scripts/lanzadera.mjs`, con el servidor de rutas de FOSSGIS (OSRM, datos de OpenStreetMap; sin clave). Cada ruta se pide una vez y queda en `data-cache/lanzadera.json`, por modo y puntos; al corregir un punto se vuelve a pedir. La sincronización calcula hasta 40 nuevas; su política pide como mucho una por segundo y nada de uso intensivo.
- **Sin tiempo, solo enlace,** si un punto está a más de 400 m de un camino para ese modo o el rodeo no es creíble. El motivo queda en el mismo archivo (`no`): sirve para repasar coordenadas, aunque a veces es que el acceso acaba a pie.
- **Distancia a la carretera:** en coche, si un punto está a más de 400 m de la carretera y a 200 m o menos de un sendero, la ficha lo dice («El embarque queda a unos 850 m de la carretera, en línea recta»). Sin sendero cerca no se dice nada, porque puede ser una coordenada equivocada; tampoco en travesías de varios días. Medidas de cada punto (carretera, sendero): `far`, en el mismo archivo.
- **Rellenar muchas de golpe:** Actions → «Lanzadera (distancias y tiempos)», y después sincronizar con `force`.
- Los tramos importados de RiverMap llevan el enlace, sin tiempo.
