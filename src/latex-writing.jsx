import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import {
  citedKeys, commandSuggestions, ensureEntries, entryFromPaper, formatBibtexEntry, insertCite,
  latexIssues, latexOutline, latexTemplates, parseBibtex, renderLatexPreview, writingHints,
} from './latex-preview.mjs';
import { citationToken, parseSimpleDoc, serializeSimpleDoc, simpleDocSupport } from './latex-simple.mjs';
import { pdfBytes, renderPdfPages, sheetsToPdf } from './latex-pdf-client.mjs';
import { safeGet, safeSet } from './safe-storage.mjs';
import 'katex/dist/katex.min.css';
import './latex-writing.css';

const api = window.recorder;
const snippets = [
  ['章节', '\\section{标题}\n', '标题', true],
  ['小节', '\\subsection{标题}\n', '标题', true],
  ['加粗', '\\textbf{文字}', '文字', false],
  ['行内公式', '$x$', 'x', false],
  ['独立公式', '\\begin{equation}\n  \n\\end{equation}\n', '', true],
  ['列表', '\\begin{itemize}\n  \\item \n\\end{itemize}\n', '', true],
  ['图片', '\\begin{figure}[ht]\n  \\centering\n  \\includegraphics[width=0.8\\linewidth]{figure}\n  \\caption{图题}\n  \\label{fig:main}\n\\end{figure}\n', '图题', true],
];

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

