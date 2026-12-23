# Medidores orientativos

Las estaciones propias se conservan en Medidor y medidorUrl de la hoja de rutas. Para una referencia revisada, añadir a scripts/gauge-references.json la ID exacta del tramo con una lista de objetos url, label, note (motivo y límites), y opcionalmente sourceSection (ID del tramo de referencia). La sincronización periódica o manual vuelve a aplicar el registro aunque reutilice fichas de disco. Eliminar una entrada elimina la referencia. Los medidores orientativos no intervienen en umbrales, colores de navegabilidad ni avisos. El panel /admin/medidores/ distingue cobertura propia y orientativa. No trasladar umbrales entre estaciones sin validación.

Campos opcionales: `direct: true` si la estación está dentro del propio tramo (sale como «Medido en el tramo», sin rangos) y `replacesOwn: true` si la hoja la tiene como medidor propio pero está fuera del tramo: pasa a orientativa y deja de usarse para rangos, colores y avisos.

## MeteoGalicia (Galicia-Costa)

- Clave en el secreto `METEOGALICIA_KEY` de Cloudflare Pages (Production). Nunca en el código, los registros ni el navegador.
- Una petición trae toda la red y se comparte 10 minutos (`functions/_lib/flow-meteogalicia.js`).
- Solo se guarda el caudal. El nivel queda fuera hasta confirmar la unidad de `valorNivel`.
- Licencia CC BY-SA 4.0: la ficha y `/api/flow` llevan el crédito, el enlace a la licencia y los cambios hechos. La serie derivada se comparte con la misma licencia.
