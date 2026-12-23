import assert from 'node:assert/strict';
import { test } from 'node:test';
import { citeKey, ensureEntries, insertCitation, insertCite, latexIssues, latexOutline, parseBibtex, renderLatexPreview } from '../src/latex-preview.mjs';

test('LaTeX 预览能显示章节、公式和引用', () => {
  const html = renderLatexPreview(String.raw`\section{方法}
能量写作 $E=mc^2$，并引用文献\cite{koopman2024}。`);
  assert.match(html, /<h2>方法<\/h2>/);
  assert.match(html, /katex/);
  assert.match(html, /\[koopman2024\]/);
});

test('有参考文献时，预览按条目顺序显示引用编号', () => {
  const html = renderLatexPreview(String.raw`\section{引言}
引用文献\cite{koopman2024,mauroy2024}。
\begin{thebibliography}{99}
\bibitem{koopman2024} Koopman. Sampling notes. 2024.
\bibitem{mauroy2024} Mauroy. Operator theory. 2024.
\end{thebibliography}`);
  assert.match(html, /\[1, 2\]/);
  assert.match(html, /<li>Koopman\. Sampling notes\. 2024\.<\/li>/);
  assert.doesNotMatch(html, /\[koopman2024\]/);
});

test('插入文献会生成引用键并补上参考文献条目', () => {
  const paper = { author: 'Koopman', title: 'Sampling notes', year: 2024 };
  assert.equal(citeKey(paper), 'Koopman2024Sampling');
  const inserted = insertCitation('\\section{引言}\n\\end{document}\n', paper);
  assert.equal(inserted.cite, '\\cite{Koopman2024Sampling}');
  assert.match(inserted.text, /\\bibitem\{Koopman2024Sampling\}/);
  const again = insertCitation(inserted.text, paper);
  assert.equal(again.text.match(/\\bibitem\{Koopman2024Sampling\}/g).length, 1);
});

test('大纲和括号检查能指出未完成的文稿', () => {
  const source = '\\section{引言}\n\\subsection{背景}\n\\begin{itemize}\n\\item 一条';
  assert.deepEqual(latexOutline(source).map(item => item.title), ['引言', '背景']);
  const issues = latexIssues(source);
  assert.ok(issues.some(item => item.includes('itemize')));
  assert.ok(issues.some(item => item.includes('documentclass')));
});

test('BibTeX 可以导入，引用插在光标处并补进参考文献', () => {
  const entries = parseBibtex(`@article{Mauroy2024,
  title={Koopman Operator Theory for Control},
  author={Alexandre Mauroy},
  year={2024},
  journal={IEEE TAC}
}`);
  assert.equal(entries[0].key, 'Mauroy2024');
  assert.equal(entries[0].author, 'Alexandre Mauroy');
  const source = '\\section{引言}\n已有讨论。\n\\end{document}\n';
  const withBib = ensureEntries(source, entries);
  const inserted = insertCite(withBib, ['Mauroy2024'], '\\section{引言}\n已有讨论。'.length);
  assert.match(inserted.text, /已有讨论。 \\cite\{Mauroy2024\}/);
  assert.match(inserted.text, /\\bibitem\{Mauroy2024\}/);
  assert.ok(inserted.text.indexOf('\\cite{Mauroy2024}') < inserted.text.indexOf('\\begin{thebibliography}'));
});

test('配对完整的摘要和参考文献不会被误报', () => {
  const issues = latexIssues(String.raw`\documentclass{ctexart}
\begin{document}
\begin{abstract}摘要\end{abstract}
\begin{thebibliography}{99}
\bibitem{a} 一条文献
\end{thebibliography}
\end{document}`);
  assert.deepEqual(issues, []);
});
