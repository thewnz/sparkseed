import { errorText } from './ui-utils.mjs';
import { readPageCache, writePageCache } from './page-cache.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { SortableChipList } from './ui/sortable-dnd.jsx';
import { notify } from './ui/toast.jsx';

const api = window.recorder;
const rowDiffers = values => values.length > 1 && values.some(value => String(value || '—') !== String(values[0] || '—'));

const previewRows = [
  ['年份', paper => paper.year ? String(paper.year) : '—'],
  ['出处', paper => paper.venue || '—'],
  ['作者', paper => paper.author ? String(paper.author).trim().slice(0, 80) : '—'],
  ['你的评分', paper => paper.rating ? '★'.repeat(paper.rating) : '未评分'],
  ['阅读状态', paper => ({ unread: '未读', reading: '在读', done: '已读' })[paper.read_status] || '未读'],
  ['被引次数', paper => {
    const count = paper.citationCount ?? paper.citation_count;
    return Number.isFinite(count) ? String(count) : '—';
  }],
];

/** Builds the metadata table from papers already on screen while the saved comparison loads. */
function previewComparison(selected, previous) {
  const before = (previous?.papers || []).map(paper => paper.id);
  const reordered = before.length === selected.length && selected.every(paper => before.includes(paper.id));
  if (reordered) {
    const order = selected.map(paper => before.indexOf(paper.id));
    const remap = list => (list || []).map(row => ({ ...row, values: order.map(index => row.values[index]) }));
    return { ...previous, papers: order.map(index => previous.papers[index]), metadata: remap(previous.metadata), rows: remap(previous.rows) };
  }
  return {
    papers: selected.map(paper => ({ id: paper.id, title: paper.title, year: paper.year })),
    metadata: previewRows.map(([label, map]) => ({ label, values: selected.map(map) })),
    rows: [],
    generated: false,
    notice: '元数据对比',
  };
}

const setKey = ids => 'compare-set:' + [...ids].sort().join('|');
function rememberComparison(key, ids, value) {
  writePageCache('compare:' + key, value);
  writePageCache(setKey(ids), value);
}

