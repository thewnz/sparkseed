import assert from 'node:assert/strict';
import { test } from 'node:test';
import { citeKey, insertCitation, latexIssues, latexOutline, renderLatexPreview } from '../src/latex-preview.mjs';

test('LaTeX 预览能显示章节、公式和引用', () => {
  const html = renderLatexPreview(String.raw`\section{方法}
能量写作 $E=mc^2$，并引用文献\cite{koopman2024}。`);
  assert.match(html, /<h2>方法<\/h2>/);
  assert.match(html, /katex/);
  assert.match(html, /\[koopman2024\]/);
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
