import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeProposal, photoProposalPatch } from '../functions/_lib/companion-proposals.js';
const p={url:'https://example.com/avatar.jpg',source:'https://example.com/album',title:'Retrato',credit:'Foto'};
test('public suggestions validate profile, action, permission and HTTPS photo',()=>{
 const base={id:'vanessa-boldu',kind:'avatar',...p,permission:true};
 assert.equal(normalizeProposal(base).data.photo.url,p.url);
 for(const b of [{...base,permission:false},{...base,url:'javascript:alert(1)'},{...base,id:'../foo'},{...base,kind:'constructor'},{...base,email:'invalid'}])assert.ok(normalizeProposal(b).error);
 assert.ok(normalizeProposal({id:'vanessa-boldu',kind:'noindex',text:''}).error);
 assert.equal(normalizeProposal({id:'vanessa-boldu',kind:'noindex',text:'Solicito exclusión'}).kind,'noindex');
});
test('photo approvals patch only the relevant slot; deduplicate and remove by URL',()=>{
 const current={avatar:p,gallery:[p]};
 const q={url:'https://example.com/another.jpg'};
 assert.deepEqual(photoProposalPatch('remove-avatar',{},current),{avatar:null});
 assert.deepEqual(photoProposalPatch('remove-photo',{url:p.url},current),{gallery:[],fuera:[p.url]});
 assert.equal(photoProposalPatch('add-photo',{photo:p},current).gallery.length,1);
 assert.equal(photoProposalPatch('add-photo',{photo:q},current).gallery.length,2);
 assert.throws(()=>photoProposalPatch('noindex',{},current));
});
test('ficha: asistente «Completa tu ficha» (presentación y redes)', async () => {
  const { normalizeProposal, normalizeProfile } = await import('../functions/_lib/companion-proposals.js');
  const ok = normalizeProposal({ id: 'vanessa-boldu', kind: 'profile', permission: true, profile: { about: 'Remo en packraft', instagram: 'https://www.instagram.com/vane.rios/', web: 'http://vanessa.blog' } });
  assert.deepEqual(ok.data.profile, { about: 'Remo en packraft', instagram: '@vane.rios', web: 'https://vanessa.blog/' });
  assert.ok(normalizeProposal({ id: 'vanessa-boldu', kind: 'profile', profile: { about: 'x' } }).error, 'sin consentimiento');
  assert.ok(normalizeProfile({ youtube: 'htp:/ mal' }).error);
  assert.ok(normalizeProfile({ instagram: 'no vale!' }).error);
  assert.ok(normalizeProfile({ who: 'self' }).error, 'vacío');
});
