import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { Icon } from './icons.jsx';
import {
  citedKeys, commandSuggestions, ensureEntries, entryFromPaper, formatBibtexEntry, insertCite,
  latexIssues, latexOutline, parseBibtex, renderLatexPreview, writingHints,
} from './latex-preview.mjs';
import {
  applyTemplateToSource,
  citationToken,
  detectTemplateDivergence,
  extractTemplatePreamble,
  parseSimpleDoc,
  serializeSimpleDoc,
  simpleDocSupport,
} from './latex-simple.mjs';
import { pdfBytes, renderPdfPages, sheetsToPdf } from './latex-pdf-client.mjs';
import {
  builtinLatexTemplates, loadCustomTemplates, parseImportedTemplateText, removeCustomTemplate, saveCustomTemplate,
} from './latex-templates.mjs';
import { safeGet, safeSet } from './safe-storage.mjs';
import { readPageCache, writePageCache } from './page-cache.mjs';
import { PageSkeleton } from './ui/page-skeleton.jsx';
import { FloatingPopover, Tooltip } from './ui/floating.jsx';
import { SparkDropzone } from './ui/dropzone.jsx';
import { MetricNumber } from './ui/metric-number.jsx';
import { notify } from './ui/toast.jsx';
import 'katex/dist/katex.min.css';
import './latex-writing.css';

const MathFormulaEditor = lazy(() =>
  import('./ui/math-formula-editor.jsx').then(m => ({ default: m.MathFormulaEditor }))
);

const api = window.recorder;
const narrowWriting = () => {
  if (typeof document === 'undefined') return false;
  const host = document.querySelector('.workspace-content');
  return (host?.clientWidth || window.innerWidth) <= 780;
};
const snippets = [
  ['章节', '\\section{标题}\n', '标题', true, '插入一级章节'],
  ['小节', '\\subsection{标题}\n', '标题', true, '插入二级小节'],
  ['加粗', '\\textbf{文字}', '文字', false, '粗体强调'],
  ['斜体', '\\emph{文字}', '文字', false, '斜体强调'],
  ['行内公式', '$x$', 'x', false, '行内数学公式'],
  ['独立公式', '\\begin{equation}\n  \n\\end{equation}\n', '', true, '带编号独立方程'],
  ['列表', '\\begin{itemize}\n  \\item \n\\end{itemize}\n', '', true, '无序项目列表'],
  ['表格', '\\begin{table}[ht]\n  \\centering\n  \\caption{表题}\n  \\begin{tabular}{lcc}\n    \\hline\n    方法 & 指标 A & 指标 B \\\\\n    \\hline\n    基线 & 0.0 & 0.0 \\\\\n    \\hline\n  \\end{tabular}\n\\end{table}\n', '表题', true, '三线学术表格'],
  ['图片', '\\begin{figure}[ht]\n  \\centering\n  \\includegraphics[width=0.8\\linewidth]{figure}\n  \\caption{图题}\n  \\label{fig:main}\n\\end{figure}\n', '图题', true, '浮动插图环境'],
];

const savingLatex = new Set();

function cacheLatexDraft(id, title, text) {
  const cached = readPageCache('notes');
  if (cached) writePageCache('notes', cached.map(note => (note.id === id ? { ...note, title, text } : note)));
}

function trackLatexSave(task) {
  savingLatex.add(task);
  void task.finally(() => savingLatex.delete(task)).catch(() => {});
  return task;
}

function isLatexNote(note) {
  return (note?.tags || []).includes('LaTeX');
}

function download(name, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const inlineKatexCache = new Map();
function renderInlineKatex(tex) {
  const key = String(tex || '').trim() || '\\text{空白公式}';
  const cached = inlineKatexCache.get(key);
  if (cached !== undefined) return cached;
  try {
    const html = katex.renderToString(key, {
      throwOnError: false,
      displayMode: true,
      strict: 'ignore',
    });
    if (inlineKatexCache.size >= 120) {
      inlineKatexCache.delete(inlineKatexCache.keys().next().value);
    }
    inlineKatexCache.set(key, html);
    return html;
  } catch {
    return '';
  }
}

async function extractZipTemplate(file) {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files).filter(entry => !entry.dir && !entry.name.startsWith('__MACOSX/'));
  const texFiles = entries.filter(entry => /\.tex$/i.test(entry.name));
  if (!texFiles.length) throw new Error('ZIP 压缩包中没有找到 .tex 文件。');
  let mainEntry = texFiles.find(entry => /(^|\/)(main|paper|manuscript|thesis)\.tex$/i.test(entry.name)) || texFiles[0];
  let mainText = await mainEntry.async('string');
  for (const candidate of texFiles) {
    const candidateText = await candidate.async('string');
    if (candidateText.includes('\\begin{document}')) {
      mainEntry = candidate;
      mainText = candidateText;
      break;
    }
  }
  const bibEntry = entries.find(entry => /\.bib$/i.test(entry.name));
  const bibText = bibEntry ? await bibEntry.async('string') : '';
  const parsed = parseImportedTemplateText(file.name, mainText);
  return { ...parsed, bib: bibText };
}

