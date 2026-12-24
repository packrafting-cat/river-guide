# Calendario en papel

Genera las láminas A3 verticales del calendario (portada y 12 meses): un PDF de imprenta con 3 mm de sangrado y un SVG por página. No forma parte de la web: el build no lo usa.

```
cd scripts/calendario-papel
npm install
node hacer.mjs                      # deja todo en salida/
node --test calendario.test.mjs
pdftoppm -r 300 -x 35 -y 35 -W 3508 -H 4961 -jpeg salida/calendario-2027-A3.pdf salida/lamina   # JPG A3 a 300 ppp
```

- **Fotos:** en `fotos/`, con `fotos/fotos.json` (`{ "1": { "fotos": ["enero.jpg"], "pie": "…" } }`; la portada es `"0"`). Este repositorio es público: **ni las fotos ni `salida/` se suben**. Sin foto sale un hueco gris. El sello del fondo es `fotos/sello.png`; si falta, no sale.
- **Eventos:** `public/data/eventos.json`. Entran los de Europa y los propios; los de fuera, solo si el mes tiene un evento o ninguno y son de packraft. Las reglas están en `modelo.mjs`.
- **Letra:** la más grande con la que cabe todo, de 12,5 a 7,8 pt (`LETRAS` en `lamina.mjs`). Lo que no cabe va al pie.
- **Festivos:** `festivos-2027.json`. Sin `donde`, sale como nacional; así van también los de cinco comunidades o más. **Contrastar con el BOE antes de imprimir** (BOE-A-2026-21254).
