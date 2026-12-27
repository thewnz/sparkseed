import { safeGet, safeSet } from './safe-storage.mjs';
import { latexTemplates } from './latex-preview.mjs';

const CUSTOM_TEMPLATES_KEY = 'sparkseed:latex-custom-templates';
const MAX_CUSTOM_TEMPLATES = 30;

const EXTRA_BUILTINS = [
  {
    id: 'ieee-conf',
    label: '双栏会议论文 (IEEE 风格)',
    category: '学术会议',
    desc: '原生可编译双栏会议版式（含中英文支持、紧凑双栏与公式排版）',
    text: String.raw`\documentclass[twocolumn,10pt,a4paper]{article}
\usepackage[UTF8]{ctex}
\usepackage[top=1.8cm,bottom=2.0cm,left=1.6cm,right=1.6cm,columnsep=0.6cm]{geometry}
\usepackage{amsmath,amssymb,graphicx,booktabs}
\title{Paper Title: Concise Method and Key Contribution}
\author{First Author, Second Author}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
State the problem, core method, and main empirical gains in 150--200 words.
\end{abstract}

\section{Introduction}
Motivate the research gap and summarize your main contributions\cite{example2024}.

\section{Methodology}
Define the core objective function:
\begin{equation}
  \mathcal{L}(\theta) = \frac{1}{N}\sum_{i=1}^{N} \ell\bigl(f_\theta(x_i), y_i\bigr) + \lambda \|\theta\|_2^2
\end{equation}

\section{Experiments}
Compare baselines, ablation settings, and main quantitative metrics.

\section{Conclusion}
Summarize findings, limitations, and future work.

\begin{thebibliography}{99}
\bibitem{example2024} A. Author, "Representative Prior Work," in \emph{Proc. IEEE Conf.}, 2024.
\end{thebibliography}
\end{document}
`,
  },
  {
    id: 'neurips',
    label: '顶会单栏论文 (NeurIPS / ICML)',
    category: '学术会议',
    desc: 'NeurIPS / ICML 风格单栏会议骨架（宽页边距、中英文混排兼容）',
    text: String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[UTF8]{ctex}
\usepackage[top=2.4cm,bottom=2.4cm,left=2.6cm,right=2.6cm]{geometry}
\usepackage{amsmath,amssymb,amsthm,booktabs,graphicx}
\title{Scalable Modeling Under Structured Inductive Bias}
\author{Anonymous Authors}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
Provide a sharp summary of the hypothesis, theoretical guarantee, and benchmark results.
\end{abstract}

\section{Introduction}
Introduce the core challenge and why existing approaches fall short\cite{vaswani2017}.

\section{Preliminaries and Method}
Let $h_t \in \mathbb{R}^d$ denote the hidden state updated via:
\begin{equation}
  h_t = \bar{A}_t h_{t-1} + \bar{B}_t x_t, \qquad y_t = C_t h_t
\end{equation}

\section{Empirical Evaluation}
Report accuracy, throughput, and ablation studies across standard benchmarks.

\section{Limitations and Broader Impact}
Discuss assumptions, failure modes, and computational footprint.

\begin{thebibliography}{99}
\bibitem{vaswani2017} A. Vaswani et al., "Attention Is All You Need," \emph{NeurIPS}, 2017.
\end{thebibliography}
\end{document}
`,
  },
  {
    id: 'thesis-chapter',
    label: '中文学位论文模板',
    category: '中文写作',
    desc: '12pt 宽松行距与规范页边距，含绪论、相关工作、方法与实验章节',
    text: String.raw`\documentclass[UTF8,12pt,a4paper]{ctexart}
\usepackage[top=2.5cm,bottom=2.5cm,left=2.8cm,right=2.6cm]{geometry}
\usepackage{amsmath,amssymb,graphicx,booktabs}
\linespread{1.35}
\title{学位论文题目}
\author{研究生姓名}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
概括论文研究背景、核心创新点、实验验证结果与理论意义。
\end{abstract}

\section{绪论}
阐述研究背景、问题定义与本文组织结构\cite{example2024}。

\section{相关工作}
按技术路线梳理国内外代表性工作与局限。

\section{核心方法}
给出总体框架与目标函数定义：
\begin{equation}
  \min_{\theta} \; \mathbb{E}_{(x,y)\sim\mathcal{D}}\bigl[\mathcal{L}(f_\theta(x), y)\bigr]
\end{equation}

\section{实验设计与结果分析}
说明数据集、评价指标、对照基线与消融分析。

\section{总结与展望}
总结全文工作并指出后续研究方向。

\begin{thebibliography}{99}
\bibitem{example2024} 作者. 代表性相关文献. 期刊名称, 2024.
\end{thebibliography}
\end{document}
`,
  },
];

export function builtinLatexTemplates() {
  const base = latexTemplates().map((tpl, idx) => ({
    ...tpl,
    category: '基础模板',
    desc: idx === 0 ? '标准中文科研论文结构，支持简单与专业模式'
      : idx === 1 ? '文献精读与迁移思考提纲'
        : '极简最小可编译中文 LaTeX 文档',
    builtin: true,
  }));
  return [...base, ...EXTRA_BUILTINS.map(tpl => ({ ...tpl, builtin: true }))];
}

export function loadCustomTemplates() {
  try {
    const raw = safeGet(CUSTOM_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(item => item && typeof item.text === 'string' && item.text.trim())
      .map(item => ({
        id: String(item.id || `tpl-${Date.now()}`),
        label: String(item.label || '自定义模板').trim().slice(0, 60),
        desc: String(item.desc || '导入的 LaTeX 模板').trim().slice(0, 120),
        text: item.text,
        bib: typeof item.bib === 'string' ? item.bib : '',
        category: '自定义模板',
        custom: true,
        createdAt: item.createdAt || new Date().toISOString(),
      }))
      .slice(0, MAX_CUSTOM_TEMPLATES);
  } catch {
    return [];
  }
}

export function saveCustomTemplate({ label, text, bib = '', desc = '' }) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return loadCustomTemplates();
  const cleanLabel = String(label || '自定义模板').trim().slice(0, 60) || '自定义模板';
  const list = loadCustomTemplates();
  const entry = {
    id: `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    label: cleanLabel,
    desc: String(desc || `${cleanText.split('\n').length} 行 · 自定义导入`).trim().slice(0, 120),
    text: cleanText,
    bib: String(bib || ''),
    category: '自定义模板',
    custom: true,
    createdAt: new Date().toISOString(),
  };
  const next = [entry, ...list.filter(item => item.label !== cleanLabel)].slice(0, MAX_CUSTOM_TEMPLATES);
  safeSet(CUSTOM_TEMPLATES_KEY, JSON.stringify(next));
  return next;
}

export function removeCustomTemplate(id) {
  const next = loadCustomTemplates().filter(item => item.id !== id);
  safeSet(CUSTOM_TEMPLATES_KEY, JSON.stringify(next));
  return next;
}

export function parseImportedTemplateText(filename, text) {
  const cleanName = String(filename || '自定义模板').replace(/\.[^.]+$/, '').trim() || '自定义模板';
  const source = String(text || '').replace(/^\uFEFF/, '');
  const titleMatch = source.match(/\\title\{([^{}]{1,80})\}/);
  const label = cleanName.slice(0, 60);
  const desc = titleMatch ? `标题：${titleMatch[1].trim()}` : `${source.split(/\r?\n/).length} 行 LaTeX 模板`;
  return { label, desc, text: source };
}
