const story="https://packrafting.exposure.co/packrafters-en-espana-personas-y-proyectos", cdn="https://exposure.accelerator.net/production/photos/";
const articleRows=[
 ["david-casalprim","6984220","pjrlex85wc66x4809iyekafpsykkx2y8qu6s","David Casalprim. Foto · PlanetaPackraft","Retrato de ruta · 200 × 200"],
 ["ivan-casanovas","6984242","v3z9mjtrs6zoicjbs1ysjdxhwnrkj0khweeb","Iván y su método de plegado del packraft","Foto de actividad · 2000 × 900"],
 ["ivan-de-planeta-packraft","6984226","ptmcgiejb8kqf5yhmk8a5rx4fggzp645fil9","Iván Domínguez · PlanetaPackraft","Coincidencia editorial a revisar · 200 × 200"],
 ["rob-estivill","6984227","122gt0uorwkj10r7n4a9kyrbtcmn1cbz25ul","Foto · Mekong","Foto de acción · 150 × 150"],
 ["curro","6983992","p1p82semz8ddl0ts424wqumy3e0gttmyymv9","Curro González · Sobreescalada","Coincidencia editorial a revisar · 1440 × 960"],
 ["dirk-howing","6984284","t2rgvk5ktikaq59yz9tdgdbwr7jkz83cwxo6","Dirk en el río Moraca, Montenegro","Foto de ruta · 479 × 578","png"],
 ["carlos-izquierdo","6984228","2qb46479ugngr85u6kxvx9xcoavbc73n22xt","Foto · Perfil de autor en Blogger","Retrato · 220 × 196"],
 ["jose-mijares","6984230","gh7uanxplil3o4910rshogrlnbsioba4llcw","Foto · PlanetaPackraft","Retrato · 200 × 200"],
 ["luis-mora","6984259","0q2cg19z4sublzaqokd90cmngy5mwg9ygyf3","Sergi con Luis observando el rápido de la Lavadora","Foto compartida · 941 × 1255"],
 ["sergi-tur","6984259","0q2cg19z4sublzaqokd90cmngy5mwg9ygyf3","Sergi con Luis observando el rápido de la Lavadora","Foto compartida · 941 × 1255"],
 ["hilo-moreno","6984231","ywpzzix5eudy2l348zv0pzajd3dqstgr2le5","Hilo Moreno · Crédito no indicado","Retrato · 200 × 200"],
 ["edu-munoz","6984232","7ezmo8l3pqoqgywt1rx3vrhw617qoqdlomm5","Foto · PlanetaPackraft","Retrato · 200 × 200"]
];
export const editorial=Object.fromEntries(articleRows.map(([id,section,img,credit,detail,ext="jpg"])=>[id,{url:cdn+img+"/original."+ext+";resize(1400,_)."+ext+"?auto=webp",source:story+"#section-"+section,title:credit,detail,type:"article",credit}]));
// Editorial suggestions use only the published captions/context, not face matching.
export const portraitGuidance={
 "edu-munoz":{strength:"Recomendado",reason:"Retrato individual en primer plano, cara sonriente y encuadre casi cuadrado. La resolución original es limitada.",x:50,y:45,zoom:115,rank:5},
 "ivan-de-planeta-packraft":{strength:"Recomendado · revisar nombre",reason:"Primer plano individual en blanco y negro. Confirma la coincidencia entre el nombre de la hoja y la ficha editorial.",x:50,y:45,zoom:110,rank:4},
 "hilo-moreno":{strength:"Recomendado",reason:"Primer plano individual: el rostro ocupa buena parte del cuadro. Conserva el retrato original.",x:50,y:48,zoom:110,rank:5},
 "carlos-izquierdo":{strength:"Buena candidata",reason:"Retrato individual sonriente, con fondo de agua. La fuente es pequeña: mejor no inventar detalle facial.",x:50,y:40,zoom:115,rank:4},
 "jose-mijares":{strength:"Candidata con recorte",reason:"Retrato con un perro; prioriza la cara con el encuadre y revisa que no quede cortada.",x:50,y:40,zoom:115,rank:3},
 "david-casalprim":{strength:"Candidata con reservas",reason:"Retrato cuadrado en el agua; las gafas ocultan los ojos. Busca otro si quieres una cara más reconocible.",x:50,y:35,zoom:120,rank:2},
 "ivan-casanovas":{strength:"Propuesta provisional",reason:"La foto está vinculada a Iván por el pie editorial. Su cara ocupa una parte pequeña; prueba un recorte del lado izquierdo o busca un primer plano en los álbumes.",x:25,y:5,zoom:160,rank:2}
};
