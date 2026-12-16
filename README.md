# The River Guide by Packrafting.cat

Mapa de ríos y tramos para packraft y kayak de aguas bravas documentados por la
[Asociación Packrafting.cat](https://packrafting.cat). Se publicará en
**river-guide.packrafting.cat**.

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

## Desarrollo local

```bash
# Con un CSV exportado de la pestaña Rutas
node scripts/sync-sheet.mjs --csv ~/Descargas/Rutas.csv
npm run dev        # http://localhost:8787
```

## Puesta en marcha

### 1. Cuenta de servicio de Google (lectura de la hoja)
1. En [Google Cloud Console](https://console.cloud.google.com/projectcreate) crea un proyecto (p. ej. `river-guide`).
2. Activa la [Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com) y la [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com).
3. En [Cuentas de servicio](https://console.cloud.google.com/iam-admin/serviceaccounts) crea una, y en «Claves» genera una clave JSON.
4. Comparte la hoja con el email de la cuenta de servicio como **Lector**.
5. En el repo: [Settings → Secrets → Actions](https://github.com/packrafting-cat/river-guide/settings/secrets/actions) → nuevo secreto `GOOGLE_SERVICE_ACCOUNT_JSON` con el contenido completo del JSON.
6. Prueba en [Actions → Sincronizar datos de la hoja → Run workflow](https://github.com/packrafting-cat/river-guide/actions).

### 2. Cloudflare Pages
1. [Cloudflare → Workers & Pages → Create → Pages → Connect to Git](https://dash.cloudflare.com/?to=/:account/pages/new) y elige `packrafting-cat/river-guide`.
2. Framework preset: **None** · Build command: *(vacío)* · Build output directory: **`public`**.
3. Custom domains → `river-guide.packrafting.cat`.

### 3. (Opcional) Actualización inmediata al editar la hoja
Sigue las instrucciones de `docs/apps-script.gs`: la hoja avisa a GitHub tras 3 minutos sin ediciones y el workflow se lanza al momento.

## Hoja de ruta

- [x] Mapa a pantalla completa, clusters, colores por dificultad, capas topo/OSM/satélite
- [x] Buscador sin acentos, filtros por país, región, dificultad, tipo, valoración y blog
- [x] Ficha del tramo con enlaces (blog, Wikiloc, Rivermap, Eaux-Vives, Kayaking Spain…) y enlace directo `?t=<id>`
- [x] Landing `/guia/` por regiones
- [ ] Trazado real del río (GPX/KML de Wikiloc o Drive → GeoJSON simplificado)
- [ ] Páginas estáticas por región y por tramo (SEO, compartir en redes)
- [ ] Catalán e inglés
- [ ] Caudales en tiempo real (Rivermap / SAIH)
- [ ] PWA con uso sin conexión
- [ ] Normalizar regiones en la hoja (Occitania/Occitanie, Catalunya como país, Escocia…)
