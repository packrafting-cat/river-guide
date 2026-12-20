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
- **Privacidad**: solo se publican los campos de la lista blanca de `buildSection()` en `scripts/sync-sheet.mjs`. Persona, compañeros, notas, contactos, alojamiento, etc. nunca salen de la hoja. Las imágenes destacadas, los enlaces al blog y los álbumes de fotos solo se publican si la fila tiene `Publish = s`.
- **Qué aparece en el mapa**: por defecto, los tramos con `Map = 1`. El filtro «Incluir tramos pendientes de revisar» muestra también los `Map = 0` que tienen coordenadas.
- **ID de cada tramo**: `río-tramo` en formato slug (o la columna `id` si algún día se añade a la hoja, recomendado para que los enlaces no cambien al renombrar un tramo).

## Trazados, páginas para compartir y feed

- **Trazado por el cauce** (`scripts/river-tracks.mjs`): para cada tramo con inicio y fin, la sincronización descarga de OpenStreetMap (Overpass) los cursos de agua de la zona y une embarque y desembarque por el camino más corto a lo largo del río (prefiere el río con el mismo nombre que en la hoja). Se guarda en `public/data/tracks/<id>.json` con caché en `data-cache/tracks.json`: solo se recalcula si cambian las coordenadas. Máximo `TRACKS_MAX` tramos por ejecución (40 en las horarias).
- **Páginas para compartir** (`scripts/site-pages.mjs`): `/t/<id>/` tiene las etiquetas Open Graph y Twitter de cada tramo (tarjetas en WhatsApp, Facebook, Telegram, X…) y redirige al mapa. Si el tramo está publicado se usa su imagen destacada y, si no, `img/og-default.jpg`.
- **Feed** `feed.xml`: últimos tramos añadidos (fecha de primera aparición en `data-cache/seen.json`).
- **Iconos**: `python3 scripts/make-icons.py` regenera el favicon, los iconos de la app y la imagen Open Graph por defecto.

## Avisos de rutas nuevas (Web Push)

