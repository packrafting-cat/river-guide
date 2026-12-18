// Cambios aprobados en los paneles de /admin/ (fuentes, medidores) → «Instrucciones para la IA».
// Cada propuesta lleva un botón «✓ Validar»; lo validado se guarda en este navegador y una barra fija
// abajo genera el texto para pedirle a Claude que lo escriba en la hoja. Nada se escribe solo.
const KEY = 'rg-aprobados-v1';
const SHEET_ID = '1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const save = (l) => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* nada */ } };
const keyOf = (rows, col) => `${[].concat(rows).join(',')}|${col}`;

/** Botón «Validar» de una propuesta. rows: fila o filas de la hoja; col: nombre de la columna. */
export function approveBtn({ rows, col, url, label, src, sm = false }) {
  if (!rows || (Array.isArray(rows) && !rows.length) || !col || !url) return '';
  const k = keyOf(rows, col);
  const on = load().some((x) => x.key === k && x.url === url);
  return `<button type="button" class="ap-btn${sm ? ' sm' : ''}${on ? ' on' : ''}" data-ap='${esc(JSON.stringify({ key: k, rows: [].concat(rows), col, url, label, src }))}' title="${on ? 'Quitar de los cambios aprobados' : `Aprobar: ${esc(col)} = ${esc(url)}`}">${on ? '✓ Aprobado' : sm ? '✓' : '✓ Validar'}</button>`;
}

function instructions(list) {
  const byCol = {};
  for (const x of list) (byCol[x.col] ||= []).push(x);
  const newCols = ['wwGuideUrl', 'riverAppUrl', 'trailCodeUrl'].filter((c) => byCol[c]);
  return [
    `Claude: actualiza la hoja de cálculo de The River Guide con estos ${list.length} enlaces que he aprobado en /admin/.`,
    `Hoja: https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit (pestaña «Rutas»; «fila» = número de fila de la hoja).`,
    'Reglas:',
    '- Escribe cada enlace en la columna indicada (búscala por el nombre de la cabecera, fila 1) de cada fila indicada.',
    '- Si la celda ya tiene ese mismo enlace, no la toques. Si tiene otro enlace distinto, no lo sobrescribas: déjalo y dímelo al final.',
    byCol.medidorUrl ? '- En «medidorUrl» la celda admite varios enlaces: si ya tiene uno genérico (mapa o portada) sustitúyelo; si tiene otra estación concreta, añade el nuevo en una línea nueva.' : null,
    '- En «Eaux Vives Topo» y «Eaux Vives Topo 2» usa =HYPERLINK("enlace";"nombre") como las demás celdas de esa columna; en el resto, el enlace tal cual.',
    newCols.length ? `- Si no existen las columnas ${newCols.map((c) => `«${c}»`).join(', ')}, créalas al final de la fila 1 (la sincronización ya las lee).` : null,
    '- Al acabar, comprueba lo escrito, lanza la Action «Sincronizar datos de la hoja» y dime qué filas has cambiado.',
    '',
    ...Object.entries(byCol).flatMap(([col, xs]) => [
      `Columna «${col}»:`,
      ...xs.map((x) => `- Fila${x.rows.length > 1 ? 's' : ''} ${x.rows.join(', ')}${x.label ? ` (${x.label})` : ''} → ${x.url}`),
      '',
    ]),
  ].filter((l) => l !== null).join('\n');
}

