/**
 * Compañeros de ruta (backlog 101/105).
 *
 * Fuente de verdad: pestaña «Compañeros» de la hoja (id · Nombre · Variantes · Tramos · Socio · Publicar · Avatar ·
 * Álbum avatar · Notas privadas) y, por tramo, la columna «Compañeros lista» de «Rutas» (nombres separados por comas,
 * desplegable de selección múltiple). Si una fila no tiene lista, se interpreta el texto libre de «Compañeros» (BB).
 *
 * Privacidad (decisión de Sergi, 20/12/2026): en la web pública solo salen los compañeros con Publicar = s;
 * los demás cuentan como «otro compañero» sin nombre. Nunca se copian correos ni teléfonos de la hoja de socios.
 */
export const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// Clave para juntar variantes de escritura: sin acentos ni mayúsculas y sin letras dobles (Vanesa/Vanessa, Fredy/Freddy).
export const nameKey = (s) => norm(s).replace(/[^a-z ]/g, '').replace(/([a-km-z])\1+/g, '$1').replace(/\s+/g, ' ').trim();
export const slugify = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Trozos que no son personas: eventos, grupos, notas.
const LABEL = /\d|^els |^en |su colega|por ejemplo|scouting|alaknanda|encuentro|trobada|meetup|team\b|grupo|club|company|compañ[ií]a|compani|curso|festival|packraftariada|kayakers|famil|pareja|solitari|viaje|realizado|tobillo|soporte|abandona|algun|otros|amigo|fill\b|segundo|descansa|se va|\?|tour|mekong|pinzat|iteribai|touareg|rafting con|^yo$|^solo$/i;

/** Texto libre de la columna Compañeros → nombres de persona probables (sin repetir). */
export function parseCompanions(text) {
  const out = [];
  const t = String(text || '').replace(/\r/g, '');
  if (!t.trim()) return out;
  for (let seg of t.split(/\n|\||:|\.(?=\s|$)/)) {
    seg = seg.replace(/\([^)]*\)/g, ' ');
    for (let tok of seg.split(/,|;|&|\+|\s+y\s+|\s+i\s+/i)) {
      tok = tok.replace(/\b(packrafters|rafters)\b/gi, ' ')
        .replace(/^.*\bcon\s+/i, '') // «Soca con Carlos», «solo con Javi»
        .replace(/^\s*(y|i|el|la)\s+/i, (m) => (/^\s*(el|la)\s/i.test(m) ? m : ''))
        .replace(/\s+/g, ' ').trim();
      if (!tok || tok.length < 2 || LABEL.test(norm(tok)) || tok.split(' ').length > 4) continue;
      if (/^[a-záéíóúàèòïüç]/.test(tok)) tok = tok[0].toUpperCase() + tok.slice(1);
      if (!out.some((x) => nameKey(x) === nameKey(tok))) out.push(tok);
    }
  }
  return out;
}

/** ¿El texto es lo bastante raro como para revisarlo a mano en /admin/companeros/? */
export const needsReview = (text) => /[|:.(]|\n/.test(String(text || '').trim().replace(/\.$/, '')) || String(text || '').length > 80;

/** Fichas publicadas desde el panel al ponerles avatar: valen como «Publicar = s». «panel»: la hoja aún no lo dice. */
export function applyPanel(index, ids) {
  for (const c of index.list) if (!c.publish && ids.includes(c.id)) { c.publish = true; c.panel = true; }
  return index;
}

/** Índice de la pestaña Compañeros: nameKey(nombre o variante) → compañero. */
export function companionIndex(rows) {
  const list = [], byKey = new Map();
  for (const r of rows) {
    const name = String(r.Nombre || '').trim();
    if (!name) continue;
    const c = {
      id: String(r.id || '').trim() || slugify(name), name,
      variants: String(r.Variantes || '').split(/[;\n]/).map((x) => x.trim()).filter(Boolean),
      socio: /^(s|si|sí|y|yes|1|x)$/i.test(String(r.Socio || '').trim()),
      publish: /^(s|si|sí|y|yes|1|x)$/i.test(String(r.Publicar || '').trim()),
      avatar: String(r.Avatar || '').trim() || null,
      album: String(r['Álbum avatar'] || r['Album avatar'] || '').trim() || null,
    };
    list.push(c);
    for (const v of [name, ...c.variants]) if (!byKey.has(nameKey(v))) byKey.set(nameKey(v), c);
  }
  return { list, byKey, find: (n) => byKey.get(nameKey(n)) || null };
}
