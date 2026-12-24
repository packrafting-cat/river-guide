// Aviso de tramos nuevos en los demás idiomas: { ca: { title, body }, … }. Lo guarda la guía en la campana (functions/_lib/mensajes.js).
// Los nombres de ríos y tramos se quedan como están en la guía. La descripción solo sale si ya está traducida.
import { readFileSync } from 'node:fs';
import { makeTranslator, pluralForm } from '../public/js/i18n-core.js';

const pl = (n, few, many) => `${n} ${pluralForm(n) === 1 ? few : many}`;
export const WORDS = {
  ca: { section: 'Nou tram', river: 'Nou riu', sections: (n) => `${n} trams nous a The River Guide`, rivers: (n) => `${n} rius nous a The River Guide`, count: (n) => `${n} trams`, more: (n) => ` i ${n} més`, plain: 'Nou tram a The River Guide by Packrafting.cat' },
  en: { section: 'New section', river: 'New river', sections: (n) => `${n} new sections in The River Guide`, rivers: (n) => `${n} new rivers in The River Guide`, count: (n) => `${n} sections`, more: (n) => ` and ${n} more`, plain: 'New section in The River Guide by Packrafting.cat' },
  fr: { section: 'Nouveau tronçon', river: 'Nouvelle rivière', sections: (n) => `${n} nouveaux tronçons dans The River Guide`, rivers: (n) => `${n} nouvelles rivières dans The River Guide`, count: (n) => `${n} tronçons`, more: (n) => ` et ${n} de plus`, plain: 'Nouveau tronçon dans The River Guide by Packrafting.cat', colon: ' : ' },
  it: { section: 'Nuovo tratto', river: 'Nuovo fiume', sections: (n) => `${n} nuovi tratti in The River Guide`, rivers: (n) => `${n} nuovi fiumi in The River Guide`, count: (n) => `${n} tratti`, more: (n) => (n === 1 ? ' e un altro' : ` e altri ${n}`), plain: 'Nuovo tratto in The River Guide by Packrafting.cat' },
  pl: { section: 'Nowy odcinek', river: 'Nowa rzeka', sections: (n) => `${pl(n, 'nowe odcinki', 'nowych odcinków')} w The River Guide`, rivers: (n) => `${pl(n, 'nowe rzeki', 'nowych rzek')} w The River Guide`, count: (n) => pl(n, 'odcinki', 'odcinków'), more: (n) => ` i jeszcze ${n}`, plain: 'Nowy odcinek w The River Guide by Packrafting.cat' },
};
const dicts = new Map();
function translator(lang) {
  if (!dicts.has(lang)) dicts.set(lang, makeTranslator(JSON.parse(readFileSync(new URL(`../public/i18n/${lang}.json`, import.meta.url), 'utf8'))).text);
  return dicts.get(lang);
}
/** what: { type: 'section' | 'river' | 'rivers' | 'sections', n, name, names, s } · summary: la función que resume un tramo. */
export function announcementTr(what, summary) {
  return Object.fromEntries(Object.entries(WORDS).map(([lang, t]) => {
    const list = (names) => names.slice(0, 3).join(', ') + (names.length > 3 ? t.more(names.length - 3) : ''), colon = t.colon || ': ';
    if (what.type === 'section') {
      const tx = translator(lang), text = what.s.description && tx(what.s.description);
      return [lang, { title: `${t.section}${colon}${what.name}`, body: summary({ ...what.s, description: text === what.s.description ? '' : text }, tx) || t.plain }];
    }
    if (what.type === 'river') return [lang, { title: `${t.river}${colon}${what.name}`, body: `${t.count(what.n)}${colon}${list(what.names)}` }];
    return [lang, { title: t[what.type](what.n), body: list(what.names) }];
  }));
}
