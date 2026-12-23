import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import {
  citedKeys, commandSuggestions, ensureEntries, entryFromPaper, formatBibtexEntry, insertCite,
  latexIssues, latexOutline, latexTemplates, parseBibtex, renderLatexPreview, writingHints,
} from './latex-preview.mjs';
import { pdfBytes, renderPdfPages, sheetsToPdf } from './latex-pdf-client.mjs';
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
  const [suggestIndex, setSuggestIndex] = useState(0);
  const caretRef = useRef(0);
  const [library, setLibrary] = useState([]);
  const preview = useMemo(() => renderLatexPreview(source), [source]);
  const outline = useMemo(() => latexOutline(source), [source]);
  const issues = useMemo(() => latexIssues(source), [source]);
  const hints = useMemo(() => writingHints(source), [source]);
  const usedKeys = useMemo(() => citedKeys(source), [source]);
  latest.current = { id: activeId, title, source };

  const references = useMemo(() => {
    const fromLibrary = papers.map(entryFromPaper);
    const merged = [...library];
    for (const entry of fromLibrary) {
      if (!merged.some(item => item.key === entry.key || (entry.paperId && item.paperId === entry.paperId))) merged.push(entry);
    }
    const query = paperQuery.trim().toLowerCase();
    return merged.filter(entry => !query || [entry.title, entry.author, entry.year, entry.key].some(value => String(value || '').toLowerCase().includes(query)));
  }, [papers, library, paperQuery]);

  async function reload(preferredId = activeId) {
    const rows = (await api.listNotes()).filter(isLatexNote);
    setNotes(rows);
    const current = rows.find(note => note.id === preferredId) || rows[0] || null;
    if (current) {
      setActiveId(current.id);
      setTitle(current.title || '');
      setSource(current.text || '');
    } else {
      setActiveId('');
      setTitle('');
      setSource('');
    }
  }

  useEffect(() => { void reload('').catch(failure => setError(failure.message || '无法读取写作稿。')); }, []);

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
    if (caret != null) requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(caret, caret);
    });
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
    const withBib = ensureEntries(source, entries);
    const caret = editor.current?.selectionStart ?? withBib.length;
    const inserted = insertCite(withBib, entries.map(entry => entry.key), caret);
    setLibrary(previous => {
      const next = [...previous];
      for (const entry of entries) if (!next.some(item => item.key === entry.key)) next.push(entry);
      return next;
    });
    updateSource(inserted.text, inserted.caret);
    setCiteOpen(false);
  }

  async function importDropped(files) {
    const file = [...files].find(item => /\.(bib|tex)$/i.test(item.name));
    if (!file) {
      setError('写作页可以导入 .bib 或 .tex。PDF 请回到本地文献导入。');
      return;
    }
    const text = await file.text();
    if (/\.tex$/i.test(file.name)) {
      const row = await api.saveNote({ title: file.name.replace(/\.tex$/i, ''), text, html: '', tags: ['LaTeX'], sourceType: 'manual' });
      await reload(row.id);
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
    setStatus(`已导入 ${entries.length} 条文献，点一篇即可插入引用`);
  }

  function jumpTo(index) {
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
        else if (bytes) note = '已按当前排版生成 PDF';
      }
      if (!bytes) {
        const sheets = [...(sheetHost.current?.querySelectorAll('.latex-sheet') || [])];
        bytes = await sheetsToPdf(sheets);
        if (bytes) note = '已按对照页生成 PDF';
      }
      if (seq !== pdfSeq.current) return;
      if (!bytes) {
        setPdfState('ready');
        setPdfNote('右侧是分页对照。PDF 文件还没有生成。');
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
    const field = editor.current;
    const selection = field ? source.slice(field.selectionStart, field.selectionEnd) : '';
    if ((task === 'rewrite' || task === 'formula') && !selection.trim()) {
      setGuideError(task === 'rewrite' ? '先在源码里选中要改写的文字。' : '先选中要整理成公式的句子。');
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
    else setError('PDF 还没有生成成功，请看右侧对照页的状态。');
  }

  function applySuggestion(item) {
    guideHold.current = true;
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

  return <div className="latex-writing" data-pane={pane} aria-label="LaTeX 写作"
    onDragOver={event => { if (event.dataTransfer?.types?.includes('Files')) event.preventDefault(); }}
    onDrop={event => {
      const files = [...(event.dataTransfer?.files || [])];
      if (!files.length) return;
      event.preventDefault();
      event.stopPropagation();
      void importDropped(files);
    }}>
    <aside className="latex-rail">
      <div className="latex-rail-head">
        <strong>文稿</strong>
        <button type="button" className="quiet icon-label" onClick={() => void create()}><Icon name="plus" />新建</button>
      </div>
      <div className="latex-template-row">
        {latexTemplates().map(template => <button key={template.id} type="button" className="quiet" onClick={() => void create(template)}>{template.label}</button>)}
      </div>
      <div className="latex-note-list">
        {notes.map(note => <button key={note.id} type="button" aria-current={note.id === activeId || undefined}
          onClick={() => {
            if (saveTimer.current) clearTimeout(saveTimer.current);
            if (activeId) void api.saveNote({ id: activeId, title: title || '未命名文稿', text: source, html: '', tags: ['LaTeX'], sourceType: 'manual' });
            setActiveId(note.id); setTitle(note.title || ''); setSource(note.text || ''); setConfirmDelete(false); setGuide(null);
          }}>
          <strong>{note.title || '未命名文稿'}</strong>
          <span>{(note.text || '').replace(/\s+/g, '').length} 字</span>
        </button>)}
        {!notes.length && <p>还没有文稿。选一个模板，右侧会同步出现 PDF 对照。</p>}
      </div>
      <section className="latex-rail-outline">
        <h2>大纲</h2>
        {outline.length ? <ol className="latex-outline">{outline.map(item => <li key={item.index} data-level={item.level}>
          <button type="button" className="quiet" onClick={() => jumpTo(item.index)}>{item.title}</button>
        </li>)}</ol> : <p>写出章节后，点标题就能跳到原文。</p>}
      </section>
    </aside>

    <div className="latex-pane-switch segmented-pills" role="group" aria-label="写作视图">
      <button type="button" className="quiet" aria-pressed={pane === 'source'} onClick={() => setPane('source')}>源码</button>
      <button type="button" className="quiet" aria-pressed={pane === 'split'} onClick={() => setPane('split')}>对照</button>
      <button type="button" className="quiet" aria-pressed={pane === 'pdf'} onClick={() => setPane('pdf')}>PDF</button>
    </div>

    <section className="latex-editor-pane">
      <header className="latex-toolbar">
        <input value={title} maxLength={120} placeholder="文稿标题" disabled={!activeId} aria-label="文稿标题"
          onChange={event => { setTitle(event.target.value); queueSave(event.target.value, source); }} />
        <span>{activeId ? (status || '尚未保存') : '还没有文稿'}</span>
        <button type="button" className="quiet" disabled={!activeId} aria-pressed={citeOpen} onClick={() => { setCiteOpen(value => !value); setGuideOpen(false); }}>引用文献</button>
        <button type="button" className="quiet" disabled={!activeId} aria-pressed={guideOpen} onClick={() => { setGuideOpen(value => !value); setCiteOpen(false); }}>AI 指导</button>
        <button type="button" className="quiet" disabled={!source} onClick={() => {
          void exportPdf();
        }}>导出 PDF</button>
        <button type="button" className="quiet" disabled={!source} onClick={() => {
          download(`${safeName(title)}.tex`, source, 'application/x-tex;charset=utf-8');
          setStatus('已导出 .tex');
        }}>导出 .tex</button>
        {!confirmDelete ? <button type="button" className="quiet" disabled={!activeId} onClick={() => setConfirmDelete(true)}>删除</button>
          : <>
            <button type="button" className="quiet" onClick={() => {
              void api.removeNote(activeId).then(() => reload('')).then(() => { setConfirmDelete(false); setStatus(''); });
            }}>确认删除「{title || '未命名文稿'}」</button>
            <button type="button" className="quiet" onClick={() => setConfirmDelete(false)}>取消</button>
          </>}
      </header>
      <div className="latex-snippets" role="toolbar" aria-label="常用 LaTeX 片段">
        {snippets.map(([label, snippet, placeholder, block]) => <button key={label} type="button" className="quiet" disabled={!activeId}
          onClick={() => insertAtCursor(snippet, placeholder, block)}>{label}</button>)}
      </div>
      {activeId ? <textarea ref={editor} className="latex-source" value={source} spellCheck="false" aria-label="LaTeX 源码"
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
        <h2>左边写 LaTeX，右边看 PDF</h2>
        <p>从模板开始。引用文献可以直接从本地文献库插入，也可以导入 Zotero 或其它工具导出的 .bib。</p>
        <button type="button" className="primary" onClick={() => void create()}>用论文草稿开始</button>
      </div>}
      {caretCommand.length > 0 && suggestIndex >= 0 && <div className="latex-suggest" role="listbox" aria-label="命令补全">
        {caretCommand.map((item, index) => <button key={item.command} type="button" aria-selected={index === suggestIndex}
          onMouseDown={event => event.preventDefault()}
          onClick={() => acceptCommand(item.command)}>
          \{item.command}<span>{item.label}</span>
        </button>)}
      </div>}
      {(issues.length > 0 || hints.length > 0) && <div className="latex-checks">
        {issues.map(item => <span key={item}>{item}</span>)}
        {hints.map(item => <span key={item}>{item}</span>)}
      </div>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>

    <aside className="latex-pdf-pane" aria-label="PDF 对照">
      <header>
        <strong>PDF 对照</strong>
        <span>{pdfState === 'updating' ? '正在更新' : pdfNote || '写一句，右边就更新'}</span>
      </header>
      <div className="latex-pdf-scroll">
        {pdfPages.length ? pdfPages.map((page, index) => <img key={page.slice(-24) + index} className="latex-pdf-page" alt={`PDF 第 ${index + 1} 页`} src={page} />)
          : <div className="latex-sheet-stack" ref={sheetHost}>
            {sheets.map((html, index) => <article key={index} className="latex-sheet" dangerouslySetInnerHTML={{ __html: html }} />)}
          </div>}
        {!source.trim() && <p className="latex-pdf-empty">打开文稿后，这里会显示分页 PDF。</p>}
      </div>
    </aside>

    <div className="latex-measure" aria-hidden="true" ref={pdfPages.length ? sheetHost : undefined}>
      {pdfPages.length > 0 && sheets.map((html, index) => <article key={index} className="latex-sheet" dangerouslySetInnerHTML={{ __html: html }} />)}
    </div>

    {citeOpen && <div className="latex-drawer" role="dialog" aria-label="引用文献">
      <header>
        <strong>引用文献</strong>
        <button type="button" className="quiet" onClick={() => setCiteOpen(false)}>关闭</button>
      </header>
      <p>和文献库连在一起。点一篇就插入引用，并自动写入参考文献。也可以导入 .bib。</p>
      <div className="latex-drawer-actions">
        <input value={paperQuery} onChange={event => setPaperQuery(event.target.value)} placeholder="搜索题名、作者或引用键" aria-label="搜索要引用的文献" />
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
      {usedKeys.length > 0 && <p className="latex-used">本文已引用 {usedKeys.join('、')}</p>}
      <div className="latex-paper-list">
        {references.map(entry => <button key={entry.key} type="button" disabled={!activeId} onClick={() => citeEntries([entry])}>
          <strong>{entry.title || entry.key}</strong>
          <span>{[entry.author, entry.year, entry.key].filter(Boolean).join(' · ')}</span>
        </button>)}
        {!references.length && <p>文献库还是空的。先导入论文，或在这里导入 .bib。</p>}
      </div>
    </div>}

    {guideOpen && <div className="latex-drawer latex-guide" role="dialog" aria-label="AI 写作指导">
      <header>
        <strong>AI 指导</strong>
        <button type="button" className="quiet" onClick={() => setGuideOpen(false)}>关闭</button>
      </header>
      <p>打开后，停笔片刻会看当前文稿。建议只在你点采用时写进正文。</p>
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
          {(item.replacement || item.insert) && <button type="button" className="quiet" onClick={() => applySuggestion(item)}>采用</button>}
        </li>)}</ul>
      </div>}
    </div>}
  </div>;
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
  if (!source.trim()) return ['<p class="latex-empty">开始输入后，这里会显示 PDF 对照。</p>'];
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
