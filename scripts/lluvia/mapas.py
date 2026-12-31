#!/usr/bin/env python3
"""
Mapas de lluvia acumulada y de viento para la capa del mapa (botón de la nube).

  Prevista: ECMWF IFS a 9 km, de los datos abiertos de Open-Meteo en AWS (CC BY 4.0). Un mapa por cada número de días, de 1 a 10.
  Caída:    lluvia por hora medida por la red europea de radares, EUMETNET OPERA (CC BY 4.0). El servidor solo guarda unas
            40 horas, así que cada hora se añade a un histórico propio y de ahí salen las sumas de 1 a 7 días: una
            suma no sale hasta que están sus horas. (Hay un archivo desde 2012, openradar-archive, pero va con semanas de retraso.)

  Viento:   el mismo modelo, a 10 m de altura: velocidad media y rachas cada 3 horas, de ahora a 3 días. La dirección va aparte, en
            texto, para que la web dibuje las flechas.

Carpeta de datos (rama «datos-lluvia», ver .github/workflows/lluvia.yml):
  mapas/  un PNG por mapa, ya en Mercator para ponerlo sobre el mapa, e index.json
  horas/  AAAAMMDDHH.npz, la hora que acaba entonces (UTC), 8 días · dias/ AAAAMMDD.npz, el total de cada día UTC
Uso: python3 scripts/lluvia/mapas.py <carpeta de datos> [--viento]
Pruebas: python3 -m unittest discover -s scripts/lluvia -p "test_*.py"
"""
import faulthandler, glob, io, json, math, os, shutil, sys, tempfile, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import numpy as np

OM = 'https://openmeteo.s3.amazonaws.com/data_spatial/ecmwf_ifs'
RADAR = 'https://s3.r1.cloud.eumetsat.int/openradar-24h'
HORAS, DIAS = 8 * 24, 400                # lo que se guarda del radar: horas sueltas y totales por día
PREVISTA, CAIDA = range(24, 241, 24), range(24, 169, 24)  # horas de cada mapa
TOPE = 150                               # mm en una hora: más que eso es un eco falso, no lluvia
S, W, N, E = 27.0, -25.0, 71.5, 50.0     # de Marruecos a Laponia y al Cáucaso
PX = 20                                  # píxeles por grado de longitud
# Límite inferior de cada clase, en mm, y su color. Por debajo de 1 mm no se pinta.
CLASES = [(1, '#d3ecf5'), (5, '#a5d5ec'), (10, '#74b5e0'), (20, '#5a8fd2'), (30, '#6a6cc6'), (50, '#8a4db6'), (75, '#a8359c'), (100, '#8c1d6d'), (150, '#560d45')]
SIN_RADAR = 255
VIENTO = range(0, 73, 3)                 # horas desde ahora de cada mapa de viento
PX_VIENTO, PX_FLECHA = 10, 5             # el modelo es de 0,1°: más píxeles no añaden nada
# km/h, en ocres: no se confunden con la lluvia ni con los colores del caudal. Por debajo de 6 no se pinta ni lleva flecha.
CLASES_VIENTO = [(6, '#fff1c2'), (12, '#fbdc93'), (20, '#f0b862'), (29, '#dc9040'), (39, '#b8652b'), (50, '#8a411d'), (62, '#5c2614'), (75, '#30120b')]


# ------------------------------------------------------------------ rejilla de salida (Mercator)
def merc(lat): return np.degrees(np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)))
def unmerc(y): return np.degrees(2 * np.arctan(np.exp(np.radians(y))) - np.pi / 2)

def grid(px=PX):
    """Latitud de cada fila (norte arriba) y longitud de cada columna, en el centro del píxel."""
    top, bottom = merc(N), merc(S)
    rows, cols = round((top - bottom) * px), round((E - W) * px)
    return unmerc(top - (np.arange(rows) + .5) * (top - bottom) / rows), W + (np.arange(cols) + .5) * (E - W) / cols


