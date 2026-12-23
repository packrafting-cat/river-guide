# Nueva Zelanda: piloto de importación e hidrología (2026-12-23)

**Staging no público.** No modifica el sincronizador, las fichas, el allowlist de estaciones, el cron, ni la configuración de producción. No usa datos ni coordenadas extraídos de la zona restringida de PackraftingTrips. Los 20 proyectos existentes siguen en la hoja compartida; `docs/nz-route-staging.json` contiene tres borradores propios de esa lista y dos variantes de DOC, no 20 nuevas fichas verificadas. Los POI son refugios/camping, no embarques. Los valores independientes de grado, distancia y días no son recomendaciones de navegabilidad.

## Hilltop
- Horizons Regional Council: [documentación y endpoint](https://envirodata.horizons.govt.nz/api/hilltop/data). Consulta pública de volumen reducido `Service=Hilltop&Request=MeasurementList&Site=Whanganui%20at%20Pipiriki` verificada. Flow (l/s), Stage (mm). GetData Flow verificado en navegador con From=2026-12-23T20:00:00 y To=2026-12-23T22:00:00: XML SimpleTimeSeries, Data Calendar, E/T/I1, intervalo observado 5 min. La respuesta no lleva offset; [procedimiento hidrológico](https://tqm.horizons.govt.nz/hydrology/SOPs/cd_om_2_1_Time.pdf) documenta NZST, UTC+12 fijo. Stage se verificó como serie disponible, no se verificó aquí su GetData. No hay cuota publicada encontrada. [Condiciones](https://envirodatablob.blob.core.windows.net/content/terms.pdf): consentimiento escrito para republicar cantidades sustanciales. No activar ni archivar regularmente hasta acordar condiciones.
- HBRC: [Time Series Data](https://www.hbrc.govt.nz/our-council/open-data/time-series-data/) declara CC BY 4.0, XML y carácter provisional. Solicita enviar enlace a aplicaciones útiles. Endpoint documentado `https://data.hbrc.govt.nz/EnviroData/EMAR.hts`. La prueba MeasurementList de Kuripapango no respondió en el navegador; verificar nombre/medida exactos, unidades, titularidad de datos de terceros, offset y consulta desde Cloudflare antes de registrar. No asumir que todas las series de HBRC usan el mismo formato.
- ECan: [API](https://apidevelopers.ecan.govt.nz/), [términos](https://apidevelopers.ecan.govt.nz/terms). Requiere cuenta/suscripción y clave en cabecera, registro autorizado y confirmación de condiciones/cuotas, sobre todo Jollies (ESNZ). No extraer de proveedores intermediarios. 
- Gorge es referencia técnica; MIT del código no es licencia de los datos.

## Prueba local
`node --test scripts/flow-hilltop-nz.test.mjs`

El prototipo `functions/_lib/flow-hilltop-nz.js` normaliza XML a `{points:[{t,q,h}]}` (UTC ms, m³/s, m) con fixtures sintéticos, valida estación/medida/unidades, limita consultas construidas a ventanas de siete días, conserva valores parciales, rechaza errores y descarta lecturas inválidas. No realiza fetch autónomo. No implica certificación de caudales ni seguridad.

## Activación (pendiente)
1. Obtener consentimiento Horizons para mostrar y archivar datos; confirmar la serie Stage y posición exacta del aforo de Pipiriki respecto al tramo publicado de Borja.
2. Verificar HBRC (prioridad CC BY), incluyendo las condiciones del titular de cada serie. Reutilizar parser solo si XML y offset coinciden.
3. Registrar adaptador en SOURCES y gaugeStation, referencia editorial en gauge-references.json y prueba de sincronización/Cloudflare. Mantener sin rangos, semáforos ni avisos hasta contar con validación local y rangos realmente aprobados.
4. Completar coordenadas de ribera, trazado revisado, permisos, alertas, distancias y grados máximos de los borradores. Publicar las fichas propias solo tras revisión; jamás convertir POI o centrolinea de cartografía en GPX navegable sin revisión.
