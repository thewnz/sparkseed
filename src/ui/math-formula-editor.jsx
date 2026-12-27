import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import katex from 'katex';
import { MathfieldElement } from 'mathlive';
import 'mathlive/fonts.css';
import { Icon } from '../icons.jsx';
import { MetricNumber } from './metric-number.jsx';
import { Tooltip } from './floating.jsx';
import { notify } from './toast.jsx';
import {
  clearFormulaHistory,
  formatFormulaOutputs,
  loadFormulaHistory,
  removeFormulaRecord,
  saveFormulaRecord,
  togglePinFormulaRecord,
} from '../formula-history.mjs';

// Prevent 404 sound lookups under Electron file:// protocol
try {
  MathfieldElement.soundsDirectory = null;
} catch { /* ignore */ }

const PALETTE_GROUPS = [
  {
    id: 'basic',
    label: '基础分式',
    items: [
      { preview: '\\frac{a}{b}', insert: '\\frac{#0}{#?}', title: '分式' },
      { preview: 'x^{n}', insert: '#0^{#?}', title: '上标/幂' },
      { preview: 'x_{i}', insert: '#0_{#?}', title: '下标' },
      { preview: '\\sqrt{x}', insert: '\\sqrt{#0}', title: '平方根' },
      { preview: '\\sqrt[n]{x}', insert: '\\sqrt[#?]{#0}', title: 'n 次方根' },
      { preview: '\\left(\\frac{a}{b}\\right)', insert: '\\left(#0\\right)', title: '自适应括号' },
      { preview: '\\left|x\\right|', insert: '\\left|#0\\right|', title: '绝对值' },
      { preview: '\\left\\|x\\right\\|_2', insert: '\\left\\|#0\\right\\|_2', title: 'L2 范数' },
      { preview: '\\pm', insert: '\\pm', title: '正负号' },
      { preview: '\\times', insert: '\\times', title: '乘号' },
      { preview: '\\cdot', insert: '\\cdot', title: '点乘' },
      { preview: '\\approx', insert: '\\approx', title: '约等于' },
    ],
  },
  {
    id: 'calculus',
    label: '微积分',
    items: [
      { preview: '\\sum_{i=1}^{n}', insert: '\\sum_{i=1}^{n} #0', title: '求和' },
      { preview: '\\prod_{i=1}^{n}', insert: '\\prod_{i=1}^{n} #0', title: '连乘' },
      { preview: '\\int_{a}^{b}', insert: '\\int_{a}^{b} #0\\,dx', title: '定积分' },
      { preview: '\\iint_{D}', insert: '\\iint_{D} #0\\,dx\\,dy', title: '二重积分' },
      { preview: '\\oint_{C}', insert: '\\oint_{C} #0\\,ds', title: '环路积分' },
      { preview: '\\lim_{x\\to\\infty}', insert: '\\lim_{x\\to\\infty} #0', title: '极限' },
      { preview: '\\frac{dy}{dx}', insert: '\\frac{d#0}{dx}', title: '一阶导数' },
      { preview: '\\frac{\\partial f}{\\partial x}', insert: '\\frac{\\partial #0}{\\partial x}', title: '偏导数' },
      { preview: '\\nabla f', insert: '\\nabla #0', title: '梯度' },
      { preview: '\\infty', insert: '\\infty', title: '无穷大' },
      { preview: '\\arg\\min', insert: '\\arg\\min_{#0}', title: 'argmin' },
      { preview: '\\arg\\max', insert: '\\arg\\max_{#0}', title: 'argmax' },
    ],
  },
  {
    id: 'matrix',
    label: '矩阵方程',
    items: [
      { preview: '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', insert: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', title: '圆括号矩阵' },
      { preview: '\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}', insert: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}', title: '方括号矩阵' },
      { preview: '\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}', insert: '\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}', title: '行列式' },
      { preview: '\\begin{cases}x,&x\\ge0\\\\0,&x<0\\end{cases}', insert: '\\begin{cases} #0, & x \\ge 0 \\\\ 0, & x < 0 \\end{cases}', title: '分段函数' },
      { preview: '\\mathbf{A}^\\top', insert: '\\mathbf{#0}^{\\top}', title: '矩阵转置' },
      { preview: '\\mathbf{A}^{-1}', insert: '\\mathbf{#0}^{-1}', title: '逆矩阵' },
      { preview: '\\mathrm{tr}(A)', insert: '\\mathrm{tr}\\left(#0\\right)', title: '矩阵迹' },
      { preview: '\\det(A)', insert: '\\det\\left(#0\\right)', title: '行列式函数' },
      { preview: '\\otimes', insert: '\\otimes', title: '张量积' },
      { preview: '\\odot', insert: '\\odot', title: '哈达玛积' },
    ],
  },
  {
    id: 'greek',
    label: '希腊字母',
    items: [
      { preview: '\\alpha', insert: '\\alpha', title: 'alpha' },
      { preview: '\\beta', insert: '\\beta', title: 'beta' },
      { preview: '\\gamma', insert: '\\gamma', title: 'gamma' },
      { preview: '\\delta', insert: '\\delta', title: 'delta' },
      { preview: '\\epsilon', insert: '\\epsilon', title: 'epsilon' },
      { preview: '\\theta', insert: '\\theta', title: 'theta' },
      { preview: '\\lambda', insert: '\\lambda', title: 'lambda' },
      { preview: '\\mu', insert: '\\mu', title: 'mu' },
      { preview: '\\sigma', insert: '\\sigma', title: 'sigma' },
      { preview: '\\phi', insert: '\\phi', title: 'phi' },
      { preview: '\\omega', insert: '\\omega', title: 'omega' },
      { preview: '\\Delta', insert: '\\Delta', title: 'Delta' },
      { preview: '\\Sigma', insert: '\\Sigma', title: 'Sigma' },
      { preview: '\\Omega', insert: '\\Omega', title: 'Omega' },
    ],
  },
  {
    id: 'logic',
    label: '集合逻辑',
    items: [
      { preview: '\\in', insert: '\\in', title: '属于' },
      { preview: '\\notin', insert: '\\notin', title: '不属于' },
      { preview: '\\subseteq', insert: '\\subseteq', title: '子集' },
      { preview: '\\cup', insert: '\\cup', title: '并集' },
      { preview: '\\cap', insert: '\\cap', title: '交集' },
      { preview: '\\emptyset', insert: '\\emptyset', title: '空集' },
      { preview: '\\mathbb{R}', insert: '\\mathbb{R}', title: '实数集' },
      { preview: '\\mathbb{E}', insert: '\\mathbb{E}', title: '期望符号' },
      { preview: '\\forall', insert: '\\forall', title: '任意' },
      { preview: '\\exists', insert: '\\exists', title: '存在' },
      { preview: '\\le', insert: '\\le', title: '小于等于' },
      { preview: '\\ge', insert: '\\ge', title: '大于等于' },
      { preview: '\\ne', insert: '\\ne', title: '不等于' },
      { preview: '\\equiv', insert: '\\equiv', title: '恒等于' },
    ],
  },
  {
    id: 'stats',
    label: '概率统计',
    items: [
      { preview: '\\mathbb{E}[X]', insert: '\\mathbb{E}\\left[#0\\right]', title: '数学期望' },
      { preview: 'P(A\\mid B)', insert: 'P(#0 \\mid #?)', title: '条件概率' },
      { preview: '\\mathcal{N}(\\mu,\\sigma^2)', insert: '\\mathcal{N}(\\mu, \\sigma^2)', title: '正态分布' },
      { preview: 'D_{\\mathrm{KL}}(P\\|Q)', insert: 'D_{\\mathrm{KL}}(P \\parallel Q)', title: 'KL 散度' },
      { preview: '\\binom{n}{k}', insert: '\\binom{n}{k}', title: '组合数' },
      { preview: '\\sim', insert: '\\sim', title: '服从分布' },
      { preview: '\\hat{y}', insert: '\\hat{#0}', title: '估计值' },
      { preview: '\\bar{x}', insert: '\\bar{#0}', title: '样本均值' },
      { preview: '\\vec{v}', insert: '\\vec{#0}', title: '向量' },
      { preview: '\\tilde{x}', insert: '\\tilde{#0}', title: '波浪号' },
      { preview: '\\rightarrow', insert: '\\rightarrow', title: '右箭头' },
      { preview: '\\Rightarrow', insert: '\\Rightarrow', title: '推出' },
    ],
  },
];

const FORMAT_TABS = [
  ['latex', 'LaTeX'],
  ['inlineLatex', '行内 $...$'],
  ['displayLatex', '独立方程'],
  ['asciiMath', 'AsciiMath'],
  ['mathml', 'MathML'],
  ['typst', 'Typst'],
  ['markdown', 'Markdown'],
];

const timeFormat = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const katexCache = new Map();
function renderKatexHtml(tex, displayMode = false) {
  const key = (displayMode ? 'D:' : 'I:') + (tex || '');
  const cached = katexCache.get(key);
  if (cached !== undefined) return cached;
  let html = '';
  try {
    html = katex.renderToString(tex || '', { throwOnError: false, displayMode, strict: 'ignore' });
  } catch {
    html = '';
  }
  if (katexCache.size > 300) katexCache.delete(katexCache.keys().next().value);
  katexCache.set(key, html);
  return html;
}

export function MathFormulaEditor({ open, initialLatex = '', targetLabel = '', onInsert, onClose }) {
  const mathfieldRef = useRef(null);
  const [latex, setLatex] = useState(initialLatex || '');
  const [label, setLabel] = useState('');
  const [editingId, setEditingId] = useState('');
  const [paletteTab, setPaletteTab] = useState('basic');
  const [formatTab, setFormatTab] = useState('latex');
  const [liveExtra, setLiveExtra] = useState({ asciiMath: '', mathml: '' });
  const [history, setHistory] = useState(() => loadFormulaHistory());
  const [historyQuery, setHistoryQuery] = useState('');
  const deferredQuery = useDeferredValue(historyQuery);
  const [confirmClear, setConfirmClear] = useState(false);

  // Sync initial formula on open
  useEffect(() => {
    if (!open) return;
    const seed = String(initialLatex || '').trim();
    setLatex(seed);
    setLabel('');
    setEditingId('');
    setConfirmClear(false);
    setHistory(loadFormulaHistory());
  }, [open, initialLatex]);

  // Escape to close (ignore if virtual keyboard open or typing special keys cleanly)
  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (confirmClear) setConfirmClear(false);
        else onClose?.();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose, confirmClear]);

  // Bind MathLive web component events & keep value synced
  useEffect(() => {
    if (!open) return undefined;
    const el = mathfieldRef.current;
    if (!el) return undefined;

    try {
      el.mathVirtualKeyboardPolicy = 'manual';
      if (el.value !== latex) el.value = latex;
    } catch { /* ignore */ }

    function extractFormats() {
      let ascii = '';
      let mml = '';
      try { ascii = el.getValue('ascii-math') || ''; } catch { /* ignore */ }
      try { mml = el.getValue('math-ml') || ''; } catch { /* ignore */ }
      if (!mml && el.value) {
        try { mml = katex.renderToString(el.value, { output: 'mathml', throwOnError: false }); } catch { /* ignore */ }
      }
      setLiveExtra({ asciiMath: ascii, mathml: mml });
    }

    function onInput() {
      const nextVal = el.value || '';
      setLatex(nextVal);
      extractFormats();
    }

    el.addEventListener('input', onInput);
    extractFormats();
    const raf = requestAnimationFrame(() => {
      try { el.focus(); } catch { /* ignore */ }
    });
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('input', onInput);
      try { window.mathVirtualKeyboard?.hide?.(); } catch { /* ignore */ }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = mathfieldRef.current;
    const next = String(initialLatex || '');
    if (el && el.value !== next) {
      try { el.setValue(next, { silenceNotifications: true }); } catch { /* ignore */ }
    }
  }, [open, initialLatex]);
  function syncLatexValue(next) {
    setLatex(next);
    const el = mathfieldRef.current;
    if (el && el.value !== next) {
      try {
        el.setValue(next, { silenceNotifications: true });
        const ascii = el.getValue('ascii-math') || '';
        let mml = '';
        try { mml = el.getValue('math-ml') || ''; } catch { /* ignore */ }
        if (!mml && next.trim()) {
          try { mml = katex.renderToString(next, { output: 'mathml', throwOnError: false }); } catch { /* ignore */ }
        }
        setLiveExtra({ asciiMath: ascii, mathml: mml });
      } catch {
        let mml = '';
        if (next.trim()) {
          try { mml = katex.renderToString(next, { output: 'mathml', throwOnError: false }); } catch { /* ignore */ }
        }
        setLiveExtra(prev => ({ ...prev, mathml: mml }));
      }
    }
  }

  function insertSymbol(snippet) {
    const el = mathfieldRef.current;
    if (el && typeof el.executeCommand === 'function') {
      try {
        el.focus();
        el.executeCommand(['insert', snippet, { focus: true, feedback: false }]);
        const nextVal = el.value || '';
        setLatex(nextVal);
        let ascii = '';
        let mml = '';
        try { ascii = el.getValue('ascii-math') || ''; } catch { /* ignore */ }
        try { mml = el.getValue('math-ml') || ''; } catch { /* ignore */ }
        setLiveExtra({ asciiMath: ascii, mathml: mml });
        return;
      } catch { /* fallback below */ }
    }
    syncLatexValue((latex ? latex + ' ' : '') + snippet.replace(/#0|#\?/g, ''));
  }

  function toggleKeyboard() {
    const el = mathfieldRef.current;
    try {
      el?.focus();
      el?.executeCommand?.('toggleVirtualKeyboard');
    } catch { /* ignore */ }
  }

  const outputs = useMemo(() => {
    let fallbackMathml = liveExtra.mathml;
    if (!fallbackMathml && latex.trim()) {
      try { fallbackMathml = katex.renderToString(latex, { output: 'mathml', throwOnError: false }); } catch { /* ignore */ }
    }
    return formatFormulaOutputs(latex, { asciiMath: liveExtra.asciiMath, mathml: fallbackMathml });
  }, [latex, liveExtra]);

  const activeFormatCode = outputs[formatTab] || '';

  const activePalette = useMemo(
    () => PALETTE_GROUPS.find(g => g.id === paletteTab) || PALETTE_GROUPS[0],
    [paletteTab]
  );

  const filteredHistory = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    if (!term) return history;
    return history.filter(item =>
      (item.label + ' ' + item.latex + ' ' + (item.asciiMath || '') + ' ' + (item.typst || '')).toLowerCase().includes(term)
    );
  }, [history, deferredQuery]);

  function handleSaveRecord() {
    const clean = latex.trim();
    if (!clean) {
      notify.error('请先输入公式内容');
      return;
    }
    const next = saveFormulaRecord({
      id: editingId || undefined,
      latex: clean,
      label: label.trim(),
      asciiMath: outputs.asciiMath,
      mathml: outputs.mathml,
      typst: outputs.typst,
    });
    setHistory(next);
    notify.success('公式已保存到历史记录');
  }

  function handleInsert(mode) {
    const clean = latex.trim();
    if (!clean) {
      notify.error('请先输入公式内容');
      return;
    }
    const next = saveFormulaRecord({
      id: editingId || undefined,
      latex: clean,
      label: label.trim(),
      asciiMath: outputs.asciiMath,
      mathml: outputs.mathml,
      typst: outputs.typst,
    });
    setHistory(next);
    onInsert?.(clean, mode);
    onClose?.();
  }

  async function copyCode(text, labelText) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      notify.copied(`已复制 ${labelText}`);
    } catch {
      notify.error('复制失败');
    }
  }

  function loadFromHistory(item) {
    setEditingId(item.id);
    setLabel(item.label || '');
    syncLatexValue(item.latex);
    notify.info('已载入历史公式');
  }

  function deleteRecord(id) {
    const next = removeFormulaRecord(id);
    setHistory(next);
    if (editingId === id) setEditingId('');
    notify.info('已删除公式记录');
  }

  function togglePin(id) {
    setHistory(togglePinFormulaRecord(id));
  }

  if (!open) return null;

  return createPortal(
    <div
      className="ss-math-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="全数学公式编辑器"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div className="ss-math-modal">
        <header className="ss-math-head">
          <div className="ss-math-head-title">
            <span className="ss-math-head-icon"><Icon name="bibtex" /></span>
            <div>
              <h2>数学公式编辑器</h2>
              <p className="muted">
                {targetLabel ? `正在编辑：${targetLabel}` : 'MathLive 可视化排版 · 支持 LaTeX / AsciiMath / MathML / Typst 互转与历史管理'}
              </p>
            </div>
          </div>
          <div className="ds-inline">
            <Tooltip content="弹出/收起 MathLive 虚拟数学键盘">
              <button type="button" className="quiet icon-label" onClick={toggleKeyboard}>
                <Icon name="keyboard" /><span>虚拟键盘</span>
              </button>
            </Tooltip>
            <Tooltip content="清空当前画布">
              <button type="button" className="quiet icon-label" disabled={!latex} onClick={() => { setEditingId(''); setLabel(''); syncLatexValue(''); }}>
                <Icon name="refresh" /><span>清空</span>
              </button>
            </Tooltip>
            <button type="button" className="quiet icon-only-btn" aria-label="关闭公式编辑器" onClick={onClose}>
              <Icon name="close" />
            </button>
          </div>
        </header>

        <div className="ss-math-body ant-grid-24">
          <section className="ss-math-workspace col-span-15 ds-stack">
            <div className="ss-math-field-card ds-box">
              <div className="ss-math-field-label">
                <span>可视化编辑区（所见即所得，可直接输入 \frac、\sum 或点击下方符号）</span>
                <input
                  className="ss-math-label-input"
                  value={label}
                  maxLength={60}
                  placeholder="公式备注名（选填，便于检索）"
                  aria-label="公式备注名称"
                  onChange={e => setLabel(e.target.value)}
                />
              </div>
              <div className="ss-math-field-wrap">
                <math-field ref={mathfieldRef} class="ss-math-field" />
              </div>
            </div>

            <div className="ss-math-palette ds-box">
              <div className="ss-math-palette-tabs segmented-pills" role="tablist" aria-label="符号分类">
                {PALETTE_GROUPS.map(group => (
                  <button
                    key={group.id}
                    type="button"
                    role="tab"
                    className="quiet"
                    aria-selected={paletteTab === group.id}
                    onClick={() => setPaletteTab(group.id)}
                  >
                    {group.label}
                  </button>
                ))}
              </div>
              <div className="ss-math-palette-grid" role="group" aria-label={activePalette.label}>
                {activePalette.items.map(sym => (
                  <Tooltip key={sym.title + sym.preview} content={sym.title}>
                    <button
                      type="button"
                      className="ss-math-symbol-btn"
                      onClick={() => insertSymbol(sym.insert)}
                      dangerouslySetInnerHTML={{ __html: renderKatexHtml(sym.preview, false) }}
                    />
                  </Tooltip>
                ))}
              </div>
            </div>

            <div className="ss-math-raw-wrap ds-box">
              <div className="ss-math-section-head">
                <label htmlFor="ss-math-raw-input">LaTeX 源码（双向同步）</label>
                <button
                  type="button"
                  className="quiet icon-label"
                  disabled={!latex.trim()}
                  onClick={() => void copyCode(latex.trim(), 'LaTeX')}
                >
                  <Icon name="copy" /><span>复制 LaTeX</span>
                </button>
              </div>
              <textarea
                id="ss-math-raw-input"
                className="ss-math-raw-latex"
                rows={2}
                spellCheck={false}
                value={latex}
                placeholder="例如：\hat{y} = \sum_{i=1}^{n} w_i x_i + b"
                onChange={e => syncLatexValue(e.target.value)}
              />
            </div>

            <div className="ss-math-formats ds-box">
              <div className="ss-math-section-head">
                <div className="segmented-pills ss-math-format-tabs" role="tablist" aria-label="输出格式">
                  {FORMAT_TABS.map(([id, text]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      className="quiet"
                      aria-selected={formatTab === id}
                      onClick={() => setFormatTab(id)}
                    >
                      {text}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="quiet icon-label"
                  disabled={!activeFormatCode}
                  onClick={() => void copyCode(activeFormatCode, FORMAT_TABS.find(([id]) => id === formatTab)?.[1] || '公式代码')}
                >
                  <Icon name="copy" /><span>复制代码</span>
                </button>
              </div>
              <pre className="ss-math-code-box"><code>{activeFormatCode || '输入公式后自动转换为对应代码格式…'}</code></pre>
            </div>

            <footer className="ss-math-actions">
              <button type="button" className="quiet icon-label" disabled={!latex.trim()} onClick={handleSaveRecord}>
                <Icon name="check" /><span>仅保存到历史</span>
              </button>
              <div className="ds-inline">
                {onInsert && (
                  <>
                    <button type="button" className="quiet icon-label" disabled={!latex.trim()} onClick={() => handleInsert('inline')}>
                      <Icon name="plus" /><span>插入行内 $…$</span>
                    </button>
                    <button type="button" className="primary icon-label" disabled={!latex.trim()} onClick={() => handleInsert('block')}>
                      <Icon name="forward" /><span>插入独立公式</span>
                    </button>
                  </>
                )}
              </div>
            </footer>
          </section>

          <aside className="ss-math-history col-span-9" aria-label="公式历史记录">
            <header className="ss-math-history-head">
              <div className="ds-inline">
                <Icon name="history" />
                <strong>公式历史</strong>
                <span className="pill-counter"><MetricNumber value={history.length} /></span>
              </div>
              {history.length > 0 && (
                confirmClear ? (
                  <div className="ds-inline">
                    <button type="button" className="quiet latex-toolbar-danger" onClick={() => {
                      setHistory(clearFormulaHistory());
                      setEditingId('');
                      setConfirmClear(false);
                      notify.info('已清空全部公式历史');
                    }}>确认清空</button>
                    <button type="button" className="quiet" onClick={() => setConfirmClear(false)}>取消</button>
                  </div>
                ) : (
                  <button type="button" className="quiet" onClick={() => setConfirmClear(true)}>清空</button>
                )
              )}
            </header>

            <label className="search-input-box ss-math-history-search">
              <Icon name="search" />
              <input
                type="search"
                value={historyQuery}
                maxLength={80}
                placeholder="筛选历史公式或备注"
                aria-label="筛选历史公式"
                onChange={e => setHistoryQuery(e.target.value)}
              />
              {historyQuery && (
                <button type="button" className="quiet icon-only-btn" aria-label="清除筛选" onClick={() => setHistoryQuery('')}>
                  <Icon name="close" />
                </button>
              )}
            </label>

            <div className="ss-math-history-list">
              {filteredHistory.length ? filteredHistory.map(item => (
                <article
                  key={item.id}
                  className="ss-math-history-card"
                  data-active={editingId === item.id || undefined}
                  data-pinned={item.pinned || undefined}
                >
                  <button
                    type="button"
                    className="ss-math-history-main"
                    onClick={() => loadFromHistory(item)}
                  >
                    <div className="ss-math-history-meta">
                      <span className="ss-math-history-name">
                        {item.pinned && <Icon name="pin" />}
                        {item.label || '未命名公式'}
                      </span>
                      <time>{item.updatedAt && Number.isFinite(Date.parse(item.updatedAt)) ? timeFormat.format(new Date(item.updatedAt)) : ''}</time>
                    </div>
                    <div
                      className="ss-math-history-preview"
                      dangerouslySetInnerHTML={{ __html: renderKatexHtml(item.latex, false) }}
                    />
                    <code className="ss-math-history-tex">{item.latex}</code>
                  </button>
                  <div className="ss-math-history-actions">
                    <Tooltip content={item.pinned ? '取消置顶' : '置顶公式'}>
                      <button type="button" className="quiet icon-only-btn" aria-pressed={item.pinned} aria-label={item.pinned ? '取消置顶' : '置顶'} onClick={() => togglePin(item.id)}>
                        <Icon name="pin" />
                      </button>
                    </Tooltip>
                    <Tooltip content="复制 LaTeX">
                      <button type="button" className="quiet icon-only-btn" aria-label="复制 LaTeX" onClick={() => void copyCode(item.latex, 'LaTeX')}>
                        <Icon name="copy" />
                      </button>
                    </Tooltip>
                    {onInsert && (
                      <Tooltip content="直接插入文稿">
                        <button type="button" className="quiet icon-only-btn" aria-label="插入文稿" onClick={() => { onInsert(item.latex, 'block'); onClose?.(); }}>
                          <Icon name="forward" />
                        </button>
                      </Tooltip>
                    )}
                    <Tooltip content="删除此记录">
                      <button type="button" className="quiet icon-only-btn ss-math-del-btn" aria-label="删除公式记录" onClick={() => deleteRecord(item.id)}>
                        <Icon name="trash" />
                      </button>
                    </Tooltip>
                  </div>
                </article>
              )) : (
                <div className="ss-math-history-empty">
                  <Icon name="history" />
                  <p>{history.length ? '没有匹配的历史公式' : '暂无保存的公式记录'}</p>
                  <small className="muted">点击「仅保存到历史」或插入文稿时将自动记录在此</small>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>,
    document.body
  );
}
