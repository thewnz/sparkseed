import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FIGURE_EXAMPLES, FIGURE_MAX_DATA, FIGURE_TEXT_LIMITS, FIGURE_THEMES, FIGURE_TYPES, FIGURE_WIDTHS,
  normalizeFigureDraft, inspectFigureInput, planFigure } from '../desktop/scientific-figure.mjs';
import { Icon } from './icons.jsx';
import { safeGet, safeSet } from './safe-storage.mjs';
import { SparkDropzone, useSparkDropzone } from './ui/dropzone.jsx';
import { MetricNumber } from './ui/metric-number.jsx';
import { Tooltip } from './ui/floating.jsx';
import { notify } from './ui/toast.jsx';

const GRID_DENSITY_KEY = 'sparkseed:figure-grid-density';
const GRID_DENSITIES = [
  ['compact', '紧凑'],
  ['short', '标准'],
  ['medium', '舒展'],
];
const DATA_DROP_ACCEPT = {
  'text/csv': ['.csv'],
  'text/tab-separated-values': ['.tsv'],
  'text/plain': ['.txt', '.csv', '.tsv'],
  'application/json': ['.json'],
};

const JOURNAL_PRESETS = [
  { id: 'nature', label: 'Nature 单栏', theme: 'color', width: 720 },
  { id: 'science', label: 'Science 双栏', theme: 'color', width: 1080 },
  { id: 'ieee', label: 'IEEE 黑白', theme: 'mono', width: 720 },
  { id: 'slides', label: '宽幅演示', theme: 'ink', width: 1440 },
];

