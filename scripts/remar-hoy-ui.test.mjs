import test from 'node:test';
import assert from 'node:assert/strict';
test('interfaz: buscador, ubicación GPS, permiso denegado, historial y filtros',async()=>{
 const nodes=new Map();
 const get=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',innerHTML:'',value:({radius:'100',grade:'3',mode:'explore'})[id]||'',handlers:{},addEventListener(e,fn){this.handlers[e]=fn;}});return nodes.get(id);};
 get('map-ideal-only').checked=false;
 const store=new Map([['rg-me','ana'],['rg-settings', JSON.stringify({maxGrade:3})],['rg-cid',JSON.stringify('demo-navegador-123456')]]);
 globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 globalThis.document={getElementById:get,querySelectorAll:()=>[],dispatchEvent(){},hidden:false};
 const drawn=[],fits=[];let circleRadius=0;
 const layer=()=>({addTo(target){target?.items?.push(this);return this},setLatLng(p){this.p=p;return this},setRadius(r){circleRadius=r;return this},getBounds(){return {radius:circleRadius,extend(){return this}}},bindTooltip(){return this},bindPopup(){return this}});
 const L={map:id=>({setView(){return this},on(){},invalidateSize(){},fitBounds(bounds){if(id==='result-map')fits.push(bounds.radius)}}),tileLayer:layer,layerGroup(){return {items:drawn,addTo(){return this},clearLayers(){drawn.length=0}}},circle(p,o){circleRadius=o.radius;return layer()},circleMarker:layer,divIcon:o=>o,marker(p,o){return Object.assign(layer(),{o,p})}};
 globalThis.L=L;
 globalThis.window={matchMedia:()=>({matches:false}),L};
 globalThis.location={pathname:'/donde-remar-hoy/',hash:'',origin:'https://example.test'};
 let denied=false;
 Object.defineProperty(globalThis.navigator,'geolocation',{configurable:true,value:{getCurrentPosition(ok,fail){if(denied)fail();else ok({coords:{latitude:40.8,longitude:.5}});}}});
 const point=[40.8,.5],sec=(id,r)=>({id,r,s:'Tramo',p:point,t:'river',g:'II',g1:2});
 const fixture={
  '/data/index.json':[sec('known','Conocido')],'/data/rivermap.json':{sections:[sec('new','Nuevo'),{...sec('other','Orientativo'),p:[41.4,.5]}]},
  '/api/flow/levels':{now:Date.now(),tramos:{known:{l:'good',on:'q',v:20,t:Date.now()},new:{l:'good',on:'q',v:10,t:Date.now()},other:{l:'reference',on:'q',v:12,t:Date.now()}}},
  '/api/auth/me':{account:{ficha:'ana'}},'/data/companeros.json':[{id:'ana',name:'Ana'}],'/data/calendar.json':[{id:'known',p:['ana']}]
 };
 globalThis.fetch=async url=>({ok:true,json:async()=>url.startsWith('/api/community/mine')?{descents:[]}:url.startsWith('https://nominatim')?[{lat:'40.8',lon:'.5',display_name:'Tortosa'}]:fixture[url]});
 const interval=globalThis.setInterval;globalThis.setInterval=()=>0;
 try{
  await import('../public/js/remar-hoy.js');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(get('grade-3').checked,true);assert.equal(get('grade-2').checked,false);assert.equal(get('mode-explore').checked,true);
  get('place').value='Tortosa';await get('search').handlers.submit({preventDefault(){}});
  assert.match(get('location').textContent,/Tortosa/);
  assert.match(get('results').innerHTML,/Por descubrir/);
  assert.ok(get('results').innerHTML.indexOf('Nuevo')<get('results').innerHTML.indexOf('Conocido'));
  get('mode-familiar').checked=true;get('mode-familiar').handlers.change();
  assert.equal(get('mode-explore').checked,false);
  assert.ok(get('results').innerHTML.indexOf('Conocido')<get('results').innerHTML.indexOf('Nuevo'));
  get('grade-1').checked=true;get('grade-1').handlers.change();assert.match(get('status').textContent,/0 opciones/);
  get('grade-3').checked=true;get('grade-3').handlers.change();assert.match(get('status').textContent,/2 opciones/);
  get('gps').handlers.click();assert.match(get('location').textContent,/Mi ubicación/);
  denied=true;get('gps').handlers.click();assert.match(get('location').textContent,/No se pudo/);
  get('place').value='40.8, 0.5';await get('search').handlers.submit({preventDefault(){}});assert.match(get('location').textContent,/Coordenadas/);
  await get('refresh').handlers.click();assert.match(get('status').textContent,/2 opciones/);
  assert.match(get('results').innerHTML,/fs-dot good/);
  assert.match(get('results').innerHTML,/rh-cover-placeholder/);
  assert.doesNotMatch(get('results').innerHTML,/>Sin foto del tramo</);
  assert.match(get('others').innerHTML,/O1/);
  assert.equal(drawn.length,3); assert.ok(drawn.some(m=>m.o.icon.html.includes('rh-map-other')));
  get('map-ideal-only').checked=true;get('map-ideal-only').handlers.change();
  assert.equal(drawn.length,2);assert.ok(drawn.every(m=>!m.o.icon.html.includes('rh-map-other')));
  get('map-ideal-only').checked=false;get('map-ideal-only').handlers.change();
  assert.equal(drawn.length,3);
  assert.equal(fits.at(-1),100000);
  const priorFits=fits.length;get('map-reset').handlers.click();assert.equal(fits.length,priorFits+1);assert.equal(get('map-ideal-only').checked,false);
  get('radius').value='50';get('radius').handlers.change();
  assert.equal(drawn.length,2);assert.equal(fits.at(-1),50000);
  get('radius').value='100';get('radius').handlers.change();
  assert.equal(drawn.length,3);assert.equal(fits.at(-1),100000);
  get('radius-slider').value='73';get('radius-slider').handlers.change();
  assert.equal(get('radius').value,'73');assert.equal(fits.at(-1),73000);
  get('radius').value='420';get('radius').handlers.change();
  assert.equal(get('radius-slider').value,'420');assert.equal(fits.at(-1),420000);
  get('radius').value='100';get('radius').handlers.change();
  assert.match(get('results').innerHTML,/target="_blank" rel="noopener">Ver ficha/);
  get('share-panel').hidden=true;get('share-toggle').handlers.click();
  assert.equal(get('share-panel').hidden,false);
  assert.match(get('share-url').value,/lat=40.80&lon=0.50/);
  assert.match(get('share-url').value,/grado=3&modo=familiar/);
  assert.match(get('share-message').value,/2 tramos/);
  assert.match(get('share-wa').href,/^https:\/\/wa.me/);
  get('share-message').value='Quedada de kayak';get('share-message').handlers.input();
  assert.match(decodeURIComponent(get('share-wa-web').href),/Quedada de kayak/);
  get('share-close').handlers.click();assert.equal(get('share-panel').hidden,true);
  for(const f of Object.values(fixture['/api/flow/levels'].tramos))f.l='reference';
  await get('refresh').handlers.click();
  assert.match(get('status').textContent,/0 opciones/);
  assert.equal(drawn.length,3);assert.ok(drawn.every(m=>m.o.icon.html.includes('rh-map-other')));
  assert.equal(get('map-reset').disabled,false);
 }finally{globalThis.setInterval=interval;}
});
