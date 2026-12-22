// Fotografías ilustrativas de licencia abierta (Wikimedia Commons).
// Se almacenan localmente y nunca sustituyen la foto real si está disponible.
const photos = {
  "oulanka": {"src":"/img/event-stock/oulanka.jpg","alt":"Rápidos Kiutaköngäs del río Oulankajoki (Finlandia)","author":"Antti Palsola","license":"CC BY-SA 4.0","source":"https://commons.wikimedia.org/wiki/File:Kiutakongas_2007-11-17_01.jpg","licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/"},
  "usumacinta": {"src":"/img/event-stock/usumacinta.jpg","alt":"Río Usumacinta entre México y Guatemala","author":"Jacob Rus","license":"CC BY-SA 2.0","source":"https://commons.wikimedia.org/wiki/File:Usumacinta.jpg","licenseUrl":"https://creativecommons.org/licenses/by-sa/2.0/"},
  "mexico": {
    "src": "/img/event-stock/mexico.jpg",
    "alt": "Cascada El Aguacero, cañón del río La Venta (Chiapas)",
    "author": "alexerh",
    "license": "CC BY 2.5",
    "source": "https://commons.wikimedia.org/wiki/File:Cascada_el_Aguacero%2C_Chiapas.jpg",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.5/"
  },
  "zambezi": {
    "src": "/img/event-stock/zambezi.jpg",
    "alt": "Rafting en el Zambeze",
    "author": "Martijn.Munneke",
    "license": "CC BY 2.0",
    "source": "https://commons.wikimedia.org/wiki/File:Grade_5_Rafting_op_de_Zambezi_Rivier!_(6573890261).jpg",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0/"
  },
  "pranz": {
    "src": "/img/event-stock/pranz.jpg",
    "alt": "Río Buller, cerca de Murchison, Nueva Zelanda",
    "author": "Krzysztof Golik",
    "license": "CC BY-SA 4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Buller_River_near_Murchison.jpg",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "chile": {
    "src": "/img/event-stock/chile.jpg",
    "alt": "Rafting en el río Futaleufú (Chile)",
    "author": "CollaboCo",
    "license": "CC BY-SA 4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Bio_Bio_Expeditions_-_Guided_Tours.jpg",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "packraft": {
    "src": "/img/event-stock/packraft.jpg",
    "alt": "Packraft en aguas bravas",
    "author": "Giammarco Ferrari",
    "license": "CC BY-SA 4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Packraft_river_1.jpg",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "packraft2": {
    "src": "/img/event-stock/packraft2.jpg",
    "alt": "Packraft descendiendo un rápido",
    "author": "Giammarco Ferrari",
    "license": "CC BY-SA 4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Packraft_river_2.jpg",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "kayak": {
    "src": "/img/event-stock/kayak.jpg",
    "alt": "Kayak en aguas bravas",
    "author": "cjuneau",
    "license": "CC BY 2.0",
    "source": "https://commons.wikimedia.org/wiki/File:Whitewater_rapids_kayaking_(8751584793).jpg",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0/"
  },
  "slalom": {
    "src": "/img/event-stock/slalom.jpg",
    "alt": "Eslalon en La Seu d’Urgell",
    "author": "Antoine Lamielle",
    "license": "CC BY-SA 4.0",
    "source": "https://commons.wikimedia.org/wiki/File:2019-09_canoe_slalom_gates.jpg",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "canoa": {
    "src": "/img/event-stock/canoa.png",
    "alt": "Canoa abierta en aguas bravas",
    "author": "Mahyongg",
    "license": "CC BY-SA 3.0",
    "source": "https://commons.wikimedia.org/wiki/File:WW_Open_Canoeing.png",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "grupo": {
    "src": "/img/event-stock/grupo.jpg",
    "alt": "Grupo remando en los rápidos del Colorado",
    "author": "Jeremy T. Dyer / BLM Utah",
    "license": "Dominio público",
    "source": "https://commons.wikimedia.org/wiki/File:Day_1_-_More_rapids_(53020867233).jpg",
    "licenseUrl": "https://creativecommons.org/publicdomain/mark/1.0/"
  },
  "cine": {
    "src": "/img/event-stock/cine.jpg",
    "alt": "Pantalla de proyección cinematográfica",
    "author": "Manju Thilagavathi",
    "license": "CC0 1.0",
    "source": "https://commons.wikimedia.org/wiki/File:Movie_Projection_Screen.jpg",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/"
  },
  "expedicion": {
    "src": "/img/event-stock/expedicion.jpg",
    "alt": "Packraft en la ribera del río Anaktuvuk (Alaska)",
    "author": "Paxson Woelber",
    "license": "CC BY-SA 3.0",
    "source": "https://commons.wikimedia.org/wiki/File:A_packraft_on_the_Anaktuvuk_River._North_Slope%2C_Alaska.JPG",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  }
};
const norm = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function stockPhoto(e) {
  const name = norm([e.name,e.description,e.expeditionId].join(' '));
  const discipline = norm(e.discipline);
  const type = norm(e.type);
  if (e.id==='EV174' || e.id==='EV013' || /\bla venta\b|\bmexico-2027\b/.test(name)) return photos.mexico;
  if (/oulanka|finlandia-2025/.test(name)) return photos.oulanka;
  if (/usumacinta/.test(name)) return photos.usumacinta;
  if (/nueva zelanda|nueva-zelanda|new zealand/.test(name) && type==='expedicion') return photos.pranz;
  if (/zambezi|zambeze|sambesi/.test(name)) return photos.zambezi;
  if (/\bpranz\b|\bmurchison\b/.test(name)) return photos.pranz;
  if (type==='cine' || /\bfilm\b|\bcine\b/.test(name)) return photos.cine;
  if (/slalom|eslalon|kayak cross/.test(name)) return photos.slalom;
  if (discipline==='canoa' || /open canoe/.test(name)) return photos.canoa;
  if (discipline==='kayak' || /kayak|creeking/.test(name)) return photos.kayak;
  if (type==='competicion') return photos.kayak;
  if (e.country==='CL') return photos.chile;
  if (discipline==='packraft' || /packraft/.test(name)) {
    if (type==='expedicion') return photos.expedicion;
    return type==='curso' ? photos.packraft2 : photos.packraft;
  }
  if (type==='expedicion') return photos.expedicion;
  return photos.grupo;
}