export function LatexWriting({ papers = [], droppedFiles = null, onDropConsumed }) {
  const editor = useRef(null);
  const sheetHost = useRef(null);
  const saveTimer = useRef(null);
  const pdfTimer = useRef(null);
  const guideTimer = useRef(null);
  const guideHold = useRef(false);
  const pdfSeq = useRef(0);
  const latest = useRef({ id: '', title: '', source: '' });
  const pdfRef = useRef(null);
  const [notes, setNotes] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [paperQuery, setPaperQuery] = useState('');
  const [citeOpen, setCiteOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(() => false);
  const [guide, setGuide] = useState(null);
  const [guideBusy, setGuideBusy] = useState(false);
  const [guideError, setGuideError] = useState('');
  const [pdfPages, setPdfPages] = useState([]);
  const [pdfState, setPdfState] = useState('idle');
  const [pdfNote, setPdfNote] = useState('');
  const [pane, setPane] = useState('split');
  const [railOpen, setRailOpen] = useState(() => safeGet('sparkseed.latex.rail') !== 'false');
  const [suggestIndex, setSuggestIndex] = useState(0);
  const [writingMode, setWritingMode] = useState(() => safeGet('sparkseed.latex.mode', 'simple') === 'pro' ? 'pro' : 'simple');
  const [simpleDoc, setSimpleDoc] = useState(null);
  const [simpleLocked, setSimpleLocked] = useState(false);
  const caretRef = useRef(0);
  const simpleFocus = useRef(null);
  const [library, setLibrary] = useState([]);
  const preview = useMemo(() => renderLatexPreview(source), [source]);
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
  const outline = useMemo(() => latexOutline(source), [source]);
  const issues = useMemo(() => latexIssues(source), [source]);
  const hints = useMemo(() => writingHints(source), [source]);
  latest.current = { id: activeId, title, source };

  const catalog = useMemo(() => {
    const fromLibrary = papers.map(entryFromPaper);
    const merged = [...library];
    for (const entry of fromLibrary) {
      if (!merged.some(item => item.key === entry.key || (entry.paperId && item.paperId === entry.paperId))) merged.push(entry);
    }
    return merged;
  }, [papers, library]);
  const usedKeys = useMemo(() => citedKeys(source), [source]);
  const usedLabels = useMemo(() => {
    const bibliography = parseSimpleDoc(source).bibliography;
    return usedKeys.map(key => {
      const fromLibrary = catalog.find(entry => entry.key === key)?.title;
      if (fromLibrary) return fromLibrary;
      const fromBib = bibliography.find(item => item.key === key)?.text || '';
      const parts = fromBib.split(/[.。]/).map(part => part.trim()).filter(Boolean);
      return (parts[1] || parts[0] || key).slice(0, 40);
    });
  }, [usedKeys, catalog, source]);
  const references = useMemo(() => {
    const query = paperQuery.trim().toLowerCase();
    return catalog.filter(entry => !query || [entry.title, entry.author, entry.year, entry.key].some(value => String(value || '').toLowerCase().includes(query)));
  }, [catalog, paperQuery]);
  const visibleIssues = writingMode === 'simple' ? issues.filter(item => !item.includes('\\')) : issues;
  const visibleHints = writingMode === 'simple' ? hints.filter(item => !item.includes('\\')) : hints;

  async function reload(preferredId = activeId) {
    const rows = (await api.listNotes()).filter(isLatexNote);
    setNotes(rows);
    const current = rows.find(note => note.id === preferredId) || rows[0] || null;
    if (current) {
      setActiveId(current.id);
      setTitle(current.title || '');
      setSource(current.text || '');
      showSimple(current.text || '', catalog);
    } else {
      setActiveId('');
      setTitle('');
      setSource('');
      setSimpleDoc(null);
      setSimpleLocked(false);
    }
  }

  function showSimple(text, refs = catalog) {
    const parsed = parseSimpleDoc(text, refs);
    setSimpleDoc(parsed);
    setSimpleLocked(parsed.support.advanced);
  }

  useEffect(() => { void reload('').catch(failure => setError(failure.message || '无法读取写作稿。')); }, []);

  const catalogKey = catalog.map(item => `${item.key}:${item.title || ''}`).join('|');
  useEffect(() => {
    if (writingMode !== 'simple' || !latest.current.id) return;
    showSimple(latest.current.source, catalog);
  }, [catalogKey, writingMode, activeId]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (pdfTimer.current) clearTimeout(pdfTimer.current);
    if (guideTimer.current) clearTimeout(guideTimer.current);
    const draft = latest.current;
    if (draft.id) {
      void api.saveNote({ id: draft.id, title: draft.title || '未命名文稿', text: draft.source, html: '', tags: ['LaTeX'], sourceType: 'manual' });
    }
  }, []);

  useEffect(() => {
    if (!droppedFiles?.length) return;
    void importDropped(droppedFiles).finally(() => onDropConsumed?.());
  }, [droppedFiles]);

  function queueSave(nextTitle = title, nextSource = source, id = activeId) {
    if (!id) return;
    setStatus('保存中');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void api.saveNote({ id, title: nextTitle || '未命名文稿', text: nextSource, html: '', tags: ['LaTeX'], sourceType: 'manual' })
        .then(() => {
          setStatus('已保存');
          setNotes(previous => previous.map(note => note.id === id ? { ...note, title: nextTitle || '未命名文稿', text: nextSource } : note));
        })
        .catch(failure => { setStatus('保存失败'); setError(failure.message || '文稿没有保存成功。'); });
    }, 400);
  }

  function updateSource(next, caret) {
    setSource(next);
    queueSave(title, next);
    if (writingMode === 'simple') showSimple(next);
    if (caret != null) requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(caret, caret);
    });
  }

  function switchMode(nextMode) {
    if (nextMode === writingMode) return;
    if (nextMode === 'simple') showSimple(source);
    setWritingMode(nextMode);
    safeSet('sparkseed.latex.mode', nextMode);
  }

  function commitSimple(nextDoc, refs = catalog) {
    if (!activeId || simpleLocked) return;
    const tex = serializeSimpleDoc(nextDoc, refs);
    setSimpleDoc(nextDoc);
    setSource(tex);
    queueSave(title, tex);
    guideHold.current = false;
  }

  async function create(template = latexTemplates()[0]) {
    const title = uniqueManuscriptTitle(template.label, notes.map(note => note.title));
    const row = await api.saveNote({
      title, text: template.text, html: '', tags: ['LaTeX'], sourceType: 'manual',
    });
    await reload(row.id);
    setStatus('已保存');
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
    if (writingMode === 'simple' && !simpleLocked) {
      const withBib = ensureEntries(source, entries);
      const doc = parseSimpleDoc(withBib, refs);
      insertSimpleCitation(doc, entries, refs, simpleFocus.current);
      const tex = serializeSimpleDoc(doc, refs);
      setSimpleDoc(doc);
      setSource(tex);
      queueSave(title, tex);
      setCiteOpen(false);
      return;
    }
    const withBib = ensureEntries(source, entries);
    const caret = editor.current?.selectionStart ?? withBib.length;
    const inserted = insertCite(withBib, entries.map(entry => entry.key), caret);
    updateSource(inserted.text, inserted.caret);
    setCiteOpen(false);
  }

  async function importDropped(files) {
    const file = [...files].find(item => /\.(bib|tex)$/i.test(item.name));
    if (!file) {
      setError('请导入 .bib 或 .tex。');
      return;
    }
    const text = await file.text();
    if (/\.tex$/i.test(file.name)) {
      const row = await api.saveNote({ title: file.name.replace(/\.tex$/i, ''), text, html: '', tags: ['LaTeX'], sourceType: 'manual' });
      await reload(row.id);
      if (simpleDocSupport(text).advanced) {
        setWritingMode('pro');
        safeSet('sparkseed.latex.mode', 'pro');
      }
      setStatus('已导入文稿');
      return;
    }
    const entries = parseBibtex(text);
    if (!entries.length) {
      setError('这个 BibTeX 文件里没有读到文献条目。');
      return;
    }
    setLibrary(previous => {
      const next = [...previous];
      for (const entry of entries) if (!next.some(item => item.key === entry.key)) next.push(entry);
      return next;
    });
    setCiteOpen(true);
    setStatus(`已导入 ${entries.length} 条文献`);
  }

  function jumpTo(index) {
    if (writingMode === 'simple') {
      const order = outline.findIndex(item => item.index === index);
      document.querySelector(`[data-simple-section="${Math.max(0, order)}"]`)?.scrollIntoView({ block: 'start' });
      return;
    }
    const field = editor.current;
    if (!field) return;
    field.focus();
    field.setSelectionRange(index, index);
    const before = source.slice(0, index).split('\n').length;
    field.scrollTop = Math.max(0, (before - 3) * 22);
  }

  useEffect(() => {
    if (!activeId || !source.trim()) {
      setPdfPages([]);
      setPdfState('idle');
      return;
    }
    if (pdfTimer.current) clearTimeout(pdfTimer.current);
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
    setGuideBusy(true);
    setGuideError('');
    try {
      const result = await api.assistLatex({ task, source, selection });
      setGuide(result);
    } catch (failure) {
      setGuideError(String(failure.message || failure).replace(/^Error invoking remote method '[^']+': Error: /, ''));
    } finally {
      setGuideBusy(false);
    }
  }

  async function exportPdf() {
    if (!pdfRef.current) {
      setPdfState('updating');
      await refreshPdf(++pdfSeq.current, source, preview);
    }
    const bytes = pdfRef.current;
    if (bytes?.byteLength) download(`${safeName(title)}.pdf`, new Blob([bytes.slice()], { type: 'application/pdf' }));
    else setError('PDF 未生成。');
  }

  function addSimpleSection(level) {
    if (!simpleDoc || simpleLocked) return;
    const next = structuredClone(simpleDoc);
    const focus = Math.min(simpleFocus.current.section || 0, Math.max(0, next.sections.length - 1));
    next.sections.splice(focus + 1, 0, { level, title: level === 'section' ? '新章节' : '新小节', blocks: [{ type: 'p', text: '' }] });
    commitSimple(next);
  }

  function addSimpleBlock(type) {
    if (!simpleDoc || simpleLocked) return;
    const next = structuredClone(simpleDoc);
    if (!next.sections.length) next.sections.push({ level: 'section', title: '正文', blocks: [] });
    const sectionIndex = Math.min(simpleFocus.current.section || 0, next.sections.length - 1);
    const block = type === 'equation' ? { type, text: '' }
      : type === 'list' ? { type, items: [''] }
      : type === 'figure' ? { type, text: '插图' }
      : { type: 'p', text: '' };
    next.sections[sectionIndex].blocks.push(block);
    commitSimple(next);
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

  return <div className="latex-writing" data-pane={pane} data-rail={railOpen ? 'open' : 'collapsed'} aria-label="LaTeX 写作"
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
          <strong>文稿</strong>
          <div className="inline-actions">
            <button type="button" className="quiet icon-label" onClick={() => void create()}><Icon name="plus" />新建</button>
            <button type="button" className="quiet icon-only-btn" title="收起文稿栏" aria-label="收起文稿栏" onClick={() => toggleRail(false)}>
              <Icon name="sidebar" />
            </button>
          </div>
        </div>
        <div className="latex-rail-body">
          <div className="latex-template-row">
            {latexTemplates().map(template => <button key={template.id} type="button" className="quiet" onClick={() => void create(template)}>{template.label}</button>)}
          </div>
          <div className="latex-note-list">
            {notes.map(note => <button key={note.id} type="button" aria-current={note.id === activeId || undefined}
              onClick={() => {
                if (saveTimer.current) clearTimeout(saveTimer.current);
                if (activeId) void api.saveNote({ id: activeId, title: title || '未命名文稿', text: source, html: '', tags: ['LaTeX'], sourceType: 'manual' });
                setActiveId(note.id); setTitle(note.title || ''); setSource(note.text || ''); showSimple(note.text || ''); setConfirmDelete(false); setGuide(null);
              }}>
              <strong>{note.title || '未命名文稿'}</strong>
              <span>{(note.text || '').replace(/\s+/g, '').length} 字</span>
            </button>)}
            {!notes.length && <p>暂无文稿</p>}
          </div>
          <section className="latex-rail-outline">
            <h2>大纲</h2>
            {outline.length ? <ol className="latex-outline">{outline.map(item => <li key={item.index} data-level={item.level}>
              <button type="button" className="quiet" onClick={() => jumpTo(item.index)}>{item.title}</button>
            </li>)}</ol> : <p>暂无章节</p>}
          </section>
        </div>
      </> : <div className="latex-rail-collapsed-head">
        <button type="button" className="quiet icon-only-btn" title="展开文稿栏" aria-label="展开文稿栏" onClick={() => toggleRail(true)}>
          <Icon name="sidebar" />
        </button>
      </div>}
    </aside>

    <section className="latex-editor-pane">
      <header className="latex-toolbar">
        <div className="latex-toolbar-main">
          <input value={title} maxLength={120} placeholder="文稿标题" disabled={!activeId} aria-label="文稿标题"
            onChange={event => { setTitle(event.target.value); queueSave(event.target.value, source); }} />
          <span className="latex-save-status">{activeId ? (status || '尚未保存') : '暂无文稿'}</span>
          <div className="segmented-pills latex-mode-switch" role="group" aria-label="写作模式">
            <button type="button" className="quiet" aria-pressed={writingMode === 'simple'} onClick={() => switchMode('simple')}>简单</button>
            <button type="button" className="quiet" aria-pressed={writingMode === 'pro'} onClick={() => switchMode('pro')}>专业</button>
          </div>
          <div className="latex-pane-switch segmented-pills" role="group" aria-label="写作视图">
            <button type="button" className="quiet" aria-pressed={pane === 'source'} onClick={() => setPane('source')}>写作</button>
            <button type="button" className="quiet" aria-pressed={pane === 'split'} onClick={() => setPane('split')}>对照</button>
            <button type="button" className="quiet" aria-pressed={pane === 'pdf'} onClick={() => setPane('pdf')}>PDF</button>
          </div>
        </div>
        {activeId && <div className="latex-toolbar-actions">
          <button type="button" className="quiet" aria-pressed={citeOpen} onClick={() => { setCiteOpen(value => !value); setGuideOpen(false); }}>引用</button>
          <button type="button" className="quiet" aria-pressed={guideOpen} onClick={() => { setGuideOpen(value => !value); setCiteOpen(false); }}>AI 指导</button>
          <button type="button" className="quiet" disabled={!source} onClick={() => { void exportPdf(); }}>PDF</button>
          <button type="button" className="quiet" disabled={!source} onClick={() => {
            download(`${safeName(title)}.tex`, source, 'application/x-tex;charset=utf-8');
            setStatus('已导出 .tex');
          }}>.tex</button>
          {!confirmDelete ? <button type="button" className="quiet icon-only-btn latex-toolbar-delete" title="删除文稿" aria-label="删除" onClick={() => setConfirmDelete(true)}><Icon name="trash" /></button>
            : <>
              <button type="button" className="quiet latex-toolbar-danger" onClick={() => {
                void api.removeNote(activeId).then(() => reload('')).then(() => { setConfirmDelete(false); setStatus(''); });
              }}>确认删除</button>
              <button type="button" className="quiet" onClick={() => setConfirmDelete(false)}>取消</button>
            </>}
        </div>}
      </header>
      {writingMode === 'pro' ? <div className="latex-snippets" role="toolbar" aria-label="常用 LaTeX 片段">
        {snippets.map(([label, snippet, placeholder, block]) => <button key={label} type="button" className="quiet" disabled={!activeId}
          onClick={() => insertAtCursor(snippet, placeholder, block)}>{label}</button>)}
      </div> : activeId && <div className="latex-snippets" role="toolbar" aria-label="简单写作">
        <button type="button" className="quiet" disabled={simpleLocked} onClick={() => addSimpleSection('section')}>新章节</button>
        <button type="button" className="quiet" disabled={simpleLocked} onClick={() => addSimpleSection('subsection')}>新小节</button>
        <button type="button" className="quiet" disabled={simpleLocked} onClick={() => addSimpleBlock('p')}>加一段</button>
        <button type="button" className="quiet" disabled={simpleLocked} onClick={() => addSimpleBlock('equation')}>公式</button>
        <button type="button" className="quiet" disabled={simpleLocked} onClick={() => addSimpleBlock('list')}>列表</button>
        <button type="button" className="quiet" disabled={simpleLocked} onClick={() => addSimpleBlock('figure')}>插图</button>
      </div>}
      {activeId && writingMode === 'simple' ? <SimpleManuscript
        doc={simpleDoc}
        locked={simpleLocked}
        onChange={commitSimple}
        onFocus={target => { simpleFocus.current = target; }}
        onProfessional={() => switchMode('pro')}
      /> : activeId ? <textarea ref={editor} className="latex-source" value={source} spellCheck="false" aria-label="LaTeX 源码"
        onChange={event => { guideHold.current = false; caretRef.current = event.target.selectionStart; setSuggestIndex(0); setSource(event.target.value); queueSave(title, event.target.value); }}
        onSelect={event => { caretRef.current = event.target.selectionStart; }}
        onKeyDown={event => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            if (saveTimer.current) clearTimeout(saveTimer.current);
            void api.saveNote({ id: activeId, title: title || '未命名文稿', text: source, html: '', tags: ['LaTeX'], sourceType: 'manual' }).then(() => setStatus('已保存'));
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
        }} /> : <div className="latex-blank">
        <h2>文稿</h2>
        <div className="latex-blank-actions">
          <button type="button" className="primary" onClick={() => void create()}>论文草稿</button>
          {latexTemplates().slice(1).map(template => <button key={template.id} type="button" onClick={() => void create(template)}>{template.label}</button>)}
        </div>
      </div>}
      {writingMode === 'pro' && caretCommand.length > 0 && suggestIndex >= 0 && <div className="latex-suggest" role="listbox" aria-label="命令补全">
        {caretCommand.map((item, index) => <button key={item.command} type="button" aria-selected={index === suggestIndex}
          onMouseDown={event => event.preventDefault()}
          onClick={() => acceptCommand(item.command)}>
          \{item.command}<span>{item.label}</span>
        </button>)}
      </div>}
      {(visibleIssues.length > 0 || visibleHints.length > 0) && <div className="latex-checks">
        {visibleIssues.map(item => <span key={item}>{item}</span>)}
        {visibleHints.map(item => <span key={item}>{item}</span>)}
      </div>}
      {error && <p className="error" role="alert">{error}</p>}
      {citeOpen && <div className="latex-drawer" role="dialog" aria-label="引用文献">
        <header>
          <strong>引用文献</strong>
          <button type="button" className="quiet" onClick={() => setCiteOpen(false)}>关闭</button>
        </header>
        <div className="latex-drawer-actions">
          <input value={paperQuery} onChange={event => setPaperQuery(event.target.value)} placeholder="文献" aria-label="搜索要引用的文献" />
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
          }}>导出 .bib</button>
        </div>
        {usedLabels.length > 0 && <p className="latex-used">本文已引用 {usedLabels.join('、')}</p>}
        <div className="latex-paper-list">
          {references.map(entry => <button key={entry.key} type="button" disabled={!activeId} onClick={() => citeEntries([entry])}>
            <strong>{entry.title || entry.key}</strong>
            <span>{[entry.author, entry.year, entry.key].filter(Boolean).join(' · ')}</span>
          </button>)}
          {!references.length && <p>暂无文献</p>}
        </div>
      </div>}
      {guideOpen && <div className="latex-drawer latex-guide" role="dialog" aria-label="AI 写作指导">
        <header>
          <strong>AI 指导</strong>
          <button type="button" className="quiet" onClick={() => setGuideOpen(false)}>关闭</button>
        </header>
        <div className="latex-drawer-actions">
          <button type="button" className="quiet" disabled={guideBusy} onClick={() => void askGuide('guide')}>看全文</button>
          <button type="button" className="quiet" disabled={guideBusy} onClick={() => void askGuide('rewrite')}>改写选区</button>
          <button type="button" className="quiet" disabled={guideBusy} onClick={() => void askGuide('formula')}>整理公式</button>
          <button type="button" className="quiet" disabled={guideBusy} onClick={() => void askGuide('explain')}>解释问题</button>
        </div>
        {guideBusy && <p role="status">正在阅读当前文稿…</p>}
        {guideError && <p className="error" role="alert">{guideError}</p>}
        {guide && <div className="latex-guide-card">
          <p>{guide.summary}</p>
          {guide.model && <span>{guide.model}</span>}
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
      <header>
        <div className="latex-pdf-head-left">
          <strong>PDF 对照</strong>
          <span>{pdfState === 'updating' ? '正在更新' : pdfNote || '待生成'}</span>
        </div>
        <div className="latex-pane-switch latex-pdf-pane-switch segmented-pills" role="group" aria-label="写作视图">
          <button type="button" className="quiet" aria-pressed={pane === 'source'} onClick={() => setPane('source')}>写作</button>
          <button type="button" className="quiet" aria-pressed={pane === 'split'} onClick={() => setPane('split')}>对照</button>
          <button type="button" className="quiet" aria-pressed={pane === 'pdf'} onClick={() => setPane('pdf')}>PDF</button>
        </div>
      </header>
      <div className="latex-pdf-scroll">
        {!source.trim() ? <div className="latex-pdf-empty-card">
          <strong>暂无 PDF</strong>
        </div> : pdfPages.length ? pdfPages.map((page, index) => <img key={page.slice(-24) + index} className="latex-pdf-page" alt={`PDF 第 ${index + 1} 页`} src={page} />)
          : <div className="latex-sheet-stack" ref={sheetHost}>
            {sheets.map((html, index) => <article key={index} className="latex-sheet" dangerouslySetInnerHTML={{ __html: html }} />)}
          </div>}
      </div>
    </aside>

    <div className="latex-measure" aria-hidden="true" ref={pdfPages.length ? sheetHost : undefined}>
      {pdfPages.length > 0 && sheets.map((html, index) => <article key={index} className="latex-sheet" dangerouslySetInnerHTML={{ __html: html }} />)}
    </div>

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
    const sectionIndex = Math.min(focus.section || 0, Math.max(0, doc.sections.length - 1));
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

function SimpleManuscript({ doc, locked, onChange, onFocus, onProfessional }) {
  if (!doc) return <div className="latex-simple"><p>正在打开文稿…</p></div>;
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
  return <div className="latex-simple" aria-label="简单模式文稿">
    {locked && <p className="latex-simple-lock" role="status">
      专业命令{doc.support.unknown.length ? `（${doc.support.unknown.join('、')}）` : ''}
      <button type="button" className="quiet" onClick={onProfessional}>转到专业模式</button>
    </p>}
    <label>题目<input value={doc.title} disabled={locked} aria-label="论文题目" placeholder="论文题目"
      onFocus={event => remember('title', 0, 0, 0, event.target)}
      onSelect={event => remember('title', 0, 0, 0, event.target)}
      onChange={event => { remember('title', 0, 0, 0, event.target); edit(next => { next.title = event.target.value; }); }} /></label>
    <label>作者<input value={doc.author} disabled={locked} aria-label="作者" placeholder="作者"
      onFocus={event => remember('author', 0, 0, 0, event.target)}
      onSelect={event => remember('author', 0, 0, 0, event.target)}
      onChange={event => { remember('author', 0, 0, 0, event.target); edit(next => { next.author = event.target.value; }); }} /></label>
    <label>摘要<textarea value={doc.abstract} disabled={locked} aria-label="摘要" placeholder="摘要"
      onFocus={event => remember('abstract', 0, 0, 0, event.target)}
      onSelect={event => remember('abstract', 0, 0, 0, event.target)}
      onChange={event => { remember('abstract', 0, 0, 0, event.target); edit(next => { next.abstract = event.target.value; }); }} /></label>
    {doc.sections.map((section, sectionIndex) => <section key={`${section.level}-${sectionIndex}`} className="latex-simple-section" data-simple-section={sectionIndex}>
      <div className="latex-simple-heading">
        <input value={section.title} disabled={locked} aria-label={`${section.level === 'section' ? '章节' : '小节'}标题`}
          onFocus={event => remember('heading', sectionIndex, 0, 0, event.target)}
          onSelect={event => remember('heading', sectionIndex, 0, 0, event.target)}
          onChange={event => { remember('heading', sectionIndex, 0, 0, event.target); edit(next => { next.sections[sectionIndex].title = event.target.value; }); }} />
        {!locked && doc.sections.length > 1 && <button type="button" className="quiet" onClick={() => edit(next => { next.sections.splice(sectionIndex, 1); })}>删除本章</button>}
      </div>
      {(section.blocks.length ? section.blocks : [{ type: 'p', text: '' }]).map((block, blockIndex) => <div key={blockIndex} className="latex-simple-block" data-type={block.type}>
        {block.type === 'equation' && <label>公式<textarea value={block.text} disabled={locked} aria-label="公式" placeholder="公式"
          onFocus={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
          onSelect={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
          onChange={event => { remember('block', sectionIndex, blockIndex, 0, event.target); edit(next => { ensureBlock(next, sectionIndex, blockIndex, block); next.sections[sectionIndex].blocks[blockIndex].text = event.target.value; }); }} /></label>}
        {block.type === 'figure' && <label>图题<input value={block.text} disabled={locked} aria-label="图题" placeholder="图题"
          onFocus={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
          onSelect={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
          onChange={event => { remember('block', sectionIndex, blockIndex, 0, event.target); edit(next => { ensureBlock(next, sectionIndex, blockIndex, block); next.sections[sectionIndex].blocks[blockIndex].text = event.target.value; }); }} /></label>}
        {block.type === 'list' && <div className="latex-simple-list">
          {(block.items.length ? block.items : ['']).map((item, itemIndex) => <input key={itemIndex} value={item} disabled={locked} aria-label={`列表第 ${itemIndex + 1} 项`} placeholder="列表内容"
            onFocus={event => remember('item', sectionIndex, blockIndex, itemIndex, event.target)}
            onSelect={event => remember('item', sectionIndex, blockIndex, itemIndex, event.target)}
            onChange={event => { remember('item', sectionIndex, blockIndex, itemIndex, event.target); edit(next => {
              ensureBlock(next, sectionIndex, blockIndex, { type: 'list', items: [''] });
              const items = next.sections[sectionIndex].blocks[blockIndex].items;
              if (!items.length) items.push('');
              items[itemIndex] = event.target.value;
            }); }} />)}
          {!locked && <button type="button" className="quiet" onClick={() => edit(next => {
            ensureBlock(next, sectionIndex, blockIndex, { type: 'list', items: [''] });
            next.sections[sectionIndex].blocks[blockIndex].items.push('');
          })}>加一项</button>}
        </div>}
        {block.type === 'p' && <textarea value={block.text} disabled={locked} aria-label={`${section.title || '正文'}段落`} placeholder="正文"
          onFocus={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
          onSelect={event => remember('block', sectionIndex, blockIndex, 0, event.target)}
          onChange={event => { remember('block', sectionIndex, blockIndex, 0, event.target); edit(next => { ensureBlock(next, sectionIndex, blockIndex, block); next.sections[sectionIndex].blocks[blockIndex].text = event.target.value; }); }} />}
        {!locked && block.type !== 'p' && <button type="button" className="quiet" onClick={() => edit(next => { next.sections[sectionIndex].blocks.splice(blockIndex, 1); })}>去掉</button>}
      </div>)}
    </section>)}
    {!doc.bibliography.length && <p className="latex-simple-bib">暂无参考文献</p>}
    {doc.bibliography.length > 0 && <section className="latex-simple-bib">
      <h3>参考文献</h3>
      <ol>{doc.bibliography.map(item => <li key={item.key}>{item.text || item.key}</li>)}</ol>
    </section>}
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
  const blocks = source.split(/(?=<h1|<h2|<section|<figure|<div class="katex-display")/).filter(Boolean);
  const pages = [];
  let current = '';
  let weight = 0;
  for (const block of blocks) {
    const next = Math.max(1, Math.ceil(block.replace(/<[^>]+>/g, '').length / 42));
    if (current && weight + next > 28) {
      pages.push(current);
      current = block;
      weight = next;
    } else {
      current += block;
      weight += next;
    }
  }
  if (current) pages.push(current);
  return pages;
}
