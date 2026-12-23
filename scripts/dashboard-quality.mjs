// Solo indicadores calculados a partir de las fichas públicas; nunca filas, nombres, enlaces ni notas privadas.
export function buildDashboardQuality(sections) {
  const sourceKeys=['wikiloc','rivermap','eauxVives','eauxVivesSection','wwGuide','riverApp','trailCode','whitewaterGuidebook','bhWhiteWater','mayanWhitewater','topoDirk','riverGuru','kayakingSpain','kayakingSpainPdf','blog'];
  return {schema:1, sections:Object.fromEntries(sections.map(s=>{
    const l=s.links||{}, f=s.flow||{};
    return [s.id, {
      gps:!!s.track && ['gpx','wikiloc'].includes(String(s.track.source).toLowerCase()),
      gpx:!!(s.gpxId||s.publicGpx||s.storeGpx||l.gpx||l.bhWhiteWaterGpx||String(s.track?.source).toLowerCase()==='gpx'),
      kml:!!(s.kmlId||s.publicKml||l.kml),
      description:!!s.description, image:!!s.image,
      gallery:!!(s.gallery?.length||s.albums?.length||l.photos||l.photos2),
      duration:!!s.duration, grade:!!s.grade,
      source:!!(s.books?.length||sourceKeys.some(k=>l[k])),
      gauge:!!(f.gauge||f.gaugeUrl||f.station||f.stations?.length),
      ranges:!!f.ranges?.some(r=>['min','max','gmin','gmax'].some(k=>typeof r[k]==='number'&&Number.isFinite(r[k])))
    }];
  }))};
}

/** Indicadores de fichas públicas importadas, separados del catálogo propio y sin copiar textos ni notas. */
export function buildImportedDashboardQuality(sections) {
  const base=buildDashboardQuality(sections).sections;
  return {schema:1, sections:Object.fromEntries(sections.map(s=>{
    const f=s.flow||{}, refs=(f.references||[]).filter(r=>r.api && r.id);
    return [s.id,{...base[s.id],estimated:!!s.durationEst,graph:!!s.links?.rivermapGauge,
      reference:refs.length>0,directReference:refs.some(r=>r.direct===true),
      region:s.region||null,basin:s.basin||null,page:s.page||null}];
  }))};
}
