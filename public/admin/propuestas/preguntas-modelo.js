// Preguntas que se sugieren para quien ha enviado una ruta, según lo que falta o no cuadra. Sin DOM: scripts/preguntas.test.mjs.
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
/** «5 h», «4 h 30 min», «5:30», «90 min» → horas. Lo que no se entiende (p. ej. «2 días») → null. */
export function hours(v) {
  const t = String(v ?? '').toLowerCase().replace(',', '.').trim(); let m;
  if ((m = t.match(/^(\d{1,2}):(\d{2})( ?h)?$/))) return +m[1] + +m[2] / 60;
  if ((m = t.match(/^(\d+(?:\.\d+)?) ?h(?:oras?)?(?: ?(\d{1,2}) ?(?:m|min|minutos)?)?$/))) return +m[1] + (+m[2] || 0) / 60;
  if ((m = t.match(/^(\d+) ?min(?:utos)?$/))) return +m[1] / 60;
  return null;
}
const say = (h) => { const m = Math.round(h * 60), r = m % 60; return `${Math.floor(m / 60)} h${r ? ` ${r} min` : ''}`; };
const GRADE = /\b(?:grado|clase|cat\w*)\s+(?:I{1,3}|IV|VI?)\b|\b(?:II|III|IV|V)\b/;

/** f: campos de la ficha; stats: lo calculado del GPX. → [{ q, field? }] */
export function suggest(f, stats) {
  const out = [], s = stats || {}; let d = {};
  try { d = JSON.parse(f.descent || '{}') || {}; } catch { /* nada */ }
  const told = `${f.highlights || ''} ${f.story || ''}`;
  if (!f.difficulty) out.push({ q: '¿Qué dificultad tiene el tramo?', field: 'highlights' });
  else if (GRADE.test(told)) out.push({ q: `Has puesto dificultad ${f.difficulty}. ¿Es la de todo el tramo o solo la de una parte? ¿Qué dificultad tiene el resto?`, field: 'highlights' });
  const times = [['en la ficha', hours(f.duration)], ['en tu descenso', d.minutes ? d.minutes / 60 : null], ['en el GPX', num(s.hours)]].filter(([, h]) => h);
  const all = times.map(([, h]) => h);
  if (times.length > 1 && Math.max(...all) - Math.min(...all) >= 0.75) out.push({ q: `La duración no coincide: ${times.map(([w, h]) => `${say(h)} ${w}`).join(', ')}. ¿Cuánto se tarda normalmente?`, field: 'duration' });
  else if (!all.length) out.push({ q: '¿Cuánto se tarda en bajarlo?', field: 'duration' });
  const flow = d.flow?.v != null ? `${String(d.flow.v).replace('.', ',')} ${d.flow.on === 'h' ? 'm' : 'm³/s'}` : '';
  if (!f.gauge && (flow || f.flowMin || f.flowGoodMin || f.flowGoodMax || f.flowMax)) out.push({ q: flow ? `¿Dónde miraste el caudal de ${flow}? Pega el enlace o el nombre del medidor.` : '¿De qué medidor son los caudales que has puesto?', field: 'gauge' });
  if (d.flow?.v != null && [f.flowGoodMin, f.flowGoodMax].some((v) => num(v) === d.flow.v)) out.push({ q: `Has puesto ${flow} como caudal ideal. ¿Es el ideal o el que había ese día?` });
  if (!f.wikilocUrl && /wikiloc/i.test(s.creator || '')) out.push({ q: '¿Tienes la ruta publicada en Wikiloc? Pega el enlace.', field: 'wikilocUrl' });
  if (!f.description && (f.story || '').length < 40) out.push({ q: '¿Cómo es el tramo? Cuéntalo en un par de frases.', field: 'description' });
  return out;
}