# ------------------------------------------------------------------ rejilla gaussiana reducida O1280 de ECMWF
L = 1280
DY = 180 / (2 * L + .5)
def nx_of(r): return np.where(r < L, 20 + r * 4, (2 * L - r - 1) * 4 + 20)
def start_of(r): return np.where(r < L, 2 * r * r + 18 * r, 4 * L * (L + 9) - (2 * (2 * L - r) ** 2 + 18 * (2 * L - r)))
def row_lat(r): return (L - r - 1) * DY + DY / 2

def ifs_window():
    """Trozo del fichero que hace falta para nuestra zona: [primero, último)."""
    a, b = int(L - 1 - (N - DY / 2) / DY) - 1, int(L - 1 - (S - DY / 2) / DY) + 3
    return int(start_of(np.int64(a))), int(start_of(np.int64(b)))

def ifs_sampler(lats, lons, first):
    """Función que lleva los valores de ese trozo a la rejilla de salida, con interpolación bilineal."""
    f = L - 1 - (lats - DY / 2) / DY
    r0 = np.floor(f).astype(np.int64); fy = (f - r0)[:, None]
    def row(r):
        n = nx_of(r)[:, None]; x = (lons[None, :] % 360) * n / 360
        i = np.floor(x).astype(np.int64); s = start_of(r)[:, None] - first
        return s + i % n, s + (i + 1) % n, x - i
    a, b = row(r0), row(r0 + 1)
    return lambda v: (v[a[0]] * (1 - a[2]) + v[a[1]] * a[2]) * (1 - fy) + (v[b[0]] * (1 - b[2]) + v[b[1]] * b[2]) * fy


# ------------------------------------------------------------------ rejilla del radar: LAEA de OPERA (elipsoide WGS84)
def laea(lat, lon, lat0=55.0, lon0=10.0, x0=1950000.0, y0=-2100000.0):
    a, e2 = 6378137.0, 0.00669437999014; e = math.sqrt(e2)
    q = lambda s: (1 - e2) * (s / (1 - e2 * s * s) - np.log((1 - e * s) / (1 + e * s)) / (2 * e))
    qp = q(1 - 1e-15); s0 = math.sin(math.radians(lat0))
    b, b0 = np.arcsin(np.clip(q(np.sin(np.radians(lat))) / qp, -1, 1)), math.asin(q(s0) / qp)
    d = np.radians(lon - lon0); rq = a * math.sqrt(qp / 2)
    m0 = math.cos(math.radians(lat0)) / math.sqrt(1 - e2 * s0 * s0); k = a * m0 / (rq * math.cos(b0))
    B = rq * np.sqrt(2 / (1 + math.sin(b0) * np.sin(b) + math.cos(b0) * np.cos(b) * np.cos(d)))
    return B * k * np.cos(b) * np.sin(d) + x0, B / k * (math.cos(b0) * np.sin(b) - math.sin(b0) * np.cos(b) * np.cos(d)) + y0

def radar_sampler(lats, lons, shape, ext=(3800000.0, 4400000.0)):
    x, y = laea(lats[:, None], lons[None, :])
    c, r = np.floor(x / (ext[0] / shape[1])).astype(int), np.floor(-y / (ext[1] / shape[0])).astype(int)
    ok = (c >= 0) & (c < shape[1]) & (r >= 0) & (r < shape[0])
    def take(v):
        out = np.full(ok.shape, np.nan, np.float32); out[ok] = v[r[ok], c[ok]]; return out
    return take

def read_odim(data, quantity='ACRR'):
    """Milímetros de un fichero ODIM HDF5; NaN donde no hay radar."""
    import h5py
    with h5py.File(io.BytesIO(data), 'r') as f:
        for ds in (f[k] for k in f if k.startswith('dataset')):
            for da in (ds[k] for k in ds if k.startswith('data')):
                w = dict(ds['what'].attrs) if 'what' in ds else {}
                if 'what' in da: w.update(da['what'].attrs)
                q = w.get('quantity', b''); q = q.decode() if isinstance(q, bytes) else str(q)
                if q.upper() != quantity: continue
                raw = da['data'][:]; v = raw.astype(np.float32) * float(w.get('gain', 1)) + float(w.get('offset', 0))
                if 'undetect' in w: v[raw == w['undetect']] = 0
                if 'nodata' in w: v[raw == w['nodata']] = np.nan
                return v
    raise ValueError(f'sin {quantity} en el fichero')


