import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { cleanHtml } from './note-html.mjs';
import { usePendingSave } from './use-pending-save.jsx';

const api = window.recorder;
const errorText = error => String(error?.message || error || '').replace(/^Error invoking remote method '[^']+': Error: /, '');

export function PaperNote({ paperId, annotations }) {
  const editor = useRef(null);
  const selection = useRef(null);
  const pending = usePendingSave(240, paperId);
  const version = useRef(0);
  const selfSaving = useRef(0);
  const paperIdRef = useRef(paperId);
  paperIdRef.current = paperId;
  const noticeTimer = useRef(null);
  const copiedTimer = useRef(null);
  const loadedHtml = useRef('');
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState('正在读取…');
  const [charCount, setCharCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => () => {
    clearTimeout(noticeTimer.current);
    clearTimeout(copiedTimer.current);
  }, []);

  useEffect(() => {
    let live = true;
    selection.current = null;
    version.current += 1;
    setLoaded(false);
    setSaveState('正在读取…');
    setError('');
    const load = (isExternal = false, force = false) => void api.getPaperNote(paperId).then(value => {
      if (!live) return;
      if (isExternal && !force && document.activeElement === editor.current && editor.current.innerHTML !== loadedHtml.current) return;
      if (editor.current) {
        editor.current.replaceChildren(...cleanHtml(value.html).childNodes);
        loadedHtml.current = editor.current.innerHTML;
        setCharCount((editor.current.innerText || '').trim().length);
      }
      setLoaded(true);
      setSaveState(value.updated ? '已保存' : '尚未落笔');
    }, err => {
      if (!live) return;
      setError(errorText(err));
      setSaveState('读取失败');
    });
    load(false);
    const off = api.onPaperNotesChanged?.(changedId => {
      if (changedId === paperId && selfSaving.current === 0) load(true);
    });
    const onFlush = event => {
      if (event.detail?.paperId !== paperId) return;
      event.detail.wait?.(pending.flush());
    };
    const onReload = event => {
      if (event.detail?.paperId === paperId) load(true, true);
    };
    window.addEventListener('sparkseed:paper-note-flush', onFlush);
    window.addEventListener('sparkseed:paper-note-reload', onReload);
    return () => {
      live = false;
      off?.();
      window.removeEventListener('sparkseed:paper-note-flush', onFlush);
      window.removeEventListener('sparkseed:paper-note-reload', onReload);
    };
  }, [paperId]);

  function queueSave() {
    const element = editor.current;
    if (!element || !loaded) return;
    const html = element.innerHTML;
    const text = element.innerText;
    setCharCount(text.trim().length);
    const current = ++version.current;
    setSaveState('正在保存…');
    const savedHtml = cleanHtml(html).innerHTML;
    const reqPaperId = paperId;
    pending.queue(async () => {
      selfSaving.current = (Number(selfSaving.current) || 0) + 1;
      try {
        await api.savePaperNote(reqPaperId, { html: savedHtml, text });
        if (paperIdRef.current === reqPaperId && current === version.current) {
          loadedHtml.current = savedHtml;
          setSaveState('已保存');
          setError('');
        }
        return true;
      } catch (err) {
        if (paperIdRef.current === reqPaperId && current === version.current) {
          setSaveState('保存失败');
          setError(errorText(err));
        }
        return false;
      } finally {
        selfSaving.current = Math.max(0, (Number(selfSaving.current) || 0) - 1);
      }
    });
  }

  function remember() {
    const current = document.getSelection();
    if (current?.rangeCount && editor.current?.contains(current.anchorNode) && editor.current.contains(current.focusNode)) {
      selection.current = current.getRangeAt(0).cloneRange();
    }
  }

  function format(command, value) {
    editor.current?.focus();
    if (selection.current && editor.current?.contains(selection.current.commonAncestorContainer)) {
      const current = document.getSelection();
      current.removeAllRanges();
      current.addRange(selection.current);
    }
    document.execCommand(command, false, value);
    remember();
    queueSave();
  }

  function excerpt() {
    if (!editor.current) return;
    const rows = [...annotations]
      .filter(annotation => annotation.kind !== 'bookmark' && annotation.quote)
      .sort((a, b) => (a.page || 0) - (b.page || 0));
    if (!rows.length) { setNotice('暂无划线或批注'); setError(''); return; }
    const existing = editor.current.innerText || '';
    const lines = rows
      .filter(annotation => !existing.includes('「' + annotation.quote + '」'))
      .map(annotation =>
        '• 「' + annotation.quote + '」'
        + (annotation.target === 'translation' ? ' [译文]' : '')
        + (annotation.note ? ' — 批注：' + annotation.note : '')
        + '（P.' + annotation.page + '）');
    if (!lines.length) { setNotice('所有批注都已汇总到笔记中。'); setError(''); return; }
    editor.current.focus();
    const range = document.createRange();
    range.selectNodeContents(editor.current);
    range.collapse(false);
    const current = document.getSelection();
    current.removeAllRanges();
    current.addRange(range);
    document.execCommand('insertText', false, (existing.trim() ? '\n\n' : '') + lines.join('\n'));
    setError('');
    setNotice(`已按页码汇总 ${lines.length} 条新批注`);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 2600);
    queueSave();
  }

  function insertTemplate(heading) {
    if (!editor.current || !loaded) return;
    editor.current.focus();
    const existing = editor.current.innerText || '';
    const range = document.createRange();
    range.selectNodeContents(editor.current);
    range.collapse(false);
    const current = document.getSelection();
    current.removeAllRanges();
    current.addRange(range);
    document.execCommand('insertText', false, (existing.trim() ? '\n\n' : '') + `【${heading}】\n`);
    queueSave();
  }

  async function copyText() {
    const text = editor.current?.innerText || '';
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1500);
    } catch { /* ignore */ }
  }

  return <section className="paper-note-panel" aria-label="论文笔记">
    <div className="paper-note-tools rich-toolbar" role="group" aria-label="笔记格式">
      {['bold', 'italic', 'underline'].map((command, index) => <button type="button" className="quiet" key={command}
        aria-label={['加粗', '斜体', '下划线'][index]} title={['加粗', '斜体', '下划线'][index]}
        onMouseDown={event => event.preventDefault()} onClick={() => format(command)}>{['B', 'I', 'U'][index]}</button>)}
      <button type="button" className="quiet" aria-label="项目列表" title="项目列表"
        onMouseDown={event => event.preventDefault()} onClick={() => format('insertUnorderedList')}>
        <Icon name="list" />
      </button>
      <select aria-label="字体" value="" onChange={event => {
        if (!event.target.value) return;
        format('fontName', event.target.value);
        event.target.value = '';
      }}>
        <option value="" disabled>字体</option>
        <option>Microsoft YaHei</option>
        <option>Arial</option>
        <option>Georgia</option>
      </select>
      <select aria-label="字号" value="" onChange={event => {
        if (!event.target.value) return;
        format('fontSize', event.target.value);
        event.target.value = '';
      }}>
        <option value="" disabled>字号</option>
        {[['2', 13], ['3', 16], ['4', 18], ['5', 24]].map(([id, size]) =>
          <option key={id} value={id}>{size}</option>)}
      </select>
      <input type="color" aria-label="字体颜色" defaultValue="#4a558c" onInput={event => format('foreColor', event.target.value)} />
      <button type="button" className="quiet icon-label" disabled={!loaded} onClick={excerpt} title="汇总批注">
        <Icon name="excerpt" />汇总批注
      </button>
      <button type="button" className="quiet" disabled={!loaded} title="复制纯文本" aria-label="复制纯文本" onClick={() => void copyText()}>
        <Icon name={copied ? 'check' : 'copy'} />
      </button>
    </div>

    <div className="paper-note-templates" role="group" aria-label="笔记结构">
      <span className="muted">结构</span>
      {['核心问题', '方法亮点', '实验结论', '局限与启发'].map(label => (
        <button key={label} type="button" className="filter-pill" disabled={!loaded}
          onMouseDown={e => e.preventDefault()} onClick={() => insertTemplate(label)}>
          + {label}
        </button>
      ))}
    </div>

    <div ref={editor} className="paper-note-editor" contentEditable={loaded} suppressContentEditableWarning
      role="textbox" aria-label="论文笔记正文" aria-multiline="true"
      data-placeholder="笔记"
      onInput={queueSave} onBlur={() => { void pending.flush(); }}
      onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
          event.preventDefault();
          const reqPaperId = paperId;
          const result = pending.flush();
          if (result?.then) {
            result.then(ok => {
              if (ok === false || paperIdRef.current !== reqPaperId) return;
              setNotice('已保存');
              clearTimeout(noticeTimer.current);
              noticeTimer.current = setTimeout(() => { if (paperIdRef.current === reqPaperId) setNotice(''); }, 1500);
            }, () => { /* saveState/error already updated */ });
          } else {
            setNotice('已是最新内容');
            clearTimeout(noticeTimer.current);
            noticeTimer.current = setTimeout(() => { if (paperIdRef.current === reqPaperId) setNotice(''); }, 1200);
          }
        }
      }}
      onMouseUp={remember} onKeyUp={remember} onSelect={remember}
      onPaste={event => { event.preventDefault(); document.execCommand('insertText', false, event.clipboardData.getData('text/plain')); }} />

    <footer className="paper-note-status" role="status">
      <span className="muted tabular-val">{charCount} 字</span>
      <span>{copied ? '已复制到剪贴板' : (notice || saveState)}</span>
    </footer>
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
