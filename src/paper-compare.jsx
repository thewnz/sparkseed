import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';

const api = window.recorder;
const errorText = error => String(error?.message || error || '').replace(/^Error invoking remote method '[^']+': Error: /, '');
const rowDiffers = values => values.length > 1 && values.some(value => String(value || '—') !== String(values[0] || '—'));

export function PaperCompare({ papers, onOpen, selectedIds, onSelectedChange, onSearch, onImport }) {
  const [localSelected, setLocalSelected] = useState([]);
  const selected = selectedIds ?? localSelected;
  const setSelected = onSelectedChange ?? setLocalSelected;
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [savedNote, setSavedNote] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [retry, setRetry] = useState(0);
  const version = useRef(0);
  const copiedTimer = useRef(null);
  const savedTimer = useRef(null);
  useEffect(() => () => {
    clearTimeout(copiedTimer.current);
    clearTimeout(savedTimer.current);
  }, []);

  const paperIdSet = useMemo(() => new Set(papers.map(p => p.id)), [papers]);
  useEffect(() => {
    const valid = selected.filter(id => paperIdSet.has(id));
    if (valid.length !== selected.length) setSelected(valid);
  }, [paperIdSet]);

  const selectionKey = selected.join('|');
  const prevKey = useRef('');
  useEffect(() => {
    if (selected.length < 2) { version.current += 1; prevKey.current = selectionKey; setResult(null); setError(''); setBusy(''); return; }
    const request = ++version.current;
    const isNewSelection = prevKey.current !== selectionKey;
    prevKey.current = selectionKey;
    if (isNewSelection) { setBusy('load'); setResult(null); }
    else setBusy(current => current || 'load');
    setError('');
    const timer = window.setTimeout(() => {
      if (request !== version.current) return;
      version.current += 1;
      setBusy('');
      setError('读取对比结果超时，请重试。');
    }, 20000);
    void api.comparePapers(selected).then(value => {
      if (request === version.current) setResult(value);
    }, reason => {
      if (request === version.current) { setError(errorText(reason)); setResult(null); }
    }).finally(() => {
      window.clearTimeout(timer);
      if (request === version.current) setBusy('');
    });
    return () => { window.clearTimeout(timer); };
  }, [selectionKey, retry]);

  const visible = useMemo(() => {
    const text = query.trim().toLowerCase();
    return papers.filter(paper => !text || [paper.title, paper.author, paper.venue, paper.year]
      .some(value => String(value || '').toLowerCase().includes(text)));
  }, [papers, query]);

  function toggle(id) {
    setSelected(previous => previous.includes(id) ? previous.filter(item => item !== id)
      : previous.length >= 4 ? previous : [...previous, id]);
  }

  async function generate() {
    if (selected.length < 2 || busy) return;
    const request = ++version.current;
    setBusy('generate');
    setError('');
    try {
      const next = await api.comparePapers(selected, { generate: true });
      if (request === version.current) setResult(next);
    } catch (reason) {
      if (request === version.current) setError(errorText(reason));
    } finally {
      if (request === version.current) setBusy('');
    }
  }

  const columns = result?.papers || [];
  const metaRows = result?.metadata || [];
  const agentRows = result?.rows || [];

  function buildMarkdownLines() {
    if (!result || !columns.length) return [];
    const escapeCell = text => String(text || '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
    const head = ['维度', ...columns.map(col => escapeCell(col.title))];
    const sep = head.map(() => '---');
    return [
      '| ' + head.join(' | ') + ' |',
      '| ' + sep.join(' | ') + ' |',
      ...metaRows.map(row => '| ' + [escapeCell(row.label), ...row.values.map(escapeCell)].join(' | ') + ' |'),
      ...agentRows.map(row => '| ' + [escapeCell(row.label), ...row.values.map(escapeCell)].join(' | ') + ' |'),
    ];
  }

  async function copyMarkdown() {
    const lines = buildMarkdownLines();
    if (!lines.length) return;
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1600);
    } catch { /* ignore */ }
  }

  async function saveToNotes() {
    if (savingNote) return;
    const lines = buildMarkdownLines();
    if (!lines.length || !api.saveNote) return;
    setSavingNote(true);
    const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const title = `文献对比：${columns.map(c => (c.title || '未命名').slice(0, 18)).join(' vs ')}`.slice(0, 100);
    const text = lines.join('\n');
    const html = `<p><strong>${esc(title)}</strong></p><ul>` + [
      ...metaRows.map(r => `<li><strong>${esc(r.label)}</strong>：${r.values.map(v => esc(v || '—')).join(' ｜ ')}</li>`),
      ...agentRows.map(r => `<li><strong>${esc(r.label)}</strong>：${r.values.map(v => esc(v || '—')).join(' ｜ ')}</li>`),
    ].join('') + '</ul>';
    try {
      await api.saveNote({ title, html, text, tags: ['文献对比'] });
      setSavedNote(true);
      clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setSavedNote(false), 2000);
    } catch (reason) { setError(errorText(reason)); }
    finally { setSavingNote(false); }
  }

  return <div className="paper-compare-page">
    <aside className="compare-picker" aria-label="选择对比论文">
      <div className="compare-picker-head">
        <div className="compare-picker-title">
          <h2>挑选文献</h2>
          <span className="pill-counter">{selected.length} / 4</span>
        </div>
        <div className="inline-actions">
          {selected.length === 0 && papers.length >= 2 && <button type="button" className="quiet"
            onClick={() => setSelected(papers.slice(0, Math.min(3, papers.length)).map(p => p.id))}>选前 {Math.min(3, papers.length)} 篇</button>}
          {selected.length > 0 && <button type="button" className="quiet" onClick={() => setSelected([])}>清空</button>}
        </div>
      </div>

      <label className="paper-filter search-input-box">
        <span className="visually-hidden">筛选论文</span><Icon name="search" />
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="筛选馆藏文献…" />
        {query && <button type="button" className="quiet search-clear-btn" aria-label="清除筛选"
          onClick={() => setQuery('')}><Icon name="close" /></button>}
      </label>

      <div className="compare-picks">
        {visible.map(paper => <label key={paper.id} className="compare-pick"
          data-active={selected.includes(paper.id) || undefined}>
          <input type="checkbox" checked={selected.includes(paper.id)}
            disabled={!selected.includes(paper.id) && selected.length >= 4}
            onChange={() => toggle(paper.id)} />
          <span>
            <strong>{paper.title}</strong>
            <small>{[paper.author, paper.year, paper.venue].filter(Boolean).join(' · ') || '未填写作者与出处'}</small>
          </span>
        </label>)}
        {!visible.length && <p className="muted">{papers.length ? '没有匹配的论文。' : '论文库还是空的。'}</p>}
      </div>
    </aside>

    <section className="compare-stage" aria-busy={Boolean(busy)}>
      <header className="compare-stage-head">
        <div>
          <h2>跨篇文献对比矩阵</h2>
          <p>横向对齐研究问题、方法路径、实验基准与局限性；对比结果自动缓存在本机</p>
        </div>
        <div className="inline-actions">
          {result && <button type="button" className="quiet icon-label" onClick={() => void copyMarkdown()}>
            <Icon name={copied ? 'check' : 'copy'} />{copied ? '已复制 Markdown' : '复制表格'}
          </button>}
          {result && <button type="button" className="quiet icon-label" disabled={savingNote} onClick={() => void saveToNotes()}>
            <Icon name={savedNote ? 'check' : 'document'} />{savingNote ? '正在保存…' : savedNote ? '已存入笔记库' : '存入笔记库'}
          </button>}
          <button type="button" className="primary icon-label" disabled={selected.length < 2 || Boolean(busy)}
            onClick={() => void generate()}>
            <Icon name="socratic" />{busy === 'generate' ? '正在提炼…' : result?.generated ? '重新生成对比' : '生成深度对比'}
          </button>
        </div>
      </header>

      {error && <p className="error" role="alert">{error} <button type="button" className="quiet" onClick={() => setRetry(value => value + 1)}>重新读取</button></p>}
      {busy === 'generate' && <p className="muted" role="status">正在归纳研究问题、方法、结论与局限…</p>}

      {selected.length < 2
        ? <div className="compare-empty page-empty-state">
            <Icon name="split" />
            <h3>{papers.length < 2
              ? '再补充 1 篇论文即可开启跨篇对比'
              : selected.length ? '再勾选 1 篇即可生成对比矩阵' : '勾选 2–4 篇同方向或竞争方法论文'}</h3>
            <p className="muted">{papers.length < 2
              ? '当前馆藏少于 2 篇，可前往「在线检索」拉取同方向论文，或直接导入本地 PDF。'
              : '从左侧列表挑选论文，即可先对比题录元数据，再由 Agent 归纳核心方法与局限。'}</p>
            {papers.length < 2 && (onSearch || onImport) && <div className="inline-actions">
              {onSearch && <button type="button" className="primary icon-label" onClick={onSearch}><Icon name="search" />去在线检索找论文</button>}
              {onImport && <button type="button" className="quiet icon-label" onClick={onImport}><Icon name="import" />导入本地 PDF</button>}
            </div>}
          </div>
        : busy === 'load' && !result ? <div className="compare-loading" role="status">
            <p className="muted">正在读取已保存的对比矩阵…</p>
            <div className="compare-skeleton" aria-hidden="true">
              {selected.map(id => <span key={id}>{papers.find(paper => paper.id === id)?.title || '文献'}</span>)}
            </div>
          </div>
        : result && <div className="compare-table-wrap">
            <table className="compare-table">
              <caption className="visually-hidden">{columns.map(paper => paper.title).join('、')} 的跨篇对比</caption>
              <thead><tr>
                <th scope="col">对比维度</th>
                {columns.map(paper => <th scope="col" key={paper.id}>
                  <button type="button" className="compare-paper-title" onClick={() => onOpen?.(paper.id)}>
                    {paper.title}
                  </button>
                </th>)}
              </tr></thead>
              <tbody>
                {metaRows.map(row => <tr key={row.label} className="compare-meta-row" data-differs={rowDiffers(row.values) || undefined}>
                  <th scope="row">{row.label}{rowDiffers(row.values) && <small className="compare-diff-flag">有差异</small>}</th>
                  {row.values.map((value, index) => <td key={index}>
                    {/^★+$/.test(value) ? <span className="compare-rating">{value}</span> : value}
                  </td>)}
                </tr>)}
                {agentRows.length > 0 && <>
                  <tr className="compare-divider"><th colSpan={columns.length + 1}>Agent 深度归纳维度</th></tr>
                  {agentRows.map(row => <tr key={row.label} data-differs={rowDiffers(row.values) || undefined}>
                    <th scope="row">{row.label}{rowDiffers(row.values) && <small className="compare-diff-flag">有差异</small>}</th>
                    {row.values.map((value, index) => <td key={index}>{value || '—'}</td>)}
                  </tr>)}
                </>}
              </tbody>
            </table>
            {result.notice && <p className="muted compare-notice">{result.notice}</p>}
            {result.updated && result.generated && Number.isFinite(Date.parse(result.updated)) && <p className="compare-stamp">
              {result.model ? '由 ' + result.model + ' 生成 · ' : ''}
              {new Date(result.updated).toLocaleString('zh-CN')}
            </p>}
          </div>}
    </section>
  </div>;
}