function loadDocTemplateMap() {
  try {
    const raw = safeGet('sparkseed:latex-doc-templates');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveDocTemplateId(docId, templateId) {
  if (!docId || !templateId) return;
  const map = loadDocTemplateMap();
  map[docId] = templateId;
  safeSet('sparkseed:latex-doc-templates', JSON.stringify(map));
}

export function LatexWriting({ papers = [], droppedFiles = null, onDropConsumed }) {
  const editor = useRef(null);
  const gutterRef = useRef(null);
  const sheetHost = useRef(null);
  const saveTimer = useRef(null);
  const pdfTimer = useRef(null);
  const guideTimer = useRef(null);
  const guideHold = useRef(false);
  const pdfSeq = useRef(0);
  const latest = useRef({ id: '', title: '', source: '' });
  const pdfRef = useRef(null);

  const [seedNotes] = useState(() => readPageCache('notes')?.filter(isLatexNote));
  const seedDoc = seedNotes?.[0];
  const [notesReady, setNotesReady] = useState(Boolean(seedNotes));
  const [notes, setNotes] = useState(() => seedNotes || []);
  const [noteQuery, setNoteQuery] = useState('');
  const deferredNoteQuery = useDeferredValue(noteQuery);
  const [activeId, setActiveId] = useState(seedDoc?.id || '');
  const [title, setTitle] = useState(seedDoc?.title || '');
  const [source, setSource] = useState(seedDoc?.text || '');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [paperQuery, setPaperQuery] = useState('');
  const [citeOpen, setCiteOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guide, setGuide] = useState(null);
  const [guideBusy, setGuideBusy] = useState(false);
  const [guideError, setGuideError] = useState('');
  const [seedPdf] = useState(() => {
    const cached = readPageCache('latex-pdf');
    return seedDoc && cached?.id === seedDoc.id && cached.source === (seedDoc.text || '') ? cached : null;
  });
  const [pdfPages, setPdfPages] = useState(() => seedPdf?.pages || []);
  const [pdfState, setPdfState] = useState(seedPdf ? 'ready' : 'idle');
  const [pdfNote, setPdfNote] = useState(seedPdf?.note || '');
  const [pdfZoom, setPdfZoom] = useState(1);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pane, setPane] = useState(() => (narrowWriting() ? 'source' : 'split'));
  const [railOpen, setRailOpen] = useState(() => (typeof window !== 'undefined' && window.innerWidth <= 719 ? false : safeGet('sparkseed.latex.rail') !== 'false'));
  const [suggestIndex, setSuggestIndex] = useState(0);
  const [writingMode, setWritingMode] = useState(() => {
    const saved = safeGet('sparkseed.latex.mode', 'simple');
    return saved === 'pro' || saved === 'sync' ? saved : 'simple';
  });
  const [customTemplates, setCustomTemplates] = useState(() => loadCustomTemplates());
  const [docTemplates, setDocTemplates] = useState(() => loadDocTemplateMap());
  const [seedSimple] = useState(() => {
    if (!seedDoc) return null;
    const text = seedDoc.text || '';
    const tplId = docTemplates[seedDoc.id];
    const tpl = tplId ? [...customTemplates, ...builtinLatexTemplates()].find(t => t.id === tplId) : null;
    return parseSimpleDoc(text, papers.map(entryFromPaper), extractTemplatePreamble(tpl ? tpl.text : text));
  });
  const [simpleDoc, setSimpleDoc] = useState(seedSimple);
  const [simpleLocked, setSimpleLocked] = useState(Boolean(seedSimple?.support.advanced));
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [toolbarTplOpen, setToolbarTplOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [saveImportAsTemplate, setSaveImportAsTemplate] = useState(true);
  const [formulaOpen, setFormulaOpen] = useState(false);
  const [formulaSeed, setFormulaSeed] = useState({ latex: '', label: '', sectionIndex: null, blockIndex: null });
  const syncedBaselines = useRef({});

  const caretRef = useRef(0);
  const simpleFocus = useRef(null);
  const [library, setLibrary] = useState([]);
  const deferredSource = useDeferredValue(source);
  const preview = useMemo(() => renderLatexPreview(deferredSource), [deferredSource]);
  const builtinTemplates = useMemo(() => builtinLatexTemplates(), []);
  const allTemplates = useMemo(() => [...customTemplates, ...builtinTemplates], [customTemplates, builtinTemplates]);

  const activeTemplate = useMemo(() => {
    const mappedId = activeId ? docTemplates[activeId] : '';
    const byId = mappedId && allTemplates.find(t => t.id === mappedId);
    if (byId) return byId;
    if (deferredSource.trim()) {
      const currentPre = extractTemplatePreamble(deferredSource);
      const matched = allTemplates.find(t => extractTemplatePreamble(t.text) === currentPre);
      if (matched) return matched;
    }
    return builtinTemplates[0];
  }, [activeId, docTemplates, allTemplates, builtinTemplates, deferredSource]);

  const expectedPreamble = useMemo(
    () => extractTemplatePreamble(activeTemplate?.text || ''),
    [activeTemplate],
  );

  const divergence = useMemo(
    () => (activeId && deferredSource.trim() ? detectTemplateDivergence(deferredSource, expectedPreamble) : { diverged: false, reasons: [], details: [] }),
    [activeId, deferredSource, expectedPreamble],
  );

  useEffect(() => {
    if (!citeOpen && !guideOpen) return undefined;
    function onKey(event) {
      if (event.key !== 'Escape') return;
      setCiteOpen(false);
      setGuideOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [citeOpen, guideOpen]);

  const outline = useMemo(() => latexOutline(deferredSource), [deferredSource]);
  const issues = useMemo(() => latexIssues(deferredSource), [deferredSource]);
  const hints = useMemo(() => writingHints(deferredSource), [deferredSource]);
  const lineCount = useMemo(() => Math.max(1, source.split('\n').length), [source]);
  const lineNumbers = useMemo(() => Array.from({ length: lineCount }, (_, i) => <span key={i}>{i + 1}</span>), [lineCount]);
  const charCount = useMemo(() => source.replace(/\s+/g, '').length, [source]);
  const dirtyRef = useRef(false);
  latest.current = { id: activeId, title, source };

  const filteredNotes = useMemo(() => {
    const term = deferredNoteQuery.trim().toLowerCase();
    if (!term) return notes;
    return notes.filter(note => (note.title || '').toLowerCase().includes(term) || (note.text || '').toLowerCase().includes(term));
  }, [notes, deferredNoteQuery]);

  const catalog = useMemo(() => {
    const fromLibrary = papers.map(entryFromPaper);
    const merged = [...library];
    for (const entry of fromLibrary) {
      if (!merged.some(item => item.key === entry.key || (entry.paperId && item.paperId === entry.paperId))) merged.push(entry);
    }
    return merged;
  }, [papers, library]);

  const usedKeys = useMemo(() => citedKeys(deferredSource), [deferredSource]);
  const usedLabels = useMemo(() => {
    const bibliography = parseSimpleDoc(deferredSource).bibliography;
    return usedKeys.map(key => {
      const fromLibrary = catalog.find(entry => entry.key === key)?.title;
      if (fromLibrary) return fromLibrary;
      const fromBib = bibliography.find(item => item.key === key)?.text || '';
      const parts = fromBib.split(/[.。]/).map(part => part.trim()).filter(Boolean);
      return (parts[1] || parts[0] || key).slice(0, 40);
    });
  }, [usedKeys, catalog, deferredSource]);

  const references = useMemo(() => {
    const query = paperQuery.trim().toLowerCase();
    return catalog.filter(entry => !query || [entry.title, entry.author, entry.year, entry.key].some(value => String(value || '').toLowerCase().includes(query)));
  }, [catalog, paperQuery]);

  const visibleIssues = writingMode === 'simple' ? issues.filter(item => !item.includes('\\')) : issues;
  const visibleHints = writingMode === 'simple' ? hints.filter(item => !item.includes('\\')) : hints;

  async function reload(preferredId = activeId, prefetched) {
    const all = prefetched || await api.listNotes();
    writePageCache('notes', all);
    const rows = all.filter(isLatexNote);
    setNotes(rows);
    const current = rows.find(note => note.id === preferredId) || rows[0] || null;
    if (current) {
      setActiveId(current.id);
      setTitle(current.title || '');
      setSource(current.text || '');
      const tplId = docTemplates[current.id];
      const tpl = tplId ? allTemplates.find(t => t.id === tplId) : null;
      const pre = tpl ? extractTemplatePreamble(tpl.text) : extractTemplatePreamble(current.text || '');
      showSimple(current.text || '', catalog, pre);
      if (!detectTemplateDivergence(current.text || '', pre).diverged) {
        syncedBaselines.current[current.id] = current.text || '';
      }
    } else {
      setActiveId('');
      setTitle('');
      setSource('');
      setSimpleDoc(null);
      setSimpleLocked(false);
    }
  }

  function showSimple(text, refs = catalog, preamble = expectedPreamble) {
    const parsed = parseSimpleDoc(text, refs, preamble);
    setSimpleDoc(parsed);
    setSimpleLocked(parsed.support.advanced);
  }

  useEffect(() => {
    void (async () => {
      if (savingLatex.size) await Promise.allSettled([...savingLatex]);
      const all = await api.listNotes();
      if (dirtyRef.current || latest.current.id !== (seedDoc?.id || '')) return;
      await reload('', all);
    })().catch(failure => setError(failure.message || '无法读取写作稿。')).finally(() => setNotesReady(true));
  }, []);

  const catalogKey = catalog.map(item => `${item.key}:${item.title || ''}`).join('|');
  const simpleKey = [catalogKey, writingMode, activeId, expectedPreamble].join('\n');
  const seededSimpleKey = useRef(seedSimple ? simpleKey : null);
  useEffect(() => {
    if (!['simple', 'sync'].includes(writingMode) || !latest.current.id) return;
    if (seededSimpleKey.current === simpleKey) return;
    seededSimpleKey.current = null;
    showSimple(latest.current.source, catalog, expectedPreamble);
  }, [catalogKey, writingMode, activeId, expectedPreamble]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (pdfTimer.current) clearTimeout(pdfTimer.current);
    if (guideTimer.current) clearTimeout(guideTimer.current);
    const draft = latest.current;
    if (draft.id && dirtyRef.current) {
      dirtyRef.current = false;
      cacheLatexDraft(draft.id, draft.title || '未命名文稿', draft.source);
      void trackLatexSave(api.saveNote({ id: draft.id, title: draft.title || '未命名文稿', text: draft.source, html: '', tags: ['LaTeX'], sourceType: 'manual' })).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!droppedFiles?.length) return;
    void importDropped(droppedFiles).finally(() => onDropConsumed?.());
  }, [droppedFiles]);

  function queueSave(nextTitle = title, nextSource = source, id = activeId) {
    if (!id) return;
    dirtyRef.current = true;
    setStatus('保存中');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      cacheLatexDraft(id, nextTitle || '未命名文稿', nextSource);
      void trackLatexSave(api.saveNote({ id, title: nextTitle || '未命名文稿', text: nextSource, html: '', tags: ['LaTeX'], sourceType: 'manual' }))
        .then(() => {
          dirtyRef.current = false;
          setStatus('已保存');
          setNotes(previous => previous.map(note => note.id === id ? { ...note, title: nextTitle || '未命名文稿', text: nextSource } : note));
        })
        .catch(failure => { setStatus('保存失败'); setError(failure.message || '文稿没有保存成功。'); });
    }, 400);
  }

  function updateSource(next, caret) {
    setSource(next);
    queueSave(title, next);
    const div = detectTemplateDivergence(next, expectedPreamble);
    if (!div.diverged && activeId) {
      syncedBaselines.current[activeId] = next;
    }
    if (writingMode === 'simple' || writingMode === 'sync') {
      showSimple(next, catalog, expectedPreamble);
    }
    if (caret != null) requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(caret, caret);
    });
  }

  function switchMode(nextMode) {
    if (nextMode === writingMode) return;
    if (nextMode === 'simple' || nextMode === 'sync') showSimple(source, catalog, expectedPreamble);
    setWritingMode(nextMode);
    safeSet('sparkseed.latex.mode', nextMode);
  }

  function commitSimple(nextDoc, refs = catalog) {
    if (!activeId || simpleLocked) return;
    const tex = serializeSimpleDoc(nextDoc, refs, { preamble: expectedPreamble });
    setSimpleDoc({ ...nextDoc, preamble: expectedPreamble });
    setSource(tex);
    syncedBaselines.current[activeId] = tex;
    queueSave(title, tex);
    guideHold.current = false;
  }

  function applyTemplateToCurrent(template) {
    if (!activeId || !template?.text) return;
    const nextPre = extractTemplatePreamble(template.text);
    const nextSource = applyTemplateToSource(source, template.text, catalog);
    saveDocTemplateId(activeId, template.id);
    setDocTemplates(prev => ({ ...prev, [activeId]: template.id }));
    setSource(nextSource);
    syncedBaselines.current[activeId] = nextSource;
    showSimple(nextSource, catalog, nextPre);
    queueSave(title, nextSource);
    setTemplateMenuOpen(false);
    setToolbarTplOpen(false);
    notify.success(`已套用「${template.label}」模板，正文内容已保留`);
  }

  function restoreTemplateSync() {
    if (!activeId) return;
    const baseline = syncedBaselines.current[activeId];
    let restored = '';
    if (baseline && !detectTemplateDivergence(baseline, expectedPreamble).diverged) {
      restored = baseline;
    } else {
      const parsed = parseSimpleDoc(source, catalog, expectedPreamble);
      restored = serializeSimpleDoc(parsed, catalog, { preamble: expectedPreamble });
    }
    setSource(restored);
    syncedBaselines.current[activeId] = restored;
    showSimple(restored, catalog, expectedPreamble);
    queueSave(title, restored);
    notify.success(`已恢复与「${activeTemplate.label}」简单模式模板的同步对应`);
  }

  async function forkProManuscript() {
    if (!activeId || !source.trim()) return;
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    dirtyRef.current = false;
    const proSource = source;
    const originId = activeId;
    const originTitle = title || '未命名文稿';
    const baseline = syncedBaselines.current[originId];

    // Restore original manuscript to its last clean synced baseline if available
    if (baseline && baseline !== proSource && !detectTemplateDivergence(baseline, expectedPreamble).diverged) {
      await api.saveNote({
        id: originId,
        title: originTitle,
        text: baseline,
        html: '',
        tags: ['LaTeX'],
        sourceType: 'manual',
      });
    }

    const newTitle = uniqueManuscriptTitle(`${originTitle}（专业版）`, notes.map(n => n.title));
    const created = await api.saveNote({
      title: newTitle,
      text: proSource,
      html: '',
      tags: ['LaTeX'],
      sourceType: 'manual',
    });
    setWritingMode('pro');
    safeSet('sparkseed.latex.mode', 'pro');
    await reload(created.id);
    notify.success(`已另建专业文稿「${newTitle}」，原稿保持模板同步`);
  }

  async function create(template = builtinTemplates[0]) {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    dirtyRef.current = false;
    const nextTitle = uniqueManuscriptTitle(template.label, notes.map(note => note.title));
    const row = await api.saveNote({
      title: nextTitle, text: template.text, html: '', tags: ['LaTeX'], sourceType: 'manual',
    });
    saveDocTemplateId(row.id, template.id);
    setDocTemplates(prev => ({ ...prev, [row.id]: template.id }));
    if (template.bib) {
      const entries = parseBibtex(template.bib);
      if (entries.length) {
        setLibrary(previous => {
          const next = [...previous];
          for (const entry of entries) if (!next.some(item => item.key === entry.key)) next.push(entry);
          return next;
        });
      }
    }
    const pre = extractTemplatePreamble(template.text);
    const diverged = detectTemplateDivergence(template.text, pre).diverged;
    await reload(row.id);
    if (diverged) {
      setWritingMode('pro');
      safeSet('sparkseed.latex.mode', 'pro');
    }
    setStatus('已保存');
    setTemplateMenuOpen(false);
    setToolbarTplOpen(false);
    notify.success(`已基于「${template.label}」新建文稿`);
  }

  function insertAtCursor(snippet, placeholder = '', block = false) {
    const field = editor.current;
    const start = field?.selectionStart ?? caretRef.current ?? source.length;
    const end = field?.selectionEnd ?? start;
    const selected = source.slice(start, end);
    let piece = snippet;
    if (selected && placeholder && snippet.includes(placeholder)) piece = snippet.replace(placeholder, selected);
    if (block && start > 0 && source[start - 1] !== '\n') piece = `\n${piece}`;
    const next = `${source.slice(0, start)}${piece}${source.slice(end)}`;
    const caret = start + (placeholder && piece.includes(placeholder) ? piece.indexOf(placeholder) : piece.length);
    const selectEnd = placeholder && piece.includes(placeholder) ? caret + placeholder.length : caret;
    setSource(next);
    queueSave(title, next);
    if (writingMode === 'sync') showSimple(next, catalog, expectedPreamble);
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(caret, selectEnd);
    });
  }

  function acceptCommand(command) {
    const field = editor.current;
    const caret = field?.selectionStart ?? caretRef.current ?? source.length;
    const before = source.slice(0, caret);
    const match = before.match(/\\([a-zA-Z]*)$/);
    if (!match) return;
    const start = caret - match[0].length;
    const piece = `\\${command}{}`;
    const next = `${source.slice(0, start)}${piece}${source.slice(caret)}`;
    setSuggestIndex(-1);
    updateSource(next, start + piece.length - 1);
  }

  function citeEntries(entries) {
    if (!activeId || !entries.length) return;
    const nextLibrary = [...library];
    for (const entry of entries) if (!nextLibrary.some(item => item.key === entry.key)) nextLibrary.push(entry);
    setLibrary(nextLibrary);
    const refs = mergeCatalog(papers, nextLibrary);
    if ((writingMode === 'simple' || writingMode === 'sync') && !simpleLocked) {
      const withBib = ensureEntries(source, entries);
      const doc = parseSimpleDoc(withBib, refs, expectedPreamble);
      insertSimpleCitation(doc, entries, refs, simpleFocus.current);
      const tex = serializeSimpleDoc(doc, refs, { preamble: expectedPreamble });
      setSimpleDoc(doc);
      setSource(tex);
      syncedBaselines.current[activeId] = tex;
      queueSave(title, tex);
      setCiteOpen(false);
      notify.success(`已插入 ${entries.length} 条引用`);
      return;
    }
    const withBib = ensureEntries(source, entries);
    const caret = editor.current?.selectionStart ?? withBib.length;
    const inserted = insertCite(withBib, entries.map(entry => entry.key), caret);
    updateSource(inserted.text, inserted.caret);
    setCiteOpen(false);
    notify.success(`已插入 ${entries.length} 条引用`);
  }

  async function importDropped(files, options = {}) {
    setError('');
    const list = [...(files || [])];
    const zipFile = list.find(item => /\.zip$/i.test(item.name));
    const texFile = list.find(item => /\.(tex|cls|sty)$/i.test(item.name));
    const bibFile = list.find(item => /\.bib$/i.test(item.name));

    if (!zipFile && !texFile && !bibFile) {
      const msg = '请导入 .tex、.zip 模板包或 .bib 文献库。';
      setError(msg);
      notify.error(msg);
      return;
    }

    try {
      if (zipFile || texFile) {
        const imported = zipFile
          ? await extractZipTemplate(zipFile)
          : parseImportedTemplateText(texFile.name, await texFile.text());
        if (options.asTemplate ?? saveImportAsTemplate) {
          setCustomTemplates(saveCustomTemplate({
            label: imported.label,
            text: imported.text,
            bib: imported.bib || '',
            desc: imported.desc,
          }));
        }
        if (options.onlySaveTemplate) {
          setStatus(`已保存模板「${imported.label}」`);
          notify.success(`已导入并保存模板「${imported.label}」`);
          return;
        }
        const nextTitle = uniqueManuscriptTitle(imported.label, notes.map(note => note.title));
        const row = await api.saveNote({ title: nextTitle, text: imported.text, html: '', tags: ['LaTeX'], sourceType: 'manual' });
        if (imported.bib) {
          const entries = parseBibtex(imported.bib);
          if (entries.length) {
            setLibrary(previous => {
              const next = [...previous];
              for (const entry of entries) if (!next.some(item => item.key === entry.key)) next.push(entry);
              return next;
            });
          }
        }
        await reload(row.id);
        if (simpleDocSupport(imported.text).advanced) {
          setWritingMode('pro');
          safeSet('sparkseed.latex.mode', 'pro');
        }
        setTemplateMenuOpen(false);
        setStatus('已导入模板文稿');
        notify.success(`已导入模板「${imported.label}」${options.asTemplate ?? saveImportAsTemplate ? '并存入模板库' : ''}`);
        return;
      }

      const bibText = await bibFile.text();
      const entries = parseBibtex(bibText);
      if (!entries.length) {
        setError('这个 BibTeX 文件里没有读到文献条目。');
        notify.error('未识别到有效 BibTeX 条目');
        return;
      }
      setLibrary(previous => {
        const next = [...previous];
        for (const entry of entries) if (!next.some(item => item.key === entry.key)) next.push(entry);
        return next;
      });
      setCiteOpen(true);
      setStatus(`已导入 ${entries.length} 条文献`);
      notify.success(`已导入 ${entries.length} 条 BibTeX 文献`);
    } catch (failure) {
      const msg = failure?.message || '导入模板失败。';
      setError(msg);
      notify.error(msg);
    }
  }

  function openFormulaStudio(seed = {}) {
    let initialLatex = seed.latex ?? '';
    if (!initialLatex && writingMode === 'pro') {
      const sel = selectedSource().trim();
      if (sel) {
        initialLatex = sel
          .replace(/^\\begin\{equation\*?\}|\s*\\end\{equation\*?\}$/g, '')
          .replace(/^\$\$?|\$\$?$/g, '')
          .trim();
      }
    }
    setFormulaSeed({
      latex: initialLatex,
      label: seed.label || '',
      sectionIndex: seed.sectionIndex ?? null,
      blockIndex: seed.blockIndex ?? null,
    });
    setFormulaOpen(true);
  }

  function handleInsertFormula(latexCode, mode) {
    const clean = String(latexCode || '').trim();
    if (!clean || !activeId) return;
    if (formulaSeed.sectionIndex !== null && formulaSeed.blockIndex !== null && simpleDoc && !simpleLocked) {
      const next = structuredClone(simpleDoc);
      ensureBlock(next, formulaSeed.sectionIndex, formulaSeed.blockIndex, { type: 'equation', text: '' });
      next.sections[formulaSeed.sectionIndex].blocks[formulaSeed.blockIndex].text = clean;
      commitSimple(next);
      notify.success('已更新章节公式');
      return;
    }
    if (writingMode === 'simple' && simpleDoc && !simpleLocked) {
      const next = structuredClone(simpleDoc);
      if (mode === 'inline') {
        const target = simpleField(next, simpleFocus.current);
        if (target) {
          const start = Math.max(0, Math.min(simpleFocus.current?.start ?? target.value.length, target.value.length));
          const end = Math.max(start, Math.min(simpleFocus.current?.end ?? start, target.value.length));
          target.set(`${target.value.slice(0, start)}$${clean}$${target.value.slice(end)}`);
          commitSimple(next);
          notify.success('行内公式已插入段落');
          return;
        }
      }
      if (!next.sections.length) next.sections.push({ level: 'section', title: '正文', blocks: [] });
      const sectionIndex = Math.min(simpleFocus.current?.section || 0, next.sections.length - 1);
      next.sections[sectionIndex].blocks.push({ type: 'equation', text: clean });
      commitSimple(next);
      notify.success('独立公式已插入章节');
      return;
    }
    if (mode === 'inline') {
      insertAtCursor(`$${clean}$`, '', false);
      notify.success('行内公式已插入源码');
    } else {
      insertAtCursor(`\\begin{equation}\n  ${clean}\n\\end{equation}\n`, '', true);
      notify.success('独立公式已插入源码');
    }
  }

  function jumpTo(index) {
    if (writingMode === 'simple') {
      const order = outline.findIndex(item => item.index === index);
      document.querySelector(`[data-simple-section="${Math.max(0, order)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    const field = editor.current;
    if (!field) return;
    field.focus();
    field.setSelectionRange(index, index);
    const before = source.slice(0, index).split('\n').length;
    field.scrollTop = Math.max(0, (before - 3) * 23);
  }

  useEffect(() => {
    if (!activeId || !source.trim()) {
      setPdfPages([]);
      setPdfState('idle');
      return;
    }
    if (pdfTimer.current) clearTimeout(pdfTimer.current);
    const cached = readPageCache('latex-pdf');
    if (cached?.id === activeId && cached.source === source) {
      pdfSeq.current += 1;
      pdfRef.current = cached.bytes;
      setPdfPages(cached.pages);
      setPdfState('ready');
      setPdfNote(cached.note);
      return undefined;
    }
    pdfRef.current = null;
    setPdfState('updating');
    const seq = ++pdfSeq.current;
    pdfTimer.current = setTimeout(() => { void refreshPdf(seq, source, preview); }, 650);
    return () => { if (pdfTimer.current) clearTimeout(pdfTimer.current); };
  }, [activeId, source, preview]);

  async function refreshPdf(seq, text, html) {
    try {
      let bytes = null;
      let note = '';
      if (api.renderLatexPdf) {
        const result = await api.renderLatexPdf({ source: text, html });
        bytes = pdfBytes(result?.pdf);
        if (result?.mode === 'tex') note = `已用 ${result.engine === 'tectonic' ? 'Tectonic' : 'XeLaTeX'} 编译`;
        else if (bytes) {
          const reason = String(result?.log || '').trim();
          note = reason && reason.length <= 80 ? reason : '已按当前排版生成 PDF';
        }
      }
      if (!bytes) {
        const sheets = [...(sheetHost.current?.querySelectorAll('.latex-sheet') || [])];
        bytes = await sheetsToPdf(sheets);
        if (bytes) note = '已生成';
      }
      if (seq !== pdfSeq.current) return;
      if (!bytes) {
        setPdfState('ready');
        setPdfNote('PDF 未生成');
        return;
      }
      pdfRef.current = bytes;
      const pages = await renderPdfPages(bytes);
      if (seq !== pdfSeq.current) return;
      writePageCache('latex-pdf', { id: latest.current.id, source: text, bytes, pages, note: note || 'PDF 已更新' });
      setPdfPages(pages);
      setPdfState('ready');
      setPdfNote(note || 'PDF 已更新');
    } catch (failure) {
      if (seq !== pdfSeq.current) return;
      setPdfState('ready');
      setPdfNote(failure.message || 'PDF 暂时没有更新，仍可对照右侧分页。');
    }
  }

  useEffect(() => {
    if (!guideOpen || !activeId) return;
    if (guideHold.current) return;
    if (guideTimer.current) clearTimeout(guideTimer.current);
    guideTimer.current = setTimeout(() => { void askGuide('guide'); }, 1400);
    return () => { if (guideTimer.current) clearTimeout(guideTimer.current); };
  }, [guideOpen, activeId, source]);

  const guideSeq = useRef(0);
  async function askGuide(task) {
    if (!api.assistLatex) {
      setGuideError('当前环境还不能调用写作指导。');
      return;
    }
    const selection = writingMode === 'simple' ? simpleSelection(simpleDoc, simpleFocus.current) : selectedSource();
    if ((task === 'rewrite' || task === 'formula') && !selection.trim()) {
      setGuideError(task === 'rewrite' ? '先选中要改写的文字。' : '先选中要整理成公式的句子。');
      return;
    }
    if (task !== 'guide') {
      guideHold.current = true;
      if (guideTimer.current) clearTimeout(guideTimer.current);
    }
    const seq = ++guideSeq.current;
    const reqNoteId = activeId;
    setGuideBusy(true);
    setGuideError('');
    try {
      const result = await api.assistLatex({ task, source, selection });
      if (seq !== guideSeq.current || activeId !== reqNoteId) return;
      setGuide(result);
    } catch (failure) {
      if (seq !== guideSeq.current) return;
      setGuideError(String(failure.message || failure).replace(/^Error invoking remote method '[^']+': Error: /, ''));
    } finally {
      if (seq === guideSeq.current) setGuideBusy(false);
    }
  }

  async function exportPdf() {
    if (!source.trim() || exportingPdf) return;
    setExportingPdf(true);
    try {
      if (!pdfRef.current) {
        setPdfState('updating');
        await refreshPdf(++pdfSeq.current, source, preview);
      }
      const bytes = pdfRef.current;
      if (bytes?.byteLength) {
        const filename = `${safeName(title)}.pdf`;
        download(filename, new Blob([bytes.slice()], { type: 'application/pdf' }));
        notify.success(`已导出 ${filename}`);
      } else {
        setError('PDF 未生成，请检查 LaTeX 语法后重试。');
        notify.error('PDF 导出失败，请先检查文稿语法');
      }
    } finally {
      setExportingPdf(false);
    }
  }

  function exportTex() {
    if (!source.trim()) return;
    const filename = `${safeName(title)}.tex`;
    download(filename, source, 'application/x-tex;charset=utf-8');
    setStatus('已导出 .tex');
    notify.success(`已导出 ${filename}`);
  }

  async function copyLatexSource() {
    if (!source.trim()) return;
    try {
      await navigator.clipboard.writeText(source);
      notify.copied('已复制全部 LaTeX 源码');
    } catch {
      notify.error('复制失败');
    }
  }

  async function exportZipBundle() {
    if (!source.trim()) return;
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const stem = safeName(title);
      zip.file(`${stem}.tex`, source);
      if (references.length) {
        zip.file('references.bib', references.map(formatBibtexEntry).join('\n\n') + '\n');
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      download(`${stem}-latex.zip`, blob, 'application/zip');
      notify.success(`已导出完整源码包 ${stem}-latex.zip`);
    } catch {
      notify.error('打包 ZIP 失败');
    }
  }

  function addSimpleSection(level) {
    if (!simpleDoc || simpleLocked) return;
    const next = structuredClone(simpleDoc);
    const focus = Math.min(simpleFocus.current?.section || 0, Math.max(0, next.sections.length - 1));
    next.sections.splice(focus + 1, 0, { level, title: level === 'section' ? '新章节' : '新小节', blocks: [{ type: 'p', text: '' }] });
    commitSimple(next);
  }

  function addSimpleBlock(type, targetSectionIdx = null) {
    if (!simpleDoc || simpleLocked) return;
    const next = structuredClone(simpleDoc);
    if (!next.sections.length) next.sections.push({ level: 'section', title: '正文', blocks: [] });
    const sectionIndex = targetSectionIdx !== null
      ? Math.max(0, Math.min(targetSectionIdx, next.sections.length - 1))
      : Math.min(simpleFocus.current?.section || 0, next.sections.length - 1);
    const block = type === 'equation' ? { type, text: '' }
      : type === 'list' ? { type, items: [''] }
        : type === 'figure' ? { type, text: '插图' }
          : { type: 'p', text: '' };
    next.sections[sectionIndex].blocks.push(block);
    commitSimple(next);
    if (type === 'equation') {
      const newBlockIdx = next.sections[sectionIndex].blocks.length - 1;
      openFormulaStudio({
        latex: '',
        label: `${next.sections[sectionIndex].title || '正文'} · 公式`,
        sectionIndex,
        blockIndex: newBlockIdx,
      });
    }
  }

  function selectedSource() {
    const field = editor.current;
    return field ? source.slice(field.selectionStart, field.selectionEnd) : '';
  }

  function applySuggestion(item) {
    guideHold.current = true;
    if (writingMode === 'simple' && simpleDoc && !simpleLocked) {
      const next = structuredClone(simpleDoc);
      const focus = simpleFocus.current;
      if (item.replacement) replaceSimpleSelection(next, focus, plainSuggestion(item.replacement, catalog, next.bibliography));
      else if (item.insert) appendSimpleInsert(next, focus, item.insert);
      commitSimple(next);
      setGuide(previous => previous ? {
        ...previous,
        suggestions: (previous.suggestions || []).map(row => row === item ? { ...row, replacement: '', insert: '', detail: `${row.detail}（已写入正文）` } : row),
      } : previous);
      return;
    }
    setGuide(previous => previous ? {
      ...previous,
      suggestions: (previous.suggestions || []).map(row => row === item ? { ...row, replacement: '', insert: '', detail: `${row.detail}（已写入正文）` } : row),
    } : previous);
    if (item.replacement) {
      const field = editor.current;
      const start = field?.selectionStart ?? source.length;
      const end = field?.selectionEnd ?? source.length;
      if (start === end) insertAtCursor(item.replacement);
      else {
        const next = `${source.slice(0, start)}${item.replacement}${source.slice(end)}`;
        updateSource(next, start + item.replacement.length);
      }
      return;
    }
    if (item.insert) {
      const field = editor.current;
      const selectedEnd = field?.selectionEnd ?? source.length;
      const lineBreak = source.indexOf('\n', selectedEnd);
      const end = lineBreak >= 0 ? lineBreak : source.length;
      const prefix = source[end - 1] && source[end - 1] !== '\n' ? '\n' : '';
      const suffix = source[end] === '\n' ? '' : '\n';
      const next = `${source.slice(0, end)}${prefix}${item.insert}${suffix}${source.slice(end)}`;
      updateSource(next, end + prefix.length + item.insert.length);
    }
  }

  const caretCommand = (() => {
    const field = editor.current;
    const caret = field?.selectionStart ?? 0;
    const before = source.slice(0, caret);
    const match = before.match(/\\([a-zA-Z]*)$/);
    return match ? commandSuggestions(match[1]) : [];
  })();

  const sheets = useMemo(() => paginatePreview(preview), [preview]);

  function toggleRail(next) {
    setRailOpen(prev => {
      const value = typeof next === 'boolean' ? next : !prev;
      safeSet('sparkseed.latex.rail', String(value));
      return value;
    });
  }

  const templatePopoverBody = (
    <div className="latex-template-popover ds-stack">
      <div className="latex-template-popover-head">
        <strong>LaTeX 模板库与导入</strong>
        <label className="latex-template-save-toggle">
          <input
            type="checkbox"
            checked={saveImportAsTemplate}
            onChange={e => setSaveImportAsTemplate(e.target.checked)}
          />
          <span>导入时同步存为模板</span>
        </label>
      </div>

      <SparkDropzone
        className="latex-template-dropzone"
        accept={{
          'application/x-tex': ['.tex', '.cls', '.sty'],
          'application/zip': ['.zip'],
          'application/x-bibtex': ['.bib'],
          'text/plain': ['.tex', '.bib'],
        }}
        label="拖入或点击导入 LaTeX 模板 (.tex / .zip / .bib)"
        hint="支持单文件 .tex、期刊模板压缩包 .zip（自动识别主文件与 .bib）"
        onFiles={files => void importDropped(files, { asTemplate: saveImportAsTemplate })}
        onReject={() => notify.error('仅支持 .tex、.zip、.cls、.sty 或 .bib 文件')}
      />

      {customTemplates.length > 0 && (
        <div className="latex-template-group">
          <div className="latex-template-group-label">自定义导入模板（{customTemplates.length}）</div>
          <div className="latex-template-grid">
            {customTemplates.map(tpl => (
              <div key={tpl.id} className="latex-template-card" data-active={activeTemplate?.id === tpl.id || undefined}>
                <div className="latex-template-card-open">
                  <strong>{tpl.label}</strong>
                  <small>{tpl.desc}</small>
                  <div className="latex-template-card-actions">
                    {activeId && (
                      <button type="button" className="quiet" onClick={() => applyTemplateToCurrent(tpl)}>套用到当前稿</button>
                    )}
                    <button type="button" className="quiet" onClick={() => void create(tpl)}>以此新建</button>
                  </div>
                </div>
                <Tooltip content="删除此自定义模板">
                  <button
                    type="button"
                    className="quiet icon-only-btn latex-template-del"
                    aria-label={`删除模板 ${tpl.label}`}
                    onClick={() => {
                      setCustomTemplates(removeCustomTemplate(tpl.id));
                      notify.info(`已删除模板「${tpl.label}」`);
                    }}
                  >
                    <Icon name="trash" />
                  </button>
                </Tooltip>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="latex-template-group">
        <div className="latex-template-group-label">内置学术模板（{builtinTemplates.length}）</div>
        <div className="latex-template-grid">
          {builtinTemplates.map(tpl => (
            <div key={tpl.id} className="latex-template-card latex-template-card-btn" data-active={activeTemplate?.id === tpl.id || undefined}>
              <div className="latex-template-card-top">
                <strong>{tpl.label}</strong>
                <span className="mini-tag">{tpl.category}</span>
              </div>
              <small>{tpl.desc}</small>
              <div className="latex-template-card-actions">
                {activeId && (
                  <button type="button" className={activeTemplate?.id === tpl.id ? 'primary' : 'quiet'} onClick={() => applyTemplateToCurrent(tpl)}>
                    {activeTemplate?.id === tpl.id ? '当前模板' : '套用到当前稿'}
                  </button>
                )}
                <button type="button" className="quiet" onClick={() => void create(tpl)}>以此新建</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  return <div className="latex-writing" data-pane={pane} data-rail={railOpen ? 'open' : 'collapsed'} data-mode={writingMode} aria-label="LaTeX 写作"
    onDragOver={event => { if (event.dataTransfer?.types?.includes('Files')) event.preventDefault(); }}
    onDrop={event => {
      const files = [...(event.dataTransfer?.files || [])];
      if (!files.length) return;
      event.preventDefault();
      event.stopPropagation();
      void importDropped(files);
    }}>
    <aside className="latex-rail" aria-label="文稿栏">
      {railOpen ? <>
        <div className="latex-rail-head">
          <div className="ds-inline">
            <strong>文稿</strong>
            <span className="pill-counter"><MetricNumber value={notes.length} /></span>
          </div>
          <div className="inline-actions">
            <Tooltip content="新建中文论文草稿">
              <button type="button" className="quiet icon-label" onClick={() => void create()}><Icon name="plus" />新建</button>
            </Tooltip>
            <Tooltip content="收起文稿栏">
              <button type="button" className="quiet icon-only-btn" aria-label="收起文稿栏" onClick={() => toggleRail(false)}>
                <Icon name="sidebar" />
              </button>
            </Tooltip>
          </div>
        </div>
        <div className="latex-rail-body">
          <div className="latex-rail-quick">
            <FloatingPopover
              open={templateMenuOpen}
              onOpenChange={setTemplateMenuOpen}
              placement="bottom-start"
              className="latex-template-popover-shell"
              trigger={
                <button type="button" className="quiet icon-label latex-import-tpl-btn">
                  <Icon name="import" /><span>导入 / 选用模板</span>
                </button>
              }
            >
              {templatePopoverBody}
            </FloatingPopover>
            <label className="search-input-box latex-rail-search">
              <Icon name="search" />
              <input
                type="search"
                value={noteQuery}
                maxLength={60}
                placeholder="筛选文稿"
                aria-label="筛选文稿"
                onChange={e => setNoteQuery(e.target.value)}
              />
            </label>
          </div>

          <div className="latex-note-list">
            {filteredNotes.map(note => <button key={note.id} type="button" aria-current={note.id === activeId || undefined}
              onClick={() => {
                if (saveTimer.current) clearTimeout(saveTimer.current);
                if (activeId) void api.saveNote({ id: activeId, title: title || '未命名文稿', text: source, html: '', tags: ['LaTeX'], sourceType: 'manual' });
                setActiveId(note.id); setTitle(note.title || ''); setSource(note.text || ''); showSimple(note.text || ''); setConfirmDelete(false); setGuide(null);
              }}>
              <strong>{note.title || '未命名文稿'}</strong>
              <span>{(note.text || '').replace(/\s+/g, '').length} 字</span>
            </button>)}
            {!filteredNotes.length && <p className="latex-rail-empty">{notes.length ? '无匹配文稿' : '暂无文稿'}</p>}
          </div>

          <section className="latex-rail-outline">
            <div className="latex-rail-outline-head">
              <h2>大纲</h2>
              {outline.length > 0 && <span className="muted"><MetricNumber value={outline.length} /></span>}
            </div>
            {outline.length ? <ol className="latex-outline">{outline.map(item => <li key={item.index} data-level={item.level}>
              <button type="button" className="quiet" onClick={() => jumpTo(item.index)}>{item.title}</button>
            </li>)}</ol> : <p className="latex-rail-empty">暂无章节</p>}
          </section>
        </div>
      </> : <div className="latex-rail-collapsed-head">
        <Tooltip content="展开文稿栏" placement="right">
          <button type="button" className="quiet icon-only-btn" aria-label="展开文稿栏" onClick={() => toggleRail(true)}>
            <Icon name="sidebar" />
          </button>
        </Tooltip>
      </div>}
    </aside>

    <section className="latex-editor-pane">
      <header className="latex-toolbar">
        <div className="latex-toolbar-main">
          <input value={title} maxLength={120} placeholder="文稿标题" disabled={!activeId} aria-label="文稿标题"
            onChange={event => { setTitle(event.target.value); queueSave(event.target.value, source); }} />
          <FloatingPopover
            open={toolbarTplOpen}
            onOpenChange={setToolbarTplOpen}
            placement="bottom-start"
            className="latex-template-popover-shell"
            trigger={
              <button type="button" className="quiet latex-template-pill" title="自主选择、切换或导入 LaTeX 模板" aria-label="选择 LaTeX 模板">
                <Icon name="template" />
                <span>{activeTemplate?.label || '选择模板'}</span>
                <Icon name="chevronDown" />
              </button>
            }
          >
            {templatePopoverBody}
          </FloatingPopover>
          <span className="latex-save-status" data-state={status === '保存失败' ? 'error' : status === '保存中' ? 'saving' : 'saved'}>
            {activeId ? (status || '已就绪') : '暂无文稿'}
          </span>
          <div className="segmented-pills latex-mode-switch" role="group" aria-label="写作模式">
            <button type="button" className="quiet" aria-pressed={writingMode === 'simple'} onClick={() => switchMode('simple')}>简单</button>
            <button type="button" className="quiet" aria-pressed={writingMode === 'sync'} onClick={() => switchMode('sync')}>对照</button>
            <button type="button" className="quiet" aria-pressed={writingMode === 'pro'} onClick={() => switchMode('pro')}>专业</button>
          </div>
        </div>

        {activeId && <div className="latex-toolbar-actions">
          <Tooltip content="打开 MathLive 全可视化公式编辑器与历史库">
            <button type="button" className="quiet icon-label latex-formula-trigger" onClick={() => openFormulaStudio()}>
              <Icon name="bibtex" /><span>公式</span>
            </button>
          </Tooltip>
          <button type="button" className="quiet icon-label" aria-pressed={citeOpen} onClick={() => { setCiteOpen(value => !value); setGuideOpen(false); }}>
            <Icon name="book" /><span>引用</span>
          </button>
          <button type="button" className="quiet icon-label" aria-pressed={guideOpen} onClick={() => { setGuideOpen(value => !value); setCiteOpen(false); }}>
            <Icon name="spark" /><span>指导</span>
          </button>

          <span className="latex-toolbar-sep" aria-hidden="true" />

          <div className="latex-export-group" role="group" aria-label="导出 LaTeX 与 PDF">
            <Tooltip content="导出 .tex 源文件">
              <button type="button" className="quiet icon-label" disabled={!source} onClick={exportTex}>
                <Icon name="document" /><span>.tex</span>
              </button>
            </Tooltip>
            <Tooltip content="编译并导出对应 PDF 文件">
              <button type="button" className="primary icon-label" disabled={!source || exportingPdf} onClick={() => void exportPdf()}>
                <Icon name="export" /><span>{exportingPdf ? '导出中…' : '导出 PDF'}</span>
              </button>
            </Tooltip>
            <FloatingPopover
              open={exportMenuOpen}
              onOpenChange={setExportMenuOpen}
              placement="bottom-end"
              className="latex-export-popover"
              trigger={
                <button type="button" className="quiet icon-only-btn" title="更多导出与复制选项" aria-label="更多导出选项" disabled={!source}>
                  <Icon name="chevronDown" />
                </button>
              }
            >
              <div className="latex-export-menu">
                <button type="button" className="quiet icon-label" onClick={() => { setExportMenuOpen(false); void copyLatexSource(); }}>
                  <Icon name="copy" /><span>复制全部 LaTeX 代码</span>
                </button>
                <button type="button" className="quiet icon-label" onClick={() => { setExportMenuOpen(false); exportTex(); }}>
                  <Icon name="document" /><span>下载 .tex 源码</span>
                </button>
                <button type="button" className="quiet icon-label" onClick={() => { setExportMenuOpen(false); void exportPdf(); }}>
                  <Icon name="export" /><span>导出编译 PDF</span>
                </button>
                <button type="button" className="quiet icon-label" onClick={() => { setExportMenuOpen(false); void exportZipBundle(); }}>
                  <Icon name="layers" /><span>打包导出源码包 (.zip)</span>
                </button>
                <button type="button" className="quiet icon-label" disabled={!references.length} onClick={() => {
                  setExportMenuOpen(false);
                  const bib = references.map(formatBibtexEntry).join('\n\n') + '\n';
                  download(`${safeName(title) || 'references'}.bib`, bib, 'application/x-bibtex;charset=utf-8');
                  notify.success('已导出 references.bib');
                }}>
                  <Icon name="book" /><span>导出参考文献 (.bib)</span>
                </button>
              </div>
            </FloatingPopover>
          </div>

          <Tooltip content={pane === 'source' ? '展开右侧 PDF 预览' : '收起右侧 PDF 预览'}>
            <button
              type="button"
              className="quiet icon-label latex-pdf-toggle-btn"
              aria-pressed={pane !== 'source'}
              onClick={() => setPane(p => {
                const narrow = narrowWriting();
                if (narrow) return p === 'pdf' ? 'source' : 'pdf';
                return p === 'source' ? 'split' : 'source';
              })}
            >
              <Icon name="sidebar" />
              <span>{pane === 'source' ? '展开 PDF' : pane === 'pdf' ? '返回源码' : '收起 PDF'}</span>
            </button>
          </Tooltip>

          {!confirmDelete ? <Tooltip content="删除当前文稿">
            <button type="button" className="quiet icon-only-btn latex-toolbar-delete" aria-label="删除文稿" onClick={() => setConfirmDelete(true)}><Icon name="trash" /></button>
          </Tooltip>
            : <>
              <button type="button" className="quiet latex-toolbar-danger" onClick={() => {
                if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
                void api.removeNote(activeId).then(() => reload('')).then(() => { setConfirmDelete(false); setStatus(''); notify.info('已删除文稿'); }).catch(err => notify.error(String(err?.message || err)));
              }}>确认删除</button>
              <button type="button" className="quiet" onClick={() => setConfirmDelete(false)}>取消</button>
            </>}
        </div>}
      </header>

      {activeId && divergence.diverged && (
        <div className="latex-divergence-banner" role="alert">
          <div className="latex-divergence-copy">
            <Icon name="warning" />
            <div>
              <strong>专业源码已偏离「{activeTemplate?.label || '当前'}」简单模式模板</strong>
              <span>
                {divergence.details.length
                  ? `检测到偏离项：${divergence.details.slice(0, 5).join('、')}。`
                  : '当前源码结构已超出简单模式双向映射范围。'}
              </span>
            </div>
          </div>
          <div className="latex-divergence-actions">
            <Tooltip content="将当前文稿恢复为简单模式模板的同步对应状态">
              <button type="button" className="quiet icon-label" onClick={restoreTemplateSync}>
                <Icon name="refresh" /><span>恢复模板同步</span>
              </button>
            </Tooltip>
            <Tooltip content="将当前自定义的专业源码另存为新文稿继续编辑，同时原稿保留模板同步">
              <button type="button" className="primary icon-label" onClick={() => void forkProManuscript()}>
                <Icon name="plus" /><span>另建专业稿</span>
              </button>
            </Tooltip>
          </div>
        </div>
      )}

      {writingMode === 'pro' ? <div className="latex-snippets" role="toolbar" aria-label="常用 LaTeX 片段">
        <div className="latex-snippets-left">
          {snippets.map(([label, snippet, placeholder, block, hint]) => (
            <Tooltip key={label} content={hint}>
              <button type="button" className="quiet" disabled={!activeId}
                onClick={() => insertAtCursor(snippet, placeholder, block)}>{label}</button>
            </Tooltip>
          ))}
        </div>
        <button type="button" className="quiet icon-label latex-snippet-formula-btn" disabled={!activeId} onClick={() => openFormulaStudio()}>
          <Icon name="bibtex" /><span>可视化公式</span>
        </button>
      </div> : activeId && <div className="latex-snippets" role="toolbar" aria-label="简单写作工具栏">
        <div className="latex-snippets-left">
          <button type="button" className="quiet icon-label" disabled={simpleLocked} onClick={() => addSimpleSection('section')}><Icon name="plus" />新章节</button>
          <button type="button" className="quiet icon-label" disabled={simpleLocked} onClick={() => addSimpleSection('subsection')}><Icon name="plus" />新小节</button>
          <button type="button" className="quiet" disabled={simpleLocked} onClick={() => addSimpleBlock('p')}>+ 段落</button>
          <button type="button" className="quiet icon-label" disabled={simpleLocked} onClick={() => addSimpleBlock('equation')}><Icon name="bibtex" />+ 公式</button>
          <button type="button" className="quiet icon-label" disabled={simpleLocked} onClick={() => addSimpleBlock('list')}><Icon name="list" />+ 列表</button>
          <button type="button" className="quiet icon-label" disabled={simpleLocked} onClick={() => addSimpleBlock('figure')}><Icon name="media" />+ 插图</button>
        </div>
        <button type="button" className="quiet icon-label latex-snippet-formula-btn" onClick={() => openFormulaStudio()}>
          <Icon name="bibtex" /><span>公式库</span>
        </button>
      </div>}

      {activeId && writingMode === 'sync' ? <div className="latex-sync-split">
        <SimpleManuscript
          doc={simpleDoc}
          locked={simpleLocked}
          onChange={commitSimple}
          onFocus={target => { simpleFocus.current = target; }}
          onProfessional={() => switchMode('pro')}
          onAddBlock={addSimpleBlock}
          onAddSection={addSimpleSection}
          onOpenCite={() => { setCiteOpen(true); setGuideOpen(false); }}
          onOpenFormula={openFormulaStudio}
        />
        <div className="latex-sync-pro-col">
          <div className="latex-sync-col-head">
            <strong>专业 LaTeX 源码（实时同步 · 可直接修改）</strong>
            <span className="latex-sync-badge" data-diverged={divergence.diverged || undefined}>
              {divergence.diverged ? '已偏离模板' : '模板同步中'}
            </span>
          </div>
          <div className="latex-pro-editor-wrap">
            <div className="latex-line-gutter" ref={gutterRef} aria-hidden="true">
              {lineNumbers}
            </div>
            <textarea ref={editor} className="latex-source" value={source} spellCheck="false" aria-label="专业模式 LaTeX 源码"
              onScroll={event => { if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop; }}
              onChange={event => {
                guideHold.current = false;
                caretRef.current = event.target.selectionStart;
                setSuggestIndex(0);
                updateSource(event.target.value);
              }}
              onSelect={event => { caretRef.current = event.target.selectionStart; }}
              onKeyDown={event => {
                if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                  event.preventDefault();
                  if (saveTimer.current) clearTimeout(saveTimer.current);
                  void api.saveNote({ id: activeId, title: title || '未命名文稿', text: source, html: '', tags: ['LaTeX'], sourceType: 'manual' }).then(() => { setStatus('已保存'); notify.success('文稿已保存'); });
                  return;
                }
                if (event.key !== 'Tab') return;
                event.preventDefault();
                insertAtCursor('  ');
              }} />
          </div>
        </div>
      </div> : activeId && writingMode === 'simple' ? <SimpleManuscript
        doc={simpleDoc}
        locked={simpleLocked}
        onChange={commitSimple}
        onFocus={target => { simpleFocus.current = target; }}
        onProfessional={() => switchMode('pro')}
        onAddBlock={addSimpleBlock}
        onAddSection={addSimpleSection}
        onOpenCite={() => { setCiteOpen(true); setGuideOpen(false); }}
        onOpenFormula={openFormulaStudio}
      /> : activeId ? <div className="latex-pro-editor-wrap">
        <div className="latex-line-gutter" ref={gutterRef} aria-hidden="true">
          {lineNumbers}
        </div>
        <textarea ref={editor} className="latex-source" value={source} spellCheck="false" aria-label="LaTeX 源码"
          onScroll={event => { if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop; }}
          onChange={event => { guideHold.current = false; caretRef.current = event.target.selectionStart; setSuggestIndex(0); updateSource(event.target.value); }}
          onSelect={event => { caretRef.current = event.target.selectionStart; }}
          onKeyDown={event => {
            if (event.nativeEvent?.isComposing || event.keyCode === 229) return;
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
              event.preventDefault();
              if (saveTimer.current) clearTimeout(saveTimer.current);
              void api.saveNote({ id: activeId, title: title || '未命名文稿', text: source, html: '', tags: ['LaTeX'], sourceType: 'manual' })
                .then(() => { dirtyRef.current = false; setStatus('已保存'); notify.success('文稿已保存'); })
                .catch(err => setError(errorText(err)));
              return;
            }
            if (caretCommand.length && suggestIndex >= 0) {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setSuggestIndex(index => (index + (event.key === 'ArrowDown' ? 1 : caretCommand.length - 1)) % caretCommand.length);
                return;
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                event.preventDefault();
                acceptCommand(caretCommand[suggestIndex]?.command || caretCommand[0].command);
                return;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                setSuggestIndex(-1);
                return;
              }
            }
            if (event.key !== 'Tab') return;
            event.preventDefault();
            insertAtCursor('  ');
          }} />
      </div> : !notesReady ? <PageSkeleton variant="editor" label="正在准备文稿" /> : <div className="latex-blank">
        <div className="latex-blank-card ds-stack">
          <div className="latex-blank-head">
            <span className="page-heading-icon"><Icon name="bibtex" /></span>
            <div>
              <h2>开始 LaTeX 论文写作</h2>
              <p className="muted">选择内置学术模板，或直接拖入您的 .tex / .zip 期刊模板开始创作。</p>
            </div>
          </div>
          <div className="latex-blank-grid">
            {builtinTemplates.map(template => (
              <button key={template.id} type="button" className="latex-template-card latex-template-card-btn" onClick={() => void create(template)}>
                <div className="latex-template-card-top">
                  <strong>{template.label}</strong>
                  <span className="mini-tag">{template.category}</span>
                </div>
                <small>{template.desc}</small>
              </button>
            ))}
          </div>
          <SparkDropzone
            className="latex-template-dropzone"
            accept={{
              'application/x-tex': ['.tex', '.cls', '.sty'],
              'application/zip': ['.zip'],
              'application/x-bibtex': ['.bib'],
              'text/plain': ['.tex', '.bib'],
            }}
            label="拖入或点击导入 LaTeX 模板 (.tex / .zip / .bib)"
            hint="导入后自动载入并可永久保存至自定义模板库"
            onFiles={files => void importDropped(files, { asTemplate: true })}
            onReject={() => notify.error('仅支持 .tex、.zip 或 .bib 文件')}
          />
        </div>
      </div>}

      {writingMode === 'pro' && caretCommand.length > 0 && suggestIndex >= 0 && <div className="latex-suggest" role="listbox" aria-label="命令补全">
        {caretCommand.map((item, index) => <button key={item.command} type="button" aria-selected={index === suggestIndex}
          onMouseDown={event => event.preventDefault()}
          onClick={() => acceptCommand(item.command)}>
          \{item.command}<span>{item.label}</span>
        </button>)}
      </div>}

      {activeId && <footer className="latex-status-bar">
        <div className="latex-status-metrics">
          <span><MetricNumber value={lineCount} suffix=" 行" /></span>
          <span><MetricNumber value={charCount} suffix=" 字" /></span>
          <span><MetricNumber value={outline.length} suffix=" 节" /></span>
          <span><MetricNumber value={usedKeys.length} suffix=" 引" /></span>
        </div>
        {(visibleIssues.length > 0 || visibleHints.length > 0) && <div className="latex-checks">
          {visibleIssues.map(item => <span key={item} data-kind="issue">{item}</span>)}
          {visibleHints.map(item => <span key={item}>{item}</span>)}
        </div>}
      </footer>}

      {error && <p className="error latex-inline-error" role="alert">{error}</p>}

      {citeOpen && <div className="latex-drawer" role="dialog" aria-label="引用文献">
        <header>
          <strong>引用文献</strong>
          <button type="button" className="quiet" onClick={() => setCiteOpen(false)}>关闭</button>
        </header>
        <div className="latex-drawer-actions">
          <input value={paperQuery} onChange={event => setPaperQuery(event.target.value)} placeholder="搜索文献题名、作者或引用键" aria-label="搜索要引用的文献" />
          <label className="quiet latex-file-btn">导入 .bib
            <input type="file" accept=".bib,text/x-bibtex" hidden onChange={event => {
              const file = event.target.files?.[0];
              if (file) void importDropped([file]);
              event.target.value = '';
            }} />
          </label>
          <button type="button" className="quiet" disabled={!references.length} onClick={() => {
            const bib = references.map(formatBibtexEntry).join('\n\n') + '\n';
            download(`${safeName(title) || 'references'}.bib`, bib, 'application/x-bibtex;charset=utf-8');
            notify.success('已导出 .bib 文件');
          }}>导出 .bib</button>
        </div>
        {usedLabels.length > 0 && <p className="latex-used">本文已引用 {usedLabels.join('、')}</p>}
        <div className="latex-paper-list">
          {references.map(entry => <button key={entry.key} type="button" disabled={!activeId} onClick={() => citeEntries([entry])}>
            <strong>{entry.title || entry.key}</strong>
            <span>{[entry.author, entry.year, entry.key].filter(Boolean).join(' · ')}</span>
          </button>)}
          {!references.length && <p className="muted">暂无文献</p>}
        </div>
      </div>}

      {guideOpen && <div className="latex-drawer latex-guide" role="dialog" aria-label="AI 写作指导">
        <header>
          <strong>AI 写作指导</strong>
          <button type="button" className="quiet" onClick={() => setGuideOpen(false)}>关闭</button>
        </header>
        <div className="latex-drawer-actions">
          <button type="button" className="quiet" disabled={guideBusy} onClick={() => void askGuide('guide')}>看全文</button>
          <button type="button" className="quiet" disabled={guideBusy} onClick={() => void askGuide('rewrite')}>改写选区</button>
          <button type="button" className="quiet" disabled={guideBusy} onClick={() => void askGuide('formula')}>整理公式</button>
          <button type="button" className="quiet" disabled={guideBusy} onClick={() => void askGuide('explain')}>解释问题</button>
        </div>
        {guideBusy && <p role="status" className="muted">正在阅读当前文稿…</p>}
        {guideError && <p className="error" role="alert">{guideError}</p>}
        {guide && <div className="latex-guide-card">
          <p>{guide.summary}</p>
          {guide.model && <span className="muted">{guide.model}</span>}
          <ul>{(guide.suggestions || []).map(item => <li key={item.title + item.detail}>
            <strong>{item.title}</strong>
            <span>{item.detail}</span>
            {(item.replacement || item.insert)
              ? <button type="button" className="quiet" onClick={() => applySuggestion(item)}>采用</button>
              : <span className="latex-guide-note">阅读建议</span>}
          </li>)}</ul>
        </div>}
      </div>}
    </section>

    <aside className="latex-pdf-pane" aria-label="PDF 对照">
      <header className="latex-pdf-head">
        <div className="latex-pdf-head-left">
          <strong>PDF 对照</strong>
          <span className="latex-pdf-status-pill" data-state={pdfState}>
            {pdfState === 'updating' ? '编译中…' : pdfNote || '待生成'}
          </span>
          {source.trim() && (
            <span className="pill-counter"><MetricNumber value={pdfPages.length || sheets.length} suffix=" 页" /></span>
          )}
        </div>
        <div className="latex-pdf-tools">
          {source.trim() && (
            <div className="latex-pdf-zoom" role="group" aria-label="PDF 缩放">
              <button type="button" className="quiet icon-only-btn" aria-label="缩小预览" disabled={pdfZoom <= 0.6}
                onClick={() => setPdfZoom(z => Math.max(0.6, +(z - 0.15).toFixed(2)))}>
                <Icon name="minus" />
              </button>
              <button type="button" className="quiet latex-pdf-zoom-val" onClick={() => setPdfZoom(1)}>
                <MetricNumber value={Math.round(pdfZoom * 100)} suffix="%" />
              </button>
              <button type="button" className="quiet icon-only-btn" aria-label="放大预览" disabled={pdfZoom >= 1.6}
                onClick={() => setPdfZoom(z => Math.min(1.6, +(z + 0.15).toFixed(2)))}>
                <Icon name="plus" />
              </button>
            </div>
          )}
          <Tooltip content="重新编译 PDF">
            <button type="button" className="quiet icon-only-btn" aria-label="重新编译 PDF" disabled={!source.trim() || pdfState === 'updating'}
              onClick={() => {
                pdfRef.current = null;
                setPdfState('updating');
                void refreshPdf(++pdfSeq.current, source, preview);
              }}>
              <Icon name="refresh" />
            </button>
          </Tooltip>
          <div className="latex-pane-switch latex-pdf-pane-switch segmented-pills" role="group" aria-label="写作视图">
            <button type="button" className="quiet" aria-pressed={pane === 'source'} onClick={() => setPane('source')}>写作</button>
            <button type="button" className="quiet" aria-pressed={pane === 'split'} onClick={() => setPane('split')}>对照</button>
            <button type="button" className="quiet" aria-pressed={pane === 'pdf'} onClick={() => setPane('pdf')}>PDF</button>
          </div>
          <Tooltip content="收起 PDF 预览">
            <button type="button" className="quiet icon-only-btn" aria-label="收起 PDF 预览" onClick={() => setPane('source')}>
              <Icon name="close" />
            </button>
          </Tooltip>
        </div>
      </header>
      <div className="latex-pdf-scroll" style={{ '--pdf-zoom': pdfZoom }}>
        {!source.trim() ? <div className="latex-pdf-empty-card">
          <Icon name="document" />
          <strong>暂无 PDF 预览</strong>
          <small className="muted">新建或导入模板后自动编译对照</small>
        </div> : pdfPages.length ? pdfPages.map((page, index) => <img key={page.slice(-24) + index} className="latex-pdf-page" alt={`PDF 第 ${index + 1} 页`} src={page} />)
          : <div className="latex-sheet-stack" ref={sheetHost}>
            {sheets.map((html, index) => <article key={index} className="latex-sheet" dangerouslySetInnerHTML={{ __html: html }} />)}
          </div>}
      </div>
    </aside>

    <div className="latex-measure" aria-hidden="true" ref={pdfPages.length ? sheetHost : undefined}>
      {pdfPages.length > 0 && sheets.map((html, index) => <article key={index} className="latex-sheet" dangerouslySetInnerHTML={{ __html: html }} />)}
    </div>

    {formulaOpen && (
      <Suspense fallback={null}>
        <MathFormulaEditor
          open={formulaOpen}
          initialLatex={formulaSeed.latex}
          targetLabel={formulaSeed.label}
          onInsert={handleInsertFormula}
          onClose={() => setFormulaOpen(false)}
        />
      </Suspense>
    )}
  </div>;
}

function mergeCatalog(papers, library) {
  const merged = [...library];
  for (const entry of papers.map(entryFromPaper)) {
    if (!merged.some(item => item.key === entry.key || (entry.paperId && item.paperId === entry.paperId))) merged.push(entry);
  }
  return merged;
}

function insertSimpleCitation(doc, entries, references, focus) {
  const token = entries.map(entry => citationToken(entry.key, references, doc.bibliography)).join('');
  const target = simpleField(doc, focus);
  if (!target) {
    if (!doc.sections.length) doc.sections.push({ level: 'section', title: '正文', blocks: [{ type: 'p', text: '' }] });
    const section = doc.sections[doc.sections.length - 1];
    if (!section.blocks.length) section.blocks.push({ type: 'p', text: '' });
    const block = [...section.blocks].reverse().find(item => item.type === 'p') || section.blocks[section.blocks.length - 1];
    if (block.type === 'list') block.items[block.items.length - 1] = `${block.items[block.items.length - 1] || ''}${token}`;
    else block.text = `${block.text || ''}${token}`;
    return;
  }
  const start = Math.max(0, Math.min(focus.start ?? target.value.length, target.value.length));
  const end = Math.max(start, Math.min(focus.end ?? start, target.value.length));
  target.set(`${target.value.slice(0, start)}${token}${target.value.slice(end)}`);
}

function simpleSelection(doc, focus) {
  return simpleField(doc, focus)?.value.slice(focus.start || 0, focus.end || 0) || '';
}

function replaceSimpleSelection(doc, focus, replacement) {
  const target = simpleField(doc, focus);
  if (!target) return;
  const start = Math.max(0, Math.min(focus.start ?? 0, target.value.length));
  const end = Math.max(start, Math.min(focus.end ?? start, target.value.length));
  target.set(`${target.value.slice(0, start)}${replacement}${target.value.slice(end)}`);
}

function appendSimpleInsert(doc, focus, insert) {
  const plain = plainSuggestion(insert, [], doc.bibliography);
  if (/\\begin\{equation\}/.test(insert)) {
    const sectionIndex = Math.min(focus?.section || 0, Math.max(0, doc.sections.length - 1));
    if (!doc.sections[sectionIndex]) doc.sections.push({ level: 'section', title: '正文', blocks: [] });
    const math = insert.replace(/\\begin\{equation\}|\\end\{equation\}/g, '').trim();
    doc.sections[sectionIndex].blocks.push({ type: 'equation', text: math });
    return;
  }
  const target = simpleField(doc, focus);
  if (target) target.set(`${target.value}${target.value && !target.value.endsWith('\n') ? '\n' : ''}${plain}`);
}

function plainSuggestion(text, references, bibliography) {
  return String(text || '')
    .replace(/\\cite[tp]?\*?\{([^{}]+)\}/g, (_, keys) => keys.split(',').map(key => citationToken(key.trim(), references, bibliography)).join(''))
    .replace(/\\(?:textbf|textit|emph)\{([^{}]*)\}/g, '$1')
    .trim();
}

function simpleField(doc, focus) {
  if (!doc || !focus) return null;
  if (focus.kind === 'title') return { get value() { return doc.title; }, set(value) { doc.title = value; } };
  if (focus.kind === 'author') return { get value() { return doc.author; }, set(value) { doc.author = value; } };
  if (focus.kind === 'abstract') return { get value() { return doc.abstract; }, set(value) { doc.abstract = value; } };
  const section = doc.sections[focus.section];
  if (!section) return null;
  if (focus.kind === 'heading') return { get value() { return section.title; }, set(value) { section.title = value; } };
  if (!section.blocks.length) section.blocks.push({ type: 'p', text: '' });
  const block = section.blocks[focus.block] || section.blocks[section.blocks.length - 1];
  if (focus.kind === 'item' && block.type === 'list') {
    if (!block.items.length) block.items.push('');
    const itemIndex = Math.min(focus.item || 0, block.items.length - 1);
    return { get value() { return block.items[itemIndex]; }, set(value) { block.items[itemIndex] = value; } };
  }
  if (block.type === 'list') {
    if (!block.items.length) block.items.push('');
    return { get value() { return block.items[0]; }, set(value) { block.items[0] = value; } };
  }
  return { get value() { return block.text || ''; }, set(value) { block.text = value; } };
}

function SimpleManuscript({ doc, locked, onChange, onFocus, onProfessional, onAddBlock, onAddSection, onOpenCite, onOpenFormula }) {
  if (!doc) return <div className="latex-simple"><PageSkeleton variant="editor" label="正在准备文稿" /></div>;
  const remember = (kind, section, block, item, field) => onFocus({
    kind, section, block, item,
    start: field.selectionStart ?? field.value.length,
    end: field.selectionEnd ?? field.value.length,
  });
  const edit = updater => {
    if (locked) return;
    const next = structuredClone(doc);
    updater(next);
    onChange(next);
  };
  const autoRows = (text, min = 2) => {
    const lines = String(text || '').split('\n');
    const wrapped = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 38)), 0);
    return Math.max(min, Math.min(18, wrapped));
  };

  let secNum = 0;
  let subNum = 0;
  let eqNum = 0;
  let figNum = 0;

  return <div className="latex-simple" aria-label="简单模式文稿">
    {locked && <div className="latex-simple-lock" role="status">
      <Icon name="warning" />
      <span>当前文稿包含专业 LaTeX 命令{doc.support.unknown.length ? `（${doc.support.unknown.join('、')}）` : ''}，为防丢失已只读锁定。</span>
      <button type="button" className="primary" onClick={onProfessional}>转到专业模式编辑</button>
    </div>}

    <article className="latex-paper-sheet" aria-label="学术论文正文编辑区">
      {/* 1. 论文题头：题目居中 → 作者居中 → 分割线 */}
      <header className="latex-paper-header">
        <input
          className="latex-paper-title-input"
          value={doc.title}
          disabled={locked}
          aria-label="论文题目"
          placeholder="输入论文题目"
          onFocus={event => remember('title', 0, 0, 0, event.target)}
          onSelect={event => remember('title', 0, 0, 0, event.target)}
          onChange={event => { remember('title', 0, 0, 0, event.target); edit(next => { next.title = event.target.value; }); }}
        />
        <input
          className="latex-paper-author-input"
          value={doc.author}
          disabled={locked}
          aria-label="作者"
          placeholder="作者姓名 · 所属单位"
          onFocus={event => remember('author', 0, 0, 0, event.target)}
          onSelect={event => remember('author', 0, 0, 0, event.target)}
          onChange={event => { remember('author', 0, 0, 0, event.target); edit(next => { next.author = event.target.value; }); }}
        />
      </header>

      {/* 2. 摘要：紧跟题头下方 */}
      <section className="latex-paper-abstract" aria-label="论文摘要">
        <div className="latex-paper-abstract-heading">摘 要</div>
        <textarea
          className="latex-paper-prose"
          value={doc.abstract}
          disabled={locked}
          rows={autoRows(doc.abstract, 3)}
          aria-label="摘要"
          placeholder="用三到五句话概括研究问题、核心方法、实验结果与主要结论…"
          onFocus={event => remember('abstract', 0, 0, 0, event.target)}
          onSelect={event => remember('abstract', 0, 0, 0, event.target)}
          onChange={event => { remember('abstract', 0, 0, 0, event.target); edit(next => { next.abstract = event.target.value; }); }}
        />
      </section>

      {/* 3. 正文章节：连续流式论文排版 */}
      <div className="latex-paper-sections">
        {doc.sections.map((section, sectionIndex) => {
          if (section.level === 'subsection') subNum += 1;
          else { secNum += 1; subNum = 0; }
          const badge = section.level === 'subsection' ? `${Math.max(1, secNum)}.${subNum}` : `${secNum}`;

          return <section key={`${section.level}-${sectionIndex}`} className="latex-paper-section" data-level={section.level} data-simple-section={sectionIndex}>
            <div className="latex-paper-section-head">
              <span className="latex-paper-section-num">{badge}</span>
              <input
                value={section.title}
                disabled={locked}
                className="latex-paper-section-title"
                aria-label={`${section.level === 'section' ? '章节' : '小节'}标题`}
                placeholder={section.level === 'section' ? '输入章节标题（如：引言、方法、实验）' : '输入小节标题'}
                onFocus={event => remember('heading', sectionIndex, 0, 0, event.target)}
                onSelect={event => remember('heading', sectionIndex, 0, 0, event.target)}
                onChange={event => { remember('heading', sectionIndex, 0, 0, event.target); edit(next => { next.sections[sectionIndex].title = event.target.value; }); }}
              />
              {!locked && <div className="latex-paper-section-tools">
                <button type="button" className="quiet" title="切换章节/小节层级"
                  onClick={() => edit(next => {
                    next.sections[sectionIndex].level = next.sections[sectionIndex].level === 'section' ? 'subsection' : 'section';
                  })}>
                  {section.level === 'section' ? '一级节' : '二级节'}
                </button>
                {sectionIndex > 0 && <Tooltip content="上移此节">
                  <button type="button" className="quiet icon-only-btn" aria-label="上移此节" onClick={() => edit(next => {
                    const [moved] = next.sections.splice(sectionIndex, 1);
                    next.sections.splice(sectionIndex - 1, 0, moved);
                  })}><Icon name="chevronUp" /></button>
                </Tooltip>}
                {sectionIndex < doc.sections.length - 1 && <Tooltip content="下移此节">
                  <button type="button" className="quiet icon-only-btn" aria-label="下移此节" onClick={() => edit(next => {
                    const [moved] = next.sections.splice(sectionIndex, 1);
                    next.sections.splice(sectionIndex + 1, 0, moved);
                  })}><Icon name="chevronDown" /></button>
                </Tooltip>}
                {doc.sections.length > 1 && <Tooltip content="删除此节">
                  <button type="button" className="quiet icon-only-btn" aria-label="删除此节"
                    onClick={() => edit(next => { next.sections.splice(sectionIndex, 1); })}><Icon name="trash" /></button>
                </Tooltip>}
              </div>}
            </div>

            <div className="latex-paper-blocks">
              {(section.blocks.length ? section.blocks : [{ type: 'p', text: '' }]).map((block, blockIndex) => {
                const currentEqNo = block.type === 'equation' ? ++eqNum : 0;
                const currentFigNo = block.type === 'figure' ? ++figNum : 0;
                return (
                  <div key={blockIndex} className="latex-paper-block" data-type={block.type}>
                    {block.type === 'p' && (
                      <div className="latex-paper-para">
                        <textarea
                          className="latex-paper-prose"
                          value={block.text}
                          disabled={locked}
                          rows={autoRows(block.text, 2)}
                          aria-label={`${section.title || '正文'}段落`}
                          placeholder="在此直接撰写正文段落（支持行内公式 $E=mc^2$，点击顶栏「引用」插入文献）…"
                          onFocus={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
                          onSelect={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
                          onChange={event => {
                            remember('block', sectionIndex, blockIndex, 0, event.target);
                            edit(next => { ensureBlock(next, sectionIndex, blockIndex, block); next.sections[sectionIndex].blocks[blockIndex].text = event.target.value; });
                          }}
                        />
                        {!locked && section.blocks.length > 1 && (
                          <button type="button" className="quiet icon-only-btn latex-paper-block-del" aria-label="删除段落" title="删除段落"
                            onClick={() => edit(next => { next.sections[sectionIndex].blocks.splice(blockIndex, 1); })}>
                            <Icon name="trash" />
                          </button>
                        )}
                      </div>
                    )}

                    {block.type === 'equation' && (
                      <div className="latex-paper-equation">
                        <div className="latex-paper-eq-stage">
                          <div
                            className="latex-paper-eq-math"
                            title="点击打开 MathLive 可视化公式编辑器"
                            onClick={() => {
                              if (!locked) onOpenFormula({
                                latex: block.text || '',
                                label: `${section.title || '正文'} · 式 (${currentEqNo})`,
                                sectionIndex,
                                blockIndex,
                              });
                            }}
                            dangerouslySetInnerHTML={{ __html: renderInlineKatex(block.text) }}
                          />
                          <span className="latex-paper-eq-num">({currentEqNo})</span>
                        </div>
                        <div className="latex-paper-eq-bar">
                          <input
                            className="latex-paper-eq-source"
                            value={block.text}
                            disabled={locked}
                            spellCheck={false}
                            aria-label="公式 LaTeX"
                            placeholder="LaTeX 公式源码，如 \hat{y} = f(x;\theta)"
                            onFocus={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
                            onSelect={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
                            onChange={event => {
                              remember('block', sectionIndex, blockIndex, 0, event.target);
                              edit(next => {
                                ensureBlock(next, sectionIndex, blockIndex, block);
                                next.sections[sectionIndex].blocks[blockIndex].text = event.target.value;
                              });
                            }}
                          />
                          {!locked && <div className="ds-inline">
                            <button
                              type="button"
                              className="quiet icon-label"
                              onClick={() => onOpenFormula({
                                latex: block.text || '',
                                label: `${section.title || '正文'} · 式 (${currentEqNo})`,
                                sectionIndex,
                                blockIndex,
                              })}
                            >
                              <Icon name="compose" /><span>可视化编辑</span>
                            </button>
                            <button type="button" className="quiet icon-only-btn" aria-label="删除公式块"
                              onClick={() => edit(next => { next.sections[sectionIndex].blocks.splice(blockIndex, 1); })}>
                              <Icon name="trash" />
                            </button>
                          </div>}
                        </div>
                      </div>
                    )}

                    {block.type === 'figure' && (
                      <figure className="latex-paper-figure">
                        <div className="latex-paper-figure-box">
                          <Icon name="media" />
                          <span>图表占位区域（导出时生成标准 figure 环境）</span>
                          {!locked && <button type="button" className="quiet icon-only-btn latex-paper-block-del" aria-label="删除插图块"
                            onClick={() => edit(next => { next.sections[sectionIndex].blocks.splice(blockIndex, 1); })}>
                            <Icon name="trash" />
                          </button>}
                        </div>
                        <figcaption className="latex-paper-figcaption">
                          <span className="latex-paper-fig-label">图 {currentFigNo}</span>
                          <input value={block.text} disabled={locked} aria-label="图题" placeholder="输入图表标题与说明…"
                            onFocus={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
                            onSelect={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
                            onChange={event => {
                              remember('block', sectionIndex, blockIndex, 0, event.target);
                              edit(next => { ensureBlock(next, sectionIndex, blockIndex, block); next.sections[sectionIndex].blocks[blockIndex].text = event.target.value; });
                            }} />
                        </figcaption>
                      </figure>
                    )}

                    {block.type === 'list' && (
                      <div className="latex-paper-list">
                        {(block.items.length ? block.items : ['']).map((item, itemIndex) => (
                          <div key={itemIndex} className="latex-paper-list-row">
                            <span className="latex-list-bullet" aria-hidden="true">•</span>
                            <input value={item} disabled={locked} aria-label={`列表第 ${itemIndex + 1} 项`} placeholder="输入列表要点…"
                              onFocus={event => remember('item', sectionIndex, blockIndex, itemIndex, event.target)}
                              onSelect={event => remember('item', sectionIndex, blockIndex, itemIndex, event.target)}
                              onChange={event => {
                                remember('item', sectionIndex, blockIndex, itemIndex, event.target);
                                edit(next => {
                                  ensureBlock(next, sectionIndex, blockIndex, { type: 'list', items: [''] });
                                  const items = next.sections[sectionIndex].blocks[blockIndex].items;
                                  if (!items.length) items.push('');
                                  items[itemIndex] = event.target.value;
                                });
                              }} />
                          </div>
                        ))}
                        {!locked && <div className="latex-paper-list-actions">
                          <button type="button" className="quiet" onClick={() => edit(next => {
                            ensureBlock(next, sectionIndex, blockIndex, { type: 'list', items: [''] });
                            next.sections[sectionIndex].blocks[blockIndex].items.push('');
                          })}>+ 加一项</button>
                          <button type="button" className="quiet" onClick={() => edit(next => {
                            next.sections[sectionIndex].blocks.splice(blockIndex, 1);
                          })}>删除列表</button>
                        </div>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {!locked && <div className="latex-paper-inserter">
              <button type="button" className="quiet" onClick={() => onAddBlock('p', sectionIndex)}>+ 段落</button>
              <button type="button" className="quiet" onClick={() => onAddBlock('equation', sectionIndex)}>+ 公式</button>
              <button type="button" className="quiet" onClick={() => onAddBlock('list', sectionIndex)}>+ 列表</button>
              <button type="button" className="quiet" onClick={() => onAddBlock('figure', sectionIndex)}>+ 插图</button>
            </div>}
          </section>;
        })}

        {!locked && onAddSection && (
          <div className="latex-paper-add-section">
            <button type="button" className="quiet icon-label" onClick={() => onAddSection('section')}>
              <Icon name="plus" />添加新章节
            </button>
            <button type="button" className="quiet icon-label" onClick={() => onAddSection('subsection')}>
              <Icon name="plus" />添加小节
            </button>
          </div>
        )}
      </div>

      {/* 4. 参考文献：置于文末，符合标准学术论文顺序 */}
      <section className="latex-paper-bib" aria-label="参考文献">
        <div className="latex-paper-bib-head">
          <h3>参考文献</h3>
          {onOpenCite && !locked && (
            <button type="button" className="quiet icon-label" onClick={onOpenCite}>
              <Icon name="book" />插入引用
            </button>
          )}
        </div>
        {doc.bibliography.length > 0
          ? <ol className="latex-paper-bib-list">{doc.bibliography.map((item, idx) => (
            <li key={item.key}><span className="latex-paper-bib-idx">[{idx + 1}]</span><span>{item.text || item.key}</span></li>
          ))}</ol>
          : <p className="muted latex-paper-bib-empty">暂无参考文献，点击右侧「插入引用」从文献库或 .bib 导入。</p>}
      </section>
    </article>
  </div>;
}

function ensureBlock(doc, sectionIndex, blockIndex, fallback) {
  const section = doc.sections[sectionIndex];
  if (!section.blocks.length) section.blocks.push(structuredClone(fallback.type === 'p' ? { type: 'p', text: '' } : fallback));
  if (!section.blocks[blockIndex]) section.blocks[blockIndex] = structuredClone(fallback);
}

function uniqueManuscriptTitle(base, titles) {
  const root = String(base || '未命名文稿').trim() || '未命名文稿';
  const used = new Set((titles || []).map(title => String(title || '')));
  if (!used.has(root)) return root;
  let index = 2;
  while (used.has(`${root} ${index}`)) index++;
  return `${root} ${index}`;
}

function safeName(title) {
  return (title || 'manuscript').replace(/[\\/:*?"<>|]+/g, '_');
}

function paginatePreview(html) {
  const source = String(html || '');
  if (!source.trim()) return ['<p class="latex-empty">暂无 PDF</p>'];
  const wrapMatch = source.match(/^(\s*<div class="latex-doc[^"]*">)([\s\S]*)(<\/div>\s*)$/);
  const openTag = wrapMatch ? wrapMatch[1] : '';
  const closeTag = wrapMatch ? wrapMatch[3] : '';
  const body = wrapMatch ? wrapMatch[2] : source;
  const blocks = body.split(/(?=<h1|<h2|<section|<figure|<span class="katex-display"|<div class="katex-display")/).filter(Boolean);
  const pages = [];
  let current = '';
  let weight = 0;
  for (const block of blocks) {
    const next = Math.max(1, Math.ceil(block.replace(/<[^>]+>/g, '').length / 42));
    if (current && weight + next > 28) {
      pages.push(openTag ? `${openTag}${current}${closeTag}` : current);
      current = block;
      weight = next;
    } else {
      current += block;
      weight += next;
    }
  }
  if (current) pages.push(openTag ? `${openTag}${current}${closeTag}` : current);
  return pages;
}
