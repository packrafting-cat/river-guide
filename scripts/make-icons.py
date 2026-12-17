"""Genera favicon, iconos de la app (PWA) e imagen Open Graph por defecto.

Uso: python3 scripts/make-icons.py   (requiere cairocffi y Pillow)
"""
import math
import os
import cairocffi as cairo
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', 'public', 'img')
DEEP = (0x0b / 255, 0x22 / 255, 0x30 / 255)
DEEP2 = (0x14 / 255, 0x5a / 255, 0x63 / 255)
TEAL = (0x19 / 255, 0xa7 / 255, 0xa0 / 255)
ORANGE = (0xff / 255, 0x7a / 255, 0x2f / 255)


def rounded(ctx, x, y, w, h, r):
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()


def icon(size, maskable=False):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    c = cairo.Context(s)
    c.scale(size / 64, size / 64)
    if maskable:
        c.rectangle(0, 0, 64, 64)
    else:
        rounded(c, 0, 0, 64, 64, 14)
    c.set_source_rgb(*DEEP)
    c.fill()
    k = 0.78 if maskable else 1.0  # zona segura para iconos «maskable»
    c.translate(32 * (1 - k), 32 * (1 - k))
    c.scale(k, k)
    # Río (ola)
    c.move_to(6, 40)
    c.curve_to(14, 34, 20, 34, 28, 40)
    c.curve_to(36, 46, 42, 46, 50, 40)
    c.curve_to(54, 37, 58, 36, 58, 36)
    c.line_to(58, 44)
    c.curve_to(58, 44, 56, 46, 50, 48)
    c.curve_to(42, 54, 36, 54, 28, 48)
    c.curve_to(20, 42, 14, 42, 6, 48)
    c.close_path()
    c.set_source_rgb(*TEAL)
    c.fill()
    # Pala / montaña
    c.move_to(14, 30)
    c.curve_to(20, 18, 34, 12, 50, 16)
    c.curve_to(40, 18, 32, 24, 28, 32)
    c.close_path()
    c.set_source_rgb(*ORANGE)
    c.fill()
    return s


def badge(size):
    """Icono pequeño de la barra de Android: silueta blanca sobre transparente (Android solo usa el alfa)."""
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    c = cairo.Context(s)
    c.scale(size / 64, size / 64)
    k = 58 / 52  # el dibujo ocupa x 6–58 e y 12–54: se centra y se amplía para llenar el cuadro
    c.translate(32, 32)
    c.scale(k, k)
    c.translate(-32, -33)
    c.set_source_rgb(1, 1, 1)
    c.move_to(6, 40)
    c.curve_to(14, 34, 20, 34, 28, 40)
    c.curve_to(36, 46, 42, 46, 50, 40)
    c.curve_to(54, 37, 58, 36, 58, 36)
    c.line_to(58, 44)
    c.curve_to(58, 44, 56, 46, 50, 48)
    c.curve_to(42, 54, 36, 54, 28, 48)
    c.curve_to(20, 42, 14, 42, 6, 48)
    c.close_path()
    c.fill()
    c.move_to(14, 30)
    c.curve_to(20, 18, 34, 12, 50, 16)
    c.curve_to(40, 18, 32, 24, 28, 32)
    c.close_path()
    c.fill()
    return s


def to_png(surface, path):
    surface.write_to_png(path)


def og_image(path):
    W, H = 1200, 630
    s = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H)
    c = cairo.Context(s)
    g = cairo.LinearGradient(0, 0, W, H)
    g.add_color_stop_rgb(0, *DEEP)
    g.add_color_stop_rgb(0.65, 0x12 / 255, 0x36 / 255, 0x4a / 255)
    g.add_color_stop_rgb(1, *DEEP2)
    c.set_source(g)
    c.paint()
    # Ondas de río
    for i, (alpha, y0) in enumerate([(0.10, 470), (0.14, 510), (0.20, 555)]):
        c.move_to(0, y0)
        for x in range(0, W + 1, 20):
            c.line_to(x, y0 + 18 * math.sin(x / 140 + i * 1.3))
        c.line_to(W, H)
        c.line_to(0, H)
        c.close_path()
        c.set_source_rgba(*TEAL, alpha + 0.1 * i)
        c.fill()
    # Icono
    ic = icon(132)
    c.set_source_surface(ic, 90, 96)
    c.paint()
    c.select_font_face('Inter', cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    c.set_source_rgb(0x9f / 255, 0xe3 / 255, 0xdd / 255)
    c.set_font_size(30)
    c.move_to(92, 290)
    c.show_text('BY PACKRAFTING.CAT')
    c.set_source_rgb(1, 1, 1)
    c.set_font_size(104)
    c.move_to(86, 395)
    c.show_text('The River Guide')
    c.select_font_face('Inter', cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
    c.set_source_rgba(1, 1, 1, 0.85)
    c.set_font_size(34)
    c.move_to(92, 450)
    c.show_text('Ríos y tramos para packraft y kayak')
    tmp = path + '.png'
    s.write_to_png(tmp)
    Image.open(tmp).convert('RGB').save(path, quality=88)
    os.remove(tmp)


if __name__ == '__main__':
    os.makedirs(ROOT, exist_ok=True)
    to_png(icon(180), os.path.join(ROOT, 'apple-touch-icon.png'))
    to_png(icon(192), os.path.join(ROOT, 'icon-192.png'))
    to_png(icon(512), os.path.join(ROOT, 'icon-512.png'))
    to_png(icon(512, maskable=True), os.path.join(ROOT, 'icon-maskable-512.png'))
    to_png(icon(32), os.path.join(ROOT, 'favicon-32.png'))
    to_png(badge(96), os.path.join(ROOT, 'badge-96.png'))
    big = os.path.join(ROOT, 'icon-512.png')
    Image.open(big).save(os.path.join(ROOT, '..', 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
    og_image(os.path.join(ROOT, 'og-default.jpg'))
    print('ok')
