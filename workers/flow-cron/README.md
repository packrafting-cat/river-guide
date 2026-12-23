# Disparador de caudales

Worker de Cloudflare que cada 3 minutos llama a `/api/flow/refresh?max=8` (hasta 160 estaciones por hora).
GitHub lanza `flow-collect.yml` con horas de retraso; esa tarea se mantiene como respaldo y para el Ebro y los avisos.

Una vez por hora pide también el resumen de lo que espera revisión (`/api/push/digest`), que la guía envía como mucho una vez al día.

**Fusionar esto en `main` no lo activa.** Se activa una sola vez en Cloudflare.

## Desde el panel

1. Entra en la cuenta de Cloudflare donde está la guía y abre **Workers & Pages**.
2. Crea un Worker nuevo con la plantilla «Hello World», llámalo `river-guide-flow-cron` y despliégalo.
3. Abre **Edit code**, borra lo que haya, pega el contenido de `worker.js` y vuelve a desplegar.
4. En **Settings → Triggers → Cron Triggers**, añade `*/3 * * * *`.

## Desde un terminal

    cd workers/flow-cron && npx wrangler deploy

## Comprobar y parar

- Cada ejecución sale en los eventos del Cron Trigger, en el panel. Un cambio de horario puede tardar unos minutos.
- `https://kayak-whitewater-river-guide.packrafting.cat/api/flow/status` muestra las estaciones y sus errores.
- Para pararlo, borra el Cron Trigger. La guía sigue funcionando igual.