export function PaperCompare({ papers, onOpen, selectedIds, onSelectedChange, onSearch, onImport }) {
  const [localSelected, setLocalSelected] = useState([]);
  const selected = selectedIds ?? localSelected;
  const setSelected = onSelectedChange ?? setLocalSelected;
  const [result, setResult] = useState(() => readPageCache('compare:' + selected.join('|'), null));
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
    if (isNewSelection) { setBusy('load'); setResult(previous => readPageCache('compare:' + selectionKey) || previous); }
    else setBusy(current => current || 'load');
    setError('');
    const timer = window.setTimeout(() => {
      if (request !== version.current) return;
      version.current += 1;
      setBusy('');
      setError('读取对比结果超时，请重试。');
    }, 20000);
    void api.comparePapers(selected).then(value => {
      if (value) rememberComparison(selectionKey, selected, value);
      if (request === version.current) setResult(value);
    }, reason => {
      if (request === version.current) { setError(errorText(reason)); setResult(null); }
    }).finally(() => {
      window.clearTimeout(timer);
      if (request === version.current) setBusy('');
    });
    return () => { window.clearTimeout(timer); };
  }, [selectionKey, retry]);

  const selectedPapers = useMemo(
    () => selected.map(id => papers.find(paper => paper.id === id)).filter(Boolean),
    [selected, papers]
  );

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
      if (next) rememberComparison(selectionKey, selected, next);
      if (request === version.current) setResult(next);
    } catch (reason) {
      if (request === version.current) setError(errorText(reason));
    } finally {
      if (request === version.current) setBusy('');
    }
  }

  const shown = useMemo(() => {
    if (selectedPapers.length < 2) return null;
    const cached = readPageCache('compare:' + selectionKey);
    if (cached) return cached;
    const ids = (result?.papers || []).map(paper => paper.id).join('|');
    if (result && ids === selectedPapers.map(paper => paper.id).join('|')) return result;
    if (error && !busy) return result;
    return previewComparison(selectedPapers, readPageCache(setKey(selectedPapers.map(paper => paper.id))) || result);
  }, [result, selectedPapers, selectionKey, error, busy]);
  const columns = shown?.papers || [];
  const metaRows = shown?.metadata || [];
  const agentRows = shown?.rows || [];

  function buildMarkdownLines() {
    if (!shown || !columns.length) return [];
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
      notify.copied('已复制对比表格 Markdown');
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      notify.error('复制失败，请重试');
    }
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
      notify.success('已存入笔记库');
      clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setSavedNote(false), 2000);
    } catch (reason) {
      const msg = errorText(reason);
      setError(msg);
      notify.error(msg || '存入笔记库失败');
    }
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
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="筛选文献" />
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
        {!visible.length && <p className="muted">{papers.length ? '没有匹配的文献' : '暂无文献'}</p>}
      </div>
    </aside>

    <section className="compare-stage" aria-busy={Boolean(busy)}>
      <header className="compare-stage-head">
        <div>
          <h2>跨篇对比</h2>
        </div>
        <div className="inline-actions">
          {shown && <button type="button" className="quiet icon-label" onClick={() => void copyMarkdown()}>
            <Icon name={copied ? 'check' : 'copy'} />{copied ? '已复制 Markdown' : '复制表格'}
          </button>}
          {shown && <button type="button" className="quiet icon-label" disabled={savingNote} onClick={() => void saveToNotes()}>
            <Icon name={savedNote ? 'check' : 'document'} />{savingNote ? '正在保存…' : savedNote ? '已存入笔记库' : '存入笔记库'}
          </button>}
          <button type="button" className="primary icon-label" disabled={selected.length < 2 || Boolean(busy)}
            onClick={() => void generate()}>
            <Icon name="socratic" />{busy === 'generate' ? '正在生成…' : shown?.generated ? '重新生成' : '生成对比'}
          </button>
        </div>
      </header>

      {error && <p className="error" role="alert">{error} <button type="button" className="quiet" onClick={() => setRetry(value => value + 1)}>重新读取</button></p>}
      {busy === 'generate' && <p className="visually-hidden" role="status">正在生成对比…</p>}

      {selectedPapers.length >= 2 && (
        <div className="compare-order-bar" aria-label="拖拽调整对比列顺序">
          <SortableChipList
            items={selectedPapers}
            getId={item => item.id}
            onReorder={nextIds => setSelected(nextIds)}
            className="compare-sortable-chips"
            renderItem={item => {
              const order = selected.indexOf(item.id) + 1;
              return (
                <span className="compare-order-chip" title={item.title}>
                  <Icon name="grip" className="compare-order-grip" />
                  <span className="compare-order-index tabular-val">{order}.</span>{' '}
                  <span>{item.title.length > 26 ? item.title.slice(0, 26) + '…' : item.title}</span>
                </span>
              );
            }}
          />
        </div>
      )}

      {selected.length < 2
        ? <div key="empty" className="compare-empty page-empty-state">
            <Icon name="split" />
            <h3>{papers.length < 2 ? '文献不足，至少需要 2 篇' : '选择 2–4 篇文献开始对比'}</h3>
            <p className="muted">{papers.length < 2 ? '先在线检索或导入 PDF 文献，再生成多维对比矩阵。' : '在左侧勾选需要比较的文献，即可对照元数据并生成深度方法维度对比。'}</p>
            {papers.length < 2 && (onSearch || onImport) && <div className="inline-actions">
              {onSearch && <button type="button" className="primary icon-label" onClick={onSearch}><Icon name="search" />在线检索</button>}
              {onImport && <button type="button" className="quiet icon-label" onClick={onImport}><Icon name="import" />导入 PDF</button>}
            </div>}
          </div>
        : shown && <div key="table" className="compare-table-wrap">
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
            {shown.notice && <p className="muted compare-notice">{shown.notice}</p>}
            {shown.updated && shown.generated && Number.isFinite(Date.parse(shown.updated)) && <p className="compare-stamp">
              {shown.model ? '由 ' + shown.model + ' 生成 · ' : ''}
              {new Date(shown.updated).toLocaleString('zh-CN')}
            </p>}
          </div>}
    </section>
  </div>;
}
