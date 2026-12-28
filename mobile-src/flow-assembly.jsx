import { errorText } from './ui-utils.mjs';
import { hasPageCache, readPageCache, writePageCache } from './page-cache.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { flowStyleQuestions } from '../desktop/flow-style-brief.mjs';
import { flowReviewRules } from '../desktop/flow-review-rules.mjs';
import { journalLayoutArchetypes } from '../desktop/flow-layout-archetypes.mjs';
import { createAssemblyReplay } from './assembly-replay.mjs';
import { MetricNumber } from './ui/metric-number.jsx';
import { SparkCarousel } from './ui/carousel.jsx';
import { Tooltip } from './ui/floating.jsx';
import { notify } from './ui/toast.jsx';

const api = window.recorder;
const kindLabel = { paper: '论文截取', agent: 'Agent 绘制' };

const operationSuccessMessage = {
  framework: '流程框架已生成',
  confirm: '流程框架已确认，进入逐块素材',
  material: '模块素材已生成，请审核',
  approve: '模块已审核通过',
  discard: '已放弃待审核稿',
  layout: '整图布局预览已生成',
  save: '流程图已验收并保存',
};

function Source({ item, report }) {
  if (!item) return null;
  const title = item.paper || item.title || item.sourceId;
  const open = item.url ? () => api.openSourceLink(item.url) : item.paperId ? () => api.openPaper(item.paperId) : null;
  return <span className="flow-assembly-source">{open
    ? <button type="button" className="quiet" onClick={() => void open().catch(error => {
        const msg = errorText(error);
        report(msg);
        notify.error(msg);
      })}>{title}</button>
    : title}{(item.label || item.location) && <span>{item.label || item.location}</span>}</span>;
}

function Asset({ asset, label, report }) {
  return <div className="flow-assembly-asset">
    <img src={asset.data} alt={label + ' · ' + kindLabel[asset.kind]} />
    {asset.summary && <p>{asset.summary}</p>}
    {asset.source && <Source item={asset.source} report={report} />}
    {asset.citation && <details className="flow-citation-box">
      <summary>论文原文</summary>
      <Source item={asset.citation} report={report} />
      <blockquote>{asset.citation.quote}</blockquote>
    </details>}
  </div>;
}

function AssemblyPreview({ image, blocks }) {
  const [visible, setVisible] = useState(blocks.length);
  const [frame, setFrame] = useState(null);
  const [playing, setPlaying] = useState(false);
  const replay = useMemo(() => createAssemblyReplay(image), [image]);
  const maxFrames = replay?.length ?? 0;

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => setFrame(value => Math.min(maxFrames, value + 1)), 300);
    return () => clearInterval(timer);
  }, [playing, maxFrames]);

  useEffect(() => {
    if (frame !== null && frame >= maxFrames) {
      setPlaying(false);
      setFrame(null);
    }
  }, [frame, maxFrames]);

  function startReplay() {
    setVisible(blocks.length);
    setFrame(0);
    setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  const complete = visible === blocks.length;
  const preview = complete ? image : (() => {
    const hidden = blocks.slice(visible).map((_, index) => '#assembly-stage-' + (visible + index));
    const style = '<style>' + [...hidden, '#assembly-links'].join(',') + '{display:none}</style>';
    try {
      const b64Prefix = 'data:image/svg+xml;base64,';
      if (typeof image === 'string' && image.startsWith(b64Prefix)) {
        return b64Prefix + btoa(atob(image.slice(b64Prefix.length)).replace(/<\/svg>\s*$/i, style + '</svg>'));
      }
      const utf8Match = typeof image === 'string' && image.match(/^data:image\/svg\+xml;(?:charset=utf-8|utf8),([\s\S]*)$/i);
      if (utf8Match) {
        const decoded = decodeURIComponent(utf8Match[1]);
        return 'data:image/svg+xml;utf8,' + encodeURIComponent(decoded.replace(/<\/svg>\s*$/i, style + '</svg>'));
      }
    } catch { /* fallback to raw image */ }
    return image;
  })();

  return <div className="ds-stack">
    <div className="flow-assembly-graphic">
      <img src={frame === null ? preview : replay.render(frame)} alt={frame !== null ? '多光标绘制回放' : complete ? '完整流程图' : '逐块拼装预览'} />
    </div>
    <div className="flow-assembly-actions">
      {frame !== null ? <>
        <button type="button" className="quiet icon-label" onClick={() => setPlaying(!playing)}>
          <Icon name={playing ? 'pause' : 'play'} />{playing ? '暂停' : '继续'}
        </button>
        <button type="button" className="quiet icon-label" disabled={playing} onClick={() => setFrame(frame + 1)}>
          <Icon name="forward" />下一帧
        </button>
        <button type="button" className="quiet" onClick={() => { setPlaying(false); setFrame(null); }}>显示完整图</button>
      </> : <>
        {replay && <Tooltip content="以多光标动画回放整图逐笔绘制过程" placement="top">
          <button type="button" className="quiet icon-label" onClick={startReplay}>
            <Icon name="play" />多光标回放
          </button>
        </Tooltip>}
        {complete
          ? <button type="button" className="quiet" onClick={() => setVisible(1)}>从第一块查看</button>
          : <>
              <button type="button" className="quiet icon-label" disabled={visible === 1} onClick={() => setVisible(visible - 1)}>
                <Icon name="back" />上一步
              </button>
              <button type="button" className="quiet icon-label" onClick={() => setVisible(visible + 1)}>
                <Icon name="forward" />下一步
              </button>
              <button type="button" className="quiet" onClick={() => setVisible(blocks.length)}>显示完整图</button>
            </>}
      </>}
      <span role="status" className="muted">
        {frame === null
          ? <><MetricNumber value={visible} /> / <MetricNumber value={blocks.length} /> 块{complete ? '' : ' · ' + (blocks[visible - 1]?.label || '')}</>
          : <>回放 <MetricNumber value={frame + 1} /> / <MetricNumber value={maxFrames} /></>}
      </span>
    </div>
  </div>;
}

