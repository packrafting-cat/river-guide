"""Radar: horas, reducción y limpieza, sin red."""
import json, os, tempfile, unittest
from datetime import datetime, timezone
from unittest import mock
import numpy as np
import radar as r

NOW = datetime(2026, 12, 31, 13, 52, 10, tzinfo=timezone.utc)
class Radar(unittest.TestCase):
    def test_horas(self):
        t = r.times(NOW); self.assertEqual((t[0].hour, t[0].minute, t[1].minute, len(t)), (13, 45, 30, r.ATRAS))
    def test_reducir(self):
        v = np.array([[0, 9, np.nan, np.nan], [0, 0, np.nan, 1], [np.nan] * 4, [np.nan] * 4], np.float32); c = r.coarse(v)
        self.assertEqual(c[0].tolist(), [9, 1]); self.assertTrue(np.isnan(c[1]).all())
    def test_guarda_las_ultimas_y_borra_el_resto(self):
        asked = []
        def get(url, **_): asked.append(url[-26:]); return None if '1345' in url else b'x'
        with tempfile.TemporaryDirectory() as d, mock.patch.object(r.m, 'get', get), mock.patch.object(r.m, 'read_odim', lambda *_: np.full((44, 38), 3, np.float32)):
            open(f'{d}/radar-202612300000.png', 'w').close()
            r.main(d, NOW); j = json.load(open(f'{d}/radar.json')); files = [x for x in os.listdir(d) if x.endswith('.png')]
            self.assertEqual((len(files), len(j['imagenes'])), (r.IMAGENES, r.IMAGENES)); self.assertEqual(j['imagenes'][-1], {'t': '2026-12-31T13:30Z', 'img': 'radar-202612311330.png'})
            n = len(asked); r.main(d, NOW); self.assertLessEqual(len(asked) - n, 3, 'lo que ya está no se vuelve a bajar')
            with mock.patch.object(r.m, 'get', lambda *_, **__: None): r.main(d, NOW)  # sin respuesta, quedan las de antes con su hora
            self.assertEqual(len(json.load(open(f'{d}/radar.json'))['imagenes']), r.IMAGENES)
if __name__ == '__main__': unittest.main()
