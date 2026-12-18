"""Vídeos de YouTube para The River Guide (Action «Vídeos de YouTube»).
Solo vías oficiales de YouTube:
1) Autor de cada vídeo de la hoja con oEmbed (youtube.com/oembed).
2) Vídeos de cada canal con la API de datos de YouTube (secreto YT_API_KEY); sin clave, el feed RSS
   oficial del canal (solo los 15 últimos) si se conoce su id (UC…).
Salida: data-cache/external/youtube-sheet.json y youtube-channels.json. No escribe en la hoja."""
import json, os, re, sys, time, pathlib, urllib.request, urllib.parse, xml.etree.ElementTree as ET

OUT = pathlib.Path('data-cache/external')
UA = {'User-Agent': 'Mozilla/5.0 (river-guide)'}
seeds = [s.strip() for s in (sys.argv[1] if len(sys.argv) > 1 else '').split(',') if s.strip()]
KEY = os.environ.get('YT_API_KEY', '')


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
        return r.read().decode('utf-8', 'replace')


def vid_id(u):
    m = re.search(r'(?:v=|youtu\.be/|shorts/|embed/|live/)([\w-]{11})', u)
    return m and m.group(1)


def oembed(i):
    return json.loads(get('https://www.youtube.com/oembed?format=json&url=' + urllib.parse.quote(f'https://www.youtube.com/watch?v={i}')))


# 1) Autores de los vídeos de la hoja
sheet = []
for u in [x for x in (OUT / 'youtube-sheet-urls.txt').read_text().split() if x]:
    i = vid_id(u)
    if not i:
        continue
    try:
        j = oembed(i)
        sheet.append({'id': i, 'url': u, 'title': j.get('title'), 'author': j.get('author_name'), 'author_url': j.get('author_url')})
    except Exception as e:
        sheet.append({'id': i, 'url': u, 'error': str(e)[:80]})
    time.sleep(0.3)
print(f'Hoja: {sum(1 for v in sheet if v.get("author"))} de {len(sheet)} vídeos con autor')
(OUT / 'youtube-sheet.json').write_text(json.dumps(sheet, ensure_ascii=False, indent=1))


def channel_id(ref):
    """UC… a partir de /channel/UC… o, con la API oficial, de un /@handle o de un vídeo."""
    m = re.search(r'/channel/(UC[\w-]{22})', ref)
    if m:
        return m.group(1)
    if not KEY:
        print('  sin id de canal (hace falta YT_API_KEY o una URL /channel/UC…):', ref)
        return None
    h = re.search(r'/@([\w.-]+)', ref)
    if h:
        j = json.loads(get(f'https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=%40{h.group(1)}&key={KEY}'))
        return (j.get('items') or [{}])[0].get('id')
    v = vid_id(ref)
    if v:
        j = json.loads(get(f'https://www.googleapis.com/youtube/v3/videos?part=snippet&id={v}&key={KEY}'))
        return (j.get('items') or [{}])[0].get('snippet', {}).get('channelId')
    return None


def via_api(cid):
    up, out, tok = 'UU' + cid[2:], [], ''
    while True:
        j = json.loads(get(f'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId={up}&key={KEY}' + (f'&pageToken={tok}' if tok else '')))
        for it in j.get('items', []):
            s = it['snippet']
            out.append({'id': s['resourceId']['videoId'], 'title': s['title'], 'date': s['publishedAt'][:10], 'description': s.get('description', '')[:800]})
        tok = j.get('nextPageToken')
        if not tok:
            return out


def via_rss(cid):
    x = ET.fromstring(get(f'https://www.youtube.com/feeds/videos.xml?channel_id={cid}'))
    ns = {'a': 'http://www.w3.org/2005/Atom', 'yt': 'http://www.youtube.com/xml/schemas/2015', 'media': 'http://search.yahoo.com/mrss/'}
    return [{'id': e.find('yt:videoId', ns).text, 'title': e.find('a:title', ns).text, 'date': e.find('a:published', ns).text[:10],
             'description': (e.find('media:group/media:description', ns).text or '')[:800]} for e in x.findall('a:entry', ns)]


# 2) Canales: los indicados + autores de la hoja cuyo nombre contiene alguno de los nombres buscados
names = [s.lower() for s in seeds if not s.startswith('http')]
refs = {s for s in seeds if s.startswith('http')}
for v in sheet:
    if v.get('author') and any(n in v['author'].lower() for n in names):
        refs.add(v['author_url'])
channels = {}
for ref in sorted(refs):
    cid = channel_id(ref)
    name = next((v['author'] for v in sheet if v.get('author_url') == ref), None)
    if not name and vid_id(ref):
        try:
            name = oembed(vid_id(ref)).get('author_name')
        except Exception:
            pass
    vids, how = [], ''
    if cid and KEY:
        try:
            vids, how = via_api(cid), 'api'
        except Exception as e:
            print('  API:', e)
    if cid and not vids:
        try:
            vids, how = via_rss(cid), 'rss (solo los 15 últimos)'
        except Exception as e:
            print('  RSS:', e)
    channels[ref] = {'id': cid, 'name': name, 'how': how, 'videos': vids}
    print(f'{name or ref} ({cid}): {len(vids)} vídeos vía {how or "—"}')
(OUT / 'youtube-channels.json').write_text(json.dumps({'at': time.strftime('%Y-%m-%dT%H:%M'), 'seeds': seeds, 'channels': channels}, ensure_ascii=False, indent=1))