function FlowBlockStrip({ blocks, materials, candidate, activeIndex, next, disabled, stage, onSelect }) {
  const renderCard = (blockItem, i, colClass = '') => {
    const label = blockItem.label || `模块 ${i + 1}`;
    const asset = materials?.[i];
    const thumb = (candidate?.index === i ? candidate : asset)?.data;
    const lockedByCandidate = stage === 2 && Boolean(candidate && candidate.index !== i);
    const lockedByOrder = stage === 2 && next !== -1 && i > next;
    const statusText = candidate?.index === i
      ? '待审核'
      : asset
        ? (stage === 3 ? '已审核' : '已通过')
        : stage === 2 && i === next
          ? '待生成'
          : stage === 3
            ? '待生成'
            : '待前序通过';
    const statusTone = candidate?.index === i ? 'pending' : asset ? 'done' : 'idle';

    return <button
      key={i}
      type="button"
      className={['flow-block-thumb', colClass].filter(Boolean).join(' ')}
      aria-pressed={stage === 2 ? activeIndex === i : undefined}
      data-status={statusTone}
      disabled={disabled || lockedByCandidate || lockedByOrder}
      onClick={() => onSelect(i)}
    >
      <span className="flow-block-thumb-frame">
        {thumb
          ? <img src={thumb} alt={label + ' 缩略图'} />
          : <span className="muted">{statusText}</span>}
      </span>
      <strong>
        <span className="flow-block-number">{i + 1}</span>
        {label.replace(/^\d+[.、．]\s*/, '')}
      </strong>
      <small>{statusText}</small>
    </button>;
  };

  if (blocks.length > 3) {
    return <SparkCarousel
      className="flow-block-carousel"
      items={blocks}
      activeIndex={activeIndex}
      showDots={false}
      showArrows
      renderSlide={(item, i) => renderCard(item, i)}
    />;
  }

  const spanClass = blocks.length === 1 ? 'col-span-24' : blocks.length === 2 ? 'col-span-12' : 'col-span-8';
  return <div className="flow-block-wall ant-grid-24" role="group" aria-label={stage === 3 ? '已审核模块' : '模块缩略图'}>
    {blocks.map((item, i) => renderCard(item, i, spanClass))}
  </div>;
}

