"""Vídeos de YouTube para The River Guide (Action «Vídeos de YouTube»).
1) Quién subió cada vídeo que ya está en la hoja (data-cache/external/youtube-sheet-urls.txt).
2) Todos los vídeos de los canales indicados (URL de canal o de un vídeo suyo), con título, fecha y descripción.
Salida: data-cache/external/youtube-sheet.json y youtube-channels.json. No escribe en la hoja."""
import json, subprocess, sys, time, pathlib

OUT = pathlib.Path('data-cache/external')
seeds = [s.strip() for s in (sys.argv[1] if len(sys.argv) > 1 else '').split(',') if s.strip()]
FIELDS = ('id', 'title', 'uploader', 'channel', 'channel_url', 'uploader_url', 'upload_date', 'duration', 'webpage_url')

def ytdlp(args):
    r = subprocess.run(['yt-dlp', '--ignore-errors', '--no-warnings', '--sleep-requests', '0.7', *args], capture_output=True, text=True)
    if r.stderr.strip():
        print(r.stderr.strip()[-1500:], file=sys.stderr)
    return r.stdout

def meta_lines(out):
    for line in out.splitlines():
        try:
            j = json.loads(line)
        except Exception:
            continue
        d = {k: j.get(k) for k in FIELDS}
        d['description'] = (j.get('description') or '')[:800]
        yield d

# 1) Vídeos de la hoja
urls = [u for u in (OUT / 'youtube-sheet-urls.txt').read_text().split() if u]
sheet = list(meta_lines(ytdlp(['-j', '--skip-download', *urls]))) if urls else []
print(f'Hoja: {len(sheet)} de {len(urls)} vídeos con datos')
(OUT / 'youtube-sheet.json').write_text(json.dumps(sheet, ensure_ascii=False, indent=1))

# 2) Canales: los indicados + los de la hoja cuyo autor contiene alguno de los nombres buscados
names = [s for s in seeds if not s.startswith('http')]
chans = {s for s in seeds if s.startswith('http')}
for v in sheet:
    who = f"{v.get('uploader') or ''} {v.get('channel') or ''}".lower()
    if any(n.lower() in who for n in names) and v.get('channel_url'):
        chans.add(v['channel_url'])
resolved = set()
for c in chans:
    if '/watch' in c or 'youtu.be/' in c:
        out = ytdlp(['--skip-download', '--print', 'channel_url', c]).strip().splitlines()
        if out: resolved.add(out[-1])
    else:
        resolved.add(c.rstrip('/'))
print('Canales:', sorted(resolved))
channels = {}
for c in sorted(resolved):
    ids = []
    for tab in ('videos', 'shorts', 'streams'):
        for line in ytdlp(['--flat-playlist', '--print', 'id', f'{c}/{tab}']).splitlines():
            if line.strip() and line.strip() not in ids: ids.append(line.strip())
    print(f'{c}: {len(ids)} vídeos')
    vids = list(meta_lines(ytdlp(['-j', '--skip-download', *[f'https://www.youtube.com/watch?v={i}' for i in ids]]))) if ids else []
    channels[c] = vids
(OUT / 'youtube-channels.json').write_text(json.dumps({'at': time.strftime('%Y-%m-%dT%H:%M'), 'seeds': seeds, 'channels': channels}, ensure_ascii=False, indent=1))
print('Hecho:', {k: len(v) for k, v in channels.items()})
