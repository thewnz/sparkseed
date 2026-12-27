const knownEnvironments = new Set(['document', 'abstract', 'equation', 'itemize', 'enumerate', 'figure', 'thebibliography']);

const simpleCommands = /\\(documentclass|title|author|date|today|begin|end|maketitle|section|subsection|subsubsection|cite[tp]?|bibitem|centering|includegraphics|caption|label|textbf|textit|emph|item)\b\*?/g;

const DEFAULT_PREAMBLE = '\\documentclass[UTF8]{ctexart}';

export function extractTemplatePreamble(source) {
  const text = String(source || '');
  const docIdx = text.search(/\\begin\{document\}/);
  const head = docIdx >= 0 ? text.slice(0, docIdx) : text;
  const lines = head
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !/^\\(title|author|date)\b/.test(line));
  return lines.length ? lines.join('\n') : DEFAULT_PREAMBLE;
}

function normalizePreamble(preamble) {
  return String(preamble || DEFAULT_PREAMBLE)
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .join('\n');
}

function comparePreambleKey(preamble) {
  return normalizePreamble(preamble)
    .split('\n')
    .filter(line => line !== '\\usepackage{xeCJK}' && line !== '\\usepackage[UTF8]{ctex}')
    .join('\n');
}

export function simpleDocSupport(source) {
  const text = String(source || '');
  const unknown = [...text.matchAll(/\\begin\{([a-zA-Z*]+)\}/g)].map(match => match[1]).filter(name => !knownEnvironments.has(name));
  const prose = text
    .replace(/\\begin\{(equation|figure)\}[\s\S]*?\\end\{\1\}/g, '')
    .replace(/\$[^$]+\$/g, '')
    .replace(simpleCommands, '')
    .replace(/\\\\/g, '');
  const leftover = [...prose.matchAll(/\\([a-zA-Z]+)/g)].map(match => match[1]);
  const commented = /(^|[^\\])%/.test(text);
  const advanced = unknown.length > 0 || leftover.length > 0 || commented;
  return { advanced, unknown: [...new Set([...unknown, ...leftover, ...(commented ? ['注释'] : [])])] };
}

/** Check body-only support so templates with extra \usepackage lines in preamble stay editable in Simple Mode. */
export function detectTemplateDivergence(source, expectedPreamble = '') {
  const text = String(source || '');
  if (!text.trim()) return { diverged: false, reasons: [], details: [] };

  const reasons = [];
  const details = [];
  const docIdx = text.search(/\\begin\{document\}/);
  const endIdx = text.search(/\\end\{document\}/);

  if (docIdx < 0 || endIdx < 0 || endIdx < docIdx) {
    reasons.push('文档起止结构被修改');
    details.push('\\begin{document} / \\end{document}');
  }

  const currentPreamble = comparePreambleKey(extractTemplatePreamble(text));
  const targetPreamble = comparePreambleKey(expectedPreamble || currentPreamble);
  if (expectedPreamble && currentPreamble !== targetPreamble) {
    reasons.push('导言区 / 模板头部已偏离所选模板');
    details.push('模板导言区变更');
  }

  const bodySection = docIdx >= 0 ? text.slice(docIdx) : text;
  const bodySupport = simpleDocSupport(bodySection);
  if (bodySupport.advanced) {
    reasons.push('正文包含简单模式未覆盖的专业语法');
    details.push(...bodySupport.unknown);
  }

  // Also check if extra custom commands/comments were added in the header outside the expected preamble
  if (!expectedPreamble) {
    const fullSupport = simpleDocSupport(text);
    const preambleOnlySupport = simpleDocSupport(currentPreamble);
    const nonPreambleUnknown = fullSupport.unknown.filter(item => !preambleOnlySupport.unknown.includes(item));
    if (nonPreambleUnknown.length > 0 && !reasons.length) {
      reasons.push('正文包含专业 LaTeX 命令或注释');
      details.push(...nonPreambleUnknown);
    }
  }

  return {
    diverged: reasons.length > 0,
    reasons: [...new Set(reasons)],
    details: [...new Set(details)],
  };
}

