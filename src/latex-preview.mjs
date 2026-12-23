import katex from 'katex';

const commandHints = [
  ['section', '章节标题'],
  ['subsection', '小节标题'],
  ['textbf', '加粗'],
  ['textit', '斜体'],
  ['emph', '强调'],
  ['cite', '引用文献'],
  ['ref', '交叉引用'],
  ['label', '标签'],
  ['includegraphics', '插入图片'],
  ['caption', '图表题注'],
  ['item', '列表项'],
  ['frac', '分式'],
  ['sqrt', '根号'],
];

export function latexTemplates() {
  return [
    {
      id: 'article',
      label: '中文论文草稿',
      text: String.raw`\documentclass[UTF8]{ctexart}
\title{论文题目}
\author{作者}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
用三到五句话说明问题、方法和主要结论。
\end{abstract}

\section{引言}
从研究问题写起，并在需要处引用文献\cite{example2024}。

\section{方法}
行内公式示例：$E = mc^2$。

\begin{equation}
  \hat{y} = f(x;\theta)
\end{equation}

\section{结果}
把关键图表和对照结果放在这里。

\section{讨论}
说明局限和下一步。

\begin{thebibliography}{99}
\bibitem{example2024} 作者. 文献题名. 期刊, 2024.
\end{thebibliography}
\end{document}
`,
    },
    {
      id: 'note',
      label: '读书报告',
      text: String.raw`\documentclass[UTF8]{ctexart}
\title{文献读书报告}
\author{}
\begin{document}
\maketitle
\section{这篇文献解决什么问题}
\section{方法与证据}
\section{可以迁移到自己课题的地方}
\end{document}
`,
    },
    {
      id: 'blank',
      label: '空白文稿',
      text: String.raw`\documentclass[UTF8]{ctexart}
\begin{document}
\section{正文}

\end{document}
`,
    },
  ];
}

export function citeKey(paper) {
  const author = String(paper?.author || 'anon').split(/[,，;；]/)[0].replace(/[^A-Za-z\u4e00-\u9fff]/g, '').slice(0, 12) || 'anon';
  const year = String(paper?.year || 'nd').replace(/\D/g, '').slice(0, 4) || 'nd';
  const word = String(paper?.title || 'paper').split(/\s+/)[0].replace(/[^A-Za-z0-9]/g, '').slice(0, 12) || 'paper';
  return `${author}${year}${word}`.replace(/[^\w\u4e00-\u9fff]/g, '') || 'ref';
}

export function bibitem(paper) {
  const key = citeKey(paper);
  const author = String(paper?.author || '佚名').trim();
  const title = String(paper?.title || '未命名文献').trim();
  const venue = String(paper?.venue || '').trim();
  const year = String(paper?.year || '').trim();
  const doi = String(paper?.doi || '').trim();
  return `\\bibitem{${key}} ${author}. ${title}. ${[venue, year].filter(Boolean).join(', ')}${doi ? `. DOI: ${doi}` : ''}.`;
}

export function insertCitation(source, paper) {
  const key = citeKey(paper);
  const cite = `\\cite{${key}}`;
  let next = String(source || '');
  const item = bibitem(paper);
  if (!next.includes(`\\bibitem{${key}}`)) {
    if (/\\begin\{thebibliography\}/.test(next)) {
      next = next.replace(/\\end\{thebibliography\}/, `${item}\n\\end{thebibliography}`);
    } else if (/\\end\{document\}/.test(next)) {
      next = next.replace(/\\end\{document\}/, `\\begin{thebibliography}{99}\n${item}\n\\end{thebibliography}\n\\end{document}`);
    } else {
      next = `${next.trim()}\n\n\\begin{thebibliography}{99}\n${item}\n\\end{thebibliography}\n`;
    }
  }
  return { key, cite, text: next };
}

export function latexOutline(source) {
  const rows = [];
  const pattern = /\\(section|subsection|subsubsection)\*?\{([^{}]*)\}/g;
  let match;
  while ((match = pattern.exec(String(source || '')))) {
    rows.push({ level: match[1], title: match[2].trim() || '未命名标题', index: match.index });
  }
  return rows;
}

export function latexIssues(source) {
  const text = String(source || '');
  const issues = [];
  let depth = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '\\') { index++; continue; }
    if (char === '{') depth++;
    if (char === '}') depth--;
    if (depth < 0) {
      issues.push('有多余的右花括号。');
      break;
    }
  }
  if (depth > 0) issues.push('有未闭合的花括号。');
  const stack = [];
  for (const match of text.matchAll(/\\(begin|end)\{([a-zA-Z*]+)\}/g)) {
    if (match[1] === 'begin') stack.push(match[2]);
    else if (stack.pop() !== match[2]) issues.push(`环境 ${match[2]} 的开始和结束没有配对。`);
  }
  if (stack.length) issues.push(`环境 ${stack[stack.length - 1]} 还没有结束。`);
  if (text.trim() && !/\\documentclass/.test(text)) issues.push('文稿还没有 \\documentclass，导出后可能无法直接编译。');
  return [...new Set(issues)].slice(0, 6);
}

