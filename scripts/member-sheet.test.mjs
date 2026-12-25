import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { parseMemberRanges } from './sync-members.mjs';
import { normalizeMemberSheet, saveMemberSheet, memberSheetReview } from '../functions/_lib/member-sheet.js';
import { indexes } from '../functions/_lib/emails.js';
import { onRequest } from '../functions/api/socios-import.js';

const env = { EMAIL_SECRET: '1:secret-only-for-the-test-12345678901234567890' };
const p = { name:'Alex Example', email:'alex@example.test', number: null, paid:false };
const q = { name:'Taylor Example', email:'taylor@example.test', number: 12, paid:true };
function setup() {
  const sql = new DatabaseSync(':memory:');
  sql.exec('CREATE TABLE socios (idx TEXT)');
  const make = (q, args=[]) => ({ bind:(...v)=>make(q,v), run:async()=>sql.prepare(q).run(...args), first:async()=>sql.prepare(q).get(...args), all:async()=>({results:sql.prepare(q).all(...args)}) });
  return { sql, db:{prepare:q=>make(q)} };
}
test('parsea altas incluso si faltan fecha, número y cuota; conserva alineación y excluye totales', () => {
  const ranges = [
    {values:[['NOMBRE','APELLIDOS'],['Alex','Example'],[],['Taylor','Example'],['TOTALES']]},
    {values:[['Correo electrónico'],[' ALEX@example.test '],[],['taylor@example.test']]},
    {values:[['Socio','Pagado'],[],[],['12','1'],['','1']]}
  ];
  assert.deepEqual(parseMemberRanges(ranges), [p,q]);
  assert.throws(()=>parseMemberRanges([{values:[['Otro']]},ranges[1],ranges[2]]), /Cabeceras/);
});
test('valida y reduce a los campos permitidos, rechaza duplicados y entradas vacías', () => {
  assert.deepEqual(normalizeMemberSheet([{...p,dni:'no guardar',address:'no guardar'}]),[p]);
  assert.equal(normalizeMemberSheet([p,{...p}]),null);
  assert.equal(normalizeMemberSheet([]),null);
  assert.equal(normalizeMemberSheet([{...p,email:'bad'}]),null);
});
test('la bandeja se cifra, no crea socios y excluye emails ya existentes; caduca', async () => {
  const {db,sql}=setup();
  const t=Date.now();
  await saveMemberSheet(db,env,[p,q],t);
  const saved=sql.prepare('SELECT enc FROM member_sheet_review').get().enc;
  assert.ok(!saved.includes(p.email) && !saved.includes(p.name));
  assert.equal(sql.prepare('SELECT count(*) n FROM socios').get().n,0);
  assert.deepEqual((await memberSheetReview(db,env,t)).people,[p,q]);
  sql.prepare('INSERT INTO socios VALUES (?)').run((await indexes(env,p.email))[0]);
  assert.deepEqual((await memberSheetReview(db,env,t)).people,[q]);
  assert.equal((await memberSheetReview(db,env,t+8*86400000)).stale,true);
});
test('la entrada de ingestión no permite lecturas ni escritura sin OIDC', async () => {
  const {db}=setup(), url='https://example.test/api/socios-import';
  assert.equal((await onRequest({request:new Request(url),env:{...env,DB:db}})).status,405);
  assert.equal((await onRequest({request:new Request(url,{method:'POST',body:JSON.stringify({people:[p]})}),env:{...env,DB:db}})).status,401);
});