export function parseSimpleDoc(source, references = [], expectedPreamble = '') {
  const text = String(source || '');
  const bibliography = [...text.matchAll(/\\bibitem\{([^{}]+)\}([\s\S]*?)(?=\\bibitem\{|\\end\{thebibliography\}|$)/g)].map(match => ({
    key: match[1].trim(),
    text: match[2].replace(/\s+/g, ' ').trim(),
  }));
  const body = documentBody(text);
  const sections = [];
  const chunks = body.split(/(?=\\(?:sub)*section\*?\{)/);
  for (const chunk of chunks) {
    const heading = chunk.match(/^\\(section|subsection|subsubsection)\*?\{([^{}]*)\}/);
    if (!heading) {
      const blocks = parseBlocks(chunk, references, bibliography);
      if (blocks.length) sections.push({ level: 'section', title: '正文', blocks });
      continue;
    }
    sections.push({
      level: heading[1],
      title: heading[2].trim(),
      blocks: parseBlocks(chunk.slice(heading[0].length), references, bibliography),
    });
  }
  const preamble = extractTemplatePreamble(text);
  const support = expectedPreamble
    ? (() => {
        const div = detectTemplateDivergence(text, expectedPreamble);
        return { advanced: div.diverged, unknown: div.details, reasons: div.reasons };
      })()
    : simpleDocSupport(text);
  return {
    preamble,
    title: text.match(/\\title\{([^{}]*)\}/)?.[1] || '',
    author: text.match(/\\author\{([^{}]*)\}/)?.[1] || '',
    abstract: (text.match(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/)?.[1] || '').trim(),
    sections,
    bibliography,
    support,
  };
}

export function serializeSimpleDoc(doc, references = [], options = {}) {
  const preamble = normalizePreamble(options?.preamble || doc?.preamble || DEFAULT_PREAMBLE);
  const sections = (doc.sections || []).map(section => {
    const command = section.level === 'subsection' ? 'subsection' : section.level === 'subsubsection' ? 'subsubsection' : 'section';
    return `\\${command}{${escapeText(section.title || '未命名章节')}}\n${serializeBlocks(section.blocks || [], references, doc.bibliography || [])}`;
  }).join('\n');
  const bibliography = (doc.bibliography || []).length
    ? `\\begin{thebibliography}{99}\n${doc.bibliography.map(item => `\\bibitem{${item.key}} ${item.text}`).join('\n')}\n\\end{thebibliography}\n`
    : '';
  const abstract = String(doc.abstract || '').trim()
    ? `\\begin{abstract}\n${plainToLatex(doc.abstract, references, doc.bibliography || [])}\n\\end{abstract}\n\n`
    : '';
  return `${preamble}
\\title{${escapeText(doc.title || '论文题目')}}
\\author{${escapeText(doc.author || '')}}
\\date{\\today}

\\begin{document}
\\maketitle

${abstract}${sections}
${bibliography}\\end{document}
`;
}

/** Apply a chosen template's preamble (and default sections if current source is empty) while preserving authored content. */
export function applyTemplateToSource(currentSource, templateText, references = []) {
  let nextPreamble = extractTemplatePreamble(templateText);
  const current = String(currentSource || '').trim();
  if (!current) return templateText;
  const parsed = parseSimpleDoc(current, references);
  const hasAuthoredBody = Boolean(
    parsed.title || parsed.abstract || parsed.sections.some(sec => sec.title || sec.blocks.some(b => b.text || b.items?.some(Boolean)))
  );
  if (!hasAuthoredBody) return templateText;
  // Ensure CJK support with proper fonts when Chinese authored text is placed into an English class
  if (/[\u4e00-\u9fff]/.test(current) && !/ctex|xeCJK/i.test(nextPreamble)) {
    nextPreamble = `${nextPreamble}\n\\usepackage[UTF8]{ctex}`;
  }
  return serializeSimpleDoc({ ...parsed, preamble: nextPreamble }, references, { preamble: nextPreamble });
}

export function citationToken(key, references = [], bibliography = []) {
  return `［${citationName(key, references, bibliography)}］`;
}

function documentBody(text) {
  const start = text.search(/\\begin\{document\}/);
  let body = start >= 0 ? text.slice(start).replace(/\\begin\{document\}/, '') : text;
  body = body.replace(/\\end\{document\}[\s\S]*$/, '');
  body = body.replace(/\\maketitle/g, '');
  body = body.replace(/\\begin\{abstract\}[\s\S]*?\\end\{abstract\}/g, '');
  body = body.replace(/\\begin\{thebibliography\}[\s\S]*$/, '');
  return body.trim();
}

function parseBlocks(body, references, bibliography) {
  const blocks = [];
  const pattern = /\\begin\{(equation|itemize|enumerate|figure)\}[\s\S]*?\\end\{\1\}/g;
  let cursor = 0;
  let match;
  while ((match = pattern.exec(body))) {
    pushParagraphs(blocks, body.slice(cursor, match.index), references, bibliography);
    const chunk = match[0];
    if (match[1] === 'equation') {
      blocks.push({ type: 'equation', text: chunk.replace(/\\begin\{equation\}|\\end\{equation\}/g, '').trim() });
    } else if (match[1] === 'figure') {
      blocks.push({ type: 'figure', text: chunk.match(/\\caption\{([^{}]*)\}/)?.[1] || '插图' });
    } else {
      blocks.push({
        type: 'list',
        items: chunk.split(/\\item/).slice(1).map(item => latexToPlain(item.replace(/\\end\{(?:itemize|enumerate)\}/, '').trim(), references, bibliography)),
      });
    }
    cursor = match.index + chunk.length;
  }
  pushParagraphs(blocks, body.slice(cursor), references, bibliography);
  return blocks;
}

function pushParagraphs(blocks, text, references, bibliography) {
  for (const part of String(text || '').split(/\n{2,}/)) {
    const plain = latexToPlain(part.trim(), references, bibliography);
    if (plain) blocks.push({ type: 'p', text: plain });
  }
}

function serializeBlocks(blocks, references, bibliography) {
  return blocks.map(block => {
    if (block.type === 'equation') return `\\begin{equation}\n  ${String(block.text || '').trim()}\n\\end{equation}\n`;
    if (block.type === 'figure') {
      const targetPath = String(block.path || 'figure').trim() || 'figure';
      const targetOpts = String(block.options || 'width=0.8\\linewidth').trim() || 'width=0.8\\linewidth';
      return `\\begin{figure}[ht]\n  \\centering\n  \\includegraphics[${targetOpts}]{${targetPath}}\n  \\caption{${escapeText(block.text || '插图')}}\n\\end{figure}\n`;
    }
    if (block.type === 'list') {
      const items = (block.items || []).map(item => `  \\item ${plainToLatex(item, references, bibliography)}`).join('\n');
      return `\\begin{itemize}\n${items}\n\\end{itemize}\n`;
    }
    return `${plainToLatex(block.text || '', references, bibliography)}\n`;
  }).join('\n');
}

function unescapeLatexText(value) {
  return String(value ?? '')
    .replace(/\\textbackslash\{\}/g, '\uE000BS\uE001')
    .replace(/\\([{}%&#_])/g, '$1')
    .replaceAll('\uE000BS\uE001', '\\');
}

function latexToPlain(text, references, bibliography) {
  return String(text || '')
    .replace(/\\cite[tp]?\*?(?:\[[^\]]*\])?\{([^{}]+)\}/g, (_, keys) => keys.split(',').map(key => citationToken(key.trim(), references, bibliography)).join(''))
    .replace(/\\textbf\{([^{}]*)\}/g, '$1')
    .replace(/\\textit\{([^{}]*)\}/g, '$1')
    .replace(/\\emph\{([^{}]*)\}/g, '$1')
    .replace(/\\label\{[^{}]*\}/g, '')
    .replace(/\\\\/g, '\n')
    .split(/(\$[^$]+\$)/)
    .map(part => (part.startsWith('$') && part.endsWith('$') ? part : unescapeLatexText(part)))
    .join('')
    .trim();
}

function plainToLatex(text, references, bibliography) {
  const names = citationMap(references, bibliography);
  return String(text || '').split(/(［[^］]+］)/).map(part => {
    const token = part.match(/^［([^］]+)］$/);
    if (token && names.has(token[1])) return `\\cite{${names.get(token[1])}}`;
    return escapeOutsideMath(part);
  }).join('');
}

function citationMap(references, bibliography) {
  const names = new Map();
  for (const item of bibliography || []) names.set(citationName(item.key, references, bibliography), item.key);
  for (const item of references || []) if (item?.key) names.set(citationName(item.key, references, bibliography), item.key);
  return names;
}

function citationName(key, references, bibliography) {
  const fromLibrary = (references || []).find(item => item.key === key);
  if (fromLibrary?.title) return fromLibrary.title;
  const fromBib = (bibliography || []).find(item => item.key === key);
  if (fromBib?.text) {
    const parts = fromBib.text.split(/[.。]/).map(part => part.trim()).filter(Boolean);
    return (parts[1] || parts[0] || key).slice(0, 40);
  }
  return key;
}

function escapeOutsideMath(text) {
  return String(text || '').split(/(\$[^$]+\$)/).map(part => part.startsWith('$') && part.endsWith('$') ? part : escapeText(part)).join('');
}

function escapeText(value) {
  return String(value ?? '')
    .replaceAll('\\', '\\textbackslash{}')
    .replaceAll('{', '\\{')
    .replaceAll('}', '\\}')
    .replaceAll('%', '\\%')
    .replaceAll('&', '\\&')
    .replaceAll('#', '\\#')
    .replaceAll('_', '\\_');
}
