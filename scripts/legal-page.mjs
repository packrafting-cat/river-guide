/** /aviso-legal/: quién está detrás de la guía (artículo 10 de la LSSI). Los datos los usa también /privacidad/. Traducciones en i18n/privacidad.mjs. */
export const OWNER = {
  name: 'ASOCIACIÓN PACKRAFTING CAT', nif: 'G24741274', rna: '632266', mail: 'info@packrafting.cat',
  address: '', // PENDIENTE: domicilio de la asociación. Es obligatorio: no publicar esta página sin él (scripts/legal.test.mjs lo comprueba).
};
export const LEGAL_TITLE = 'Aviso legal', LEGAL_LEAD = 'Quién está detrás de The River Guide y en qué condiciones se usa.', LEGAL_DESC = 'Titular de The River Guide by Packrafting.cat, datos de contacto y condiciones de uso.';
const mail = `<a href="mailto:${OWNER.mail}">${OWNER.mail}</a>`;
/** Datos del titular. Sin domicilio no se inventa nada: la línea no sale. */
export const ownerHtml = (o = OWNER, email = true) => `<ul><li translate="no">${o.name}</li><li>NIF ${o.nif}</li><li><span>Registro Nacional de Asociaciones:</span> ${o.rna}</li>${o.address ? `<li><span>Domicilio:</span> <span translate="no">${o.address}</span></li>` : ''}${email ? `<li><span>Email:</span> ${mail}</li>` : ''}</ul>`;
const SECTIONS = [
  ['Uso de la guía', [
    'La guía es gratuita y se puede consultar sin cuenta.',
    'La información es orientativa y puede tener errores o haber cambiado. Un río cambia con el caudal, las crecidas y los obstáculos: compruébalo siempre sobre el terreno.',
    'Cada persona decide si baja un tramo según su nivel, su equipo y las condiciones de ese día.',
  ]],
  ['Contenidos y licencias', [
    'Cada fuente conserva sus derechos y su licencia. Están todas en la página de fuentes.',
    'Si crees que algo de la guía usa contenido tuyo sin permiso, escríbenos y lo revisamos.',
    'Los enlaces llevan a webs de otras personas o entidades, que responden de su contenido.',
  ]],
];
export const legalMain = () => `<main class="wrap idx prv">
    <section class="sect"><h2>Titular</h2>${ownerHtml()}</section>
    ${SECTIONS.map(([h, items]) => `<section class="sect"><h2>${h}</h2><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></section>`).join('\n    ')}
    <section class="sect"><h2>Más información</h2><ul><li><a href="/privacidad/">Privacidad</a></li><li><a href="/fuentes/">Fuentes</a></li></ul></section>
  </main>

  `;
