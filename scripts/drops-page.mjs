/**
 * /gotas/: cómo funcionan las gotas, las insignias y los regalos. Los números salen de las reglas de verdad
 * (functions/_lib/awards.js y gifts.js), para que la página no se quede vieja. Cada texto va entero en su etiqueta.
 */
import { BADGES, DESCENT, EXPIRY_MONTHS, MONTH_CAP, POINTS } from '../functions/_lib/awards.js';
import { GOTAS as MEET } from '../public/js/quedadas-modelo.js';
import { PUSH_GOTAS } from '../functions/_lib/activity.js';
import { MEMBER_DISCOUNT, PHYSICAL_MONTHS, RIVER_GOALS } from '../functions/_lib/gifts.js';
import { BADGE, SINGLE, palas } from '../public/js/insignias.js';

const nf = (n) => n.toLocaleString('es-ES', { useGrouping: 'always' });
const rows = (list) => `<ul class="gt-list">${list.map(([t, v]) => `<li><span>${t}</span><b>${v}</b></li>`).join('')}</ul>`;
const max = Object.values(DESCENT).reduce((a, b) => a + b, 0);

export const TITLE = 'Gotas e insignias', LEAD = 'Quien mejora la guía gana gotas, que se cambian por regalos, e insignias.', DESC = 'Cómo se ganan las gotas y las insignias de The River Guide, cuánto vale cada aportación y cómo se canjean.';
export const dropsBody = () => `<section class="sect"><h2>En tres pasos</h2><ol>
      <li>Crea tu cuenta en «Mi guía», con la huella, la cara o el PIN de tu dispositivo.</li>
      <li>Mejora la guía: avisa de un peligro, corrige un dato, apunta un descenso o propone una ruta.</li>
      <li>Cuando lo aprobamos, ganas gotas. Canjéalas por regalos en «Mi guía».</li></ol>
      <p><a class="btn primary" href="/mi/">Ir a Mi guía</a></p></section>
    <section class="sect"><h2>Cuánto vale cada aportación</h2>${rows([['Aviso de peligro confirmado', POINTS.hazard], ['Rango de caudal con su fuente', POINTS.range], ['Tramo nuevo completo', POINTS.section], ['Corrección de una ficha', POINTS.correction], ['GPX o puntos de acceso', POINTS.gpx], ['Descenso, según los datos que lleve', `hasta ${max}`], ['Foto elegida', POINTS.photo], ['Convocar una quedada', MEET.lead], ['Ir a una quedada', MEET.go], ['Activar las notificaciones push, una sola vez', PUSH_GOTAS]])}</section>
    <section class="sect"><h2>Cuánto vale un descenso</h2>${rows([['Día exacto', DESCENT.day], ['Caudal', DESCENT.flow], ['Sensación de agua', DESCENT.feel], ['Obstáculos que encontraste', DESCENT.hazards], ['Fotos o vídeos', DESCENT.albums], ['Notas', DESCENT.notes], ['Porteos', DESCENT.portage], ['Duración', DESCENT.minutes], ['Embarcación', DESCENT.craft]])}
      <p>El caudal y la sensación valen el doble en los tramos que todavía no tienen rango. Un descenso de hace más de un año vale la mitad.</p></section>
    <section class="sect"><h2>Las reglas</h2><ul>
      <li>Las aportaciones cuentan cuando las aprobamos. Si se retira una aportación, se retiran sus gotas.</li>
      <li>Entre descensos, fotos y quedadas, como mucho ${MONTH_CAP} gotas al mes. Lo demás no tiene límite.</li>
      <li>Las gotas caducan tras ${EXPIRY_MONTHS} meses sin aportar nada. Una sola aportación las renueva todas.</li>
      <li>Las gotas por activar las notificaciones push se dan una vez por cuenta. No renuevan las demás ni suman al río común.</li>
      <li>Las gotas de una quedada llegan cuando quien la convoca confirma quién fue, si fuisteis dos o más. Cuenta una al día.</li>
      <li>Consultar la guía da insignias, pero no gotas.</li>
      <li>Tu saldo solo lo ves tú y el equipo de la guía.</li>
      <li>No se premia bajar ríos más difíciles, con más agua ni más rápido.</li></ul></section>
    <section class="sect"><h2>Insignias</h2><p>Casi todas tienen tres niveles, que se marcan con palas. No caducan.</p><ul class="bd-list">${BADGES.map((b) => { const [icon, title, how] = BADGE[b.id]; return `<li><span class="bd-icon" aria-hidden="true">${icon}</span><div><b>${title}</b>${SINGLE.has(b.id) ? '' : ` ${palas(3)}`}<br><small>${how}</small>${SINGLE.has(b.id) ? '' : `<br><small>${b.steps.join(' · ')}</small>`}</div></li>`; }).join('')}</ul></section>
    <section class="sect"><h2>Regalos</h2><ul>
      <li>Al canjear, tus gotas se apartan y recibes un código.</li>
      <li>Los regalos se recogen en los encuentros. Si prefieres que te lo enviemos, el envío lo pagas tú.</li>
      <li>Se puede pedir un regalo físico cada ${PHYSICAL_MONTHS === 3 ? 'tres' : PHYSICAL_MONTHS} meses.</li>
      <li>Los socios de Packrafting.cat pagan un ${MEMBER_DISCOUNT} % menos de gotas. Ganan las mismas que los demás.</li></ul></section>
    <section class="sect"><h2>Entre todos</h2><ul>
      <li>Las gotas de todos llenan el río común, con metas en ${RIVER_GOALS.map(nf).join(', ').replace(/, ([^,]*)$/, ' y $1')}. Nadie pierde las suyas.</li>
      <li>Cada pocos meses hay un reto con su propia insignia.</li></ul><p><a href="/reto/">Reto en marcha: pon nivel a tu río →</a></p></section>`;