function bar() {
  let el = document.getElementById('ap-bar');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ap-bar';
    document.body.appendChild(el);
    const st = document.createElement('style');
    st.textContent = `
      .ap-btn { font: inherit; font-size: 12.5px; border: 1px solid #b9d7c6; border-radius: 6px; padding: 3px 9px; cursor: pointer; background: #fff; color: #1f6b43; white-space: nowrap; }
      .ap-btn.on { background: #2e8b57; border-color: #2e8b57; color: #fff; }
      .ap-btn.sm { font-size: 11.5px; padding: 1px 6px; margin-left: 4px; }
      #ap-bar { position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%); z-index: 50; display: none; gap: 8px; align-items: center; background: #0d4f6c; color: #fff; border-radius: 999px; padding: 8px 10px 8px 18px; box-shadow: 0 6px 20px #0004; font-size: 14px; max-width: calc(100% - 20px); }
      #ap-bar.show { display: flex; }
      #ap-bar button { font: inherit; font-size: 13.5px; border: 0; border-radius: 999px; padding: 7px 14px; cursor: pointer; }
      #ap-bar .ap-main { background: #ffdd00; color: #2b2200; font-weight: 600; }
      #ap-bar .ap-clear { background: rgba(255,255,255,.15); color: #fff; }
      #ap-dlg { border: 0; border-radius: 12px; padding: 0; width: min(760px, 94vw); box-shadow: 0 10px 40px #0005; }
      #ap-dlg .in { padding: 16px; } #ap-dlg textarea { width: 100%; height: 50vh; font: 13px/1.45 ui-monospace, monospace; border: 1px solid #cfd9df; border-radius: 8px; padding: 10px; box-sizing: border-box; }
      #ap-dlg .row { display: flex; gap: 8px; justify-content: flex-end; margin-top: 10px; }
      #ap-dlg button { font: inherit; border: 0; border-radius: 8px; padding: 7px 14px; cursor: pointer; background: #e3ebef; }
      #ap-dlg .pri { background: #0d4f6c; color: #fff; }`;
    document.head.appendChild(st);
  }
  const list = load();
  el.classList.toggle('show', list.length > 0);
  el.innerHTML = `<span><b>${list.length}</b> cambio${list.length === 1 ? '' : 's'} aprobado${list.length === 1 ? '' : 's'}</span>
    <button type="button" class="ap-main" data-ap-copy>🤖 Instrucciones para la IA</button><button type="button" class="ap-clear" data-ap-clear>Vaciar</button>`;
}

function showDialog(text) {
  let d = document.getElementById('ap-dlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'ap-dlg'; document.body.appendChild(d); }
  d.innerHTML = `<div class="in"><h3 style="margin:0 0 6px">Instrucciones para la IA</h3><p class="muted" style="margin:0 0 8px">Ya están copiadas: pégalas en el chat con Claude. Cuando estén en la hoja, pulsa «Vaciar».</p><textarea readonly>${esc(text)}</textarea><div class="row"><button type="button" data-ap-recopy class="pri">Copiar otra vez</button><button type="button" data-ap-close>Cerrar</button></div></div>`;
  d.showModal();
  d.querySelector('textarea').select();
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-ap]');
  if (b) {
    const it = JSON.parse(b.dataset.ap);
    let list = load();
    const i = list.findIndex((x) => x.key === it.key);
    const same = i >= 0 && list[i].url === it.url;
    if (i >= 0) list.splice(i, 1);
    if (!same) list.push({ ...it, at: new Date().toISOString() });
    save(list);
    // Refresca todos los botones de la misma celda (la propuesta y sus alternativas).
    document.querySelectorAll('[data-ap]').forEach((x) => {
      const y = JSON.parse(x.dataset.ap);
      if (y.key !== it.key) return;
      const on = !same && y.url === it.url;
      x.classList.toggle('on', on);
      x.textContent = on ? '✓ Aprobado' : (x.classList.contains('sm') ? '✓' : '✓ Validar');
    });
    bar();
    return;
  }
  if (e.target.closest('[data-ap-copy]') || e.target.closest('[data-ap-recopy]')) {
    const text = instructions(load());
    try { await navigator.clipboard.writeText(text); } catch { /* el diálogo deja seleccionarlo */ }
    if (e.target.closest('[data-ap-copy]')) showDialog(text);
    return;
  }
  if (e.target.closest('[data-ap-close]')) { document.getElementById('ap-dlg')?.close(); return; }
  if (e.target.closest('[data-ap-clear]') && confirm('¿Vaciar la lista de cambios aprobados? Hazlo cuando ya estén en la hoja.')) {
    save([]);
    document.querySelectorAll('[data-ap].on').forEach((x) => { x.classList.remove('on'); x.textContent = x.classList.contains('sm') ? '✓' : '✓ Validar'; });
    bar();
  }
});

export const refreshBar = bar;
