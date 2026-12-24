// Traduce en el navegador lo que pinta el JavaScript (mapa, fichas, formularios…) en las páginas
// /en/, /ca/, /fr/, /it/ y /pl/. El HTML de la página ya llega traducido desde el servidor.
(async () => {
  const lang = window.RG_LANG;
  if (!lang || lang === 'es') return;
  const { makeTranslator, prefixPath } = await import('/js/i18n-core.js?v=1');
  window.RG_PREFIX = `/${lang}`;
  window.rgPath = (p) => prefixPath(p, lang);
  const dict = await fetch(`/i18n/${lang}.json`).then((r) => r.json()).catch(() => ({}));
  const tr = makeTranslator(dict);
  const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE']);
  const missing = new Set();
  const debug = /[?&]i18n=debug/.test(location.search);

  function textNode(n) {
    const p = n.parentNode;
    if (!p || SKIP.has(p.nodeName) || p.isContentEditable) return;
    const v = n.nodeValue;
    const t = tr.text(v);
    if (t !== v) n.nodeValue = t;
    else if (debug && /[a-záéíóúñ]{3}/i.test(v)) missing.add(v.trim());
  }
  function element(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute && el.getAttribute(a);
      if (v) { const t = tr.text(v); if (t !== v) el.setAttribute(a, t); }
    }
    if (el.tagName === 'A') { const h = el.getAttribute('href'); const p = prefixPath(h, lang); if (p !== h) el.setAttribute('href', p); }
  }
  // translate="no": nombres propios (ríos y tramos importados); buscarlos uno a uno en el diccionario frena la página.
  const proper = (n) => n.nodeType === 1 && n.getAttribute('translate') === 'no';
  function walk(root) {
    if (root.nodeType === 3) return textNode(root);
    if (root.nodeType !== 1 || SKIP.has(root.nodeName) || proper(root)) return;
    element(root);
    const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => (proper(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
    for (let n = it.nextNode(); n; n = it.nextNode()) { if (n.nodeType === 3) textNode(n); else if (!SKIP.has(n.nodeName)) element(n); }
  }
  walk(document.body);
  document.title = tr.text(document.title);
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') textNode(m.target);
      else if (m.type === 'attributes') element(m.target);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [...ATTRS, 'href'] });
  const titleEl = document.querySelector('title');
  if (titleEl) new MutationObserver(() => { const t = tr.text(document.title); if (t !== document.title) document.title = t; }).observe(titleEl, { childList: true, characterData: true, subtree: true });
  // Diálogos nativos.
  const _alert = window.alert, _confirm = window.confirm, _prompt = window.prompt;
  window.alert = (m) => _alert(tr.text(String(m)));
  window.confirm = (m) => _confirm(tr.text(String(m)));
  window.prompt = (m, d) => _prompt(tr.text(String(m)), d);
  if (debug) window.rgMissing = () => [...missing];
})();