export function FlowAssembly({ projectId, draft, material, edit, locked, model, openSettings, cancel, act, onPreview }) {
  const [flow, setFlow] = useState(() => readPageCache('flow:' + projectId, null));
  const [loading, setLoading] = useState(() => !hasPageCache('flow:' + projectId));
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [working, setWorking] = useState('');
  const [activity, setActivity] = useState([]);
  const [problem, setProblem] = useState('');
  const [stylePanelOpen, setStylePanelOpen] = useState(false);
  const [constraintsOpen, setConstraintsOpen] = useState(false);
  const [queryOpen, setQueryOpen] = useState(false);
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;
  const editor = flow && draft.flowEditor?.flowId === flow.id ? draft.flowEditor : {};
  const selected = editor.selected ?? null;
  const layoutFeedback = editor.layoutFeedback || '';
  const composition = editor.composition || '';
  const layoutArchetype = editor.layoutArchetype || '';
  const [compareView, setCompareView] = useState('module');
  const [replace, setReplace] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const candidate = flow?.candidate;

  useEffect(() => { if (!loading && !problem) writePageCache('flow:' + projectId, flow ?? null); }, [flow, loading, problem, projectId]);
  useEffect(() => { setConfirmDiscard(false); }, [flow?.id, candidate?.id]);
  useEffect(() => {
    if (!confirmDiscard) return undefined;
    function onKey(event) {
      if (event.key === 'Escape') setConfirmDiscard(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmDiscard]);

  const completed = (flow?.materials || []).filter(Boolean).length;
  const next = (flow?.materials || []).indexOf(null);
  const index = candidate?.index ?? selected ?? (next < 0 ? 0 : next);
  const block = flow?.blocks?.[index];
  const approved = flow?.materials?.[index];
  const disabled = locked || Boolean(working) || loading;
  const stage = !flow?.confirmed ? 1 : next !== -1 || candidate || selected !== null ? 2 : 3;
  const [viewStage, setViewStage] = useState(null);
  const activeStage = viewStage && (viewStage === 1 || (viewStage === 2 && flow?.confirmed) || (viewStage === 3 && flow?.confirmed && next === -1))
    ? viewStage : stage;
  useEffect(() => { setViewStage(null); }, [stage]);

  const blockInput = editor.blocks?.[index] || {};
  const kind = blockInput.kind || candidate?.kind || approved?.kind || 'agent';
  const query = blockInput.query || '';
  const materialFeedback = blockInput.feedback || '';
  const canRevise = Boolean(materialFeedback.trim() || query.trim());

  function updateEditor(change) {
    edit({ flowEditor: { ...editor, flowId: flow?.id || '', ...change } });
  }
  function updateBlock(change) {
    updateEditor({ blocks: { ...editor.blocks, [index]: { ...blockInput, ...change } } });
  }

  useEffect(() => {
    setActivity([]);
    return api.onFlowProgress?.(event => {
      if (event.projectId !== projectId) return;
      setActivity(previous => [...previous, event].slice(-16));
    });
  }, [projectId]);

  useEffect(() => {
    let active = true;
    setLoading(loadAttempt > 0 || !hasPageCache('flow:' + projectId));
    setProblem('');
    void api.flowAssembly(projectId, { operation: 'read' }).then(result => {
      if (active) setFlow(result.flow);
    }, error => {
      if (active) setProblem(errorText(error));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projectId, loadAttempt]);

  useEffect(() => {
    const preview = candidate ? { id: candidate.id, image: candidate.data, title: '待审核素材预览' }
      : flow?.layout ? { ...flow.layout, title: '整图布局预览' }
      : flow && { id: flow.id, image: flow.frameworkImage, title: '空框架预览' };
    onPreview(preview ? {
      id: preview.id,
      projectId,
      type: 'image',
      title: preview.title,
      data: preview.image,
      figure: { specification: { kind: 'diagram' } },
    } : null);
  }, [flow, candidate, onPreview, projectId]);

  async function perform(operation, fields) {
    const reqProjectId = projectId;
    setWorking(operation);
    if (['framework', 'material', 'layout', 'save'].includes(operation)) setActivity([]);
    setProblem('');
    try {
      const result = await act({ operation, flowId: flow?.id, ...fields });
      if (projectIdRef.current !== reqProjectId) return;
      if (!result) {
        setActivity(previous => [...previous, { label: '已停止本次操作' }]);
        notify.info('已停止当前绘图操作');
        return;
      }
      setFlow(result.flow);
      if (operation === 'framework') {
        edit({ flowEditor: { flowId: result.flow.id, selected: null, blocks: {} } });
        setReplace(false);
      } else if (['approve', 'material', 'discard'].includes(operation)) {
        const latestEditor = draft.flowEditor?.flowId === flow?.id ? draft.flowEditor : editor;
        const blocks = { ...(latestEditor.blocks || {}) };
        delete blocks[index];
        edit({ flowEditor: { ...latestEditor, flowId: flow?.id || '', blocks, ...(operation === 'approve' ? { selected: null } : {}) } });
      } else if (operation === 'layout') {
        updateEditor({ layoutFeedback: '' });
      }
      const msg = operationSuccessMessage[operation];
      if (msg) {
        if (operation === 'discard') notify.info(msg);
        else notify.success(msg);
      }
    } catch (error) {
      if (projectIdRef.current === reqProjectId) {
        const msg = errorText(error);
        setProblem(msg);
        notify.error(msg);
      }
    } finally {
      if (projectIdRef.current === reqProjectId) setWorking('');
    }
  }

  function selectBlock(position) {
    updateEditor({ selected: position });
    setCompareView('module');
    setViewStage(2);
  }

  const hasInputs = Boolean(draft.flowPrompt?.trim() || material?.data?.trim());
  const needsRebuild = Boolean(flow && !flow.confirmed && flow.origin &&
    ((draft.flowPrompt || '').trim().slice(0, 3000) !== (flow.origin.description || '') ||
      (material?.data || '').trim().slice(0, 3000) !== (flow.origin.steps || '')));
  const stepSource = flow?.origin?.description || flow?.origin?.steps;
  const flowStyle = draft.flowStyle || {};
  const styleDone = Boolean(draft.flowStyleConfirmed) || flowStyleQuestions.every(({ id }) => Number.isInteger(flowStyle[id]));
  const totalBlocks = flow?.blocks?.length || 0;
  const progress = stage === 1 ? (flow?.confirmed ? 28 : flow ? 14 : 0)
    : stage === 2 ? 28 + Math.round((completed / Math.max(1, totalBlocks)) * 44)
      : flow?.layout?.saved ? 100 : flow?.layout ? 96 : 72;

  return <div className="flow-assembly ds-stack" data-stage={activeStage}>
    <header className="flow-stepper-head ds-box">
      <div className="flow-assembly-steps segmented-pills" role="tablist" aria-label="绘制步骤">
        {[
          [1, '框架与风格', true],
          [2, '逐块素材', Boolean(flow?.confirmed)],
          [3, '整图排版', Boolean(flow?.confirmed && next === -1)],
        ].map(([num, label, unlocked]) =>
          <button key={num} type="button" role="tab" className="quiet icon-label"
            aria-selected={activeStage === num}
            disabled={!unlocked}
            onClick={() => setViewStage(num)}>
            <span className="flow-step-badge" data-done={stage > num || undefined}>
              {stage > num ? <Icon name="check" /> : num}
            </span>
            <span>{label}</span>
          </button>)}
      </div>
      <div className="flow-stepper-metrics">
        <span className="flow-assembly-current" role="status">
          {activeStage === 1 ? '框架与风格'
            : activeStage === 2 ? `模块 ${index + 1} / ${totalBlocks}`
            : flow?.layout?.saved ? '已验收保存' : '整图排版'}
        </span>
        {totalBlocks > 0 && <span className="flow-stepper-pill">
          <MetricNumber value={completed} /> / <MetricNumber value={totalBlocks} /> 块
        </span>}
        <span className="flow-stepper-pill">
          <MetricNumber value={progress} suffix="%" />
        </span>
      </div>
      {progress > 0 && <div className="flow-assembly-progress" aria-label="绘图进度">
        <span style={{ width: `${progress}%` }} />
      </div>}
    </header>

    {loading && <p role="status" className="muted delayed-reveal">正在准备流程图草稿…</p>}

    {(working || activity.length > 0) && <div className="flow-assembly-activity ds-box">
      <div className="flow-assembly-actions" role="status">
        <span>{working ? activity.at(-1)?.label || '正在处理…' : problem ? '本次操作未完成' : activity.at(-1)?.label}</span>
        {['framework', 'material', 'layout', 'save'].includes(working) && <button type="button" className="quiet" onClick={cancel}>停止</button>}
      </div>
      {activity.length > 0 && <details open={working ? true : undefined}>
        <summary>处理记录（{activity.length}）</summary>
        <ol>{activity.map(({ label, detail }, i) => <li key={i}>{label}{detail && <span> · {detail}</span>}</li>)}</ol>
      </details>}
    </div>}

    {!model && activeStage !== 3 && <div className="studio-section-card flow-assembly-actions">
      <span className="muted">未连接绘图 Agent</span>
      <button type="button" className="quiet" onClick={openSettings}>生成设置</button>
    </div>}

    {activeStage === 1 && <div className="ds-stack">
      <section className="studio-section-card ds-stack" aria-label="期刊风格与绘图要求">
        <div className="flow-assembly-heading">
          <h4>风格与绘图要求</h4>
          <div className="inline-actions">
            <button type="button" className="quiet" aria-expanded={stylePanelOpen} onClick={() => setStylePanelOpen(v => !v)}>
              {stylePanelOpen ? '收起样式' : '期刊样式'}
            </button>
            <button type="button" className="quiet" aria-expanded={constraintsOpen} onClick={() => setConstraintsOpen(v => !v)}>
              {constraintsOpen ? '收起约束' : '绘图约束'}
            </button>
          </div>
        </div>

        <div className="flow-style-presets" role="group" aria-label="期刊风格预设">
          <span className="muted">预设</span>
          {[
            ['顶刊白底细线', { composition: 0, palette: 0, labels: 0, density: 0 }],
            ['双栏紧凑', { composition: 1, palette: 0, labels: 1, density: 1 }],
            ['汇报高对比', { composition: 0, palette: 1, labels: 0, density: 0 }],
          ].map(([label, preset]) => <button key={label} type="button" className="filter-pill" disabled={disabled}
            onClick={() => {
              edit({ flowStyle: preset, flowStyleConfirmed: true });
              notify.info(`已应用「${label}」风格预设`);
            }}>{label}</button>)}
        </div>

        {stylePanelOpen && <div className="flow-assembly-style ds-box">
          {styleDone ? <div className="flow-assembly-style-summary">
            <p>{flowStyleQuestions.map(({ id, options }) => Number.isInteger(flowStyle[id]) ? options[flowStyle[id]] : '默认').join(' · ')}</p>
            <button type="button" className="quiet" onClick={() => edit({ flowStyle: {}, flowStyleConfirmed: false })}>修改风格</button>
          </div> : <div className="flow-assembly-style-questions">
            {flowStyleQuestions.map(({ id, question: text, options }) =>
              <fieldset key={id} className="flow-assembly-style-question">
                <legend>{text}</legend>
                <div className="flow-assembly-style-options">
                  {options.map((option, optIdx) =>
                    <button key={option} type="button" className={flowStyle[id] === optIdx ? 'chip active' : 'chip'} disabled={disabled}
                      onClick={() => edit({ flowStyle: { ...flowStyle, [id]: optIdx } })}>{option}</button>)}
                  <button type="button" className="chip muted" disabled={disabled}
                    onClick={() => { const nextStyle = { ...flowStyle }; delete nextStyle[id]; edit({ flowStyle: nextStyle }); }}>跳过</button>
                </div>
              </fieldset>)}
            <div className="flow-assembly-actions">
              <button type="button" className="primary" onClick={() => edit({ flowStyleConfirmed: true })}>确认</button>
              <button type="button" className="quiet" onClick={() => edit({ flowStyle: {}, flowStyleConfirmed: true })}>全部默认</button>
            </div>
          </div>}
        </div>}

        {constraintsOpen && <fieldset className="flow-assembly-fields ds-box" disabled={disabled}>
          <label>绘图要求<textarea value={draft.flowRequirements || ''} rows={2} maxLength={3000}
            placeholder="绘图要求" onChange={event => edit({ flowRequirements: event.target.value })} /></label>
          <label>硬性约束<textarea value={draft.flowConstraints || ''} rows={2} maxLength={3000}
            placeholder="硬性约束" onChange={event => edit({ flowConstraints: event.target.value })} /></label>
          <div className="flow-assembly-review-rules">
            <span className="muted">评审规范</span>
            <div className="flow-assembly-style-options">
              {flowReviewRules.map(({ id, label }) =>
                <button key={id} type="button"
                  className={(draft.flowReviewRules || []).includes(id) ? 'chip active' : 'chip'} disabled={disabled}
                  onClick={() => {
                    const activeRules = draft.flowReviewRules || [];
                    edit({ flowReviewRules: activeRules.includes(id) ? activeRules.filter(item => item !== id) : [...activeRules, id] });
                  }}>{label}</button>)}
            </div>
          </div>
        </fieldset>}
      </section>

      <section className="studio-section-card flow-assembly-section ds-stack" aria-label="流程框架" aria-busy={working === 'framework'}>
        <div className="flow-assembly-heading">
          <h4>流程框架</h4>
          {flow?.confirmed && <span className="muted">已确认 · <MetricNumber value={totalBlocks} /> 个模块</span>}
        </div>

        {(!flow?.confirmed || replace) && <fieldset disabled={disabled} className="flow-assembly-fields">
          <label>流程描述<textarea value={draft.flowPrompt || ''} rows={4} maxLength={3000}
            placeholder="描述方法流程、关键模块与输入输出关系…"
            onChange={event => edit({ flowPrompt: event.target.value })} /></label>
          {material?.data && <label>已录入的步骤<textarea rows={3} maxLength={3000} value={material.data}
            onChange={event => edit({ data: event.target.value })} /></label>}
          <div className="flow-assembly-actions studio-composer-footer">
            <button type="button" className="primary" disabled={!hasInputs || !model}
              onClick={() => void perform('framework', { replace, description: draft.flowPrompt, steps: material?.data })}>
              {replace ? '根据新描述重建' : flow ? '重新分析框架' : '生成流程框架'}
            </button>
            {replace && <button type="button" className="quiet" onClick={() => setReplace(false)}>取消重建</button>}
          </div>
        </fieldset>}

        {flow && <div className="ds-stack">
          {flow.confirmed && stepSource && <p className="flow-assembly-origin">{stepSource}</p>}
          <div className="flow-assembly-graphic"><img src={flow.frameworkImage} alt="空框架，显示阶段名称和箭头" /></div>
          {flow.edges?.length > 0 && <ol className="flow-assembly-outline">
            {flow.edges.map(({ from, to, label }) =>
              <li key={from + ':' + to}>{flow.blocks?.[from]?.label} → {flow.blocks?.[to]?.label}{label ? ' · ' + label : ''}</li>)}
          </ol>}
        </div>}

        {flow && !replace && <div className="flow-assembly-actions">
          {flow.confirmed
            ? <Tooltip content="重新输入流程描述并重建模块框架" placement="top">
                <button type="button" className="quiet icon-label" disabled={disabled} onClick={() => setReplace(true)}>
                  <Icon name="refresh" />重建框架
                </button>
              </Tooltip>
            : needsRebuild ? <p className="muted">描述已修改，请重新分析框架后再确认</p>
            : <button type="button" className="primary icon-label" disabled={disabled} onClick={() => void perform('confirm')}>
                <Icon name="check" />确认框架
              </button>}
        </div>}
      </section>
    </div>}

    {activeStage === 2 && flow?.confirmed && block && <div className="ds-stack">
      <section className="studio-section-card flow-assembly-section ds-stack" aria-label="逐块素材" aria-busy={working === 'material'}>
        <div className="flow-assembly-heading">
          <h4>逐块素材 · 第 {index + 1} 块</h4>
          <span className="muted"><MetricNumber value={completed} /> / <MetricNumber value={totalBlocks} /> 已通过</span>
        </div>

        <div className="flow-compare-switch segmented-pills" role="group" aria-label="审核视图">
          <button type="button" className="quiet" aria-pressed={compareView === 'framework'} onClick={() => setCompareView('framework')}>整图参考</button>
          <button type="button" className="quiet" aria-pressed={compareView === 'module'} onClick={() => setCompareView('module')}>当前模块</button>
        </div>

        <div className="flow-compare" data-view={compareView}>
          <div className="flow-compare-pane ds-box" data-pane="framework">
            <header>
              <strong>{flow.layout ? '上次整图布局' : '框架参考'}</strong>
              <span className="muted">{completed}/{totalBlocks} 块已通过</span>
            </header>
            <div className="flow-compare-image" tabIndex={0}>
              <img src={flow.layout?.image || flow.frameworkImage} alt={flow.layout ? '上次生成的整图布局' : '已确认框架参考'} />
            </div>
          </div>

          <div className="flow-compare-pane ds-box" data-pane="module">
            <header>
              <strong>{candidate ? '待审核图稿' : approved ? '已通过素材' : '当前模块'}</strong>
              <span className="muted">{block.label}</span>
            </header>
            {candidate ? <Asset asset={candidate} label={block.label} report={setProblem} />
              : approved ? <Asset asset={approved} label={block.label} report={setProblem} />
              : <p className="muted">暂无素材</p>}
            {candidate && approved && <details><summary>对照已通过的版本</summary><Asset asset={approved} label={block.label} report={setProblem} /></details>}
            {candidate && <p className="muted">待审核 · 第 {candidate.attempt || 1} 稿{candidate.revision ? '：' + candidate.revision : ''}</p>}

            <fieldset disabled={disabled} className="flow-assembly-fields">
              <div className="flow-assembly-actions">
                {!candidate && <label>素材来源
                  <select value={kind} onChange={event => updateBlock({ kind: event.target.value })}>
                    <option value="agent">Agent 绘制</option>
                    <option value="paper">从论文截取</option>
                  </select>
                </label>}
                <button type="button" className="quiet" aria-expanded={queryOpen} onClick={() => setQueryOpen(v => !v)}>
                  {queryOpen ? '收起检索词' : '调整论文检索词'}
                </button>
              </div>
              {queryOpen && <label>论文检索词
                <input value={query} maxLength={160}
                  placeholder={candidate?.query || approved?.query || block.query}
                  onChange={event => updateBlock({ query: event.target.value })} />
              </label>}
              <label>{candidate || approved ? '修改要求' : '素材要求'}
                <textarea rows={2} maxLength={1500}
                  placeholder="输入细化或修改要求…"
                  value={materialFeedback} onChange={event => updateBlock({ feedback: event.target.value })} />
              </label>
              {candidate && <p className="flow-review-hint">{canRevise ? '待提交修改' : '待审核'}</p>}
            </fieldset>
          </div>
        </div>

        <fieldset disabled={disabled} className="flow-assembly-fields">
          <div className="flow-assembly-actions flow-actionbar">
            <span className="flow-action-context">
              {candidate ? `第 ${index + 1} 块待审核` : `第 ${index + 1} 块 · ${approved ? '修改已通过素材' : '准备生成'}`}
            </span>
            {candidate && <button type="button" className={canRevise ? 'quiet' : 'primary'} disabled={canRevise}
              onClick={() => void perform('approve', { index, candidateId: candidate.id })}>
              {next === -1 || (!approved && completed + 1 === totalBlocks) ? '通过，进入整图排版' : '通过，进入下一块'}
            </button>}
            <button type="button" className={!candidate || canRevise ? 'primary' : 'quiet'} disabled={!model || (candidate && !canRevise)}
              onClick={() => void perform('material', { index, kind: candidate?.kind || kind, query, revision: materialFeedback })}>
              {candidate || approved ? '提交修改并重新生成' : '生成本块'}
            </button>
            {candidate && <button type="button" className="quiet" onClick={() => {
              if (!confirmDiscard) { setConfirmDiscard(true); return; }
              setConfirmDiscard(false);
              void perform('discard');
            }}>{confirmDiscard ? '确认放弃' : '放弃本稿'}</button>}
          </div>
        </fieldset>
      </section>

      <section className="studio-section-card ds-stack" aria-label="模块缩略图轨">
        <div className="flow-assembly-heading">
          <h4>模块进度轨</h4>
          {next === -1 && !candidate && <button type="button" className="quiet icon-label" disabled={disabled}
            onClick={() => updateEditor({ selected: null })}>
            <Icon name="forward" />返回整图排版
          </button>}
        </div>
        <FlowBlockStrip
          blocks={flow.blocks}
          materials={flow.materials}
          candidate={candidate}
          activeIndex={index}
          next={next}
          disabled={disabled}
          stage={2}
          onSelect={selectBlock}
        />
      </section>
    </div>}

    {activeStage === 3 && flow && <div className="ds-stack">
      <section className="studio-section-card ds-stack" aria-label="已审核模块">
        <div className="flow-assembly-heading">
          <h4>已审核模块</h4>
          <span className="muted"><MetricNumber value={totalBlocks} /> 块已就绪 · 点击可回退修订</span>
        </div>
        <FlowBlockStrip
          blocks={flow.blocks}
          materials={flow.materials}
          candidate={null}
          activeIndex={0}
          next={-1}
          disabled={disabled}
          stage={3}
          onSelect={selectBlock}
        />
      </section>

      {flow.layout && <section className="studio-section-card ds-stack" aria-label="整图回放预览">
        <div className="flow-assembly-heading">
          <h4>整图预览与回放</h4>
          <span className="muted">{flow.layout.saved ? '已验收保存' : '待验收'}</span>
        </div>
        <AssemblyPreview key={flow.layout.id} image={flow.layout.image} blocks={flow.blocks} />
        {flow.layout.rationale && <p>{flow.layout.rationale}</p>}
        <Source item={flow.layout.reference} report={setProblem} />
      </section>}

      <section className="studio-section-card flow-assembly-section ds-stack" aria-label="整图布局" aria-busy={working === 'layout' || working === 'save'}>
        <div className="flow-assembly-heading">
          <h4>构图与版式验收</h4>
          <span className="muted">{flow.layout?.saved ? '已保存' : flow.layout ? '布局草稿' : '待排版'}</span>
        </div>
        <fieldset disabled={disabled} className="flow-assembly-fields">
          <div className="flow-layout-options ds-stack">
            <label>{flow.layout ? '布局修改要求' : '布局要求'}
              <textarea rows={2} maxLength={1500}
                placeholder="输入布局节奏、分组或方向要求…"
                value={layoutFeedback} onChange={event => updateEditor({ layoutFeedback: event.target.value })} />
            </label>
            <div className="flow-assembly-layout-options ant-grid-24">
              <label className="col-span-12">构图
                <select value={composition} onChange={event => {
                  updateEditor({ composition: event.target.value, ...(event.target.value === 'stacked' ? { layoutArchetype: '' } : {}) });
                }}>
                  <option value="">自动</option>
                  <option value="stacked">顺序拼接</option>
                  <option value="overviewDetail">总览＋详图</option>
                </select>
              </label>
              <label className="col-span-12">版式
                <select value={layoutArchetype} onChange={event => {
                  updateEditor({ layoutArchetype: event.target.value, ...(event.target.value ? { composition: 'overviewDetail' } : {}) });
                }}>
                  <option value="">自动</option>
                  {Object.values(journalLayoutArchetypes).map(item =>
                    <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
            </div>
            {flow.layout?.archetype && <p className="flow-assembly-archetype-tag">
              当前版式：{journalLayoutArchetypes[flow.layout.archetype]?.label || flow.layout.archetype}
            </p>}
            <p className="muted flow-assembly-archetype-hint">{journalLayoutArchetypes[layoutArchetype || flow.layout?.archetype]?.label || '自动'}</p>
          </div>
          {!model && <div className="flow-assembly-actions">
            <span className="muted">未连接绘图模型</span>
            <button type="button" className="quiet" onClick={openSettings}>连接模型</button>
          </div>}
          {layoutFeedback.trim() && <div className="flow-assembly-actions">
            <span className="muted">布局修改要求</span>
            <button type="button" className="quiet" onClick={() => updateEditor({ layoutFeedback: '' })}>清除布局修改要求</button>
          </div>}
          <div className="flow-assembly-actions flow-actionbar">
            <span className="flow-action-context">{flow.layout?.saved ? '已保存' : flow.layout ? '布局草稿' : '待排版'}</span>
            <button type="button" className={flow.layout ? 'quiet' : 'primary'} disabled={!model}
              onClick={() => void perform('layout', {
                revision: layoutFeedback,
                composition: composition === 'stacked' ? 'stacked' : (layoutArchetype ? 'overviewDetail' : composition || undefined),
                archetype: composition === 'stacked' ? undefined : (layoutArchetype || undefined),
              })}>
              {working === 'layout' ? '正在排版…' : flow.layout ? '按要求重新排版' : '生成布局预览'}
            </button>
            <Tooltip content="仅按所选版式在本地直接拼接，不调用模型规划" placement="top">
              <button type="button" className="quiet" disabled={Boolean(layoutFeedback.trim())}
                onClick={() => void perform('layout', { method: 'local', composition, archetype: layoutArchetype })}>
                本地排版
              </button>
            </Tooltip>
            {flow.layout && !flow.layout.saved && <button type="button" className="primary icon-label"
              disabled={!model && flow.layout.method !== 'local'}
              onClick={() => void perform('save', { layoutId: flow.layout.id })}>
              <Icon name="check" />{working === 'save' ? '正在验收…' : '验收并保存'}
            </button>}
          </div>
        </fieldset>
      </section>
    </div>}

    {problem && <div className="flow-assembly-actions" role="alert">
      <p className="error">{problem}</p>
      <button type="button" className="quiet" disabled={disabled} onClick={() => setLoadAttempt(value => value + 1)}>刷新草稿</button>
    </div>}
  </div>;
}
