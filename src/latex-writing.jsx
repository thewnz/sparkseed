import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import {
  commandSuggestions, insertCitation, latexIssues, latexOutline, latexTemplates, renderLatexPreview,
} from './latex-preview.mjs';
import 'katex/dist/katex.min.css';
import './latex-writing.css';

const api = window.recorder;
const snippets = [
  ['章节', '\\section{标题}\n'],
  ['小节', '\\subsection{标题}'],
  ['加粗', '\\textbf{文字}'],
  ['行内公式', '$x$'],
  ['独立公式', '\\begin{equation}\n  \n\\end{equation}'],
  ['列表', '\\begin{itemize}\n  \\item \n\\end{itemize}'],
  ['图片', '\\begin{figure}[ht]\n  \\centering\n  \\includegraphics[width=0.8\\linewidth]{figure}\n  \\caption{图题}\n  \\label{fig:main}\n\\end{figure}'],
];

function isLatexNote(note) {
  return (note?.tags || []).includes('LaTeX');
}

export function LatexWriting({ papers = [] }) {
  const editor = useRef(null);
  const saveTimer = useRef(null);
  const [notes, setNotes] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [paperQuery, setPaperQuery] = useState('');
  const preview = useMemo(() => renderLatexPreview(source), [source]);
  const outline = useMemo(() => latexOutline(source), [source]);
  const issues = useMemo(() => latexIssues(source), [source]);
  const visiblePapers = papers.filter(paper => {
    const query = paperQuery.trim().toLowerCase();
    return !query || [paper.title, paper.author, paper.year].some(value => String(value || '').toLowerCase().includes(query));
  }).slice(0, 8);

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
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); }, []);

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

  async function create(template = latexTemplates()[0]) {
    const row = await api.saveNote({
      title: template.label, text: template.text, html: '', tags: ['LaTeX'], sourceType: 'manual',
    });
    await reload(row.id);
    setStatus('已保存');
  }

  function insertAtCursor(snippet) {
    const field = editor.current;
    const start = field?.selectionStart ?? source.length;
    const end = field?.selectionEnd ?? source.length;
    const next = `${source.slice(0, start)}${snippet}${source.slice(end)}`;
    setSource(next);
    queueSave(title, next);
    requestAnimationFrame(() => {
      field?.focus();
      const caret = start + snippet.length;
      field?.setSelectionRange(caret, caret);
    });
  }

  function jumpTo(index) {
    const field = editor.current;
    if (!field) return;
    field.focus();
    field.setSelectionRange(index, index);
    const before = source.slice(0, index).split('\n').length;
    field.scrollTop = Math.max(0, (before - 3) * 22);
  }

  const caretCommand = (() => {
    const field = editor.current;
    const caret = field?.selectionStart ?? 0;
    const before = source.slice(0, caret);
    const match = before.match(/\\([a-zA-Z]*)$/);
    return match ? commandSuggestions(match[1]) : [];
  })();

  return <div className="latex-writing" aria-label="LaTeX 写作">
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
          onClick={() => { setActiveId(note.id); setTitle(note.title || ''); setSource(note.text || ''); setConfirmDelete(false); }}>
          <strong>{note.title || '未命名文稿'}</strong>
          <span>{(note.text || '').replace(/\s+/g, '').length} 字</span>
        </button>)}
        {!notes.length && <p>还没有 LaTeX 文稿。选一个模板即可开始写。</p>}
      </div>
    </aside>

    <section className="latex-editor-pane">
      <header className="latex-toolbar">
        <input value={title} maxLength={120} placeholder="文稿标题" disabled={!activeId} aria-label="文稿标题"
          onChange={event => { setTitle(event.target.value); queueSave(event.target.value, source); }} />
        <span>{status || '尚未保存'}</span>
        <button type="button" className="quiet" disabled={!source} onClick={() => {
          const blob = new Blob([source], { type: 'application/x-tex;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `${(title || 'manuscript').replace(/[\\/:*?"<>|]+/g, '_')}.tex`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}>导出 .tex</button>
        <button type="button" className="quiet" disabled={!activeId} onClick={() => {
          if (!confirmDelete) { setConfirmDelete(true); return; }
          void api.removeNote(activeId).then(() => reload('')).then(() => setConfirmDelete(false));
        }}>{confirmDelete ? '再次点击确认删除' : '删除'}</button>
      </header>
      <div className="latex-snippets" role="toolbar" aria-label="常用 LaTeX 片段">
        {snippets.map(([label, snippet]) => <button key={label} type="button" className="quiet" disabled={!activeId}
          onClick={() => insertAtCursor(snippet)}>{label}</button>)}
      </div>
      {activeId ? <textarea ref={editor} className="latex-source" value={source} spellCheck="false" aria-label="LaTeX 源码"
        onChange={event => { setSource(event.target.value); queueSave(title, event.target.value); }}
        onKeyDown={event => {
          if (event.key !== 'Tab') return;
          event.preventDefault();
          insertAtCursor('  ');
        }} /> : <div className="latex-blank">
        <h2>在文献库里直接写 LaTeX</h2>
        <p>模板会带上中文文档类、章节和参考文献位置。右侧可以随时预览公式和引用。</p>
        <button type="button" className="primary" onClick={() => void create()}>用论文草稿开始</button>
      </div>}
      {caretCommand.length > 0 && <div className="latex-suggest" role="listbox" aria-label="命令补全">
        {caretCommand.map(item => <button key={item.command} type="button" onClick={() => insertAtCursor(item.command.slice((editor.current?.value.slice(0, editor.current.selectionStart).match(/\\([a-zA-Z]*)$/)?.[1] || '').length))}>
          \\{item.command}<span>{item.label}</span>
        </button>)}
      </div>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>

    <aside className="latex-side">
      <section>
        <h2>预览</h2>
        <div className="latex-preview" dangerouslySetInnerHTML={{ __html: preview }} />
      </section>
      <section>
        <h2>大纲</h2>
        {outline.length ? <ol className="latex-outline">{outline.map(item => <li key={item.index} data-level={item.level}>
          <button type="button" className="quiet" onClick={() => jumpTo(item.index)}>{item.title}</button>
        </li>)}</ol> : <p>写出 \\section 后，这里会列出章节。</p>}
      </section>
      <section>
        <h2>检查</h2>
        {issues.length ? <ul className="latex-issues">{issues.map(item => <li key={item}>{item}</li>)}</ul> : <p>括号和环境目前是配对的。</p>}
      </section>
      <section>
        <h2>插入文献</h2>
        <input value={paperQuery} onChange={event => setPaperQuery(event.target.value)} placeholder="搜索本地文献" aria-label="搜索要引用的文献" />
        <div className="latex-paper-list">
          {visiblePapers.map(paper => <button key={paper.id} type="button" disabled={!activeId} onClick={() => {
            const inserted = insertCitation(source, paper);
            const field = editor.current;
            const bibliography = inserted.text.search(/\\begin\{thebibliography\}|\\end\{document\}/);
            const caret = field?.selectionStart ?? source.length;
            const start = bibliography >= 0 && caret >= bibliography ? bibliography : Math.min(caret, inserted.text.length);
            const prefix = start > 0 && inserted.text[start - 1] !== '\n' ? '\n' : '';
            const suffix = inserted.text[start] && inserted.text[start] !== '\n' ? '\n' : '';
            const next = `${inserted.text.slice(0, start)}${prefix}${inserted.cite}${suffix}${inserted.text.slice(start)}`;
            setSource(next);
            queueSave(title, next);
          }}>
            <strong>{paper.title}</strong>
            <span>{[paper.author, paper.year].filter(Boolean).join(' · ') || '题录'}</span>
          </button>)}
          {!visiblePapers.length && <p>本地文献库还没有可引用的论文。</p>}
        </div>
      </section>
    </aside>
  </div>;
}
