/**
 * /privacidad/: qué datos trata la guía. Tiene que decir lo que hace el código: si se guarda algo nuevo, se cambia aquí
 * y se pone la fecha. Cada texto va entero en su etiqueta, sin negritas dentro, para que se traduzca (i18n/privacidad.mjs).
 */
import { OWNER, ownerHtml } from './legal-page.mjs';

export const UPDATED = '02/01/2027';
const MAIL = `<a href="mailto:${OWNER.mail}">${OWNER.mail}</a>`;

export const SECTIONS = [
  ['Lo esencial', [
    'Puedes usar toda la guía sin cuenta y sin darnos ningún dato.',
    'No vendemos datos, no ponemos anuncios y no te seguimos por otras webs.',
    'Lo que envías se revisa antes de publicarse. Con tu cuenta, tus valoraciones, votos y avisos de peligro salen al momento; los avisos, como «sin confirmar» y sin decir quién los envía.',
    'Puedes pedirnos en cualquier momento que quitemos tu nombre o tus datos.',
  ]],
  ['Qué guardamos y para qué', [
    'Lo que envías: valoraciones, comentarios, correcciones, descensos, avisos de peligro, rutas, GPX y fotos. Sirve para mejorar la guía. Revisa que un GPX no empiece en tu casa.',
    'Si subes fotos sin tener cuenta @packrafting.cat, se guardan en el Drive de la guía. Salen cuando el equipo las revisa, y se ve una copia sin la ubicación ni los datos de la cámara. Los originales no se comparten.',
    'Tu nombre o alias, si lo escribes. Si aportas una ruta nueva, sale como autor en su ficha. En los demás agradecimientos solo sale si marcas la casilla.',
    'Las preguntas que te hace el equipo sobre una ruta que has enviado y lo que respondes. Solo las ve el equipo y se borran al cabo de un año.',
    'Tu email, si lo escribes al enviar algo. Solo lo ve el equipo. Lo usamos para preguntarte dudas y, si el formulario lo dice, para avisarte cuando aprobemos tu propuesta.',
    'Los nombres de quienes te acompañaron en un descenso. Solo se publican los de quienes ya tienen ficha de compañero; los demás se cuentan sin nombrarlos. Si tienen cuenta, les avisamos de que los han apuntado y de quién lo ha hecho, si eligió salir con su nombre.',
    'Si participas en una compra conjunta, guardamos tu nombre, lo que pides y si has pagado y recogido lo tuyo. Tu nombre y tu pedido los ven las demás personas de esa compra, salvo que elijas no enseñar tu nombre. Quien organiza la compra lo ve todo, y al proveedor le llega la lista sin nombres.',
    'Un identificador al azar de tu navegador, guardado cifrado, para que puedas ver tus aportaciones en «Mi guía».',
    'Tus paladas en el Remanso. Solo se ve cuántas hay.',
    'Si denuncias un contenido, lo que escribes. No guardamos quién lo envía. En las quedadas, también a quién has bloqueado: no se lo decimos.',
    'Si dejas tu email al decir «Yo también estuve», lo guardamos cifrado para acabar tu cuenta. Si no la acabas, te lo recordamos una sola vez y lo borramos, como mucho, a las tres semanas.',
    'Una huella de tu dirección IP al enviar algo, para frenar abusos. Se borra automáticamente al cabo de una semana.',
    'Si llegan muchos envíos sin cuenta a la vez, los que pasan del tope se guardan aparte hasta que el equipo los mira, como mucho 30 días.',
    'Si activas los avisos, la dirección técnica que da tu navegador para enviártelos y qué tramos sigues. Se borra al desactivarlos o cuando deja de funcionar.',
    'Los avisos personales de la campana, como los de un tramo que sigues o una aportación aceptada. Los guardamos tres meses, unidos a tu cuenta si has entrado con ella.',
    'Si quien convoca una quedada, o el equipo, te añade a ella, te avisamos en la campana, por push y por email. Puedes salir con «No voy», y el email se quita en «Mi guía».',
    'Quedadas: los días que convocas o a los que te apuntas, y lo que escribas sobre el punto de encuentro, coches y material. El río, el día y el nivel los ve cualquiera; el punto de encuentro, solo quien se apunta; tu nombre y el resto, quien tiene cuenta. El punto de encuentro, las notas, los coches y el material se borran 30 días después. En «Tengo ganas de remar» tus fechas y tu zona las ven los socios hasta que pasan.',
    'Si dictas una ruta o pides ayuda a la IA, el audio y el texto se procesan en Cloudflare para rellenar el formulario. El audio no se guarda.',
    'Cuántas veces se abre cada ficha y desde qué web o app llegan las visitas (por ejemplo, Instagram o Google), sin guardar quién lo hace, salvo si has entrado con tu cuenta y no has desactivado «Contar mi actividad», y estadísticas de visitas de Cloudflare sin cookies.',
  ]],
  ['Si tienes una cuenta', [
    'Guardamos tu nombre o alias, la clave pública de cada dispositivo y qué aportaciones son tuyas. Tu huella o tu cara nunca salen de tu dispositivo, y no hay contraseña.',
    'Si pones una foto de perfil, guardamos solo el recorte, sin la ubicación ni los datos de la cámara. Las fotos anteriores se guardan en tu historial privado para recuperarlas o eliminarlas. Si tienes ficha pública vinculada, la nueva foto se envía a revisión para publicarla. Puedes quitarla cuando quieras.',
    'Si creas la cuenta solo con el email, tu alias es lo que va antes de la @. Puedes cambiarlo en «Mi guía».',
    'Si abres una compra conjunta después de entrar en tu cuenta, la unimos a ella para avisarte de cómo va. Al borrar la cuenta, se separan.',
    'El email de la cuenta es opcional. Se guarda cifrado y se usa para enviarte un código cuando quieras entrar y, si marcas la casilla al enviar una propuesta, para avisarte cuando se apruebe. También te avisamos ahí cuando alguien te apunta en un descenso o una quedada; puedes quitarlo en «Mi guía».',
    'Si sales en un descenso sin fotos y tienes cuenta, te preguntamos si tienes alguna: los lunes, en la campana, por push y por email, y como mucho tres veces por descenso. Guardamos cuántas veces te lo hemos preguntado. El email se quita en «Mi guía».',
    'Si el equipo de la guía marca que sales en una foto y tienes cuenta, la verás en «Mi guía» y te avisamos en la campana, por push y por email, como mucho una vez al día. Lo marca una persona: no usamos reconocimiento de caras. Con «No soy yo» quitas tu nombre. El email se quita en «Mi guía».',
    'Guardamos qué notificaciones de la campana has leído, para que no te salgan otra vez en tus otros dispositivos.',
    'Tus gotas solo las ves tú y el equipo de la guía. Tus insignias salen junto a tu nombre donde elegiste aparecer en los agradecimientos.',
    'Contamos por defecto tu actividad en la guía: qué tramos distintos consultas y qué días entras, para tus insignias y el top de los más activos. Lo hacemos por nuestro interés legítimo en animar la comunidad y puedes oponerte cuando quieras desmarcando «Contar mi actividad» en «Mi guía»: borramos lo contado y dejas de participar en el top y en las insignias de uso. El responsable de administración ve tus cifras, aunque elijas no salir en el top; no puede consultar qué tramos has mirado.',
    'Por defecto sales en el top de los más activos, que es público. Se ven tu nombre o alias y cuántos ríos, tramos y días llevas en el año, nunca qué has consultado. Puedes quitarte cuando quieras en «Mi guía», con «No quiero aparecer».',
    'Si activas las notificaciones push con tu cuenta, guardamos que ya te hemos dado las gotas y una huella cifrada de ese dispositivo, para no darlas dos veces.',
    'Si canjeas gotas por un regalo, guardamos qué pediste y un código. No guardamos tu dirección: si pides que te lo enviemos, la usamos solo para eso.',
    'Si apuntas una salida acompañada, guardamos el tramo, el día y quién la confirma. Tu nombre lo ven quien abre el enlace y las personas de esa salida.',
    'Si nos das permiso para salir en «Juega en casa», publicamos en la ficha tu nombre o alias y, si lo eliges, tus redes o tu web. Si pones tu WhatsApp o tu teléfono, los guardamos cifrados y solo los ve quien entra con su cuenta. Puedes cambiarlo o dejar de aparecer cuando quieras.',
    'Si eres socio de la asociación, lo anotamos en tu cuenta para aplicarte su precio en los regalos.',
    'Si eres socio y tienes ficha de compañero, enlazamos tu cuenta con ella para saber cuál es la tuya. Enlazarla no publica la ficha. Si no es la tuya, escríbenos y lo cambiamos.',
    'Si eres socio, podemos enviarte una invitación con el email que diste a la asociación. Guardamos tu nombre, tu número de socio y tu email cifrado. Si no la aceptas, lo borramos 30 días después de que caduque.',
    'Si eres socio, podemos guardar también el teléfono que diste a la asociación, cifrado, para escribirte por WhatsApp sobre las compras conjuntas en las que participas y sobre tu cuenta de socio. Solo lo ve quien administra la guía y lo borramos si nos lo pides o si sales de la lista de socios.',
    'Si eres socio, podemos crearte una cuenta de Google de la asociación, @packrafting.cat. En la guía guardamos cuál es, cifrada, si te hemos dado la bienvenida y si pides ayuda para entrar. No guardamos la contraseña. Quien administra las cuentas de la asociación puede restablecer el acceso.',
    'Si eres socio y subes fotos, los originales se guardan en el Drive de tu cuenta @packrafting.cat, sin compartir, o en el de la guía si aún no tienes esa cuenta. En la guía se ve una copia sin la ubicación ni los datos de la cámara, con tu nombre o alias. Las que marques «Solo para mí» no se publican.',
    'Para guardar ahí tus fotos sin pedirte la contraseña, la guía tiene permiso en las cuentas @packrafting.cat, pero solo para los archivos que crea ella misma. No puede ver tu correo ni el resto de tu Drive.',
    'De cada foto que subes guardamos a qué tramo va, cuándo se hizo, sus medidas y lo que ocupa. En «Mi guía» puedes esconderla o quitarla; al quitarla, va a la papelera de Drive. Si borras tu cuenta de la guía, las públicas se quedan sin tu nombre y los archivos siguen en tu Drive.',
    'Tus favoritos, los ríos donde quieres ir, los tramos que sigues y tus ajustes se guardan cifrados en tu cuenta, para que los tengas en todos tus dispositivos. No los usamos para nada más y se borran con la cuenta.',
    'Tus ríos preferidos se guardan en tu cuenta y cuentan, sin tu nombre, en el top de la comunidad. Si tienes ficha pública, salen en ella cuando comprobamos que eres tú, y puedes retirarlos cuando quieras.',
    'Puedes borrar la cuenta desde «Mi guía». Lo que aportaste se queda en la guía sin tu nombre.',
  ]],
  ['Socios de la asociación', [
    'Aunque aún no tengas cuenta en la guía, los datos de tu alta en Packrafting.cat pueden usarse para preparar tu acceso a los servicios de la asociación y comprobar tu condición de socio.',
    'La fuente es la hoja privada de altas de la asociación en Google Sheets, alimentada por el formulario de inscripción y las anotaciones administrativas. La cuenta técnica de la guía tiene permiso de lectura en esa hoja, pero la sincronización solo solicita nombre, apellidos, email, número de socio y estado de pago; no solicita ni copia el DNI, la dirección postal ni el teléfono mediante este proceso.',
    'GitHub Actions ejecuta la sincronización y envía esos datos a la base de datos de la guía en Cloudflare, donde se guarda una copia cifrada para revisión. No se escriben los datos de los socios en el repositorio de código ni se muestran en los mensajes de la sincronización.',
    'La copia se sustituye en cada sincronización correcta y deja de ofrecerse para importar altas pasados siete días. Si la sincronización falla, la última copia cifrada permanece hasta que se sustituya.',
    'Solo las personas responsables de administrar los accesos pueden revisar la lista. Una persona responsable decide a quién incorporar y a quién enviar una invitación. La sincronización no crea cuentas, no concede accesos ni envía invitaciones automáticamente.',
    'Los datos necesarios para gestionar tu condición de socio se tratan para ejecutar la relación asociativa (artículo 6.1.b del RGPD). Para invitarte a la guía, el interés legítimo de la asociación es facilitar el acceso voluntario a sus servicios (artículo 6.1.f); puedes oponerte. La publicación de tu ficha de socio requiere tu consentimiento (artículo 6.1.a).',
    'Si no aceptas una invitación, la entrada pendiente se elimina en la limpieza de la lista una vez transcurridos treinta días desde su caducidad; si no se llega a enviar, después de noventa días. El registro de socios de la asociación es independiente de tu cuenta de la guía. Para corregir tus datos de alta, oponerte a la sincronización o solicitar la baja de la asociación, escríbenos a info@packrafting.cat.',
  ]],
  ['Compañeros de ruta', [
    'Las fichas de compañeros, los descensos y las estadísticas muestran nombres de personas que han remado con Packrafting.cat. Si sales tú y no quieres, escríbenos y te quitamos.',
  ]],
  ['Lo que se queda en tu navegador', [
    'Sin cuenta, tus favoritos, listas y ajustes se guardan solo en tu dispositivo. Los borradores, siempre. Se borran al borrar los datos del navegador.',
    'Solo usamos dos cookies propias: la que mantiene abierta tu sesión si tienes cuenta, que dura hasta un año y se quita al salir, y la que recuerda durante una hora que has pasado la comprobación de que eres una persona.',
    'Tu ubicación solo se usa si la pides en el mapa, y no nos llega.',
  ]],
  ['Quién más interviene', [
    'Cloudflare, de Estados Unidos, aloja la guía y su base de datos.',
    'Si envías algo sin cuenta, Cloudflare (Turnstile) puede comprobar que eres una persona. Para eso ve tu dirección IP y datos técnicos de tu navegador.',
    'Mailjet, con servidores en la Unión Europea, envía los emails con el código para entrar y los que sirven para confirmar una dirección, avisar de que una propuesta está aprobada o de que te han apuntado en un descenso o una quedada, invitar a un socio o hablarle de su cuenta @packrafting.cat.',
    'Google guarda en Drive las fotos que subes y las cuentas @packrafting.cat.',
    'Los avisos te llegan a través del servicio de tu navegador: Google, Apple, Mozilla o Microsoft.',
    'Los mapas, el tiempo, el caudal del Ebro, las fotos, los vídeos y la música vienen de otras webs: OpenStreetMap, OpenTopoMap, Esri, Open-Meteo, Windy, SAIH Ebro, Google, Wikiloc, Spotify, YouTube, WordPress, Exposure y Ghost. Al cargarlos ven tu dirección IP. El reproductor de Spotify sale en las fichas que tienen canción y puede usar cookies. Los mapas de Google y los tracks de Wikiloc, que también pueden usarlas, solo se cargan si los pulsas, y el tiempo de Windy solo si lo eliges.',
    'Si eliges otro mapa de fondo en el desplegable, lo sirve el organismo de ese país (ICGC, IGN de España y de Francia, swisstopo, basemap.at, BKG o Kartverket), que ve tu dirección IP.',
    'Las rutas validadas se guardan también en una hoja de Google. No incluye emails de cuentas.',
  ]],
  ['Por qué podemos hacerlo y cuánto tiempo', [
    'Tratamos tus datos porque nos los das para un fin concreto (tu consentimiento o el uso de tu cuenta) y, en el caso de los límites contra abusos y las estadísticas, por nuestro interés en que la guía funcione y sea segura.',
    'Las aportaciones se conservan mientras sean útiles para la guía, y el email que las acompaña mientras exista la aportación o hasta que pidas quitarlo. Los datos de la cuenta, hasta que la borres.',
  ]],
  ['Tus derechos', [
    'Puedes pedir ver, corregir, borrar, limitar o llevarte tus datos, oponerte a que los usemos y retirar tu consentimiento. Escríbenos y te respondemos en un mes como máximo.',
    'Para crear una cuenta o enviar datos personales hay que tener 14 años o más, o hacerlo con tu madre, tu padre o quien te tutele.',
    'Si crees que no lo hacemos bien, puedes reclamar ante la Agencia Española de Protección de Datos.',
  ]],
];
export const TITLE = 'Privacidad', LEAD = 'Qué datos guarda The River Guide, para qué y cómo quitarlos.', DESC = 'Qué datos guarda The River Guide by Packrafting.cat, para qué, cuánto tiempo y cómo pedir que se borren.';

export const privacyMain = () => `<main class="wrap idx prv">
    <p class="muted"><span>Última actualización:</span> <span>${UPDATED}</span></p>
    ${SECTIONS.map(([h, items]) => `<section class="sect"><h2>${h}</h2><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></section>`).join('\n    ')}
    <section class="sect"><h2>Quién es responsable</h2>${ownerHtml(OWNER, false)}<p><span>Para cualquier cosa sobre tus datos:</span> ${MAIL}</p>
      <p><a href="https://www.aepd.es" target="_blank" rel="noopener">Agencia Española de Protección de Datos</a></p></section>
  </main>

  `;
