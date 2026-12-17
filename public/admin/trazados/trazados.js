// Auditoría de trazados y coordenadas (datos: /data/auditoria.json, generado en la sincronización).
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const SHEET = 'https://docs.google.com/spreadsheets/d/1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E/edit#gid=198795228&range=A';
const token = (() => { try { return JSON.parse(localStorage.getItem('rg-fotos-v2'))?.token || ''; } catch { return ''; } })();
const KIND = { ambos: 'Embarque y desembarque lejos del GPX', inicio: 'Embarque lejos del principio del GPX', fin: 'Desembarque lejos del final del GPX', invertido: 'Embarque y desembarque invertidos', 'inicio+sinfin': 'Sin desembarque y embarque lejos del GPX', sinfin: 'Sin coordenada de desembarque (el GPX la propone)' };
let data = null;

const ll = (p) => (p ? `${p[0].toFixed(6)}, ${p[1].toFixed(6)}` : '—');
const cp = (p) => (p ? `<span class="ll">${ll(p)}</span><button class="cp" data-copy="${ll(p)}" title="Copiar">copiar</button> <a href="https://www.google.com/maps/search/?api=1&query=${p[0]},${p[1]}" target="_blank" rel="noopener" title="Ver en Google Maps">↗</a>` : '—');
const name = (x) => `<b>${esc(x.r)}</b> · ${esc(x.s)}${x.v ? '' : '<span class="nv">sin verificar</span>'}`;
const links = (x) => `<span class="links"><a href="/?t=${encodeURIComponent(x.id)}" target="_blank">mapa</a>${x.page ? `<a href="${esc(x.page)}" target="_blank">ficha</a>` : ''}${x.row ? `<a href="${SHEET}${x.row}" target="_blank">fila ${x.row}</a>` : ''}${x.w ? `<a href="https://es.wikiloc.com/wikiloc/view.do?id=${x.w}" target="_blank">wikiloc</a>` : ''}</span>`;

function groups(list, key, label) {
  const m = new Map();
  for (const x of list) { const k = x[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return [...m].map(([k, items]) => ({ k, label: label(k), items }));
}

function render() {
  const onlyV = $('#onlyV').checked;
  const words = norm($('#q').value).split(/\s+/).filter(Boolean);
  const ok = (x) => (!onlyV || x.v) && words.every((w) => norm(`${x.r} ${x.s} ${x.id}`).includes(w));
  const iss = data.issues.filter(ok);
  const mis = data.missing.filter(ok);
  $('#nIssues').textContent = `(${iss.length})`;
  $('#nMissing').textContent = `(${mis.length})`;
  $('#issues').innerHTML = groups(iss, 'kind', (k) => KIND[k] || k).map((g) => `<h3>${esc(g.label)} · ${g.items.length}</h3><table><thead><tr><th>Tramo</th><th>Qué pasa</th><th>Hoja: embarque / desembarque</th><th>GPX propone: embarque / desembarque</th><th>Enlaces</th></tr></thead><tbody>${g.items.map((x) => `<tr><td>${name(x)}</td><td>${esc(x.msg)}</td><td><span class="ll">${ll(x.start)}</span><br><span class="ll">${ll(x.end)}</span></td><td>${cp(x.gpxStart)}<br>${cp(x.gpxEnd)}</td><td>${links(x)}</td></tr>`).join('')}</tbody></table>`).join('') || '<p>Nada que revisar.</p>';
  $('#missing').innerHTML = groups(mis, 'why', (k) => k).map((g) => `<h3>${esc(g.label)} · ${g.items.length}</h3><table><thead><tr><th>Tramo</th><th>Km</th><th>Embarque</th><th>Desembarque</th><th>Enlaces</th></tr></thead><tbody>${g.items.map((x) => `<tr><td>${name(x)}</td><td>${x.km ?? ''}</td><td class="ll">${ll(x.start)}</td><td class="ll">${ll(x.end)}</td><td>${links(x)}</td></tr>`).join('')}</tbody></table>`).join('') || '<p>Todos los tramos tienen trazado.</p>';
  $('#nshow').textContent = '';
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  navigator.clipboard.writeText(b.dataset.copy).then(() => { b.textContent = '✓'; setTimeout(() => { b.textContent = 'copiar'; }, 1200); });
});

(async () => {
  const ok = token && (await fetch('/api/picks/auth', { headers: { authorization: `Bearer ${token}` } }).then((r) => r.ok).catch(() => false));
  if (!ok) { $('#lock').hidden = false; return; }
  data = await fetch('/data/auditoria.json', { cache: 'no-store' }).then((r) => r.json());
  const c = data.counts;
  $('#tol').textContent = String(data.tolKm).replace('.', ',');
  $('#stats').innerHTML = [
    [c.total, 'tramos en la hoja'], [c.verified, 'verificados'], [c.track, 'con trazado'], [c.gps, 'con track GPS'], [c.osm, 'por el cauce (OSM)'],
    [c.missing, 'sin trazado'], [c.coherent, 'GPS que cuadran'], [c.issues, 'no cuadran'], [c.endFromGpx, 'sin desembarque (lo da el GPX)'],
  ].map(([n, l]) => `<div><b>${n}</b>${l}</div>`).join('');
  $('#app').hidden = false;
  $('#onlyV').addEventListener('change', render);
  $('#q').addEventListener('input', render);
  render();
})();
