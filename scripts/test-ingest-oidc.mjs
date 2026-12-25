import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyIngestOIDC, inspectIngestOIDC } from '../functions/_lib/ingest-oidc.js';
import { onRequest as memberImport } from '../functions/api/socios-import.js';
import { onRequest as companions } from '../functions/api/companions/[[path]].js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', alg: 'RS256' };
const now = Math.floor(Date.now()/1000);
const claims = { iss: 'https://token.actions.githubusercontent.com', aud: 'river-guide-companions',
  repository: 'packrafting-cat/river-guide', repository_id: '1498882121', ref: 'refs/heads/main',
  workflow_ref: 'packrafting-cat/river-guide/.github/workflows/sync-data.yml@refs/heads/main',
  event_name: 'workflow_dispatch', iat: now - 5, nbf: now - 5, exp: now + 240 };
const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
function jwt(change = {}, header = {}) {
  const part = b64({ alg: 'RS256', kid: 'test-key', ...header }) + '.' + b64({ ...claims, ...change });
  return part + '.' + sign('RSA-SHA256', Buffer.from(part), privateKey).toString('base64url');
}
const req = (token, body = {}, method = 'POST') => new Request('https://example.test/api/companions/data', { method,
  headers: token ? { authorization: 'Bearer '+token } : {}, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) });
const fetcher = async url => {
  assert.equal(url, 'https://token.actions.githubusercontent.com/.well-known/jwks');
  return Response.json({ keys: [jwk] });
};
const check = (token, scope = 'companions') => verifyIngestOIDC(req(token), scope, { fetcher, now });
test('permite solo workflow y audiencia exactos', async () => {
  assert.equal(await check(jwt()), true);
  assert.equal(await check(jwt(), 'saih'), false);
  assert.equal(await check(jwt(), 'memberSheet'), false);
  assert.equal(await check(jwt({ aud: 'river-guide-member-sheet' }), 'memberSheet'), true);
  assert.equal(await check(jwt({ aud: 'river-guide-member-sheet', ref: 'refs/heads/dev' }), 'memberSheet'), false);
  assert.equal(await check(jwt({ aud: 'river-guide-member-sheet', event_name: 'pull_request' }), 'memberSheet'), false);
  assert.equal(await check(jwt({ aud: 'river-guide-saih-ebro', workflow_ref: 'packrafting-cat/river-guide/.github/workflows/flow-collect.yml@refs/heads/main' }), 'saih'), true);
});
test('rechaza tokens de otros repositorios, ramas, workflows y PR', async () => {
  for (const change of [{repository:'other/river-guide'},{repository_id:'0'},{ref:'refs/heads/dev'},
    {workflow_ref:'packrafting-cat/river-guide/.github/workflows/flow-collect.yml@refs/heads/main'},
    {event_name:'pull_request'},{iss:'https://example.test'},{aud:'river-guide-notify'}])
    assert.equal(await check(jwt(change)), false, JSON.stringify(change));
});
test('rechaza tokens inválidos, caducados y manipulados', async () => {
  const token = jwt(); const [h,p,s] = token.split('.');
  for (const t of ['abc', jwt({ exp: now - 100 }), jwt({ iat: now + 100 }),
    jwt({ nbf: now + 100 }), jwt({}, {alg:'none'}), h+'.'+b64({...claims,extra:1})+'.'+s])
    assert.equal(await check(t), false);
});
test('OIDC permite escribir datos privados y confirma D1, pero no leerlos ni cambiar decisiones', async () => {
  let saved; const db = { prepare(sql) { return { run: async()=>({}), bind(...params) {
    return { run: async()=>{if(sql.startsWith('INSERT')) saved={body:params[1],updated:params[2]};}, first:async()=>saved };
  }}; }};
  const env = { DB: db, ADMIN_TOKEN:'test-admin' };
  const ctx = (token, body, method='POST', route='data') => ({ request:req(token,body,method), env, params:{path:[route]} });
  assert.equal((await companions(ctx(jwt(), {probe:true}))).status,200);
  assert.equal(saved,undefined);
  const response = await companions(ctx(jwt(), {companions:[{name:'fixture'}],rows:[{}]}));
  assert.equal(response.status,200); assert.equal((await response.json()).companions,1);
  assert.equal((await companions(ctx(jwt(),{},'GET'))).status,401);
  assert.equal((await companions(ctx(jwt(),{},'PUT','decisions'))).status,401);
  assert.equal((await companions(ctx('test-admin',{},'GET'))).status,200);
  const previous = saved.body;
  assert.equal((await companions(ctx(jwt(), {companions:[],rows:[]}))).status,400);
  assert.equal(saved.body,previous);
});

test('usa emisor y JWKS de la configuración existente de Pages, sin confiar en el JWT', async () => {
  const env = { OIDC_ISSUER: 'https://issuer.example.test', OIDC_JWKS_URL: 'https://keys.example.test/jwks' };
  const fetcher = async url => {
    assert.equal(url, env.OIDC_JWKS_URL);
    return Response.json({ keys: [jwk] });
  };
  const options = { env, fetcher, now };
  assert.equal(await inspectIngestOIDC(req(jwt({iss:env.OIDC_ISSUER})), 'companions', options), null);
  assert.equal(await inspectIngestOIDC(req(jwt()), 'companions', options), 'issuer');
  assert.equal(await inspectIngestOIDC(req(jwt({iss:env.OIDC_ISSUER, repository_id:'0'})), 'companions', options), 'repository-id');
  assert.equal(await inspectIngestOIDC(req(jwt({iss:env.OIDC_ISSUER, workflow_ref:'x'})), 'companions', options), 'workflow-ref');
});

test('endpoint de altas: token limitado, sonda y escritura cifrada; no expone la bandeja', async (t) => {
  t.mock.method(globalThis, 'fetch', fetcher);
  let saved;
  const db = { prepare(sql) { return { run: async()=>({}), bind(...params) {
    return { run:async()=>{if(sql.startsWith('INSERT')) saved={enc:params[1],updated:params[2]};}, first:async()=>saved };
  }}; }};
  const env = { DB: db, EMAIL_SECRET:'1:secret-only-for-the-test-12345678901234567890', ADMIN_TOKEN:'test-admin' };
  const ctx=(token,body={},method='POST')=>({request:req(token,body,method),env});
  const token=jwt({aud:'river-guide-member-sheet'});
  assert.equal((await memberImport(ctx(jwt(),{probe:true}))).status,401);
  assert.equal((await memberImport(ctx('test-admin',{probe:true}))).status,401);
  assert.equal((await memberImport(ctx(token,{probe:true}))).status,200);
  assert.equal(saved,undefined);
  const x={name:'Example Person',email:'fixture@example.test',paid:false,number:null};
  const res=await memberImport(ctx(token,{people:[x]}));
  assert.equal(res.status,200); assert.equal((await res.json()).count,1);
  assert.ok(saved.enc && !saved.enc.includes(x.email) && !saved.enc.includes(x.name));
  assert.equal((await memberImport(ctx(token,{},'GET'))).status,405);
  const previous=saved.enc;
  assert.equal((await memberImport(ctx(token,{people:[]}))).status,400);
  assert.equal(saved.enc,previous);
});