export function commandSuggestions(prefix) {
  const query = String(prefix || '').replace(/^\\/, '').toLowerCase();
  if (!query) return commandHints.slice(0, 6).map(([command, label]) => ({ command, label }));
  return commandHints.filter(([command]) => command.startsWith(query)).map(([command, label]) => ({ command, label }));
}

export function renderLatexPreview(source) {
  const text = String(source || '');
  const body = text
    .replace(/\\documentclass(?:\[[^\]]*\])?\{[^}]*\}/g, '')
    .replace(/\\usepackage(?:\[[^\]]*\])?\{[^}]*\}/g, '')
    .replace(/\\title\{([^{}]*)\}/g, '\n@@TITLE@@$1\n')
    .replace(/\\author\{([^{}]*)\}/g, '\n@@AUTHOR@@$1\n')
    .replace(/\\date\{[^{}]*\}/g, '')
    .replace(/\\maketitle/g, '')
    .replace(/\\begin\{document\}/g, '')
    .replace(/\\end\{document\}/g, '');

  const slots = [];
  const hold = html => {
    const token = `@@SLOT${slots.length}@@`;
    slots.push(html);
    return token;
  };

  let html = escapeHtml(body);
  html = html.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => hold(renderMath(math, true)));
  html = html.replace(/\\\[([\s\S]+?)\\\]/g, (_, math) => hold(renderMath(math, true)));
  html = html.replace(/\\\(([\s\S]+?)\\\)/g, (_, math) => hold(renderMath(math, false)));
  html = html.replace(/\$([^$\n]+?)\$/g, (_, math) => hold(renderMath(math, false)));
  html = html.replace(/\\begin\{(equation|align\*?|gather\*?)\}([\s\S]*?)\\end\{\1\}/g, (_, _env, math) => hold(renderMath(unescapeHeld(math), true)));

  html = html.replace(/@@TITLE@@([^\n]*)/g, '<h1>$1</h1>');
  html = html.replace(/@@AUTHOR@@([^\n]*)/g, '<p class="latex-author">$1</p>');
  html = html.replace(/\\section\*?\{([^{}]*)\}/g, '<h2>$1</h2>');
  html = html.replace(/\\subsection\*?\{([^{}]*)\}/g, '<h3>$1</h3>');
  html = html.replace(/\\subsubsection\*?\{([^{}]*)\}/g, '<h4>$1</h4>');
  html = html.replace(/\\textbf\{([^{}]*)\}/g, '<strong>$1</strong>');
  html = html.replace(/\\textit\{([^{}]*)\}/g, '<em>$1</em>');
  html = html.replace(/\\emph\{([^{}]*)\}/g, '<em>$1</em>');
  html = html.replace(/\\cite\{([^{}]*)\}/g, '<span class="latex-cite">[$1]</span>');
  html = html.replace(/\\ref\{([^{}]*)\}/g, '<span class="latex-cite">($1)</span>');
  html = html.replace(/\\label\{[^{}]*\}/g, '');
  html = html.replace(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/g, '<section class="latex-abstract"><strong>摘要</strong>$1</section>');
  html = html.replace(/\\begin\{thebibliography\}\{[^{}]*\}([\s\S]*?)\\end\{thebibliography\}/g, (_, items) => {
    const rows = [...items.matchAll(/\\bibitem\{([^{}]*)\}([\s\S]*?)(?=\\bibitem\{|$)/g)]
      .map(match => `<li><span class="latex-cite">[${match[1]}]</span> ${match[2].trim()}</li>`).join('');
    return `<section class="latex-bibliography"><h2>参考文献</h2><ol>${rows}</ol></section>`;
  });
  html = html.replace(/\\begin\{(itemize|enumerate)\}([\s\S]*?)\\end\{\1\}/g, (_, kind, items) => {
    const tag = kind === 'enumerate' ? 'ol' : 'ul';
    const rows = items.split(/\\item/).slice(1).map(item => `<li>${item.trim()}</li>`).join('');
    return `<${tag}>${rows}</${tag}>`;
  });
  html = html.replace(/\\(?:today|noindent|centering)/g, '');
  html = html.replace(/\\\\/g, '<br>');
  html = html.split(/\n{2,}/).map(block => {
    const trimmed = block.trim();
    if (!trimmed) return '';
    if (/^<(h\d|ul|ol|section|p)/.test(trimmed)) return trimmed;
    return `<p>${trimmed.replaceAll('\n', '<br>')}</p>`;
  }).join('');
  html = html.replace(/@@SLOT(\d+)@@/g, (_, index) => slots[Number(index)] || '');
  return html || '<p class="latex-empty">开始输入后，这里会显示章节、公式和引用的预览。</p>';
}

function renderMath(source, display) {
  try {
    return katex.renderToString(unescapeHeld(source).trim(), { displayMode: display, throwOnError: false, output: 'html' });
  } catch (error) {
    return `<code class="latex-math-error">${escapeHtml(error.message || '公式无法预览')}</code>`;
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function unescapeHeld(value) {
  return String(value ?? '')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
}
