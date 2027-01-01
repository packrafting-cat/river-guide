// Fotos subidas desde la guía: revisar las de quien no es socio, conectar la cuenta de Google de la guía y probar el componente.
import { api, can, gate, sensitive } from '/admin/session.js?v=1';
import { montarGaleria, montarSubida } from '/js/fotos.js?v=11';
import { idDescenso } from '/js/fotos-modelo.js?v=4';
import { pedirCodigo, preparar } from '/js/fotos-drive.js?v=3';

const $ = (s) => document.querySelector(s), say = (t) => { $('#msg').textContent = t; };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
async function get(path, method = 'GET', body) {
  const r = await api(`/api/fotos/${path}`, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { code: j.code });
  return j;
}
/** La página donde sale cada foto. La de un tramo está en su archivo de datos; los importados de RiverMap solo tienen ficha en el mapa. */
const tramos = new Map();
const tramo = (id) => { if (!tramos.has(id)) tramos.set(id, fetch(`/data/sections/${encodeURIComponent(id)}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)); return tramos.get(id); };
let dias; const calendario = () => dias ||= fetch('/data/calendar.json').then((r) => (r.ok ? r.json() : [])).catch(() => []);
async function sitio(ctx) {
  const [, que, id] = /^(\w+):(.+)$/.exec(ctx) || [];
  if (que === 'tramo') { const s = await tramo(id); return { t: s ? `${s.river} · ${s.section}` : id.startsWith('rm-') ? 'Tramo de RiverMap' : id, href: s?.page ? `${s.page}#fotos` : `/?t=${encodeURIComponent(id)}` }; }
  if (que === 'descenso') { const e = (await calendario()).find((x) => x.id && idDescenso(x.d, x.r) === id); if (e) return { t: `${e.r}, ${id.slice(0, 10).split('-').reverse().join('/')}`, href: `/?t=${encodeURIComponent(e.id)}` }; }
  if (que === 'descenso') return { t: `Remanso, ${id.slice(0, 10).split('-').reverse().join('/')}`, href: `/remanso/?salida=${encodeURIComponent(id)}` };
  if (que === 'propuesta') return { t: `Propuesta ${id}`, href: `/admin/propuestas/#${encodeURIComponent(id)}` };
  return que === 'rio' ? { t: id, href: `/rios/${encodeURIComponent(id)}/` } : null;
}
const enlace = (href, t) => `<a class="ult-a" href="${esc(href)}" target="_blank" rel="noopener">${esc(t)}</a>`;
/** Quién la subió: su ficha pública o, si no tiene, su cuenta para quien puede verlas. */
const autor = (f) => (f.ficha ? enlace(`/companeros/${encodeURIComponent(f.ficha)}/`, f.autor) : f.cuenta && can('accesos') ? enlace(`/admin/accesos/#cuenta=${encodeURIComponent(f.cuenta)}`, `${f.autor} (cuenta)`) : `<span class="ult-a">${esc(f.autor || 'Sin nombre')}</span>`);
async function pendientes() {
  const { fotos, ultimas = [] } = await get('equipo');
  const [sitios, donde] = await Promise.all([ultimas, fotos].map((l) => Promise.all(l.map((f) => sitio(f.ctx)))));
  $('#ult').innerHTML = ultimas.length ? `<ul class="fgal-list">${ultimas.map((f, i) => `<li><a class="fgal-pic" href="${esc(f.src)}=w2048" target="_blank" rel="noopener"><img src="${esc(f.src)}=w400-h300-c" alt="" loading="lazy" referrerpolicy="no-referrer"></a>${sitios[i] ? enlace(sitios[i].href, sitios[i].t) : `<span class="ult-a">${esc(f.ctx)}</span>`}${autor(f)}<div class="pend"><button type="button" class="btn" data-ret="${esc(f.id)}">Retirar</button></div></li>`).join('')}</ul>` : '<p>Todavía no hay ninguna.</p>';
  $('#rev').innerHTML = fotos.length ? `<ul class="fgal-list">${fotos.map((f, i) => `<li><a class="fgal-pic" href="${esc(f.src)}" target="_blank" rel="noopener"><img src="${esc(f.src)}" alt="" loading="lazy"></a><small>${esc(f.autor || 'Sin nombre')}</small>${donde[i] ? enlace(donde[i].href, donde[i].t) : `<small>${esc(f.ctx)}</small>`}<div class="pend"><button type="button" class="btn" data-si="${esc(f.id)}">Publicar</button><button type="button" class="btn" data-no="${esc(f.id)}">Descartar</button></div></li>`).join('')}</ul>` : '<p>No hay ninguna.</p>';
}
$('#rev').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if ('no' in b.dataset && !confirm('¿Descartar esta foto? Irá a la papelera de Drive.')) return;
  b.disabled = true;
  try { await get(`equipo/${b.dataset.si || b.dataset.no}`, 'PUT', { si: 'si' in b.dataset }); await pendientes(); } catch (x) { say(x.message); b.disabled = false; }
};
$('#ult').onclick = async (e) => {
  const b = e.target.closest('[data-ret]'); if (!b || !confirm('¿Retirar esta foto de la guía? Si es de un socio, seguirá en su Drive, sin compartir.')) return;
  b.disabled = true;
  try { await get(`equipo/${b.dataset.ret}`, 'DELETE', {}); await pendientes(); } catch (x) { say(x.message); b.disabled = false; }
};
async function cuenta() {
  const c = await get('cuenta');
  $('#cuenta').hidden = false; $('#cGo').hidden = !(c.client && c.secret);
  $('#cTxt').textContent = !c.client || !c.secret ? 'Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en Cloudflare.' : c.address ? `Conectada: ${c.address}. Aquí van las fotos de quien no tiene cuenta de socio.` : 'Sin conectar. Hasta que se conecte, solo pueden subir fotos los socios.';
  $('#cGo').textContent = c.address ? 'Cambiar de cuenta' : 'Conectar la cuenta';
  if (c.client && c.secret) preparar().catch((e) => say(e.message));
  $('#cGo').onclick = async () => {
    try { const code = await pedirCodigo(c.client); const r = await sensitive('../fotos/cuenta', 'POST', { code }); say(`Conectada: ${r.address}.`); await cuenta(); } catch (e) { say(e.message); }
  };
}
const comandos = (k) => `gcloud config set project river-guide-517907
cat > guia.jwks <<'EOF'
${JSON.stringify(k.jwks)}
EOF
gcloud iam service-accounts create ${k.account.split('@')[0]} --display-name="Fotos de los socios"
gcloud iam workload-identity-pools create ${k.pool} --location=global --display-name="The River Guide"
gcloud iam workload-identity-pools providers create-oidc ${k.provider} --location=global --workload-identity-pool=${k.pool} \\
  --issuer-uri="${k.issuer}" --jwk-json-path=guia.jwks --attribute-mapping="google.subject=assertion.sub"
gcloud iam service-accounts add-iam-policy-binding ${k.account} --role=roles/iam.serviceAccountTokenCreator --member="${k.principal}"
gcloud iam service-accounts describe ${k.account} --format="value(oauth2ClientId)"`;
function pintarLlave(k) {
  $('#llave').hidden = false; $('#lDet').hidden = !k.hay; if (k.hay) $('#lCmd').value = comandos(k);
  for (const b of document.querySelectorAll('#llave [data-a]')) b.hidden = { crear: k.hay, probar: !k.hay, activar: !k.hay || k.activa, apagar: !k.activa }[b.dataset.a];
  $('#lTxt').textContent = k.activa ? 'Activado: los socios suben a su Drive con solo haber entrado en la guía.' : k.hay ? 'Apagado. Falta registrar la llave en Google Cloud y autorizarla en la consola de administración.' : 'Sin configurar: a los socios se les pide permiso en Google una vez.';
}
$('#llave').onclick = async (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  b.disabled = true; say('');
  try { const k = await sensitive('../fotos/llave', 'POST', { accion: b.dataset.a }); pintarLlave(k); say(k.probada ? `Funciona con ${k.probada}.` : 'Hecho.'); } catch (x) { say(x.message); } finally { b.disabled = false; }
};
let puesto = false;
gate('fotos', async () => {
  try { await pendientes(); if (can('accesos')) { await cuenta(); pintarLlave(await get('llave')); } } catch (e) { say(e.message); }
  if (puesto) return; puesto = true;
  const g = montarGaleria($('#gal'), { ctx: 'prueba', vacio: 'Todavía no hay fotos.' }), m = montarGaleria($('#mias'), { mias: true, vacio: 'Todavía no has subido ninguna.' });
  montarSubida($('#sub'), { ctx: 'prueba', alAcabar: () => { g.recargar(); m.recargar(); pendientes().catch(() => {}); } });
});
