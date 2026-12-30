// Canales de slalom en el mapa: un rombo con una puerta (dos palos), para distinguirlos de los descensos (Sergi, 30/12/2026).
import { colorFor, gradeColor } from './config.js?v=2';

const NO_DATA = new Set(['none', 'stale']);
/**
 * Color del rombo: la dificultad, como en los demás tramos. Con la capa de caudal manda el nivel, porque ahí el verde ya
 * significa «ideal»; sin lectura, gris. level: nivel de flow-levels.js, o null si la capa no está o no han llegado los caudales.
 */
export const courseColor = (s, level, info) => (!level ? colorFor(s) : NO_DATA.has(level) ? gradeColor(null) : info(level).color);
/** Sin su capa, los canales no salen en el mapa, salvo que se busquen por nombre, se filtre por slalom o sean de la expedición abierta. */
export const showCourse = ({ on, q, tags, exp }) => !!(on || q || tags?.has('slalom') || exp);

/** El mismo dibujo, para la leyenda y el selector de capas. */
export const courseIcon = '<svg class="sl-ico" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 1.5 22.5 12 12 22.5 1.5 12Z" fill="#60758a" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/><path d="M9 8v8M15 8v8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>';

/**
 * Media diagonal del rombo, en píxeles, según el zoom: de lejos, poco más que el grosor de un cauce, para no taparlos
 * (Sergi, 30/12/2026); de cerca crece hasta que se distinguen los palos. En el móvil el lienzo añade 10 px para tocar.
 */
export const courseRadius = (zoom) => [5, 5.5, 6, 6.5, 7, 8, 9][Math.min(6, Math.round(zoom) - 6)] ?? 4;

/** Rombo en el lienzo del mapa. Base: el punto que encoge de lejos (Dot, en map.js), pero con su propio tamaño. */
export const courseMark = (Dot) => Dot.extend({
  _project() {
    Dot.prototype._project.call(this);
    this._radius = courseRadius(this._map.getZoom());
    this.options.weight = this._radius < 5 ? 1 : 1.5;
    this._updateBounds();
  },
  _updatePath() {
    const r = this._renderer, p = this._point, h = this._radius, ctx = r._ctx;
    if (!r._drawing || this._empty()) return;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - h); ctx.lineTo(p.x + h, p.y); ctx.lineTo(p.x, p.y + h); ctx.lineTo(p.x - h, p.y); ctx.closePath();
    r._fillStroke(ctx, this);
    if (h < 7.5) return; // de lejos los palos no se distinguen
    ctx.save();
    ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const x of [-0.27, 0.27]) { ctx.moveTo(p.x + x * h, p.y - 0.36 * h); ctx.lineTo(p.x + x * h, p.y + 0.36 * h); }
    ctx.stroke();
    ctx.restore();
  },
});
