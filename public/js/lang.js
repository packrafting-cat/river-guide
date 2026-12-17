// Selector de idioma de la cabecera: enlaza la misma página en los otros idiomas.
const LANGS = { es: 'ES', en: 'EN', ca: 'CA', fr: 'FR', it: 'IT' };
const NAMES = { es: 'Castellano', en: 'English', ca: 'Català', fr: 'Français', it: 'Italiano' };
const box = document.getElementById('lang-sw');
if (box) {
  const m = location.pathname.match(/^\/(en|ca|fr|it)(\/.*)?$/);
  const cur = m ? m[1] : 'es';
  const rest = m ? (m[2] || '/') : location.pathname;
  const href = (l) => (l === 'es' ? rest : `/${l}${rest}`) + location.search + location.hash;
  box.innerHTML = `<button type="button" class="lang-btn" aria-haspopup="true" aria-expanded="false" title="Idioma / Language">🌐 ${LANGS[cur]}</button>
    <span class="lang-menu" hidden>${Object.keys(LANGS).map((l) => `<a href="${href(l)}" hreflang="${l}" lang="${l}"${l === cur ? ' aria-current="true"' : ''} data-lang="${l}">${NAMES[l]}</a>`).join('')}</span>`;
  const btn = box.querySelector('.lang-btn'), menu = box.querySelector('.lang-menu');
  btn.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); });
  document.addEventListener('click', () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); });
  // Al cambiar de idioma, se recuerda.
  menu.addEventListener('click', (e) => { const a = e.target.closest('[data-lang]'); if (a) { try { localStorage.setItem('rg-lang', a.dataset.lang); } catch { /* nada */ } } });
}
