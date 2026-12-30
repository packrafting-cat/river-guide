// Zonas de los demás países (public/js/zonas-mundo.js): castellano | inglés | catalán | francés | italiano | polaco. Solo las que cambian; una casilla vacía deja el castellano.
const T = `
Provincias y territorios|Provinces and territories|Províncies i territoris|Provinces et territoires|Province e territori|Prowincje i terytoria
Cantones|Cantons|Cantons|Cantons|Cantoni|Kantony
Estados federados|Federal states|Estats federats|Länder|Stati federati|Kraje związkowe
Estados|States|Estats|États|Stati|Stany
Estados y territorios|States and territories|Estats i territoris|États et territoires|Stati e territori|Stany i terytoria
Condados|Counties|Comtats|Comtés|Contee|Hrabstwa
Distritos|Districts|Districtes|Districts|Distretti|Dystrykty
Municipios|Municipalities|Municipis|Municipalités|Comuni|Gminy
Voivodatos|Voivodeships|Voivodats|Voïvodies|Voivodati|Województwa
Prefecturas|Prefectures|Prefectures|Préfectures|Prefetture|Prefektury
Entidades|Entities|Entitats|Entités|Entità|Części składowe
Cantones y regiones|Cantons and regions|Cantons i regions|Cantons et régions|Cantoni e regioni|Kantony i regiony
Naciones|Nations|Nacions|Nations|Nazioni|Kraje
Condados y concejos|Counties and council areas|Comtats i consells|Comtés et council areas|Contee e council area|Hrabstwa i obszary administracyjne
Zonas de varios países|Areas across several countries|Zones de diversos països|Zones de plusieurs pays|Zone di più paesi|Obszary w kilku krajach
~Ver {n} más|See {n} more|Mostra’n {n} més|Voir {n} de plus|Vedi altri {n}|Pokaż jeszcze {n}
Dolomitas|Dolomites|Dolomites|Dolomites|Dolomiti|Dolomity
Apeninos|Apennines|Apenins|Apennins|Appennini|Apeniny
Triglav|Triglav|Triglav|Triglav|Tricorno|Triglav
Tatras|Tatras|Tatra|Tatras|Tatra|Tatry
Himalaya|Himalaya|Himàlaia|Himalaya|Himalaya|Himalaje
Patagonia|Patagonia|Patagònia|Patagonie|Patagonia|Patagonia
Isla Norte|North Island|Illa del Nord|Île du Nord|Isola del Nord|Wyspa Północna
Isla Sur|South Island|Illa del Sud|Île du Sud|Isola del Sud|Wyspa Południowa
Gran Cañón|Grand Canyon|Gran Canyó|Grand Canyon|Grand Canyon|Wielki Kanion
Cáucaso Norte|North Caucasus|Caucas Nord|Caucase du Nord|Caucaso settentrionale|Kaukaz Północny
Parque Nacional del Una|Una National Park|Parc Nacional de l’Una|Parc national de l’Una|Parco nazionale dell’Una|Park Narodowy Uny
Bosnia Central|Central Bosnia|Bòsnia Central|Bosnie centrale|Bosnia centrale|Bośnia Środkowa
Bosnia Oriental|Eastern Bosnia|Bòsnia Oriental|Bosnie orientale|Bosnia orientale|Bośnia Wschodnia
Herzegovina|Herzegovina|Hercegovina|Herzégovine|Erzegovina|Hercegowina
Federación de Bosnia y Herzegovina|Federation of Bosnia and Herzegovina|Federació de Bòsnia i Hercegovina|Fédération de Bosnie-et-Herzégovine|Federazione di Bosnia ed Erzegovina|Federacja Bośni i Hercegowiny
Cantón de Bosnia Central|Central Bosnia Canton|Cantó de Bòsnia Central|Canton de Bosnie centrale|Cantone della Bosnia centrale|Kanton Środkowobośniacki
Podrinje bosnio|Bosnian Podrinje|Podrinje bosnià|Podrinje bosnien|Podrinje bosniaco|Podrinje bośniackie
República Srpska|Republika Srpska|República Srpska|République serbe de Bosnie|Repubblica Serba|Republika Serbska
Irlanda del Norte|Northern Ireland|Irlanda del Nord|Irlande du Nord|Irlanda del Nord|Irlandia Północna
Perth y Kinross|Perth and Kinross|Perth i Kinross|Perth and Kinross|Perth and Kinross|Perth and Kinross
Argyll y Bute|Argyll and Bute|Argyll i Bute|Argyll and Bute|Argyll e Bute|Argyll and Bute
Dumfries y Galloway|Dumfries and Galloway|Dumfries i Galloway|Dumfries and Galloway|Dumfries e Galloway|Dumfries and Galloway
Edimburgo|Edinburgh|Edimburg|Édimbourg|Edimburgo|Edynburg
Islas Shetland|Shetland Islands|Illes Shetland|Îles Shetland|Isole Shetland|Szetlandy
Hébridas Exteriores|Outer Hebrides|Hèbrides Exteriors|Hébrides extérieures|Ebridi Esterne|Hebrydy Zewnętrzne
Gran Mánchester|Greater Manchester|Gran Manchester|Grand Manchester|Grande Manchester|Wielki Manchester
Yorkshire del Norte|North Yorkshire|Yorkshire del Nord|Yorkshire du Nord|North Yorkshire|North Yorkshire
Yorkshire del Oeste|West Yorkshire|Yorkshire de l’Oest|Yorkshire de l’Ouest|West Yorkshire|West Yorkshire
Tyne y Wear|Tyne and Wear|Tyne i Wear|Tyne and Wear|Tyne and Wear|Tyne and Wear
Condado de Londonderry|County Londonderry|Comtat de Londonderry|Comté de Londonderry|Contea di Londonderry|Hrabstwo Londonderry
Cornualles|Cornwall|Cornualla|Cornouailles|Cornovaglia|Kornwalia
Cantón del Jura|Canton of Jura|Cantó del Jura|Canton du Jura|Canton Giura|Kanton Jura
Lucerna|Lucerne|Lucerna|Lucerne|Lucerna|Lucerna
Grisones|Graubünden|Grisons|Grisons|Grigioni|Gryzonia
Valais|Valais|Valais|Valais|Vallese|Valais
Tesino|Ticino|Ticino|Tessin|Ticino|Ticino
San Galo|St. Gallen|Sankt Gallen|Saint-Gall|San Gallo|Sankt Gallen
Turgovia|Thurgau|Turgòvia|Thurgovie|Turgovia|Turgowia
Schwyz|Schwyz|Schwyz|Schwytz|Svitto|Schwyz
Friburgo|Fribourg|Friburg|Fribourg|Friburgo|Fryburg
Basilea-Campiña|Basel-Landschaft|Basilea-Camp|Bâle-Campagne|Basilea Campagna|Bazylea-Okręg
Basilea-Ciudad|Basel-Stadt|Basilea-Ciutat|Bâle-Ville|Basilea Città|Bazylea-Miasto
Appenzell Rodas Exteriores|Appenzell Ausserrhoden|Appenzell Ausserrhoden|Appenzell Rhodes-Extérieures|Appenzello Esterno|Appenzell Ausserrhoden
Appenzell Rodas Interiores|Appenzell Innerrhoden|Appenzell Innerrhoden|Appenzell Rhodes-Intérieures|Appenzello Interno|Appenzell Innerrhoden
Zúrich|Zurich|Zúric|Zurich|Zurigo|Zurych
Zug|Zug|Zug|Zoug|Zugo|Zug
Glaris|Glarus|Glarus|Glaris|Glarona|Glarus
Argovia|Aargau|Argòvia|Argovie|Argovia|Argowia
Nidwalden|Nidwalden|Nidwalden|Nidwald|Nidvaldo|Nidwalden
Obwalden|Obwalden|Obwalden|Obwald|Obvaldo|Obwalden
Ginebra|Geneva|Ginebra|Genève|Ginevra|Genewa
Soleura|Solothurn|Solothurn|Soleure|Soletta|Solura
Alta Carniola|Upper Carniola|Alta Carniola|Haute-Carniole|Alta Carniola|Górna Kraina
Goriška|Goriška|Goriška|Goriška|Goriziano sloveno|Goriška
Eslovenia Central|Central Slovenia|Eslovènia Central|Slovénie centrale|Slovenia centrale|Słowenia Środkowa
Eslovenia Sudoriental|Southeast Slovenia|Eslovènia Sud-oriental|Slovénie du Sud-Est|Slovenia sudorientale|Słowenia Południowo-Wschodnia
Carniola Interior-Karst|Inner Carniola–Karst|Carniola Interior-Carst|Carniole-Intérieure-Karst|Carniola Interna-Carso|Kraina Wewnętrzna-Kras
Escania|Skåne|Escània|Scanie|Scania|Skania
Upsala|Uppsala|Uppsala|Uppsala|Uppsala|Uppsala
Ostrobotnia del Norte|North Ostrobothnia|Ostrobòtnia del Nord|Ostrobotnie du Nord|Ostrobotnia settentrionale|Ostrobotnia Północna
Ostrobotnia del Sur|South Ostrobothnia|Ostrobòtnia del Sud|Ostrobotnie du Sud|Ostrobotnia meridionale|Ostrobotnia Południowa
Carelia del Norte|North Karelia|Carèlia del Nord|Carélie du Nord|Carelia settentrionale|Karelia Północna
Savonia del Norte|North Savo|Savònia del Nord|Savonie du Nord|Savo settentrionale|Sawonia Północna
Savonia del Sur|South Savo|Savònia del Sud|Savonie du Sud|Savo meridionale|Sawonia Południowa
Finlandia Propia|Southwest Finland|Finlàndia Pròpia|Finlande du Sud-Ouest|Finlandia Propria|Finlandia Właściwa
Beni Mellal-Jenifra|Béni Mellal-Khénifra|Beni Mellal-Khénifra|Béni Mellal-Khénifra|Béni Mellal-Khénifra|Beni Mellal-Chenifra
Epiro|Epirus|Epir|Épire|Epiro|Epir
Macedonia Occidental|Western Macedonia|Macedònia Occidental|Macédoine-Occidentale|Macedonia Occidentale|Macedonia Zachodnia
Peloponeso|Peloponnese|Peloponès|Péloponnèse|Peloponneso|Peloponez
Grecia Central|Central Greece|Grècia Central|Grèce-Centrale|Grecia Centrale|Grecja Środkowa
Grecia Occidental|Western Greece|Grècia Occidental|Grèce-Occidentale|Grecia Occidentale|Grecja Zachodnia
Tesalia|Thessaly|Tessàlia|Thessalie|Tessaglia|Tesalia
Macedonia Oriental y Tracia|Eastern Macedonia and Thrace|Macedònia Oriental i Tràcia|Macédoine-Orientale-et-Thrace|Macedonia Orientale e Tracia|Macedonia Wschodnia i Tracja
Piamonte|Piedmont|Piemont|Piémont|Piemonte|Piemont
Valle de Aosta|Aosta Valley|Vall d’Aosta|Vallée d’Aoste|Valle d’Aosta|Dolina Aosty
Toscana|Tuscany|Toscana|Toscane|Toscana|Toskania
Trentino-Alto Adigio|Trentino-Alto Adige|Trentino-Tirol del Sud|Trentin-Haut-Adige|Trentino-Alto Adige|Trydent-Górna Adyga
Trento|Trento|Trento|Trente|Trento|Trydent
Lombardía|Lombardy|Llombardia|Lombardie|Lombardia|Lombardia
Véneto|Veneto|Vèneto|Vénétie|Veneto|Wenecja Euganejska
Friuli-Venecia Julia|Friuli-Venezia Giulia|Friül-Venècia Júlia|Frioul-Vénétie Julienne|Friuli-Venezia Giulia|Friuli-Wenecja Julijska
Emilia-Romaña|Emilia-Romagna|Emília-Romanya|Émilie-Romagne|Emilia-Romagna|Emilia-Romania
Liguria|Liguria|Ligúria|Ligurie|Liguria|Liguria
Campania|Campania|Campània|Campanie|Campania|Kampania
Basilicata|Basilicata|Basilicata|Basilicate|Basilicata|Basilicata
Calabria|Calabria|Calàbria|Calabre|Calabria|Kalabria
Abruzos|Abruzzo|Abruços|Abruzzes|Abruzzo|Abruzja
Lacio|Lazio|Laci|Latium|Lazio|Lacjum
Marcas|Marche|Marques|Marches|Marche|Marche
Umbría|Umbria|Úmbria|Ombrie|Umbria|Umbria
Turín|Turin|Torí|Turin|Torino|Turyn
Génova|Genoa|Gènova|Gênes|Genova|Genua
Savona|Savona|Savona|Savone|Savona|Savona
Módena|Modena|Mòdena|Modène|Modena|Modena
Piacenza|Piacenza|Piacenza|Plaisance|Piacenza|Piacenza
Parma|Parma|Parma|Parme|Parma|Parma
Reggio Emilia|Reggio Emilia|Reggio de l’Emília|Reggio d’Émilie|Reggio Emilia|Reggio Emilia
Florencia|Florence|Florència|Florence|Firenze|Florencja
Rávena|Ravenna|Ravenna|Ravenne|Ravenna|Rawenna
Bolonia|Bologna|Bolonya|Bologne|Bologna|Bolonia
Bérgamo|Bergamo|Bèrgam|Bergame|Bergamo|Bergamo
Mantua|Mantua|Màntua|Mantoue|Mantova|Mantua
Pésaro y Urbino|Pesaro and Urbino|Pesaro i Urbino|Pesaro et Urbino|Pesaro e Urbino|Pesaro i Urbino
Siena|Siena|Siena|Sienne|Siena|Siena
Pisa|Pisa|Pisa|Pise|Pisa|Piza
Verona|Verona|Verona|Vérone|Verona|Werona
Vicenza|Vicenza|Vicenza|Vicence|Vicenza|Vicenza
Roma|Rome|Roma|Rome|Roma|Rzym
Tirol|Tyrol|Tirol|Tyrol|Tirolo|Tyrol
Salzburgo|Salzburg|Salzburg|Salzbourg|Salisburghese|Salzburg
Estiria|Styria|Estíria|Styrie|Stiria|Styria
Carintia|Carinthia|Caríntia|Carinthie|Carinzia|Karyntia
Alta Austria|Upper Austria|Alta Àustria|Haute-Autriche|Alta Austria|Górna Austria
Baja Austria|Lower Austria|Baixa Àustria|Basse-Autriche|Bassa Austria|Dolna Austria
Baden-Wurtemberg|Baden-Württemberg|Baden-Württemberg|Bade-Wurtemberg|Baden-Württemberg|Badenia-Wirtembergia
Turingia|Thuringia|Turíngia|Thuringe|Turingia|Turyngia
Sajonia|Saxony|Saxònia|Saxe|Sassonia|Saksonia
Baja Sajonia|Lower Saxony|Baixa Saxònia|Basse-Saxe|Bassa Sassonia|Dolna Saksonia
Renania-Palatinado|Rhineland-Palatinate|Renània-Palatinat|Rhénanie-Palatinat|Renania-Palatinato|Nadrenia-Palatynat
Split-Dalmacia|Split-Dalmatia|Split-Dalmàcia|Split-Dalmatie|Spalatino-Dalmata|Splicko-dalmatyńska
Istria|Istria|Ístria|Istrie|Istria|Istria
Oregón|Oregon|Oregon|Oregon|Oregon|Oregon
Virginia Occidental|West Virginia|Virgínia de l’Oest|Virginie-Occidentale|Virginia Occidentale|Wirginia Zachodnia
Virginia|Virginia|Virgínia|Virginie|Virginia|Wirginia
Misuri|Missouri|Missouri|Missouri|Missouri|Missouri
Nueva York|New York|Nova York|New York|New York|Nowy Jork
California|California|Califòrnia|Californie|California|Kalifornia
Carolina del Norte|North Carolina|Carolina del Nord|Caroline du Nord|Carolina del Nord|Karolina Północna
Pensilvania|Pennsylvania|Pennsilvània|Pennsylvanie|Pennsylvania|Pensylwania
Georgia (EE. UU.)|Georgia (USA)|Geòrgia (EUA)|Géorgie (États-Unis)|Georgia (USA)|Georgia (USA)
Nuevo Hampshire|New Hampshire|Nou Hampshire|New Hampshire|New Hampshire|New Hampshire
Washington|Washington|Washington|Washington (État)|Washington|Waszyngton
Racha-Lechkhumi y Kvemo Svaneti|Racha-Lechkhumi and Kvemo Svaneti|Ratxa-Letxkhumi i Kvemo Svaneti|Ratcha-Letchkhoumie et Basse Svanétie|Racha-Lechkhumi e Kvemo Svaneti|Racza-Leczchumi i Dolna Swanetia
Samegrelo-Zemo Svaneti|Samegrelo-Zemo Svaneti|Samegrelo-Zemo Svaneti|Mingrélie-et-Haute-Svanétie|Samegrelo-Zemo Svaneti|Megrelia-Górna Swanetia
Imereti|Imereti|Imerètia|Iméréthie|Imerezia|Imeretia
Adjara|Adjara|Adjària|Adjarie|Agiaria|Adżaria
Guria|Guria|Gúria|Gourie|Guria|Guria
Samtskhe-Javakheti|Samtskhe-Javakheti|Samtskhé-Javakhétia|Samtskhé-Djavakhétie|Samtskhe-Javakheti|Samcche-Dżawachetia
Kvemo Kartli|Kvemo Kartli|Kvemo Kartli|Basse Kartlie|Kvemo Kartli|Dolna Kartlia
Kajetia|Kakheti|Kakhètia|Kakhétie|Cachezia|Kachetia
Mtsjeta-Mtianeti|Mtskheta-Mtianeti|Mtskheta-Mtianeti|Mtskheta-Mtianétie|Mtskheta-Mtianeti|Mccheta-Mtianetia
Abjasia|Abkhazia|Abkhàzia|Abkhazie|Abcasia|Abchazja
Distrito de Belice|Belize District|Districte de Belize|District de Belize|Distretto di Belize|Dystrykt Belize
Toledo (Belice)|Toledo (Belize)|Toledo (Belize)|Toledo (Belize)|Toledo (Belize)|Toledo (Belize)
Pilsen|Plzeň|Pilsen|Plzeň|Plzeň|Pilzno
Moravia-Silesia|Moravia-Silesia|Moràvia-Silèsia|Moravie-Silésie|Moravia-Slesia|Morawy-Śląsk
Bohemia Central|Central Bohemia|Bohèmia Central|Bohême-Centrale|Boemia Centrale|Czechy Środkowe
Bohemia Meridional|South Bohemia|Bohèmia Meridional|Bohême-du-Sud|Boemia Meridionale|Czechy Południowe
Karlovy Vary|Karlovy Vary|Karlovy Vary|Karlovy Vary|Karlovy Vary|Karlowe Wary
Olomouc|Olomouc|Olomouc|Olomouc|Olomouc|Ołomuniec
Baja Silesia|Lower Silesia|Baixa Silèsia|Basse-Silésie|Bassa Slesia|Dolnośląskie
Pequeña Polonia|Lesser Poland|Petita Polònia|Petite-Pologne|Piccola Polonia|Małopolskie
Silesia|Silesia|Silèsia|Silésie|Slesia|Śląskie
Subcarpacia|Subcarpathia|Subcarpàcia|Basses-Carpates|Precarpazi|Podkarpackie
Los Ríos (Ecuador)|Los Ríos (Ecuador)|Los Ríos (Equador)|Los Ríos (Équateur)|Los Ríos (Ecuador)|Los Ríos (Ekwador)
Los Ríos (Chile)|Los Ríos (Chile)|Los Ríos (Xile)|Los Ríos (Chili)|Los Ríos (Cile)|Los Ríos (Chile)
Amazonas (Perú)|Amazonas (Peru)|Amazonas (Perú)|Amazonas (Pérou)|Amazonas (Perù)|Amazonas (Peru)
Región Metropolitana|Santiago Metropolitan Region|Regió Metropolitana|Région métropolitaine de Santiago|Regione Metropolitana|Region Metropolitalny
República de Altái|Altai Republic|República de l’Altai|République de l’Altaï|Repubblica dell’Altaj|Republika Ałtaju
Krai de Altái|Altai Krai|Territori de l’Altai|Kraï de l’Altaï|Territorio dell’Altaj|Kraj Ałtajski
Óblast de Moscú|Moscow Oblast|Província de Moscou|Oblast de Moscou|Oblast’ di Mosca|Obwód moskiewski
Moscú|Moscow|Moscou|Moscou|Mosca|Moskwa
Karacháyevo-Cherkesia|Karachay-Cherkessia|Karatxai-Txerkèssia|Karatchaïévo-Tcherkessie|Karačaj-Circassia|Karaczajo-Czerkiesja
Kabardino-Balkaria|Kabardino-Balkaria|Kabardino-Balkària|Kabardino-Balkarie|Cabardino-Balcaria|Kabardo-Bałkaria
Krasnodar|Krasnodar|Krasnodar|Krasnodar|Krasnodar|Kraj Krasnodarski
Osetia del Norte|North Ossetia|Ossètia del Nord|Ossétie-du-Nord|Ossezia Settentrionale|Osetia Północna
Daguestán|Dagestan|Daguestan|Daghestan|Daghestan|Dagestan
Ingusetia|Ingushetia|Ingúixia|Ingouchie|Inguscezia|Inguszetia
Adigueya|Adygea|Adiguèsia|Adyguée|Adighezia|Adygeja
Múrmansk|Murmansk|Múrmansk|Mourmansk|Murmansk|Murmańsk
Carelia|Karelia|Carèlia|Carélie|Carelia|Karelia
Leningrado|Leningrad|Leningrad|Léningrad|Leningrado|Leningrad
San Petersburgo|Saint Petersburg|Sant Petersburg|Saint-Pétersbourg|San Pietroburgo|Petersburg
Kaliningrado|Kaliningrad|Kaliningrad|Kaliningrad|Kaliningrad|Kaliningrad
Buriatia|Buryatia|Buriàtia|Bouriatie|Buriazia|Buriacja
Bashkortostán|Bashkortostan|Baixkíria|Bachkirie|Baschiria|Baszkiria
Vladímir|Vladimir|Vladímir|Vladimir|Vladimir|Włodzimierz
Uliánovsk|Ulyanovsk|Uliànovsk|Oulianovsk|Ul’janovsk|Uljanowsk
Vorónezh|Voronezh|Vorónej|Voronej|Voronež|Woroneż
Riazán|Ryazan|Riazan|Riazan|Rjazan’|Riazań
Janti-Mansi|Khanty-Mansi|Khanti-Mansi|Khantys-Mansis|Chanty-Mansi|Chanty-Mansyjsk
Ivánovo|Ivanovo|Ivànovo|Ivanovo|Ivanovo|Iwanowo
Cheliábinsk|Chelyabinsk|Txeliàbinsk|Tcheliabinsk|Čeljabinsk|Czelabińsk
Nizhni Nóvgorod|Nizhny Novgorod|Nijni Nóvgorod|Nijni Novgorod|Nižnij Novgorod|Niżny Nowogród
Oremburgo|Orenburg|Orenburg|Orenbourg|Orenburg|Orenburg
Sarátov|Saratov|Saràtov|Saratov|Saratov|Saratów
Kírov|Kirov|Kírov|Kirov|Kirov|Kirow
Jakasia|Khakassia|Khakàssia|Khakassie|Chakassia|Chakasja
Bélgorod|Belgorod|Bélgorod|Belgorod|Belgorod|Biełgorod
Primorie|Primorye|Primórie|Primorié|Litorale|Kraj Nadmorski
Volgogrado|Volgograd|Volgograd|Volgograd|Volgograd|Wołgograd
Lípetsk|Lipetsk|Lípetsk|Lipetsk|Lipeck|Lipieck
Mordovia|Mordovia|Mordòvia|Mordovie|Mordovia|Mordowia
Rostov|Rostov|Rostov|Rostov|Rostov|Rostów
Columbia Británica|British Columbia|Colúmbia Britànica|Colombie-Britannique|Columbia Britannica|Kolumbia Brytyjska
Quebec|Quebec|Quebec|Québec|Québec|Quebec
Terranova y Labrador|Newfoundland and Labrador|Terranova i Labrador|Terre-Neuve-et-Labrador|Terranova e Labrador|Nowa Fundlandia i Labrador
Nuevo Brunswick|New Brunswick|Nova Brunsvic|Nouveau-Brunswick|Nuovo Brunswick|Nowy Brunszwik
Dublín|Dublin|Dublín|Dublin|Dublino|Dublin
Gilgit-Baltistán|Gilgit-Baltistan|Gilgit-Baltistan|Gilgit-Baltistan|Gilgit-Baltistan|Gilgit-Baltistan
Tasmania|Tasmania|Tasmània|Tasmanie|Tasmania|Tasmania
Australia Meridional|South Australia|Austràlia Meridional|Australie-Méridionale|Australia Meridionale|Australia Południowa
Nueva Gales del Sur|New South Wales|Nova Gal·les del Sud|Nouvelle-Galles du Sud|Nuovo Galles del Sud|Nowa Południowa Walia
Sumatra del Norte|North Sumatra|Sumatra del Nord|Sumatra du Nord|Sumatra settentrionale|Sumatra Północna
Java Occidental|West Java|Java Occidental|Java occidental|Giava Occidentale|Jawa Zachodnia
Zakarpatia|Zakarpattia|Transcarpàcia|Transcarpatie|Transcarpazia|Zakarpacie
Leópolis|Lviv|Lviv|Lviv|Leopoli|Lwów
Volyn|Volyn|Volínia|Volhynie|Volinia|Wołyń
Chahar Mahal y Bajtiari|Chaharmahal and Bakhtiari|Chahar Mahal i Bakhtiari|Tchaharmahal-et-Bakhtiari|Chahar Mahal e Bakhtiari|Czahar Mahal wa Bachtijari
Cabo Oriental|Eastern Cape|Cap Oriental|Cap-Oriental|Capo Orientale|Prowincja Przylądkowa Wschodnia
Estado Libre|Free State|Estat Lliure|État-Libre|Free State|Wolne Państwo
Distritos bajo subordinación republicana|Districts of Republican Subordination|Districtes de subordinació republicana|Districts de subordination républicaine|Distretti di subordinazione repubblicana|Rejony wydzielone republiki
Alto Badajshán|Gorno-Badakhshan|Alt Badakhxan|Haut-Badakhchan|Gorno-Badachšan|Górski Badachszan
Kazajistán Oriental|East Kazakhstan|Kazakhstan Oriental|Kazakhstan-Oriental|Kazakistan Orientale|Kazachstan Wschodni
Issyk-Kul|Issyk-Kul|Issik-Kul|Yssykköl|Yssykköl|Issyk-Kul
`;
export default T.trim().split('\n').map((l) => l.split('|'));