# ------------------------------------------------------------------ sumas
def steps(valid, now, hours):
    """Horas del modelo que entran en la suma: desde la última que ya ha pasado hasta `hours` después. → (inicio, [pasos], fin)"""
    past = [t for t in valid if t <= now]; t0 = past[-1] if past else valid[0]
    use = [t for t in valid if t0 < t <= t0 + timedelta(hours=hours)]
    return t0, use, use[-1] if use else t0

def add_hours(arrays, need):
    """Suma de las horas de radar. Un punto solo vale si ha tenido radar en `need` horas o más; las que falten no se inventan."""
    total = seen = None
    for a in arrays:
        ok = np.isfinite(a)
        if total is None: total, seen = np.zeros(a.shape, np.float32), np.zeros(a.shape, np.int16)
        total[ok] += a[ok]; seen += ok
    total[seen < need] = np.nan
    return total

def clean(mm, k=7):
    """Quita ecos fijos (molinos, barcos, montes): puntos sueltos con mucha más lluvia que lo que tienen alrededor."""
    p = k // 2; v = np.pad(mm, p, constant_values=np.nan); out = mm.copy()
    for y, x in zip(*np.where(np.nan_to_num(mm) > 20)):
        med = np.nanmedian(v[y:y + k, x:x + k])
        if mm[y, x] > 3 * med + 10: out[y, x] = med
    return out

def classes(mm, clases=CLASES):
    """0 = nada que pintar, 1… = clase, SIN_RADAR = sin dato."""
    out = np.digitize(np.nan_to_num(mm, nan=0), [c[0] for c in clases]).astype(np.uint8)
    out[~np.isfinite(mm)] = SIN_RADAR
    return out

def png(mm, path, clases=CLASES):
    from PIL import Image
    im = Image.fromarray(classes(mm, clases), 'P'); pal, alpha = [0, 0, 0], [0]
    for _, c in clases: pal += [int(c[i:i + 2], 16) for i in (1, 3, 5)]; alpha.append(255)
    pal += [0] * (765 - len(pal)) + [90, 100, 106]; alpha += [0] * (255 - len(alpha)) + [48]
    im.putpalette(pal); im.save(path, optimize=True, transparency=bytes(alpha))


def arrows(u, v):
    """Hacia dónde va el viento, una letra por punto: a = norte, e = este, i = sur, m = oeste (16 rumbos). «.» = casi en calma o sin dato."""
    kmh = np.hypot(u, v) * 3.6; ok = np.isfinite(kmh) & (np.nan_to_num(kmh) >= CLASES_VIENTO[0][0])
    n = np.round(np.degrees(np.arctan2(np.nan_to_num(u), np.nan_to_num(v))) / 22.5).astype(int) % 16
    return '\n'.join(''.join(r) for r in np.where(ok, np.array(list('abcdefghijklmnop'))[n], '.'))


# ------------------------------------------------------------------ descarga
def get(url, tries=3, rango=None):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'kayak-whitewater-river-guide.packrafting.cat', **({'range': rango} if rango else {})}), timeout=60) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404): return None
            if i == tries - 1: raise
        except OSError:
            if i == tries - 1: raise
        time.sleep(2 * (i + 1))

class Trozos:
    """Lo justo para que omfiles lea solo los trozos que necesita de un fichero de 130 MB."""
    def size(self, path):
        with urllib.request.urlopen(urllib.request.Request(path, method='HEAD'), timeout=60) as r: return int(r.headers['content-length'])
    def cat_file(self, path, start=None, end=None, **_):
        return get(path, rango=f'bytes={start or 0}-{"" if end is None else end - 1}')

