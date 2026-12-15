// Obsidian-compatible Markdown parser, wikilink/backlink engine, outline extractor & legacy HTML converter.

export function htmlToMarkdown(html = '', fallbackText = '') {
  const plain = String(fallbackText || '').trim();
  const raw = String(html || '').trim();
  if (!raw || /^(?:<[a-z]+>)?\s*$/i.test(raw)) return plain;
  if (/(?:^|\n)(?:#{1,4}\s|- \[[ xX]\]\s|> \[!|```|\[\[)/.test(plain)) return plain;
  if (!/<[a-z][\s\S]*>/i.test(raw)) return plain || raw;
  try {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    function walk(node) {
      if (node.nodeType === 3) return node.nodeValue || '';
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toLowerCase();
      const inner = [...node.childNodes].map(walk).join('');
      if (tag === 'br') return '\n';
      if (tag === 'h1') return `# ${inner.trim()}\n\n`;
      if (tag === 'h2') return `## ${inner.trim()}\n\n`;
      if (tag === 'h3') return `### ${inner.trim()}\n\n`;
      if (tag === 'h4') return `#### ${inner.trim()}\n\n`;
      if (tag === 'strong' || tag === 'b') return inner.trim() ? `**${inner.trim()}**` : '';
      if (tag === 'em' || tag === 'i') return inner.trim() ? `*${inner.trim()}*` : '';
      if (tag === 'code') return `\`${inner}\``;
      if (tag === 'pre') return `\n\`\`\`\n${inner.trim()}\n\`\`\`\n\n`;
      if (tag === 'blockquote') return inner.trim().split('\n').map(l => `> ${l}`).join('\n') + '\n\n';
      if (tag === 'li') return `- ${inner.trim()}\n`;
      if (tag === 'ul' || tag === 'ol') return `${inner}\n`;
      if (tag === 'p' || tag === 'div') return inner.trim() ? `${inner.trim()}\n\n` : '\n';
      return inner;
    }
    const md = walk(doc.body).replace(/\n{3,}/g, '\n\n').trim();
    return md || plain;
  } catch {
    return plain;
  }
}

export function extractHeadings(md = '') {
  const lines = String(md || '').split(/\r?\n/);
  const headings = [];
  let inCode = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) { inCode = !inCode; continue; }
    if (inCode) continue;
    const match = line.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (match) {
      headings.push({
        level: match[1].length,
        text: match[2].trim(),
        line: i,
        id: `md-h-${i}`,
      });
    }
  }
  return headings;
}

export function extractWikiLinks(md = '') {
  const text = String(md || '').replace(/```[\s\S]*?```/g, '');
  const links = [];
  const seen = new Set();
  const re = /\[\[([^\]|]+?)(?:\|([^\]]+))?\]\]/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const target = m[1].trim();
    const alias = (m[2] || '').trim();
    if (!target) continue;
    const key = target.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      links.push({ target, alias: alias || target });
    }
  }
  return links;
}

