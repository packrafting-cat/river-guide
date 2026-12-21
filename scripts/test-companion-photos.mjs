import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePhotoSelection, publicPhotoSelections} from '../functions/_lib/companion-photos.js';
test('validates URLs, caps gallery, deduplicates and distinguishes removal',()=>{
  const p={url:'https://example.com/image.jpg',source:'https://example.com/private-album',title:'Río'};
  assert.deepEqual(normalizePhotoSelection({avatar:null}),{avatar:null});
  assert.equal(normalizePhotoSelection({avatar:{url:'javascript:alert(1)'}}),null);
  assert.equal(normalizePhotoSelection({gallery:Array(31).fill(p)}),null);
  assert.equal(normalizePhotoSelection({gallery:[p,p]}).gallery.length,1);
});
test('public photo endpoint only allows sheet-published, excludes pending removals and private data',()=>{
 const photo={url:'https://example.com/photo.jpg',source:'https://example.com/private-album',title:'Río',credit:'Autor'};
 const photos=Object.fromEntries(['publ','priv','removed','pending','missing'].map(id=>[id,{avatar:photo,gallery:[photo]}]));
 const roster=[{id:'publ',publish:true},{id:'priv',publish:false},{id:'removed',publish:true},{id:'pending',publish:true}];
 const out=publicPhotoSelections(photos,roster,{removed:{deleted:true},pending:{publish:false},priv:{publish:true}});
 assert.deepEqual(Object.keys(out),['publ']);
 assert.equal(out.publ.gallery[0].source,undefined);
 assert.equal(out.publ.avatar.credit,'Autor');
});
