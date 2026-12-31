#!/usr/bin/env python3
"""
Radar de lluvia de las dos últimas horas, para el botón de la nube: intensidad (mm/h) cada 15 minutos de EUMETNET OPERA (producto
RATE, CC BY 4.0). Es lo que mide el radar, no una previsión. Lo lanza .github/workflows/radar.yml y va a la rama «datos-radar».

Carpeta: radar-AAAAMMDDHHMM.png (UTC, ya en Mercator) y radar.json. El nombre lleva la hora, así que una imagen no cambia nunca.
Uso: python3 scripts/lluvia/radar.py <carpeta>     Pruebas: python3 -m unittest discover -s scripts/lluvia -p "test_*.py"
"""
import glob, json, os, sys, warnings
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import numpy as np
import mapas as m

CADA, IMAGENES, ATRAS = 15, 9, 16         # minutos entre imágenes; cuántas se enseñan; cuántas se buscan (por si alguna falta)
CLASES = [(.2, '#d3ecf5'), (1, '#a5d5ec'), (2.5, '#74b5e0'), (5, '#5a8fd2'), (10, '#6a6cc6'), (20, '#8a4db6'), (40, '#a8359c'), (80, '#560d45')]
TOPE = 300                               # mm/h: más que eso es un eco falso

def times(now):
    """Horas que puede haber, de la más nueva a la más vieja."""
    t = now.replace(minute=now.minute // CADA * CADA, second=0, microsecond=0)
    return [t - timedelta(minutes=CADA * i) for i in range(ATRAS)]

def coarse(v):
    """De 2×2 puntos a uno, con el valor más alto: una tormenta pequeña no se pierde al reducir. Sin radar solo si no lo hay en los cuatro."""
    r, c = v.shape[0] // 2 * 2, v.shape[1] // 2 * 2
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', RuntimeWarning)
        return np.nanmax(v[:r, :c].reshape(r // 2, 2, c // 2, 2), axis=(1, 3))

name = lambda t: f'radar-{t:%Y%m%d%H%M}.png'

def main(out, now=None):
    now = now or datetime.now(timezone.utc); os.makedirs(out, exist_ok=True); lats, lons = m.grid(m.PX * 2); samplers = {}
    def one(t):
        if os.path.exists(f'{out}/{name(t)}'): return t, None
        try: d = m.get(f'{m.RADAR}/{t:%Y/%m/%d}/OPERA/COMP/OPERA@{t:%Y%m%dT%H%M}@0@RATE.h5'); return t, d and m.read_odim(d, 'RATE')
        except (OSError, ValueError, KeyError) as e: print('::warning::radar', m.iso(t), repr(e)); return t, None
    with ThreadPoolExecutor(4) as pool:
        for t, v in pool.map(one, times(now)[:IMAGENES + 3]):
            if v is None: continue
            v[v > TOPE] = np.nan
            if v.shape not in samplers: samplers[v.shape] = m.radar_sampler(lats, lons, v.shape)
            m.png(coarse(samplers[v.shape](v)), f'{out}/{name(t)}', CLASES); print('nueva', m.iso(t), os.path.getsize(f'{out}/{name(t)}') // 1024, 'KB')
    have = [t for t in times(now) if os.path.exists(f'{out}/{name(t)}')][:IMAGENES][::-1]
    keep = {name(t) for t in have}
    for p in glob.glob(f'{out}/radar-*.png'):
        if os.path.basename(p) not in keep: os.remove(p)
    if not have: sys.exit('Sin radar')
    with open(f'{out}/radar.json', 'w') as f: json.dump({'limites': [[m.S, m.W], [m.N, m.E]], 'escala': CLASES, 'imagenes': [{'t': m.iso(t), 'img': name(t)} for t in have]}, f)
    print('radar:', len(have), 'imágenes; la última,', m.iso(have[-1]), f'hace {round((now - have[-1]).total_seconds() / 60)} min')

if __name__ == '__main__': main(sys.argv[1])