class Bloques(Trozos):
    """Lo mismo, de megas en megas y recordando lo bajado. El viento se guarda en trozos muy pequeños: sueltos, son cientos de
    peticiones y más de 2 minutos por hora de viento. Vale para un solo fichero: se crea otro para cada uno."""
    def __init__(self, tam=2 ** 20): self.tam, self.hay, self.largo = tam, {}, None
    def size(self, path):
        if self.largo is None: self.largo = super().size(path)
        return self.largo
    def cat_file(self, path, start=None, end=None, **_):
        start, end = start or 0, self.size(path) if end is None else end
        a, b = start // self.tam, (end - 1) // self.tam; i = a
        while i <= b:
            if i in self.hay: i += 1; continue
            j = i
            while j < b and j + 1 not in self.hay: j += 1
            d = super().cat_file(path, i * self.tam, min((j + 1) * self.tam, self.size(path)))
            for k in range(i, j + 1): self.hay[k] = d[(k - i) * self.tam:(k - i + 1) * self.tam]
            i = j + 1
        return b''.join(self.hay[k] for k in range(a, b + 1))[start - a * self.tam:end - a * self.tam]

iso = lambda t: t.strftime('%Y-%m-%dT%H:%MZ')
parse = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00'))

def model():
    """Última pasada del modelo: → (pasada, [horas], leer(hora, variables) = [valores de nuestra zona])."""
    from omfiles import OmFileReader
    j = json.loads(get(f'{OM}/latest.json')); run = parse(j['reference_time']); valid = [parse(t) for t in j['valid_times']]
    a, b = ifs_window(); una = Trozos()
    def read(t, names):
        for i in range(3):
            fs = Bloques() if len(names) > 1 else una
            try:
                with OmFileReader.from_fsspec(fs, f'{OM}/{run:%Y/%m/%d/%H%MZ}/{t:%Y-%m-%dT%H%M}.om') as r:
                    res = []
                    for n in names:
                        with r.get_child_by_name(n) as v: res.append(np.asarray(v[0, a:b] if len(v.shape) == 2 else v[a:b], np.float32).ravel())
                    return res
            except Exception:
                if i == 2: raise
                time.sleep(3 * (i + 1))
    return run, valid, read

def forecast(now, out, lats, lons):
    run, valid, read = model(); a, b = ifs_window(); sample = ifs_sampler(lats, lons, a)
    one = lambda t: np.nan_to_num(read(t, ['precipitation'])[0])
    t0, use, _ = steps(valid, now, PREVISTA[-1]); maps, total, done = [], np.zeros(b - a, np.float32), 0
    with ThreadPoolExecutor(8) as pool:
        for hours in PREVISTA:
            _, want, end = steps(valid, now, hours)
            for v in pool.map(one, want[done:]): total += v
            done = len(want); name = f'prevista-{hours}.png'; mm = sample(total); png(mm, f'{out}/{name}')
            maps.append({'id': f'p{hours}', 'tipo': 'prevista', 'horas': hours, 'img': name, 'desde': iso(t0), 'hasta': iso(end), 'max': round(float(mm.max()))})
    return {'modelo': 'ECMWF IFS 9 km', 'pasada': iso(run)}, maps

def wind_times(valid, now):
    """Horas del modelo de los mapas de viento: la última que ya ha pasado y, desde ahí, cada 3 horas."""
    past = [t for t in valid if t <= now]; t0 = past[-1] if past else valid[0]
    return [t for t in (t0 + timedelta(hours=h) for h in VIENTO) if t in set(valid)]

