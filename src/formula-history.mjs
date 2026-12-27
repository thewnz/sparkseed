import { safeGet, safeRemove, safeSet } from './safe-storage.mjs';

const STORAGE_KEY = 'sparkseed:formula-history';
const MAX_RECORDS = 100;

function makeId() {
  return `fm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function sortRecords(list) {
  return [...list].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return (Date.parse(b.updatedAt || b.createdAt) || 0) - (Date.parse(a.updatedAt || a.createdAt) || 0);
  });
}

function normalizeRecord(item) {
  if (!item || typeof item !== 'object') return null;
  const latex = String(item.latex || '').trim();
  if (!latex) return null;
  const now = new Date().toISOString();
  return {
    id: String(item.id || makeId()),
    latex: latex.slice(0, 4000),
    label: String(item.label || '').trim().slice(0, 80),
    asciiMath: String(item.asciiMath || '').trim().slice(0, 4000),
    mathml: String(item.mathml || '').trim().slice(0, 12000),
    typst: String(item.typst || '').trim().slice(0, 4000),
    pinned: Boolean(item.pinned),
    createdAt: item.createdAt || now,
    updatedAt: item.updatedAt || item.createdAt || now,
  };
}

export function loadFormulaHistory() {
  try {
    const raw = safeGet(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortRecords(parsed.map(normalizeRecord).filter(Boolean)).slice(0, MAX_RECORDS);
  } catch {
    return [];
  }
}

function persistHistory(records) {
  const sorted = sortRecords(records).slice(0, MAX_RECORDS);
  safeSet(STORAGE_KEY, JSON.stringify(sorted));
  return sorted;
}

export function saveFormulaRecord(input) {
  const latex = String(input?.latex || '').trim();
  if (!latex) return loadFormulaHistory();
  const list = loadFormulaHistory();
  const now = new Date().toISOString();
  const existingIdx = input?.id
    ? list.findIndex(item => item.id === input.id)
    : list.findIndex(item => item.latex === latex);

  const typst = String(input?.typst || latexToTypst(latex)).trim();
  if (existingIdx >= 0) {
    const prev = list[existingIdx];
    const updated = normalizeRecord({
      ...prev,
      latex,
      label: input?.label !== undefined ? input.label : prev.label,
      asciiMath: input?.asciiMath || prev.asciiMath,
      mathml: input?.mathml || prev.mathml,
      typst,
      pinned: input?.pinned !== undefined ? input.pinned : prev.pinned,
      updatedAt: now,
    });
    const next = list.slice();
    next[existingIdx] = updated;
    return persistHistory(next);
  }

  const created = normalizeRecord({
    id: input?.id || makeId(),
    latex,
    label: input?.label || '',
    asciiMath: input?.asciiMath || '',
    mathml: input?.mathml || '',
    typst,
    pinned: Boolean(input?.pinned),
    createdAt: now,
    updatedAt: now,
  });
  return persistHistory([created, ...list]);
}

export function removeFormulaRecord(id) {
  const list = loadFormulaHistory();
  const next = list.filter(item => item.id !== id);
  return persistHistory(next);
}

export function togglePinFormulaRecord(id) {
  const list = loadFormulaHistory();
  const next = list.map(item => (item.id === id ? { ...item, pinned: !item.pinned } : item));
  return persistHistory(next);
}

export function clearFormulaHistory() {
  safeRemove(STORAGE_KEY);
  return [];
}

function consumeBalanced(str, start) {
  if (str[start] !== '{') return null;
  let depth = 0;
  for (let i = start; i < str.length; i++) {
    if (str[i] === '\\' && i + 1 < str.length) { i++; continue; }
    if (str[i] === '{') depth++;
    else if (str[i] === '}') {
      depth--;
      if (depth === 0) return { content: str.slice(start + 1, i), end: i + 1 };
    }
  }
  return null;
}

function replaceCommand2(src, cmd, fn) {
  let out = src;
  let guard = 0;
  while (guard++ < 40) {
    const idx = out.indexOf(cmd + '{');
    if (idx < 0) break;
    const first = consumeBalanced(out, idx + cmd.length);
    if (!first) break;
    const second = consumeBalanced(out, first.end);
    if (!second) break;
    out = out.slice(0, idx) + fn(first.content, second.content) + out.slice(second.end);
  }
  return out;
}

function replaceCommand1(src, cmd, fn) {
  let out = src;
  let guard = 0;
  while (guard++ < 60) {
    const idx = out.indexOf(cmd + '{');
    if (idx < 0) break;
    const arg = consumeBalanced(out, idx + cmd.length);
    if (!arg) break;
    out = out.slice(0, idx) + fn(arg.content) + out.slice(arg.end);
  }
  return out;
}

/** Deterministic LaTeX -> Typst math syntax converter */
export function latexToTypst(latex) {
  let out = String(latex || '').trim();
  if (!out) return '';
  out = out.replace(/\\left\s*([()[\]|.])/g, '$1').replace(/\\right\s*([()[\]|.])/g, '$1');
  out = out.replace(/\\left\\\{/g, '{').replace(/\\right\\\}/g, '}');
  out = replaceCommand2(out, '\\frac', (a, b) => `(${a}) / (${b})`);
  out = replaceCommand2(out, '\\dfrac', (a, b) => `(${a}) / (${b})`);
  out = replaceCommand2(out, '\\tfrac', (a, b) => `(${a}) / (${b})`);
  out = replaceCommand2(out, '\\binom', (a, b) => `binom(${a}, ${b})`);
  out = out.replace(/\\sqrt\[([^\]]+)\]\{([^{}]*)\}/g, 'root($1, $2)');
  out = replaceCommand1(out, '\\sqrt', a => `sqrt(${a})`);
  out = replaceCommand1(out, '\\text', a => `"${a}"`);
  out = replaceCommand1(out, '\\mathrm', a => `upright(${a})`);
  out = replaceCommand1(out, '\\mathbf', a => `bold(${a})`);
  out = replaceCommand1(out, '\\mathbb', a => `bb(${a})`);
  out = replaceCommand1(out, '\\mathcal', a => `cal(${a})`);
  out = replaceCommand1(out, '\\hat', a => `hat(${a})`);
  out = replaceCommand1(out, '\\bar', a => `macron(${a})`);
  out = replaceCommand1(out, '\\overline', a => `overline(${a})`);
  out = replaceCommand1(out, '\\vec', a => `arrow(${a})`);
  out = replaceCommand1(out, '\\tilde', a => `tilde(${a})`);
  out = replaceCommand1(out, '\\dot', a => `dot(${a})`);
  out = replaceCommand1(out, '\\ddot', a => `dot.double(${a})`);

  const tokens = [
    ['\\infty', 'oo'],
    ['\\partial', 'diff'],
    ['\\nabla', 'nabla'],
    ['\\cdot', 'dot.op'],
    ['\\times', 'times'],
    ['\\pm', 'plus.minus'],
    ['\\mp', 'minus.plus'],
    ['\\leq', '<='],
    ['\\le', '<='],
    ['\\geq', '>='],
    ['\\ge', '>='],
    ['\\neq', '!='],
    ['\\ne', '!='],
    ['\\approx', 'approx'],
    ['\\equiv', 'equiv'],
    ['\\sim', 'tilde.op'],
    ['\\propto', 'prop'],
    ['\\in', 'in'],
    ['\\notin', 'in.not'],
    ['\\subset', 'subset'],
    ['\\subseteq', 'subset.eq'],
    ['\\cup', 'union'],
    ['\\cap', 'sect'],
    ['\\forall', 'forall'],
    ['\\exists', 'exists'],
    ['\\Rightarrow', '==>'],
    ['\\rightarrow', '->'],
    ['\\to', '->'],
    ['\\Leftarrow', '<=='],
    ['\\leftarrow', '<-'],
    ['\\Leftrightarrow', '<==>'],
    ['\\leftrightarrow', '<->'],
    ['\\sum', 'sum'],
    ['\\prod', 'product'],
    ['\\int', 'integral'],
    ['\\iint', 'integral.double'],
    ['\\oint', 'integral.cont'],
    ['\\lim', 'lim'],
    ['\\log', 'log'],
    ['\\ln', 'ln'],
    ['\\exp', 'exp'],
    ['\\sin', 'sin'],
    ['\\cos', 'cos'],
    ['\\tan', 'tan'],
    ['\\max', 'max'],
    ['\\min', 'min'],
    ['\\arg', 'arg'],
    ['\\dots', 'dots.h'],
    ['\\cdots', 'dots.c'],
    ['\\vdots', 'dots.v'],
    ['\\top', 'top'],
    ['\\bot', 'bot'],
    ['\\,', ' '],
    ['\\;', ' '],
    ['\\quad', ' quad '],
  ];
  const tokenMap = new Map(tokens);
  out = out.replace(/\\(?:[a-zA-Z]+|[,;])/g, match => (tokenMap.has(match) ? tokenMap.get(match) : match));
  // Greek letters & remaining simple \cmd -> cmd
  out = out.replace(/\\(alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega)\b/g, '$1');
  // Convert remaining ^{...} / _{...} to ^(...) / _(...)
  out = out.replace(/([\^_])\{([^{}]+)\}/g, '$1($2)');
  return out.replace(/\s+/g, ' ').trim();
}

export function formatFormulaOutputs(latex, extras = {}) {
  const clean = String(latex || '').trim();
  const inlineLatex = clean ? `$${clean}$` : '';
  const displayLatex = clean ? `\\begin{equation}\n  ${clean}\n\\end{equation}` : '';
  const markdown = clean ? `$$\n${clean}\n$$` : '';
  const asciiMath = String(extras.asciiMath || '').trim();
  const mathml = String(extras.mathml || '').trim();
  const typst = clean ? (String(extras.typst || '').trim() || `$ ${latexToTypst(clean)} $`) : '';
  return {
    latex: clean,
    inlineLatex,
    displayLatex,
    markdown,
    asciiMath,
    mathml,
    typst,
  };
}