export function extractInlineTags(md = '') {
  const text = String(md || '').replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  const tags = new Set();
  const re = /(?:^|[\s(（])#([\p{L}\p{N}_/-]{1,28})/gu;
  let m;
  while ((m = re.exec(text)) !== null) {
    const candidate = m[1];
    if (/^[0-9a-f]{3,8}$/i.test(candidate)) continue; // skip hex colors
    tags.add(candidate);
  }
  return [...tags];
}

export function computeBacklinks(currentNote, allNotes = []) {
  if (!currentNote?.title) return [];
  const targetTitle = currentNote.title.trim().toLowerCase();
  if (!targetTitle) return [];
  const results = [];
  for (const note of allNotes) {
    if (note.id === currentNote.id) continue;
    const body = String(note.text || '');
    const links = extractWikiLinks(body);
    if (links.some(link => link.target.toLowerCase() === targetTitle)) {
      const idx = body.toLowerCase().indexOf('[[' + targetTitle);
      const start = Math.max(0, idx - 36);
      const end = Math.min(body.length, idx + targetTitle.length + 60);
      const snippet = (start > 0 ? '…' : '') + body.slice(start, end).replace(/\s+/g, ' ').trim() + (end < body.length ? '…' : '');
      results.push({ id: note.id, title: note.title, snippet, updated: note.updated });
    }
  }
  return results;
}

export function toggleCheckboxAtLine(md = '', lineIndex) {
  const lines = String(md || '').split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return md;
  const line = lines[lineIndex];
  if (/^(\s*[-*+]\s+)\[ \]/.test(line)) {
    lines[lineIndex] = line.replace(/^(\s*[-*+]\s+)\[ \]/, '$1[x]');
  } else if (/^(\s*[-*+]\s+)\[[xX]\]/.test(line)) {
    lines[lineIndex] = line.replace(/^(\s*[-*+]\s+)\[[xX]\]/, '$1[ ]');
  }
  return lines.join('\n');
}

export function parseBlocks(md = '') {
  const lines = String(md || '').split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    // Fenced code block
    const fence = line.match(/^\s*```([\w+-]*)\s*$/);
    if (fence) {
      const lang = fence[1] || '';
      const codeLines = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', lang, content: codeLines.join('\n') });
      continue;
    }

    // Heading
    const heading = line.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim(), id: `md-h-${i}`, line: i });
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Callout or Blockquote
    if (/^\s*>\s?/.test(line)) {
      const callout = line.match(/^\s*>\s*\[!([a-zA-Z]+)\]\s*(.*)$/);
      const quoteLines = [];
      if (callout) {
        const kind = callout[1].toLowerCase();
        const title = callout[2].trim() || ({ note: '笔记', tip: '提示', warning: '注意', important: '重要', info: '信息', question: '疑问' }[kind] || kind.toUpperCase());
        i++;
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        blocks.push({ type: 'callout', kind, title, content: quoteLines.join('\n') });
      } else {
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        blocks.push({ type: 'quote', content: quoteLines.join('\n') });
      }
      continue;
    }

    // Markdown table
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const splitRow = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const header = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', header, rows });
      continue;
    }

    // Task list / Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const task = lines[i].match(/^\s*[-*+]\s+\[([ xX])\]\s*(.*)$/);
        if (task) {
          items.push({ task: true, checked: task[1].toLowerCase() === 'x', text: task[2], line: i });
        } else {
          items.push({ task: false, text: lines[i].replace(/^\s*[-*+]\s+/, ''), line: i });
        }
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push({ text: lines[i].replace(/^\s*\d+\.\s+/, ''), line: i });
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(?:```|#{1,4}\s|>\s?|[-*+]\s|\d+\.\s|---+|\*\*\*+|___+)/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({ type: 'paragraph', content: paraLines.join('\n') });
  }
  return blocks;
}

export function tokenizeInline(text = '') {
  const tokens = [];
  const re = /(\[\[[^\]|]+(?:\|[^\]]+)?\]\]|\*\*[^*\n]+\*\*|\*[^*\n]+\*|~~[^~\n]+~~|`[^`\n]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|(?:^|(?<=[\s(（]))#[\p{L}\p{N}_/-]{1,28})/gu;
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) tokens.push({ type: 'text', value: text.slice(last, m.index) });
    const raw = m[0];
    if (raw.startsWith('[[')) {
      const inner = raw.slice(2, -2);
      const [target, alias] = inner.split('|');
      tokens.push({ type: 'wikilink', target: target.trim(), label: (alias || target).trim() });
    } else if (raw.startsWith('**')) {
      tokens.push({ type: 'strong', value: raw.slice(2, -2) });
    } else if (raw.startsWith('*')) {
      tokens.push({ type: 'em', value: raw.slice(1, -1) });
    } else if (raw.startsWith('~~')) {
      tokens.push({ type: 'del', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`')) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('[')) {
      const lm = raw.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (lm) tokens.push({ type: 'link', label: lm[1], href: lm[2] });
      else tokens.push({ type: 'text', value: raw });
    } else if (raw.startsWith('#')) {
      const tag = raw.slice(1);
      if (/^[0-9a-f]{3,8}$/i.test(tag)) tokens.push({ type: 'text', value: raw });
      else tokens.push({ type: 'tag', value: tag });
    }
    last = re.lastIndex;
  }
  if (last < text.length) tokens.push({ type: 'text', value: text.slice(last) });
  return tokens;
}

export function markdownToSafeHtml(md = '') {
  const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return String(md || '').split(/\n{2,}/).map(block => `<p>${esc(block).replace(/\n/g, '<br/>')}</p>`).join('');
}
