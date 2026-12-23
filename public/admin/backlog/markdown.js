// El backlog como documento Markdown. Lo usan el panel y la API (/api/backlog/md): un solo sitio, el mismo texto.
const HEAD = [['blocked', 'Bloqueado o pendiente de una decisión'], ['doing', 'En curso'], ['todo', 'Pendiente de hacer'], ['done', 'Hecho']];

/** Tareas → Markdown. Se puede volver a importar tal cual. */
export function toMarkdown(tasks) {
  const item = (t) => {
    const body = String(t.body || '').trim(), list = /^(- |\d+\. )/.test(body);
    return `- [${t.status === 'done' ? 'x' : ' '}] **${t.title}**${body ? `:${list ? '\n  ' : ' '}${body.replace(/\n+/g, '\n  ')}` : ''}${t.owner ? `\n  Responsable: ${t.owner}` : ''}`;
  };
  const parts = HEAD.map(([k, h]) => {
    const l = tasks.filter((t) => t.status === k).sort((a, b) => (k === 'done' ? String(b.updated).localeCompare(String(a.updated)) : a.id - b.id));
    return l.length ? `## ${h}\n\n${l.map(item).join('\n')}\n` : '';
  }).filter(Boolean);
  return `# Backlog River Guide\n\n${parts.join('\n') || 'No hay tareas.\n'}`;
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** Texto seguro con enlaces: [texto](https://…), direcciones sueltas, **negrita** y `código`. */
export function rich(s) {
  const a = (u, t) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
  return esc(s).split(/(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<]+|`[^`\n]+`)/).map((p) => {
    const l = p.match(/^\[([^\]]+)\]\((.+)\)$/);
    if (l) return a(l[2], l[1]);
    if (/^https?:/.test(p)) { const end = p.match(/[.,;:)]*$/)[0], u = p.slice(0, p.length - end.length); return a(u, u) + end; }
    if (/^`.+`$/.test(p)) return `<code>${p.slice(1, -1)}</code>`;
    return p.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  }).join('');
}

/** El Markdown de toMarkdown → HTML: títulos, tareas con casilla, y dentro párrafos y listas. */
export function toHtml(md) {
  const out = [];
  let tasks = false, item = false, inner = ''; // inner: lista abierta dentro de la tarea (ul, ol o ninguna)
  const closeInner = () => { if (inner) out.push(`</${inner}>`); inner = ''; };
  const closeItem = () => { closeInner(); if (item) out.push('</li>'); item = false; };
  const closeTasks = () => { closeItem(); if (tasks) out.push('</ul>'); tasks = false; };
  for (const line of String(md).split('\n')) {
    let m;
    if ((m = line.match(/^(#{1,2}) (.*)/))) { closeTasks(); out.push(`<h${m[1].length + 1}>${rich(m[2])}</h${m[1].length + 1}>`); }
    else if ((m = line.match(/^- \[([ x])\] (.*)/))) {
      closeItem(); if (!tasks) out.push('<ul class="checks">'); tasks = item = true;
      out.push(`<li${m[1] === 'x' ? ' class="x"' : ''}><span class="box" role="img" aria-label="${m[1] === 'x' ? 'Hecha' : 'Sin hacer'}">${m[1] === 'x' ? '✓' : ''}</span>${rich(m[2])}`);
    } else if (item && (m = line.match(/^\s+(-|\d+\.) (.*)/))) {
      const kind = m[1] === '-' ? 'ul' : 'ol';
      if (inner !== kind) { closeInner(); out.push(`<${kind}>`); inner = kind; }
      out.push(`<li>${rich(m[2])}</li>`);
    } else if (line.trim()) { closeInner(); if (!item) closeTasks(); out.push(`<p>${rich(line.trim())}</p>`); }
  }
  closeTasks();
  return out.join('');
}
