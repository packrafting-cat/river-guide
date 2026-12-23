/** Lee un backlog en Markdown: los títulos dan el estado y cada «- [ ] **Título**: texto» es una tarea. */
const strip = (s) => s.replace(/\\([\\`*_{}[\]()#+\-.!<>|~])/g, '$1');

export function parseBacklog(text) {
  const out = [];
  let status = 'todo', cur = null;
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const h = raw.match(/^#{1,6}\s+(.*)/);
    if (h) {
      status = /bloquead/i.test(h[1]) ? 'blocked' : /en curso/i.test(h[1]) ? 'doing' : /^hecho/i.test(h[1]) ? 'done' : 'todo';
      cur = null;
      continue;
    }
    const t = raw.match(/^[-*]\s+\[([ xX])\]\s+(.*)/);
    if (t) {
      const m = t[2].match(/^\*\*(.+?)\*\*\s*:?\s*(.*)$/);
      cur = { title: strip(m ? m[1] : t[2]).replace(/:$/, '').trim(), body: strip(m ? m[2] : '').trim(), status: t[1] === ' ' ? status : 'done' };
      out.push(cur);
      continue;
    }
    // El texto con sangría que sigue pertenece a la tarea; una línea sin sangría la cierra.
    if (cur && /^\s+\S/.test(raw)) cur.body += `${cur.body ? '\n' : ''}${strip(raw.trim())}`;
    else if (raw.trim()) cur = null;
  }
  return out.filter((x) => x.title);
}
