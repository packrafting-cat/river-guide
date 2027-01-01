/** /aviso-legal/: quién está detrás de la guía (artículo 10 de la LSSI). Los datos los usa también /privacidad/. Traducciones en i18n/privacidad.mjs. */
export const OWNER = {
  name: 'ASOCIACIÓN PACKRAFTING CAT', nif: 'G24741274', rna: '632266', mail: 'info@packrafting.cat',
  address: 'C/ Alcanyiz, 26, 4.º 2.ª, 43500 Tortosa (Tarragona)', // domicilio social: estatutos, art. 5, y Registro Nacional de Asociaciones
};
export const LEGAL_TITLE = 'Aviso legal', LEGAL_LEAD = 'Quién está detrás de The River Guide y en qué condiciones se usa.', LEGAL_DESC = 'Titular de The River Guide by Packrafting.cat, datos de contacto y condiciones de uso.';
const mail = `<a href="mailto:${OWNER.mail}">${OWNER.mail}</a>`;
/** Datos del titular. */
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
  ['Normas para participar', [
    'Publica lo que ayude a otras personas a remar: datos del río, fotos tuyas y opiniones con respeto.',
    'No se admiten insultos, acoso, odio, violencia, contenido sexual, nada que ponga en peligro a menores, datos privados de otras personas, publicidad, engaños ni nada ilegal.',
    'Envía solo lo que sea tuyo o tengas permiso para publicar.',
    'Si ves algo que no debería estar, dínoslo en <a href="/denunciar/">Denunciar contenido</a> o escríbenos. Lo revisamos y, si incumple estas normas, lo quitamos.',
    'En las quedadas también puedes bloquear a una persona: dejáis de ver lo que convoca y escribe la otra.',
    'Podemos retirar lo que incumpla estas normas y cerrar la cuenta de quien no las respete.',
  ], 'normas'],
];
/** /borrar-cuenta/: lo pide Google Play para poder borrar la cuenta sin tener la app. Lo que se borra lo hace deleteAccount (functions/_lib/accounts.js). */
export const DELETE_TITLE = 'Borrar tu cuenta', DELETE_LEAD = 'Cómo borrar tu cuenta de The River Guide, la app de Packrafting.cat, y qué pasa con tus datos.', DELETE_DESC = 'Cómo borrar tu cuenta de The River Guide by Packrafting.cat y tus datos, desde la app, desde la web o por email.';
export const deleteMain = () => `<main class="wrap idx prv">
    <section class="sect"><h2>Bórrala tú, al momento</h2><ol><li>Abre «Mi guía» y entra en tu cuenta.</li><li>En «Tu cuenta», abre «Dispositivos y recuperación» y después «Borrar mi cuenta».</li><li>Pulsa «Borrar mi cuenta para siempre» y confirma.</li></ol><p><a class="btn primary" href="/mi/#cuenta">Ir a mi cuenta</a></p></section>
    <section class="sect"><h2>Si no puedes entrar, pídenoslo</h2><p>Escríbenos desde el email de tu cuenta y dinos tu nombre o alias. No hace falta tener la app ni dar un motivo. Te respondemos en un mes como máximo.</p><p><a class="btn" href="mailto:${OWNER.mail}?subject=${encodeURIComponent('Borrar mi cuenta de The River Guide')}">Pedirlo por email</a> <span translate="no">${OWNER.mail}</span></p></section>
    <section class="sect"><h2>Qué se borra</h2><ul><li>Tu nombre, tu email y tus dispositivos.</li><li>Tus fotos privadas, votos, favoritos y listas.</li><li>Las propuestas de fotos o de perfil que estén sin revisar.</li><li>Las quedadas que tengas convocadas se cancelan.</li></ul></section>
    <section class="sect"><h2>Qué se queda</h2><ul><li>Lo que ya has aportado a la guía, como comentarios, valoraciones, descensos y rutas, se queda sin tu nombre.</li><li>Una huella de tu dirección IP, usada para frenar abusos, se borra como mucho al cabo de una semana.</li><li>Si eres socio, tus datos de alta en la asociación no dependen de esta cuenta. Escríbenos si también quieres borrarlos.</li></ul><p>¿Solo quieres borrar una parte, como una foto o un comentario? Escríbenos y la quitamos sin borrar tu cuenta.</p></section>
    <section class="sect"><h2>Más información</h2><ul><li><a href="/privacidad/">Privacidad</a></li><li><a href="/aviso-legal/">Aviso legal</a></li></ul></section>
  </main>

  `;
/** /denunciar/: un solo sitio para denunciar cualquier contenido, enlazado en el pie. Motivos: los de public/js/denuncia.js. */
const WHY = [['insulto', 'Insultos o acoso'], ['sexual', 'Contenido sexual'], ['violencia', 'Odio o violencia'], ['privado', 'Datos privados de alguien'], ['spam', 'Publicidad o engaño'], ['falso', 'Información falsa o peligrosa'], ['otro', 'Otro motivo']];
export const REPORT_TITLE = 'Denunciar contenido', REPORT_LEAD = 'Una foto, un comentario, un aviso, una ficha o una persona: si algo no debería estar en la guía, dínoslo aquí.', REPORT_DESC = 'Formulario para denunciar cualquier contenido o persona de The River Guide by Packrafting.cat.';
export const reportMain = () => `<main class="wrap idx prv">
    <form class="dn-form" id="denunciar" novalidate>
      <label><span>¿Qué pasa?</span><select name="why"><option value="">Elige un motivo</option>${WHY.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label><span>¿Qué quieres denunciar?</span><textarea name="what" rows="4" maxlength="1000" placeholder="Por ejemplo: el comentario de… o la segunda foto"></textarea></label>
      <label><span>Página donde está (opcional)</span><input type="text" name="where" maxlength="400" inputmode="url" autocomplete="off" placeholder="Pega el enlace o escribe el río y el tramo"></label>
      <input name="web" class="dn-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="note"><span>Lo revisa el equipo de la guía. No diremos quién lo ha denunciado.</span> <a href="/aviso-legal/#normas">Normas para participar</a></p>
      <p><button type="submit" class="btn primary">Enviar</button></p>
      <p class="dn-msg" role="status"></p>
    </form>
    <p class="note"><span>¿Prefieres escribirnos?</span> <a href="mailto:${OWNER.mail}" translate="no">${OWNER.mail}</a></p>
  </main>

  `;
export const legalMain = () => `<main class="wrap idx prv">
    <section class="sect"><h2>Titular</h2>${ownerHtml()}</section>
    ${SECTIONS.map(([h, items, id]) => `<section class="sect"${id ? ` id="${id}"` : ''}><h2>${h}</h2><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></section>`).join('\n    ')}
    <section class="sect"><h2>Más información</h2><ul><li><a href="/privacidad/">Privacidad</a></li><li><a href="/borrar-cuenta/">Borrar tu cuenta</a></li><li><a href="/fuentes/">Fuentes</a></li></ul></section>
  </main>

  `;
