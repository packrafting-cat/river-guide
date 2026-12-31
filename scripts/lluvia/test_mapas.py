"""Rejillas, sumas y colores de la capa de lluvia, sin red."""
import io, os, tempfile, unittest
from datetime import datetime, timedelta, timezone
import numpy as np
import mapas as m

class Lluvia(unittest.TestCase):
    def test_gaussiana(self):
        r = np.arange(2 * m.L)
        self.assertEqual(int(m.nx_of(r).sum()), 6599680)
        self.assertTrue((np.diff(m.start_of(r)) == m.nx_of(r)[:-1]).all())
    def test_interpola_en_su_sitio(self):
        lats, lons = m.grid(4); a, b = m.ifs_window(); lat, lon = np.zeros(b - a), np.zeros(b - a)
        for r in range(2 * m.L):
            s, n = int(m.start_of(np.int64(r))) - a, int(m.nx_of(np.int64(r)))
            if 0 <= s and s + n <= b - a: lat[s:s + n] = m.row_lat(r); x = np.arange(n) * 360 / n; lon[s:s + n] = np.where(x > 180, x - 360, x)
        f = m.ifs_sampler(lats, lons, a)
        self.assertLess(np.abs(f(lat) - lats[:, None]).max(), 1e-6); self.assertLess(np.abs(f(lon) - lons[None, :]).max(), 1e-6)
    def test_laea(self):
        x, y = m.laea(np.array([55.0]), np.array([10.0])); self.assertAlmostEqual(x[0], 1950000, 0); self.assertAlmostEqual(y[0], -2100000, 0)
        try: import pyproj
        except ImportError: self.skipTest('sin pyproj')
        t = pyproj.Transformer.from_crs('EPSG:4326', '+proj=laea +lat_0=55.0 +lon_0=10.0 +x_0=1950000.0 +y_0=-2100000.0 +ellps=WGS84', always_xy=True)
        for la, lo in ((42.3, .9), (40.2, -5.1), (68, 25), (28, -10)):
            a, b = t.transform(lo, la), m.laea(np.array([la]), np.array([float(lo)])); self.assertLess(abs(a[0] - b[0][0]) + abs(a[1] - b[1][0]), 1)
    def test_ventana(self):
        t = datetime(2026, 12, 25, 12, tzinfo=timezone.utc); v = [t + timedelta(hours=i) for i in range(91)] + [t + timedelta(hours=90 + 3 * i) for i in range(1, 40)]
        a, use, b = m.steps(v, t + timedelta(hours=6, minutes=40), 24)
        self.assertEqual((a, len(use), b), (t + timedelta(hours=6), 24, t + timedelta(hours=30)))
    def test_radar_no_inventa(self):
        a = [np.array([[1, np.nan, np.nan]], np.float32)] * 6 + [np.array([[1, 2, np.nan]], np.float32)] * 18
        r = m.add_hours(a, 20); self.assertEqual(r[0, 0], 24); self.assertTrue(np.isnan(r[0, 1]) and np.isnan(r[0, 2]))
        self.assertTrue(np.isfinite(m.add_hours(a, 18)[0, 1]))
    def test_ecos_falsos(self):
        a = np.full((20, 20), 5, np.float32); a[4, 4] = 600; a[10:18, 10:18] = 60; r = m.clean(a)
        self.assertEqual(r[4, 4], 5); self.assertEqual(r[14, 14], 60, 'una tormenta de verdad se queda')
    def test_colores_y_odim(self):
        self.assertEqual(m.classes(np.array([0, .9, 1, 4.9, 5, 200, np.nan])).tolist(), [0, 0, 1, 1, 2, len(m.CLASES), 255])
        import h5py
        b = io.BytesIO()
        with h5py.File(b, 'w') as f:
            d = f.create_group('dataset1/data1'); d['data'] = np.array([[0, 255, 10]], np.uint8); w = d.create_group('what'); w.attrs.update({'quantity': np.bytes_('ACRR'), 'gain': .5, 'offset': 0., 'nodata': 255., 'undetect': 0.})
        v = m.read_odim(b.getvalue()); self.assertEqual((v[0, 0], v[0, 2]), (0, 5)); self.assertTrue(np.isnan(v[0, 1]))
        with tempfile.TemporaryDirectory() as t:
            from PIL import Image
            m.png(np.array([[0, 6, np.nan]], np.float32), f'{t}/a.png'); p = Image.open(f'{t}/a.png').convert('RGBA'); self.assertEqual([p.getpixel((i, 0))[3] for i in range(3)], [0, 255, 48])
    def test_bloques(self):
        data, asked = bytes(range(256)) * 10, []
        class Falso(m.Trozos):
            def size(self, path): return len(data)
            def cat_file(self, path, start=None, end=None, **_): asked.append((start, end)); return data[start:end]
        class B(m.Bloques, Falso): pass
        f = B(100)
        for a, b in ((5, 9), (90, 310), (0, 400), (2500, None), (2559, 2560)): self.assertEqual(f.cat_file('x', a, b), data[a:b])
        self.assertEqual(asked, [(0, 100), (100, 400), (2500, 2560)], 'cada byte se baja una vez')
    def test_viento(self):
        k = 5.0  # m/s = 18 km/h
        self.assertEqual(m.arrows(np.array([[0, k, 0, -k, k, 1, np.nan]]), np.array([[k, 0, -k, 0, k, 0, k]])), 'aeimc..')  # hacia el norte, este, sur, oeste y nordeste; calma; sin dato
        self.assertEqual(m.arrows(np.full((2, 3), k), np.zeros((2, 3))), 'eee\neee')
        self.assertEqual(m.classes(np.array([5.9, 6, 40, 200, np.nan]), m.CLASES_VIENTO).tolist(), [0, 1, 5, len(m.CLASES_VIENTO), 255])
        t = datetime(2026, 12, 31, 6, tzinfo=timezone.utc); v = [t + timedelta(hours=i) for i in range(90)]
        w = m.wind_times(v, t + timedelta(hours=7, minutes=30))
        self.assertEqual((w[0], w[1], len(w)), (t + timedelta(hours=7), t + timedelta(hours=10), 25))
        self.assertEqual(len(m.wind_times(v[:30], t)), 10, 'las horas que el modelo no trae no se inventan')
    def test_historico(self):
        t0 = datetime(2026, 12, 1, tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as d:
            for x in ('horas', 'dias', 'mapas'): os.mkdir(f'{d}/{x}')
            for h in range(1, 8 * 24 + 6): m.pack(f'{d}/horas/{t0 + timedelta(hours=h):%Y%m%d%H}.npz', np.array([[.5, np.nan]], np.float32))
            have = m.stored(d); m.keep_days(d, have)
            self.assertEqual(len(have), m.HORAS); self.assertEqual(len(os.listdir(f'{d}/horas')), m.HORAS)
            self.assertEqual(sorted(os.listdir(f'{d}/dias'))[0], '20261201.npz'); self.assertEqual(len(os.listdir(f'{d}/dias')), 8)
            v = m.unpack(f'{d}/dias/20261201.npz'); self.assertEqual(v[0, 0], 12); self.assertTrue(np.isnan(v[0, 1]))
            self.assertEqual([x['id'] for x in m.fallen(have, f'{d}/mapas')], [f'c{h}' for h in m.CAIDA])
            few = {t: p for t, p in have.items() if t > max(have) - timedelta(hours=60)}
            self.assertEqual([x['id'] for x in m.fallen(few, f'{d}/mapas')], ['c24', 'c48'], 'sin sus horas, la suma de 3 días no sale')

if __name__ == '__main__': unittest.main()