- **Función** `functions/api/push/[[path]].js` (Cloudflare Pages Functions, se despliega con cada push) con una base de datos **D1** enlazada como `DB`. Guarda las suscripciones y las claves VAPID, que genera ella misma la primera vez: no hay secretos que configurar.
- **Web**: `public/sw.js` (service worker) y `public/js/push.js` (botón «Avisos» en el menú y en la guía). En iPhone/iPad requiere añadir la web a la pantalla de inicio (iOS 16.4+).
- **Envío**: la sincronización compara los tramos verificados (Map = 1) con `data-cache/notified.json`. La primera vez toma todos los existentes como ya anunciados. Si hay nuevos, `scripts/notify.mjs` llama a `/api/push/notify` identificándose con el token OIDC de GitHub Actions (solo se acepta este repositorio) y los marca como anunciados.
- **Prueba**: [Actions → Sincronizar datos de la hoja → Run workflow](https://github.com/packrafting-cat/river-guide/actions/workflows/sync-data.yml) con «Enviar un aviso de prueba».
- **Configuración (una vez)**: en Cloudflare crea una base de datos D1 (p. ej. `river-guide-push`) y añádela al proyecto de Pages en *Settings → Bindings → D1 database* con el nombre `DB` (Production y Preview). Opcional: variable de repositorio `PUSH_BASE` con el dominio definitivo (por defecto `https://kayak-whitewater-river-guide.packrafting.cat`).

## Traducción automática de los textos de la hoja (DeepL)

`scripts/translate-auto.mjs` (en la Action, después de la sincronización) traduce al inglés, catalán, francés e italiano los textos de la hoja que no tienen traducción a mano en `i18n/content/`: descripción, rápidos y peligros, pie y texto alternativo de la foto, y nombre y descripción de las expediciones. Cada texto se traduce **una sola vez**: la caché `data-cache/translations.json` guarda las traducciones por huella del texto en castellano, y en cada sincronización solo se envían los nuevos o modificados. Después `scripts/build-i18n.mjs` los junta en `public/i18n/<idioma>.json`; las traducciones a mano mandan.

- Clave: secreto de repositorio `DEEPL_API_KEY` (plan DeepL API Free, 500.000 caracteres al mes; las claves Free acaban en `:fx`). Sin clave no se traduce nada y esos textos salen en castellano.
- Para corregir una traducción automática: añadir la buena en `i18n/content/` (manda sobre la caché).
- Prueba sin gastar: `node scripts/translate-auto.mjs --dry`.

## Uso sin conexión (PWA)

- **Service worker** `public/sw.js` (también gestiona los avisos push). Guarda la estructura de la web al instalarse y, después, lo que se va visitando:
  - Páginas: red primero (4 s de margen con mala cobertura) y, sin red, la copia guardada; si no hay copia, `/sin-conexion/`. El mapa (`/?t=…`) sirve para cualquier tramo.
  - `/data/*`, `/api/flow` y `/api/gpx/*`: red primero, copia de respaldo (máx. 400 respuestas; `index.json`, `meta.json` y `tracks-all.json` no se recortan).
  - JS, CSS e i18n: red primero (se mantiene el versionado `?v=`); sin red, la última copia aunque cambie la versión.
  - Mosaicos de mapa (OSM, OpenTopoMap, satélite) y fotos: se guardan al verlos (máx. 3.000 mosaicos y 250 fotos). **No se descargan zonas por adelantado**: las políticas de uso de OpenStreetMap y OpenTopoMap lo prohíben.
- **«⬇ Guardar sin conexión»** en la ficha completa (`public/js/pwa.js`): copia la página, su ficha y trazado JSON, el GPX y la foto principal en la caché `rg-saved`, que no se recorta nunca. La lista está en `/sin-conexion/` (quitar tramos, espacio usado).
- Aviso flotante «Sin conexión» en todas las páginas públicas. `pwa.js` se carga desde `push.js`, así que no hace falta tocar las plantillas.
- Para publicar un cambio que afecte a lo precargado, sube `VERSION` en `sw.js` (la caché `rg-shell-<versión>` anterior se borra sola).

## Estadísticas de visitas (/admin/estadisticas/)

- **Cloudflare Web Analytics** (sin cookies): visitas, páginas, países, procedencia y dispositivos. Se activa en el proyecto de Pages → *Metrics* → *Web Analytics*. El panel lee sus datos con la API GraphQL desde `functions/api/stats/[[path]].js`, que necesita en *Settings → Variables and Secrets*: `CF_API_TOKEN` (token con el permiso *Account · Account Analytics · Read*), `CF_ACCOUNT_ID` y, opcional, `CF_WA_SITE_TAG` (si no, filtra por el dominio).
- **Contador propio de fichas** en la D1 (tabla `tramo_views`: día, tramo, vía y número): Web Analytics no ve qué tramo se abre en el mapa (`?t=…`), así que `public/js/hit.js` avisa a `POST /api/stats/hit` al abrir una ficha en el mapa o una ficha completa. Sin IP, cookies ni identificadores; una vez por tramo y sesión.
- Las búsquedas de Google están en Search Console (propiedad de dominio packrafting.cat).

## Desarrollo local

```bash
# Con un CSV exportado de la pestaña Rutas
node scripts/sync-sheet.mjs --csv ~/Descargas/Rutas.csv          # sin trazados (añade --tracks para calcularlos)
npm run dev        # http://localhost:8787
```

## Puesta en marcha

### 1. Acceso a la hoja sin claves (Workload Identity Federation)
La organización bloquea las claves de cuentas de servicio (`iam.disableServiceAccountKeyCreation`), así que GitHub Actions se identifica ante Google con OIDC:

- Proyecto de Google Cloud: `river-guide-517907` (número `99458022832`).
- Cuenta de servicio: `river-guide-sync@river-guide-517907.iam.gserviceaccount.com`, compartida como **Lector** en la hoja.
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

### 2. Cloudflare Pages
1. [Cloudflare → Workers & Pages → Create → Pages → Connect to Git](https://dash.cloudflare.com/?to=/:account/pages/new) y elige `packrafting-cat/river-guide`.
2. Framework preset: **None** · Build command: *(vacío)* · Build output directory: **`public`**.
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
- [ ] Páginas estáticas por región y por tramo (SEO, compartir en redes)
- [ ] Catalán e inglés
- [ ] Caudales en tiempo real (Rivermap / SAIH)
- [x] PWA con uso sin conexión
- [ ] Normalizar regiones en la hoja (Occitania/Occitanie, Catalunya como país, Escocia…)