def wind(now, out):
    run, valid, read = model(); a, _ = ifs_window()
    color, arrow = (ifs_sampler(*grid(px), a) for px in (PX_VIENTO, PX_FLECHA)); maps = []
    get_t = lambda t: (t, read(t, ['wind_u_component_10m', 'wind_v_component_10m', 'wind_gusts_10m']))
    with ThreadPoolExecutor(6) as pool:
        for t, (u, v, g) in pool.map(get_t, wind_times(valid, now)):
            if not np.isfinite(g).any(): continue  # la primera hora de una pasada no trae rachas
            print('viento', iso(t), flush=True)
            i = len(maps); m = {'t': iso(t), 'viento': f'viento-{i}.png', 'racha': f'racha-{i}.png', 'flechas': f'viento-{i}.txt'}
            u2, v2 = color(u), color(v); media = np.hypot(u2, v2) * 3.6; racha = np.fmax(color(g) * 3.6, media)
            png(media, f"{out}/{m['viento']}", CLASES_VIENTO); png(racha, f"{out}/{m['racha']}", CLASES_VIENTO)
            with open(f"{out}/{m['flechas']}", 'w') as f: f.write(arrows(arrow(u), arrow(v)))
            maps.append({**m, 'max': [round(float(np.nanmax(media))), round(float(np.nanmax(racha)))]})
    if not maps: raise ValueError('sin viento en la pasada')
    return {'pasada': iso(run), 'escala': CLASES_VIENTO, 'mapas': maps}

# ------------------------------------------------------------------ histórico del radar, ya en nuestra rejilla
def pack(path, mm):
    """Décimas de milímetro en enteros de 16 bits; 65535 = sin radar."""
    v = np.where(np.isfinite(mm), np.clip(np.round(np.nan_to_num(mm) * 10), 0, 65534), 65535).astype(np.uint16)
    np.savez_compressed(path, mm=v)
def unpack(path):
    with np.load(path) as f: v = f['mm']
    out = v.astype(np.float32) / 10; out[v == 65535] = np.nan
    return out

def stored(data):
    """{hora: fichero} de lo guardado."""
    return {datetime.strptime(os.path.basename(p)[:10], '%Y%m%d%H').replace(tzinfo=timezone.utc): p for p in glob.glob(f'{data}/horas/*.npz')}

def keep_days(data, have):
    """Total de cada día UTC que esté completo (la hora 00 es la última del día anterior) y limpieza de lo viejo."""
    days = {}
    for t, p in have.items(): days.setdefault((t - timedelta(hours=1)).date(), []).append(p)
    for d, files in days.items():
        path = f'{data}/dias/{d:%Y%m%d}.npz'
        if len(files) == 24 and not os.path.exists(path): pack(path, add_hours(map(unpack, files), 20))
    if have:
        old = max(have) - timedelta(hours=HORAS)
        for t in [t for t in have if t <= old]: os.remove(have.pop(t))
    for p in sorted(glob.glob(f'{data}/dias/*.npz'))[:-DIAS]: os.remove(p)

def fetch_radar(now, data, lats, lons):
    last, have, samplers = now.replace(minute=0, second=0, microsecond=0), stored(data), {}
    def one(t):
        d = get(f'{RADAR}/{t:%Y/%m/%d}/OPERA/COMP/OPERA@{t:%Y%m%dT%H%M}@0@ACRR.h5')
        try: return t, d and read_odim(d)
        except (OSError, ValueError, KeyError) as e: print('::warning::radar', iso(t), repr(e)); return t, None
    want = [t for t in (last - timedelta(hours=h) for h in range(48)) if t not in have]
    with ThreadPoolExecutor(6) as pool:
        for t, v in pool.map(one, want):
            if v is None: continue
            v[v > TOPE] = np.nan
            if v.shape not in samplers: samplers[v.shape] = radar_sampler(lats, lons, v.shape)
            have[t] = f'{data}/horas/{t:%Y%m%d%H}.npz'; pack(have[t], samplers[v.shape](v))
    keep_days(data, have)
    print('radar:', len(have), 'horas guardadas', *((iso(min(have)), iso(max(have))) if have else ()))
    return have