function parseDelimitedRow(line, sep) {
  const cells = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"' && !cur.trim()) {
      inQuotes = true;
    } else if (ch === sep) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function formatDelimitedCell(value, sep) {
  const text = String(value ?? '');
  if (text.includes(sep) || text.includes('"') || /[\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function parseGrid(raw) {
  const lines = (raw || '').trim().split(/\r?\n/).filter(line => line.trim());
  if (!lines.length) return { sep: ',', empty: true, rows: [] };
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const rows = lines.map(line => parseDelimitedRow(line, sep));
  const cols = Math.max(2, ...rows.map(r => r.length));
  return { sep, empty: false, rows: rows.map(r => Array.from({ length: cols }, (_, i) => r[i] ?? '')) };
}

function serializeGrid(rows, sep = ',') {
  return rows.map(r => r.map(cell => formatDelimitedCell(cell, sep)).join(sep)).join('\n');
}

function svgToDataUrl(svg) {
  const bytes = new TextEncoder().encode(svg);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'data:image/svg+xml;base64,' + btoa(bin);
}

function transposeDelimited(raw) {
  const parsed = parseGrid(raw);
  if (parsed.empty || parsed.rows.length < 2) return raw;
  const maxCols = Math.max(...parsed.rows.map(r => r.length));
  const out = [];
  for (let c = 0; c < maxCols; c++) {
    out.push(parsed.rows.map(r => r[c] ?? ''));
  }
  return serializeGrid(out, parsed.sep);
}

export function figureExample(kind = 'line') {
  return normalizeFigureDraft({ kind, data: FIGURE_EXAMPLES[kind], title: '示例：' + FIGURE_TYPES[kind] });
}

export function FigureReview({ result, hideSummary = false }) {
  if ((hideSummary || !result.summary) && !result.recommendation && !result.warnings?.length) return null;
  return <div className="figure-review">
    {!hideSummary && result.summary && <p>{result.summary}</p>}
    {result.recommendation && <p className="muted">{result.recommendation}</p>}
    {result.warnings?.length > 0 && <ul>{result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
  </div>;
}

export function FigureEditor({ figure, change, generate, busy, disabled, review, model, openSettings, cancel, workflow, onLivePreview }) {
  const draft = useMemo(() => normalizeFigureDraft(figure), [figure]);
  const deferred = useDeferredValue(draft);
  const [dataView, setDataView] = useState('table'); // 'table' | 'csv'
  const [gridDensity, setGridDensity] = useState(() => {
    const saved = safeGet(GRID_DENSITY_KEY, 'short');
    return GRID_DENSITIES.some(([id]) => id === saved) ? saved : 'short';
  });
  const [fileError, setFileError] = useState('');
  const importGeneration = useRef(0);
  useEffect(() => () => { importGeneration.current++; }, []);
  const [importing, setImporting] = useState(false);
  const [reviewResult, setReviewResult] = useState(null);
  const [reviewError, setReviewError] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [confirmSample, setConfirmSample] = useState(false);
  const [pendingGridDelete, setPendingGridDelete] = useState(null);

  function changeGridDensity(next) {
    setGridDensity(next);
    safeSet(GRID_DENSITY_KEY, next);
  }
  useEffect(() => {
    if (!confirmSample && !pendingGridDelete) return undefined;
    function cancel(event) {
      if (event.key !== 'Escape') return;
      setConfirmSample(false);
      setPendingGridDelete(null);
    }
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [confirmSample, pendingGridDelete]);
  const exampleTitle = '示例：' + FIGURE_TYPES[draft.kind];
  const plan = useMemo(() => {
    if (!deferred.data.trim()) return null;
    try {
      return inspectFigureInput(deferred);
    } catch (error) { return { error: error?.message || '数据格式无效。' }; }
  }, [deferred]);

  const liveSvg = useMemo(() => {
    if (!deferred.data.trim() || !plan || plan.error) return null;
    try {
      const rendered = planFigure(deferred);
      return { data: svgToDataUrl(rendered.svg), title: deferred.title || FIGURE_TYPES[deferred.kind], summary: rendered.summary, warnings: rendered.warnings };
    } catch { return null; }
  }, [deferred, plan]);

  useLayoutEffect(() => {
    if (!onLivePreview) return;
    if (liveSvg) {
      onLivePreview({
        id: 'live-data-svg',
        type: 'image',
        live: true,
        title: liveSvg.title,
        data: liveSvg.data,
        figure: { specification: deferred, summary: liveSvg.summary, warnings: liveSvg.warnings },
      });
    } else {
      onLivePreview(null);
    }
    return () => onLivePreview(null);
  }, [liveSvg, deferred, onLivePreview]);

  const grid = useMemo(() => (dataView === 'table' ? parseGrid(draft.data) : { rows: [], sep: ',', empty: true }), [draft.data, dataView]);

  const update = partial => change({ ...draft, ...partial,
    ...(Object.hasOwn(partial, 'data') && partial.data !== FIGURE_EXAMPLES[draft.kind] && draft.title === exampleTitle ? { title: '' } : {}) });

  function updateCell(rIdx, cIdx, val) {
    const next = grid.rows.map((row, r) => r === rIdx ? row.map((cell, c) => c === cIdx ? val : cell) : row);
    update({ data: serializeGrid(next, grid.sep) });
  }
  function addRow() {
    const cols = grid.rows[0]?.length || 2;
    const base = grid.empty ? [['类别', '系列 A'], ['样本 1', '10']] : grid.rows;
    const next = grid.empty ? base : [...base, [`样本 ${base.length}`, ...Array(cols - 1).fill('0')]];
    update({ data: serializeGrid(next, grid.sep) });
  }
  function addCol() {
    const base = grid.empty ? [['类别', '系列 A'], ['样本 1', '10']] : grid.rows;
    const next = base.map((row, r) => [...row, r === 0 ? `系列 ${row.length}` : '0']);
    update({ data: serializeGrid(next, grid.sep) });
  }
  function removeRow(rIdx) {
    if (grid.rows.length <= 2) return;
    if (pendingGridDelete?.kind !== 'row' || pendingGridDelete.index !== rIdx) {
      setPendingGridDelete({ kind: 'row', index: rIdx });
      return;
    }
    setPendingGridDelete(null);
    update({ data: serializeGrid(grid.rows.filter((_, r) => r !== rIdx), grid.sep) });
  }
  function removeCol(cIdx) {
    const cols = grid.rows[0]?.length || 0;
    if (cols <= 2) return;
    if (pendingGridDelete?.kind !== 'col' || pendingGridDelete.index !== cIdx) {
      setPendingGridDelete({ kind: 'col', index: cIdx });
      return;
    }
    setPendingGridDelete(null);
    update({ data: serializeGrid(grid.rows.map(row => row.filter((_, c) => c !== cIdx)), grid.sep) });
  }
  function handleTablePaste(event) {
    const pasted = event.clipboardData?.getData('text/plain') || '';
    if (!pasted || (!pasted.includes('\t') && !pasted.includes('\n'))) return;
    const lines = pasted.replace(/\r\n?/g, '\n').trim().split('\n').filter(l => l.trim());
    if (lines.length < 2) return;
    event.preventDefault();
    const sep = lines[0].includes('\t') ? '\t' : ',';
    const parsedRows = lines.map(l => parseDelimitedRow(l, sep));
    const maxCols = Math.max(2, ...parsedRows.map(r => r.length));
    const normalized = parsedRows.map(r => Array.from({ length: maxCols }, (_, i) => r[i] ?? ''));
    update({ data: serializeGrid(normalized, ',').slice(0, FIGURE_MAX_DATA) });
  }
  const ready = Boolean(plan && !plan.error && deferred === draft);

  async function askReview() {
    setReviewing(true);
    setReviewResult(null);
    setReviewError('');
    try { setReviewResult({ draft, value: await review() }); }
    catch (error) { setReviewError(String(error?.message || error || '').replace(/^Error invoking remote method '[^']+': Error: /, '')); }
    finally { setReviewing(false); }
  }
  function field(key, maxLength) {
    return { value: draft[key], maxLength, onChange: event => update({ [key]: event.target.value }) };
  }
  async function importFileObject(file) {
    if (!file) return;
    const generation = ++importGeneration.current;
    setImporting(true);
    setFileError('');
    try {
      const isJSON = /\.json$/i.test(file.name);
      if (!isJSON && !/\.(csv|tsv|txt)$/i.test(file.name)) throw new Error('请选择 CSV、TSV、TXT 或 Sparkseed 图稿。');
      if (file.size > FIGURE_MAX_DATA * 6 + 20000) throw new Error('文件太大，请先保留需要绘制的数据。');
      const data = await file.text();
      let next;
      if (isJSON) {
        let value;
        try { value = JSON.parse(data); } catch { /* handled below */ }
        if (value?.format !== 'sparkseed-scientific-figure' || value.version !== 1 ||
            typeof value.specification?.data !== 'string' || !Object.hasOwn(FIGURE_TYPES, value.specification.kind)) {
          throw new Error('请选择由 Sparkseed 导出的科研图稿。');
        }
        if (value.specification.data.length > FIGURE_MAX_DATA) throw new Error('图稿中的数据超出长度上限。');
        if (value.specification.kind === 'diagram') throw new Error('该图稿属于流程图类型，请切换到「流程图」页签导入。');
        next = normalizeFigureDraft(value.specification);
      } else {
        if (data.length > FIGURE_MAX_DATA) throw new Error('文件太大，请先保留需要绘制的数据。');
        if (data.includes('\uFFFD') || data.includes('\0')) throw new Error('请将表格另存为 UTF-8 CSV 或 TSV 后再导入。');
        next = { ...draft, data, ...(draft.title === exampleTitle ? { title: '' } : {}) };
      }
      if (generation === importGeneration.current) {
        change(next);
        notify.success(isJSON ? '已导入科研图稿' : '已导入数据表');
      }
    } catch (error) {
      if (generation === importGeneration.current) {
        const msg = error?.message || '导入失败。';
        setFileError(msg);
        notify.error(msg);
      }
    } finally {
      if (generation === importGeneration.current) setImporting(false);
    }
  }

  function handleRejectDataFile() {
    const msg = '请选择 CSV、TSV、TXT 或 Sparkseed 图稿。';
    setFileError(msg);
    notify.error(msg);
  }

  const { getRootProps, getInputProps, isDragActive, open: openDataFilePicker } = useSparkDropzone({
    accept: DATA_DROP_ACCEPT,
    noClick: true,
    disabled: disabled || importing,
    onFiles(files) {
      if (files?.[0]) void importFileObject(files[0]);
    },
    onReject: handleRejectDataFile,
  });

  const dataRowCount = Math.max(0, grid.rows.length - 1);
  const dataColCount = grid.rows[0]?.length || 0;

  return <form className="figure-editor" onSubmit={event => {
    event.preventDefault();
    if (disabled || importing || !ready) return;
    const offline = event.nativeEvent.submitter?.value === 'local';
    if (offline || model) generate(offline ? 'local' : undefined);
  }}>
    <div className="figure-editor-grid ds-stack">
      <fieldset className="ds-stack" disabled={disabled || importing}>
        <section className="studio-section-card ds-stack" aria-label="图表类型">
          <div className="studio-section-head">
            <span className="studio-section-label"><Icon name="chart" />图表类型</span>
          </div>
          <div className="figure-kind-pills" role="group" aria-label="选择图表类型">
            {Object.entries(FIGURE_TYPES).filter(([key]) => key !== 'diagram').map(([key, label]) =>
              <button key={key} type="button" className="filter-pill" aria-pressed={draft.kind === key}
                onClick={() => {
                  if (!draft.data.trim() || draft.data === FIGURE_EXAMPLES[draft.kind]) {
                    const sample = figureExample(key);
                    change({ ...draft, kind: key, data: sample.data, title: (!draft.title || draft.title === exampleTitle) ? sample.title : draft.title });
                  } else update({ kind: key });
                }}><ChartSample kind={key} /><span>{label}</span></button>)}
          </div>
        </section>

        <section {...getRootProps({ className: 'studio-section-card ds-stack figure-data-section' })}
          data-drag-active={isDragActive || undefined}>
          <input {...getInputProps()} aria-label="导入 CSV、TSV 或科研图稿" />
          {isDragActive && <div className="ss-dropzone-overlay" aria-live="polite">
            <div className="ss-dropzone-inner">
              <Icon name="import" />
              <strong>松开以导入数据表</strong>
              <span className="muted">支持 CSV / TSV / TXT / Sparkseed JSON</span>
            </div>
          </div>}
          <div className="figure-data-heading">
            <div className="inline-actions">
              <label className="studio-section-label" htmlFor="figure-data"><Icon name="table" />数据源</label>
              <div className="figure-data-mode-switch" role="group" aria-label="数据编辑视图">
                <button type="button" className="filter-pill" aria-pressed={dataView === 'table'} onClick={() => setDataView('table')}>表格</button>
                <button type="button" className="filter-pill" aria-pressed={dataView === 'csv'} onClick={() => setDataView('csv')}>CSV</button>
              </div>
            </div>
            <div className="inline-actions">
              {draft.data.trim() && <Tooltip content="行列转置，互换横纵轴维度" placement="top">
                <button type="button" className="quiet"
                  onClick={() => update({ data: transposeDelimited(draft.data) })}>转置</button>
              </Tooltip>}
              <Tooltip content={confirmSample ? '再次点击确认覆盖当前数据，Esc 取消' : '载入当前图表类型的示例数据'} placement="top">
                <button type="button" className="quiet" onClick={() => {
                  const needsConfirm = draft.data.trim() && !Object.values(FIGURE_EXAMPLES).includes(draft.data);
                  if (needsConfirm && !confirmSample) {
                    setConfirmSample(true);
                    return;
                  }
                  setConfirmSample(false);
                  setFileError('');
                  change(figureExample(draft.kind));
                }}>{confirmSample ? '确认替换' : '示例'}</button>
              </Tooltip>
              <Tooltip content="导入 CSV、TSV、TXT 或科研图稿" placement="top">
                <button type="button" className="quiet icon-label figure-file"
                  disabled={disabled || importing} onClick={openDataFilePicker}>
                  <Icon name="import" />导入
                </button>
              </Tooltip>
            </div>
          </div>
          {dataView === 'table' ? (grid.empty ? <div className="figure-grid-empty ds-stack">
            <div onDrop={event => event.stopPropagation()}>
              <SparkDropzone
                accept={DATA_DROP_ACCEPT}
                onFiles={files => { if (files?.[0]) void importFileObject(files[0]); }}
                onReject={handleRejectDataFile}
                label="拖入 CSV / TSV / TXT 或科研图稿，或点击选择"
                hint="也支持直接从表格软件复制后粘贴到单元格"
              />
            </div>
            <div className="inline-actions">
              <button type="button" className="primary" onClick={() => change(figureExample(draft.kind))}>载入{FIGURE_TYPES[draft.kind]}示例</button>
              <button type="button" className="quiet" onClick={addRow}>新建空白表</button>
            </div>
          </div> : <div className="figure-grid-editor" data-density={gridDensity}>
            <div className="figure-grid-toolbar">
              <span className="figure-grid-metrics tabular-val">
                <MetricNumber value={dataRowCount} /> 行 × <MetricNumber value={dataColCount} /> 列
              </span>
              <div className="ss-density-switch" role="group" aria-label="数据表密度">
                {GRID_DENSITIES.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={gridDensity === id}
                    onClick={() => changeGridDensity(id)}>{label}</button>
                ))}
              </div>
            </div>
            <div className="figure-grid-scroll">
              <table onPaste={handleTablePaste}>
                <thead>
                  <tr>
                    {grid.rows[0]?.map((cell, cIdx) => <th key={cIdx} scope="col">
                      <div className="grid-col-head">
                        <input value={cell} title={cell} aria-label={`第 ${cIdx + 1} 列标题`}
                          onChange={e => updateCell(0, cIdx, e.target.value)} />
                        {grid.rows[0].length > 2 && <Tooltip
                          content={pendingGridDelete?.kind === 'col' && pendingGridDelete.index === cIdx ? '再次点击确认删除此列，Esc 取消' : '删除此列'}
                          placement="top">
                          <button type="button"
                            className={pendingGridDelete?.kind === 'col' && pendingGridDelete.index === cIdx ? 'quiet grid-del-col is-confirm' : 'quiet grid-del-col'}
                            aria-label={pendingGridDelete?.kind === 'col' && pendingGridDelete.index === cIdx ? `确认删除第 ${cIdx + 1} 列` : `删除第 ${cIdx + 1} 列`}
                            aria-pressed={pendingGridDelete?.kind === 'col' && pendingGridDelete.index === cIdx}
                            onClick={() => removeCol(cIdx)}>
                            <Icon name="trash" />
                          </button>
                        </Tooltip>}
                      </div>
                    </th>)}
                    <th className="grid-action-col" />
                  </tr>
                </thead>
                <tbody>
                  {grid.rows.slice(1).map((row, idx) => {
                    const rIdx = idx + 1;
                    return <tr key={rIdx}>
                      {row.map((cell, cIdx) => <td key={cIdx}>
                        <input value={cell} aria-label={`第 ${rIdx} 行第 ${cIdx + 1} 列`}
                          onChange={e => updateCell(rIdx, cIdx, e.target.value)} />
                      </td>)}
                      <td className="grid-action-col">
                        <Tooltip
                          content={pendingGridDelete?.kind === 'row' && pendingGridDelete.index === rIdx ? '再次点击确认删除此行，Esc 取消' : '删除此行'}
                          placement="left">
                          <button type="button"
                            className={pendingGridDelete?.kind === 'row' && pendingGridDelete.index === rIdx ? 'quiet is-confirm' : 'quiet'}
                            aria-label={pendingGridDelete?.kind === 'row' && pendingGridDelete.index === rIdx ? `确认删除第 ${rIdx} 行` : `删除第 ${rIdx} 行`}
                            aria-pressed={pendingGridDelete?.kind === 'row' && pendingGridDelete.index === rIdx}
                            disabled={grid.rows.length <= 2} onClick={() => removeRow(rIdx)}>
                            <Icon name="trash" />
                          </button>
                        </Tooltip>
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            {pendingGridDelete && <p className="figure-grid-confirm" role="status">
              {pendingGridDelete.kind === 'row'
                ? `删除第 ${pendingGridDelete.index} 行？再次点击该行删除按钮，Esc 取消。`
                : `删除第 ${pendingGridDelete.index + 1} 列？再次点击该列删除按钮，Esc 取消。`}
            </p>}
            <div className="figure-grid-actions">
              <button type="button" className="quiet icon-label" onClick={() => { setPendingGridDelete(null); addRow(); }}><Icon name="plus" />添加行</button>
              <button type="button" className="quiet icon-label" onClick={() => { setPendingGridDelete(null); addCol(); }}><Icon name="plus" />添加列</button>
              {plan && !plan.error && plan.summary && <span className="muted">{plan.summary}</span>}
            </div>
          </div>) : <>
            <textarea id="figure-data" {...field('data', FIGURE_MAX_DATA)} rows={7} spellCheck={false}
              placeholder={FIGURE_EXAMPLES[draft.kind]} aria-describedby="figure-data-hint" />
            <div className="figure-grid-toolbar">
              <span className="muted" id="figure-data-hint">CSV / TSV · 支持拖拽文件到此区域导入</span>
              {!grid.empty && <span className="figure-grid-metrics tabular-val">
                <MetricNumber value={dataRowCount} /> 行 × <MetricNumber value={dataColCount} /> 列
              </span>}
            </div>
            {plan && !plan.error && plan.summary && <p className="figure-data-summary">
              <Icon name="check" />{plan.summary}
            </p>}
          </>}
          {fileError && <p className="error" role="alert">{fileError}</p>}
        </section>

        <section className="studio-section-card ds-stack" aria-label="期刊与版面规格">
          <div className="studio-section-head">
            <span className="studio-section-label"><Icon name="sliders" />期刊与版面规格</span>
          </div>
          <div className="figure-quick-style-bar">
            <div className="figure-style-group" role="group" aria-label="期刊预设">
              <span className="muted">期刊</span>
              {JOURNAL_PRESETS.map(preset => <button key={preset.id} type="button" className="filter-pill"
                aria-pressed={draft.theme === preset.theme && Number(draft.width) === preset.width}
                onClick={() => update({ theme: preset.theme, width: preset.width })}>{preset.label}</button>)}
            </div>
            <div className="figure-style-group" role="group" aria-label="图面配色">
              <span className="muted">配色</span>
              {Object.entries(FIGURE_THEMES).map(([id, label]) => <button key={id} type="button" className="filter-pill"
                aria-pressed={draft.theme === id} onClick={() => update({ theme: id })}>{label}</button>)}
            </div>
            <div className="figure-style-group" role="group" aria-label="图面幅宽">
              <span className="muted">幅宽</span>
              {Object.entries(FIGURE_WIDTHS).map(([width, label]) => <button key={width} type="button" className="filter-pill"
                aria-pressed={Number(draft.width) === Number(width)} onClick={() => update({ width: Number(width) })}>{label}</button>)}
            </div>
            {draft.kind !== 'heatmap' && <div className="figure-style-group" role="group" aria-label="图面细节">
              <span className="muted">图面</span>
              <Tooltip content="显示或隐藏背景参考网格线" placement="top">
                <button type="button" className="filter-pill" aria-pressed={draft.showGrid !== false}
                  onClick={() => update({ showGrid: draft.showGrid === false })}>网格线</button>
              </Tooltip>
              <Tooltip content="在数据点或柱顶显示具体数值" placement="top">
                <button type="button" className="filter-pill" aria-pressed={draft.showValues === true}
                  onClick={() => update({ showValues: !draft.showValues })}>数值标注</button>
              </Tooltip>
            </div>}
          </div>
        </section>

        <section className="studio-section-card ds-stack" aria-label="坐标轴与图注">
          <details className="figure-options"><summary>坐标轴标签与图注</summary>
            <div className="figure-option-grid">
              <label><span>横轴名称与单位</span><input {...field('xLabel', FIGURE_TEXT_LIMITS.xLabel)} /></label>
              <label><span>纵轴名称与单位</span><input {...field('yLabel', FIGURE_TEXT_LIMITS.yLabel)} /></label>
              <label className="figure-caption"><span>图注</span><textarea {...field('caption', FIGURE_TEXT_LIMITS.caption)} rows={2}
                placeholder="图注" /></label>
            </div>
          </details>
        </section>
      </fieldset>

      <section className="studio-section-card ds-stack figure-proof" aria-label="保存与生成">
        {plan?.error ? <p className="error" role="alert">{plan.error}</p> : plan && <FigureReview result={plan} hideSummary={Boolean(plan.summary)} />}
        <p className="muted">{workflow === 'agent' ? 'Agent 绘图' : '本机渲染'}</p>
        <div className="inline-actions">
          {workflow === 'hybrid' && <button className="primary" value="local"
            disabled={disabled || importing || !plan || !!plan.error || deferred !== draft}>保存数据图版本</button>}
          {model ? <button className={workflow === 'hybrid' ? 'quiet icon-label' : 'primary icon-label'} disabled={disabled || importing || !ready}>
            <Icon name="stars" />{busy ? '正在生成…' : workflow === 'hybrid' ? '生成建议' : '生成图稿'}
          </button> : workflow === 'agent' ? <button type="button" className="quiet" disabled={disabled} onClick={openSettings}>连接绘图模型</button> : null}
          {busy && <button type="button" className="quiet" onClick={cancel}>停止</button>}
        </div>
        {review && plan && !plan.error && <details className="figure-options">
          <summary>绘图建议</summary>
          <button className="quiet" type="button" disabled={disabled || importing || reviewing || deferred !== draft} onClick={() => void askReview()}>
            {reviewing ? '正在评审…' : '获取建议'}
          </button>
          {reviewError && <p className="error" role="alert">{reviewError}</p>}
          {reviewResult?.draft === draft && <div className="figure-review" role="status">
            {reviewResult.value.title && <p>建议标题：{reviewResult.value.title}</p>}
            {reviewResult.value.caption && <p>建议图注：{reviewResult.value.caption}</p>}
            <ul>{reviewResult.value.checks.map((item, index) => <li key={index}>{item}</li>)}</ul>
            {(reviewResult.value.title || reviewResult.value.caption) && <button className="quiet" type="button" disabled={disabled || importing}
              onClick={() => update({
                ...(reviewResult.value.title ? { title: reviewResult.value.title } : {}),
                ...(reviewResult.value.caption ? { caption: reviewResult.value.caption } : {}),
              })}>采用标题和图注建议</button>}
          </div>}
        </details>}
      </section>
    </div>
  </form>;
}

function ChartSample({ kind }) {
  return <svg className="chart-sample" viewBox="0 0 76 38" aria-hidden="true" fill="currentColor">
    {kind === 'line' && <g fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round">
      <path d="M4 31 L18 18 L32 23 L49 8 L60 14 L72 4" />
      <path opacity=".4" d="M4 22 L18 29 L32 14 L49 22 L60 18 L72 26" />
    </g>}
    {kind === 'bar' && [16, 24, 12, 30].map((h,i) => <g key={i}>
      <rect x={5+i*18} y={34-h} width="6" height={h} rx="2"/>
      <rect x={12+i*18} y={10+h/3} width="6" height={24-h/3} rx="2" opacity=".42"/>
    </g>)}
    {kind === 'scatter' && [28,20,31,23,25,14,18,9,16,6,12,8].map((y,i) =>
      <circle key={i} cx={6+i*5.8} cy={y} r="2.6" opacity={i%3 ? 1 : .48}/>)}
    {kind === 'heatmap' && Array.from({length: 32}, (_,i) =>
      <rect key={i} x={3+i%8*9} y={2+Math.floor(i/8)*9} width="7.5" height="7.5" rx="1.5" opacity={.15+(i*7%13)/15}/>)}
  </svg>;
}