def fallen(have, out):
    maps = []
    if not have: return maps
    end = max(have)
    for hours in CAIDA:
        use = [p for t, p in have.items() if end - timedelta(hours=hours) < t <= end]
        if len(use) < hours * .95: continue
        mm = clean(add_hours(map(unpack, use), math.ceil(hours * .8))); name = f'caida-{hours}.png'; png(mm, f'{out}/{name}')
        maps.append({'id': f'c{hours}', 'tipo': 'caida', 'horas': hours, 'img': name, 'desde': iso(end - timedelta(hours=hours)), 'hasta': iso(end), 'max': round(float(np.nanmax(mm))), 'faltan': hours - len(use)})
    return maps

def main(data):
    out = f'{data}/mapas'; now = datetime.now(timezone.utc); lats, lons = grid(); maps = []
    for d in ('mapas', 'horas', 'dias'): os.makedirs(f'{data}/{d}', exist_ok=True)
    try:
        with open(f'{out}/index.json') as f: old = json.load(f)
    except (OSError, ValueError): old = {}
    was = [m for m in old.get('mapas', []) if m['tipo'] == 'prevista']; info = {k: old[k] for k in ('modelo', 'pasada') if k in old}
    # Si una de las dos fuentes falla, la otra sigue: de la previsión se conserva la última, que lleva su fecha.
    try: maps += fallen(fetch_radar(now, data, lats, lons), out)
    except Exception as e: print('::warning::radar:', repr(e)); maps += [m for m in old.get('mapas', []) if m['tipo'] == 'caida']
    # La previsión se rehace cada 3 horas: es la parte que más tarda.
    if len(was) == len(PREVISTA) and now - parse(was[0]['desde']) < timedelta(hours=3): maps += was
    else:
        try: info, m = forecast(now, out, lats, lons); maps += m
        except Exception as e: print('::warning::previsión:', repr(e)); maps += was
    if not maps: sys.exit('Sin mapas de lluvia')
    blow = old.get('viento')  # lo cambia main_wind, en su propio paso
    with open(f'{out}/index.json', 'w') as f: json.dump({'hecho': iso(now), 'limites': [[S, W], [N, E]], 'escala': CLASES, **info, 'mapas': maps, **({'viento': blow} if blow else {})}, f, ensure_ascii=False)
    for m in maps: print(m, os.path.getsize(f"{out}/{m['img']}") // 1024, 'KB')
    print('datos:', sum(os.path.getsize(p) for p in glob.glob(f'{data}/*/*')) // 1024, 'KB')

def main_wind(data):
    """Viento, cada 3 horas y en un paso aparte con límite de tiempo: si falla o se atasca, la lluvia sigue. Los mapas se hacen en otra
    carpeta y se cambian todos a la vez: si se corta a medias, quedan los de antes, que llevan sus horas."""
    out = f'{data}/mapas'; now = datetime.now(timezone.utc)
    with open(f'{out}/index.json') as f: info = json.load(f)
    old = info.get('viento')
    if old and now - parse(old['mapas'][0]['t']) < timedelta(hours=3): print('viento: al día'); return
    with tempfile.TemporaryDirectory() as tmp:
        info['viento'] = wind(now, tmp)
        for p in glob.glob(f'{out}/viento-*') + glob.glob(f'{out}/racha-*'): os.remove(p)
        for p in glob.glob(f'{tmp}/*'): shutil.copy(p, out)
    with open(f'{out}/index.json', 'w') as f: json.dump(info, f, ensure_ascii=False)
    print('viento:', info['viento']['pasada'], len(info['viento']['mapas']), 'mapas', info['viento']['mapas'][0], sum(os.path.getsize(p) for p in glob.glob(f'{out}/viento-*') + glob.glob(f'{out}/racha-*')) // 1024, 'KB')

if __name__ == '__main__':
    if '--viento' in sys.argv: faulthandler.dump_traceback_later(240, repeat=True); main_wind(sys.argv[1]); faulthandler.cancel_dump_traceback_later()
    else: main(sys.argv[1])
