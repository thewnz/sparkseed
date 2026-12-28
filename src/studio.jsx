import { errorText } from './ui-utils.mjs';
import { AnimatedShinyText } from './ui/animated-shiny-text.jsx';
import { FigureZoom } from './ui/figure-zoom.jsx';
import { MotionSwitch } from './ui/motion-switch.jsx';
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { createStudioDrafts } from './studio-drafts.mjs';
import { safeGet, safeSet } from './safe-storage.mjs';
import { Icon } from './icons.jsx';
import { ideaDates, ideaTitle } from './idea-text.mjs';
import { FigureEditor, FigureReview, figureExample } from './scientific-figure.jsx';
import { BriefSummary, FigureIntake } from './figure-intake.jsx';
import { FigureConcept } from './figure-concept.jsx';
import { FlowAssembly } from './flow-assembly.jsx';
import { figureBriefComplete, figureBriefKind, figureBriefQuestions, figureBriefRecord } from '../desktop/figure-brief.mjs';
import { FIGURE_MAX_DATA, FIGURE_TEXT_LIMITS, FIGURE_TYPES, normalizeFigureDraft } from '../desktop/scientific-figure.mjs';
import { builtInFigureSkills, overviewDetailLayout } from '../desktop/figure-workflow.mjs';
import { pictureTypeOf, pictureWorkflowOf } from '../desktop/picture-workflow.mjs';
import { flowReferencePreviewData, getFlowReferenceProfile } from '../desktop/flow-reference-gallery.mjs';
import { StudioDrawio } from './studio-drawio.jsx';
import { notify } from './ui/toast.jsx';
import { SparkCarousel } from './ui/carousel.jsx';
import { FloatingPopover, Tooltip } from './ui/floating.jsx';
import { MetricNumber } from './ui/metric-number.jsx';
import { SparkDropzone } from './ui/dropzone.jsx';
import { readPageCache, warmPageCache, writePageCache } from './page-cache.mjs';
import { PageSkeleton } from './ui/page-skeleton.jsx';
import './studio.css';

const api = window.recorder;
const typeLabel = { figure: '科研绘图', slides: '演示文稿' };
const versionLabel = { ...typeLabel, image: '配图', figure: '科研图', concept: 'PNG 示意图' };
const modeIcon = { figure: 'stars', slides: 'document', image: 'media' };
const storedProject = 'sparkseed.studio.project';
const draftStore = createStudioDrafts((id, draft) => api.saveStudioDraft(id, draft));
const creationTypes = { data: '数据图', flow: '流程图', concept: '概念示意', illustration: '自由配图', slides: '演示文稿' };
const creationIcons = { data: 'chart', flow: 'flow', concept: 'stars', illustration: 'media', slides: 'document' };
const creationFormats = { data: 'SVG · PDF · CSV', flow: '分块核验 · D2 · SVG', concept: 'SVG · PNG', illustration: '高清插图', slides: 'PPTX 演示稿' };

window.addEventListener('beforeunload', event => {
  if (Object.values(draftStore.getSnapshot()).some(item => item.status !== 'saved')) {
    event.preventDefault();
    event.returnValue = '';
  }
});

function SlideContent({ slide, cover }) {
  return <article className="studio-slide" data-cover={Boolean(cover)}>
    <h2>{slide.title}</h2>
    <ul>{slide.points.map((point, index) => <li key={index}>{point}</li>)}</ul>
    {cover && <img src={cover} alt="" />}
  </article>;
}

export function ArtifactPreview({ artifact, filmstrip = false, allowZoom = false }) {
  const [index, setIndex] = useState(0);
  if (allowZoom && artifact.figure?.specification?.kind === 'diagram') return <div className="studio-flow-inspector">
    <div className="studio-flow-scroll" tabIndex={0} aria-label="流程图预览">
      <img src={artifact.data} alt={artifact.title} />
    </div>
  </div>;
  if (artifact.type === 'image') {
    const image = <img className="studio-image" src={artifact.data} alt={artifact.title} />;
    return allowZoom ? <FigureZoom>{image}</FigureZoom> : image;
  }
  const slides = artifact.slides || [];
  const safeIndex = Math.min(index, Math.max(0, slides.length - 1));
  const multiple = slides.length > 1;
  return <div
    className="studio-deck"
    data-pages={multiple ? 'multiple' : 'single'}
    data-filmstrip={filmstrip && multiple}
    tabIndex={multiple ? 0 : undefined}
    aria-label={multiple ? '幻灯片演示预览' : undefined}
    onKeyDown={multiple ? event => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setIndex(current => Math.max(0, current - 1));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setIndex(current => Math.min(slides.length - 1, current + 1));
      }
    } : undefined}
  >
    {multiple ? (
      <SparkCarousel
        items={slides}
        activeIndex={safeIndex}
        onIndexChange={setIndex}
        showArrows
        showDots={!filmstrip}
        className="studio-deck-carousel"
        renderSlide={(page, pageIndex) => (
          <SlideContent slide={page} cover={pageIndex === 0 ? artifact.cover : null} />
        )}
        renderThumb={filmstrip ? (page, pageIndex, active) => (
          <span className="studio-filmstrip-thumb" data-active={active || undefined} title={page.title}>
            <span>{String(pageIndex + 1).padStart(2, '0')}</span>
            <strong>{page.title}</strong>
          </span>
        ) : undefined}
      />
    ) : (
      slides[0] && <SlideContent slide={slides[0]} cover={artifact.cover || null} />
    )}
  </div>;
}

function PreviewPlaceholder({ mode, pictureType = 'data' }) {
  if (mode === 'slides') return <div className="studio-preview-sketch slide-sketch" aria-hidden="true">
    <div className="slide-sketch-sheet"><strong /><i /><i /><i /><span /></div>
    <div className="slide-sketch-pages"><i /><i /><i /></div>
  </div>;
  if (mode === 'image' || pictureType === 'illustration') return <div className="studio-preview-sketch image-sketch" aria-hidden="true">
    <div><Icon name="media" /></div>
  </div>;
  if (pictureType === 'flow') return <div className="studio-preview-sketch flow-sketch" aria-hidden="true">
    <i /><span /><i /><span /><i />
  </div>;
  if (pictureType === 'concept') return <div className="studio-preview-sketch concept-sketch" aria-hidden="true">
    <b /><i /><i /><i />
  </div>;
  return <div className="studio-preview-sketch figure-sketch" aria-hidden="true"><div><i /><i /><i /><i /><i /></div></div>;
}

const promptCopy = {
  slides: {
    heading: '演示文稿', label: '汇报主题',
    placeholder: '汇报主题',
    sample: '制作 6 页课题组阶段汇报。依次介绍研究问题、方法、实验设置、主要结果、局限和下一步计划。',
    action: '生成演示文稿', preview: '幻灯片画布', empty: '暂无演示文稿',
  },
  image: {
    heading: '自由配图', label: '插图描述',
    placeholder: '插图描述',
    sample: '画一张简洁的科研工作流插图。画面从左到右表现数据采集、分析和输出。留白充足，用低饱和蓝绿色区分步骤。',
    action: '生成插图', preview: '插图画布', empty: '暂无插图',
  },
  figure: { preview: '科研图稿画布', empty: '暂无图稿' },
};

export function StudioAttachment({ attachment, remove }) {
  const [artifact, setArtifact] = useState(null);
  const [error, setError] = useState('');
  if (!attachment) return null;
  return <div className="studio-attachment">
    <div className="inline-actions">
      <button type="button" className="quiet icon-label" aria-expanded={Boolean(artifact)} onClick={async () => {
        if (artifact) { setArtifact(null); return; }
        try {
          const result = await api.getStudioArtifact(attachment.id);
          if (!result) throw new Error('找不到这个作品。');
          setArtifact(result);
          setError('');
        } catch (failure) { setError(errorText(failure)); }
      }}><Icon name="layers" />{attachment.title}</button>
      {remove && <button type="button" className="quiet" onClick={remove}>移除</button>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {artifact && <ArtifactPreview key={artifact.id} artifact={artifact} />}
  </div>;
}

function StudioDialog({ title, close, children }) {
  const dialog = useRef(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    element?.querySelector('form input, form select')?.focus();
    return () => { if (element?.open) element.close(); };
  }, []);
  return createPortal(<dialog className="studio-dialog" ref={dialog} aria-label={title} onCancel={event => {
    event.preventDefault();
    close();
  }} onClick={event => {
    if (event.target === event.currentTarget) {
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
    }
  }}>
    <header>
      <h2>{title}</h2>
      <button type="button" className="quiet icon-only-btn" onClick={close} aria-label="关闭"><Icon name="close" /></button>
    </header>
    {children}
  </dialog>, document.body);
}

function StudioSettings({ config, entries, close, save, openAgents, imageContext }) {
  const [settings, setSettings] = useState(config);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [imageModels, setImageModels] = useState([]);
  const [imageModelLoading, setImageModelLoading] = useState(false);
  const [imageModelError, setImageModelError] = useState('');

  async function loadImageModels() {
    setImageModelLoading(true);
    setImageModelError('');
    try {
      const result = await api.listImageModels(settings.imageMode === 'minimax' ? 'minimax' : 'openai');
      const list = Array.isArray(result) ? result : result?.models || [];
      setImageModels(list);
      const recommended = Array.isArray(result) ? '' : result?.recommended || '';
      setSettings(previous => ({ ...previous, imageModel: previous.imageModel || recommended || list[0] || '' }));
    } catch (failure) { setImageModelError(errorText(failure)); }
    finally { setImageModelLoading(false); }
  }

  const options = entries.filter(item => item.ready ?? (item.installed || item.hasKey));
  const field = key => ({
    value: settings[key] || '',
    onChange: event => setSettings(previous => ({ ...previous, [key]: event.target.value })),
  });
  const connected = role => options.some(item => item.id === settings[role]);

  function connectionOptions(role, fallback) {
    return <>
      <option value="">{fallback}</option>
      {options.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      {settings[role] && settings[role] !== 'legacy-custom' && !connected(role) &&
        <option value={settings[role]} disabled>原连接不可用</option>}
    </>;
  }

  function chooseRole(role, model, event) {
    const value = event.target.value;
    setSettings(previous => ({ ...previous, [role]: value, [model]: '' }));
  }

  function capabilityOverride(key, value) {
    setSettings(previous => {
      const provider = previous.provider;
      if (!provider || provider === 'legacy-custom') return previous;
      const next = { ...(previous.capabilities || {}) };
      const entry = { ...(next[provider] || {}) };
      if (value === undefined) delete entry[key];
      else entry[key] = value;
      if (Object.keys(entry).length) next[provider] = entry;
      else delete next[provider];
      return { ...previous, capabilities: next };
    });
  }

  const drawingSettings = <>
    <label>绘图与文稿模型
      <select value={settings.provider || ''} onChange={event => chooseRole('provider', 'model', event)}>
        {connectionOptions('provider', '使用默认 Agent')}
        {config.provider === 'legacy-custom' && <option value="legacy-custom">旧版工作台连接</option>}
      </select>
    </label>
    {settings.provider === 'legacy-custom' && <p className="muted">旧版连接</p>}
    {settings.provider && settings.provider !== 'legacy-custom' && <div className="studio-settings-fields">
      <label className="choice"><input type="checkbox" checked={settings.capabilities?.[settings.provider]?.vision === false}
        onChange={event => capabilityOverride('vision', event.target.checked ? false : undefined)} />该连接不发送图片（跳过视觉复核）</label>
      <label className="choice"><input type="checkbox" checked={settings.capabilities?.[settings.provider]?.imageApi === true}
        onChange={event => capabilityOverride('imageApi', event.target.checked ? true : undefined)} />该连接提供图像生成</label>
    </div>}
    {settings.reasoningAdvice && <p className="muted">{settings.reasoningAdvice}</p>}
    {openAgents && <button type="button" className="quiet studio-connect-agent" disabled={busy} onClick={openAgents}>前往 Agent 接入管理 →</button>}
  </>;

  const imageSettings = <>
    {imageContext !== 'concept' && <label>自由配图服务
      <select {...field('imageMode')}>
        <option value="diagram">GPT Image</option>
        <option value="minimax">MiniMax</option>
      </select>
    </label>}
    {imageContext !== 'concept' && <div className="studio-settings-fields">
      <label>图像模型
        <input maxLength={120} {...field('imageModel')}
          placeholder="模型" />
      </label>
      <button type="button" className="quiet" disabled={busy || imageModelLoading}
        onClick={() => void loadImageModels()}>{imageModelLoading ? '正在读取官方模型…' : '读取官方模型'}</button>
    </div>}
    {imageModels.length > 0 && <label>官方可用模型
      <select value={settings.imageModel || ''}
        onChange={event => setSettings(previous => ({ ...previous, imageModel: event.target.value }))}>
        <option value="">选择模型</option>
        {imageModels.map(id => <option key={id} value={id}>{id}</option>)}
      </select>
    </label>}
    {imageModelError && <p className="muted">{imageModelError}</p>}
    <p className="muted">{imageContext !== 'concept' && settings.imageMode === 'minimax'
      ? settings.hasImageKey ? '已连接 MiniMax' : '未连接 MiniMax'
      : settings.hasGptImage ? '已连接 GPT Image' : '未连接图片服务'}</p>
    {openAgents && <button type="button" className="quiet studio-connect-agent" disabled={busy} onClick={openAgents}>Agent 接入</button>}
  </>;

  return <StudioDialog title="制图与生成引擎设置" close={() => { if (!busy) close(); }}>
    <form className="api-form studio-settings" onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      setError('');
      try { await api.configureStudio(settings); save(await api.getStudioSettings()); }
      catch (failure) { setError(errorText(failure)); }
      finally { setBusy(false); }
    }}>
      <p className="studio-settings-status" role="status">{imageContext
        ? (imageContext === 'illustration' && settings.imageMode === 'minimax' ? settings.hasImageKey : settings.hasGptImage)
          ? '图片服务已连接' : '未连接图片服务'
        : config.figureAgent ? '当前主引擎 · ' + config.figureAgent : '未连接绘图模型'}</p>
      {imageContext ? imageSettings : drawingSettings}
      <details className="studio-settings-more">
        <summary>模型选项</summary>
        <div className="studio-settings-fields">
          {imageContext && drawingSettings}
          {settings.provider && settings.provider !== 'legacy-custom' && <label>指定生成模型 ID
            <input maxLength={240} placeholder="默认模型" {...field('model')} />
          </label>}
          <label>流程图规划与验收 (Leader)
            <select value={settings.leader || ''} onChange={event => chooseRole('leader', 'leaderModel', event)}>
              {connectionOptions('leader', '同主绘图模型')}
            </select>
          </label>
          {connected('leader') && <label>验收模型 ID<input maxLength={240} placeholder="默认模型" {...field('leaderModel')} /></label>}
          <label>论文选图与视觉审核 (Vision)
            <select value={settings.vision || ''} onChange={event => chooseRole('vision', 'visionModel', event)}>
              {connectionOptions('vision', '同主绘图模型')}
            </select>
          </label>
          {connected('vision') && <label>视觉模型 ID<input maxLength={240} placeholder="默认模型" {...field('visionModel')} /></label>}
        </div>
      </details>
      {!imageContext && <details className="studio-settings-more">
        <summary>栅格配图服务 (GPT Image / MiniMax)</summary>
        <div className="studio-settings-fields">{imageSettings}</div>
      </details>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="studio-dialog-actions">
        <button type="button" className="quiet" disabled={busy} onClick={close}>取消</button>
        <button className="primary" disabled={busy}>{busy ? '正在保存…' : '保存引擎配置'}</button>
      </div>
    </form>
  </StudioDialog>;
}

function ProjectName({ project, save, close }) {
  const [name, setName] = useState(project?.title || '');
  const [kind, setKind] = useState('data');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <StudioDialog title={project ? '重命名项目' : '新建制图项目'} close={() => { if (!busy) close(); }}>
    <form className="api-form" onSubmit={async event => {
      event.preventDefault();
      if (busy || !name.trim()) return;
      setBusy(true);
      try { await save(name.trim(), kind); }
      catch (failure) { setError(errorText(failure)); }
      finally { setBusy(false); }
    }}>
      <label>项目名称
        <input autoFocus required maxLength={80} value={name} onChange={event => setName(event.target.value)} placeholder="项目名称" />
      </label>
      {!project && <label>初始作品类型
        <select value={kind} onChange={event => setKind(event.target.value)}>
          {Object.entries(creationTypes).map(([id, label]) => <option key={id} value={id}>{label}（{creationFormats[id]}）</option>)}
        </select>
      </label>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="studio-dialog-actions">
        <button type="button" className="quiet" disabled={busy} onClick={close}>取消</button>
        <button className="primary" disabled={busy || !name.trim()}>{project ? '保存名称' : '创建项目'}</button>
      </div>
    </form>
  </StudioDialog>;
}

function ProjectPicker({ projects, activeId, choose, create, generating, loading, onDelete }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const currentItem = projects.find(item => item.id === activeId);
  const filtered = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    if (!term) return projects;
    return projects.filter(item => String(item.title || '').toLowerCase().includes(term));
  }, [projects, deferredQuery]);
  const available = filtered.filter(item => !item.archived);
  const archived = filtered.filter(item => item.archived);

  function renderRow(item) {
    const active = item.id === activeId;
    const isGenerating = item.id === generating;
    const count = Number(item.versionCount) || 0;
    return <div key={item.id} className="studio-project-row-wrap" data-active={active || undefined}>
      <button
        type="button"
        className="quiet studio-project-row"
        data-active={active || undefined}
        aria-current={active ? 'true' : undefined}
        onClick={() => {
          choose(item.id);
          setOpen(false);
        }}
      >
        <span className="studio-project-row-main">
          <span className="studio-project-row-title">{item.title}</span>
          {isGenerating && <span className="status-pill" data-status="running">生成中</span>}
        </span>
        <span className="studio-project-row-meta">
          <span className="studio-project-version-count" title="已保存版本数">
            <MetricNumber value={count} />
          </span>
          {active && <Icon name="check" />}
        </span>
      </button>
      {onDelete && <button
        type="button"
        className="quiet icon-only-btn studio-project-row-delete"
        disabled={isGenerating}
        title={isGenerating ? '生成中暂不可删除' : `删除项目「${item.title}」`}
        aria-label={`删除项目 ${item.title}`}
        onClick={event => {
          event.stopPropagation();
          setOpen(false);
          onDelete(item);
        }}
      >
        <Icon name="trash" />
      </button>}
    </div>;
  }

  return <div className="studio-project-picker" role="group" aria-label="项目管理">
    <FloatingPopover
      open={open}
      onOpenChange={next => {
        setOpen(next);
        if (!next) setQuery('');
      }}
      placement="bottom-start"
      className="studio-project-popover"
      trigger={
        <button
          type="button"
          className="quiet studio-project-trigger"
          disabled={loading}
          aria-label="切换制图项目"
        >
          <Icon name="layers" />
          <span className="studio-project-trigger-title">
            {currentItem ? currentItem.title : loading ? '制图项目' : projects.length ? '选择制图项目' : '暂无项目'}
          </span>
          {currentItem && <span className="studio-project-version-pill">
            <MetricNumber value={Number(currentItem.versionCount) || 0} />
          </span>}
          <Icon name="chevronDown" className="studio-project-chevron" />
        </button>
      }
    >
      <div className="studio-project-popover-body ds-stack">
        <label className="studio-project-search search-input-box">
          <Icon name="search" />
          <input
            type="search"
            value={query}
            maxLength={80}
            placeholder="搜索项目"
            aria-label="搜索项目"
            onChange={event => setQuery(event.target.value)}
          />
          {query && <button type="button" className="quiet icon-only-btn" aria-label="清空项目搜索"
            onClick={() => setQuery('')}><Icon name="close" /></button>}
        </label>
        <div className="studio-project-list">
          {available.length > 0 && <div className="studio-project-group">
            <span className="studio-project-group-label">进行中项目</span>
            {available.map(renderRow)}
          </div>}
          {archived.length > 0 && <div className="studio-project-group">
            <span className="studio-project-group-label">已归档</span>
            {archived.map(renderRow)}
          </div>}
          {filtered.length === 0 && <p className="muted studio-project-empty">
            {projects.length ? '没有匹配的项目' : '暂无制图项目'}
          </p>}
        </div>
        <div className="studio-project-popover-foot">
          <button type="button" className="primary icon-label studio-project-create-cta" onClick={() => {
            setOpen(false);
            create();
          }}>
            <Icon name="plus" />新建项目
          </button>
        </div>
      </div>
    </FloatingPopover>
    <Tooltip content="新建制图项目" placement="bottom">
      <button className="quiet studio-icon-btn" type="button" disabled={loading} onClick={create} aria-label="新建制图项目">
        <Icon name="plus" />
      </button>
    </Tooltip>
  </div>;
}

function DeleteProject({ project, close, remove }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const versionTotal = Array.isArray(project?.versions) ? project.versions.length : (Number(project?.versionCount) || 0);
  return <StudioDialog title="删除项目" close={() => { if (!busy) close(); }}>
    <div className="studio-delete-body">
      <p>确定删除「{project.title}」？</p>
      <p>草稿与 {versionTotal} 个作品版本会一并删除。</p>
      <p className="muted">此操作无法撤销。</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="studio-dialog-actions inline-actions">
        <button type="button" className="quiet" autoFocus disabled={busy} onClick={close}>取消</button>
        <button type="button" className="studio-danger" disabled={busy} onClick={async () => {
          setBusy(true); setError('');
          try { await remove(); } catch (failure) { setError(errorText(failure)); }
          finally { setBusy(false); }
        }}>{busy ? '正在删除…' : '确认删除'}</button>
      </div>
    </div>
  </StudioDialog>;
}

function IdeaOptions({ ideas, selected, empty }) {
  return <>
    <option value="">{empty}</option>
    {selected && !ideas.some(item => item.id === selected) && <option value={selected} disabled>讨论已删除</option>}
    {ideas.map(item => <option key={item.id} value={item.id}>{ideaTitle(item)}</option>)}
  </>;
}

function SuperAgentBar({ settings, entries = [], active, onConfigure, onCancel, isLocalData = false, visionRefine = true, onToggleVisionRefine, artifact }) {
  const [open, setOpen] = useState(false);
  const resolve = (id, fallback) => entries.find(item => item.id === id)?.label || id || fallback;
  const drawer = isLocalData ? '本机绘制' : resolve(settings?.provider, settings?.figureAgent || '默认 Agent');
  const leader = resolve(settings?.leader, isLocalData ? '本地校验' : drawer);
  const visionDisabled = settings?.provider && settings?.capabilities?.[settings.provider]?.vision === false;
  const critic = visionDisabled ? '已关闭' : resolve(settings?.vision, isLocalData ? '几何质检' : drawer);
  const visionReview = artifact?.figure?.visionReview;
  const trace = artifact?.figure?.superAgentTrace;
  const roles = [
    { id: 'router', title: '规划', agent: leader },
    { id: 'researcher', title: '核验', agent: isLocalData ? '数据约束' : '文献' },
    { id: 'drawer', title: '出图', agent: drawer },
    { id: 'critic', title: '视觉质检', agent: critic, tone: visionDisabled ? 'muted' : undefined },
  ];

  return <div className="superagent-panel" data-compact={!open || undefined} data-active={active || undefined} aria-label="制图流程">
    <div className="superagent-panel-head">
      <button type="button" className="superagent-brand-btn" aria-expanded={open} onClick={() => setOpen(v => !v)}
        title="制图流程">
        <Icon name="agent" />
        <strong>制图流程</strong>
        <span className="superagent-summary-chip">{drawer}</span>
        {visionReview && <span className="superagent-score-badge" data-valid={visionReview.valid}>
          {visionReview.score != null ? <>视觉 <MetricNumber value={visionReview.score} suffix="/10" /></> : visionReview.valid ? '视觉通过' : '待修订'}
          {visionReview.refined ? ` · 精修 ${visionReview.rounds} 轮` : ''}
        </span>}
        <span className="superagent-chevron" data-open={open || undefined} aria-hidden="true"><Icon name="chevronDown" /></span>
      </button>
      <div className="superagent-head-actions">
        {!visionDisabled && onToggleVisionRefine && (
          <button type="button" className="quiet superagent-toggle" aria-pressed={visionRefine}
            title="视觉精修"
            onClick={() => onToggleVisionRefine(!visionRefine)}>
            <span className="superagent-dot" data-on={visionRefine || undefined} />
            精修
          </button>
        )}
        {active && onCancel && <button type="button" className="quiet studio-stop-btn" onClick={onCancel}>停止</button>}
        <button type="button" className="quiet" onClick={onConfigure}>编排</button>
      </div>
    </div>
    {open && <div className="superagent-pipeline">
      {roles.map((role, idx) => {
        const step = trace?.find(item => item.role === role.id);
        return <div key={role.id} className="superagent-node" data-tone={role.tone} data-state={active ? 'running' : step?.status || 'idle'}>
          <span className="superagent-node-head">
            <i className="superagent-node-dot" aria-hidden="true" />
            <small>{role.title}</small>
          </span>
          <strong title={step?.detail || role.agent}>{role.agent}</strong>
          {idx < roles.length - 1 && <span className="superagent-arrow" aria-hidden="true">›</span>}
        </div>;
      })}
    </div>}
  </div>;
}

function openingProject(shelf) {
  const saved = safeGet(storedProject);
  return shelf?.projects.find(item => item.id === saved)?.id || shelf?.projects.find(item => !item.archived)?.id || '';
}

function openingVersion(project) {
  const draft = draftStore.getSnapshot()[project.id]?.draft || project.draft;
  const mode = draft.type === 'slides' ? 'slides' : 'figure';
  return (project.versions || []).find(item => mode === 'figure' ? item.type !== 'slides' : item.type === mode)?.id;
}

export async function warmPage() {
  const [shelf] = await Promise.all([
    warmPageCache('studio-shelf', () => api.listStudioProjects()),
    warmPageCache('studio-settings', () => api.getStudioSettings()),
  ]);
  const id = openingProject(shelf);
  if (!id) return;
  const project = await warmPageCache('studio-project', () => api.getStudioProject(id));
  const versionId = project?.id === id ? openingVersion(project) : '';
  if (versionId) await warmPageCache('studio-artifact', () => api.getStudioArtifact(versionId));
}

export function Studio({ ideas, defaultIdea, entries, insert, openAgents }) {
  const [seed] = useState(() => {
    const shelf = readPageCache('studio-shelf', null);
    const activeId = openingProject(shelf);
    const cached = readPageCache('studio-project', null);
    const project = activeId && cached?.id === activeId ? cached : null;
    const artifact = project ? readPageCache('studio-artifact', null) : null;
    return { shelf, activeId, project, artifact };
  });
  const [shelf, setShelf] = useState(seed.shelf);
  const [activeId, setActiveId] = useState(seed.activeId);
  const [project, setProject] = useState(seed.project);
  const [version, setVersion] = useState('');
  const [artifact, setArtifact] = useState(seed.artifact);
  const [workflowPreview, setWorkflowPreview] = useState(null);
  const [liveDataPreview, setLiveDataPreview] = useState(null);
  const [canvasZoom, setCanvasZoom] = useState(1);
  const [settings, setSettings] = useState(() => readPageCache('studio-settings', null));
  const [dialog, setDialog] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [canvasMat, setCanvasMat] = useState('grid');
  const [canvasTab, setCanvasTab] = useState('preview'); // 'preview' | 'review' | 'revise'
  const [visionRefine, setVisionRefine] = useState(true);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [copiedSvg, setCopiedSvg] = useState(false);
  const [destination, setDestination] = useState(() => (seed.project && ideas.some(item => item.id === seed.project.draft.ideaId) ? seed.project.draft.ideaId : ''));
  const [figureFormat, setFigureFormat] = useState('svg');
  const drafts = useSyncExternalStore(draftStore.subscribe, draftStore.getSnapshot);
  const [historyVisible, setHistoryVisible] = useState(false);
  const [previousAnswers, setPreviousAnswers] = useState({});
  const [failedRead, setFailedRead] = useState('');
  const [retry, setRetry] = useState(0);
  const [artifactRetry, setArtifactRetry] = useState(0);
  const [busy, setBusy] = useState('');
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [studioSurface, setStudioSurface] = useState(() => safeGet('sparkseed.studio.surface') === 'drawio' ? 'drawio' : 'ai');
  const [draftPreviewProject, setDraftPreviewProject] = useState(null);
  const [preferLiveData, setPreferLiveData] = useState(true);
  const previewToggle = useRef(null);
  const promptInput = useRef(null);
  const canvas = useRef(null);
  const activeProject = useRef(seed.activeId);
  useEffect(() => { if (shelf) writePageCache('studio-shelf', shelf); }, [shelf]);
  useEffect(() => { if (settings) writePageCache('studio-settings', settings); }, [settings]);
  useEffect(() => { if (project) writePageCache('studio-project', project); }, [project]);
  useEffect(() => { if (artifact) writePageCache('studio-artifact', artifact); }, [artifact]);
  const copyTimer = useRef(null);
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);

  const saveState = drafts[activeId];
  const current = project?.id === activeId ? { ...project, draft: saveState?.draft || project.draft } : null;
  const mode = current && (current.draft.type === 'slides' ? 'slides' : 'figure');
  const pictureType = pictureTypeOf(current?.draft);
  const activeCreationType = mode === 'slides' ? 'slides' : pictureType;
  const pictureWorkflow = pictureWorkflowOf(current?.draft.pictureWorkflow) ||
    (pictureType === 'data' || pictureType === 'flow' ||
      current?.draft.type === 'image' && pictureType === 'illustration' && settings?.imageMode === 'minimax' ? 'hybrid' : 'agent');
  const flow = pictureType === 'flow';
  const conceptVisible = pictureType === 'concept';
  const illustration = mode === 'figure' && pictureType === 'illustration';
  const conceptEngine = pictureWorkflow === 'agent' ? 'agent' : 'gpt';
  const materialKey = flow && (current?.draft.figure?.kind !== 'diagram' || current?.draft.flowFigure) ? 'flowFigure' : 'figure';
  const material = current?.draft[materialKey] || (flow ? { kind: 'diagram' } : undefined);
  const promptKey = mode === 'slides' ? 'slidesPrompt' : 'imagePrompt';
  const prompt = current?.draft[promptKey] ?? current?.draft.prompt ?? '';
  const versions = (current?.versions || []).filter(item => mode === 'figure' ? item.type !== 'slides' : item.type === mode);
  const versionId = versions.find(item => item.id === version)?.id || versions[0]?.id;
  const flowWorkspace = mode === 'figure' && flow && !current?.archived;
  const viewingHistory = flowWorkspace && historyVisible;
  const draftPreview = !viewingHistory && mode === 'figure' && flow && workflowPreview?.projectId === activeId ? workflowPreview : null;
  const showDraftPreview = Boolean(draftPreview && draftPreviewProject === activeId);
  const showLiveData = Boolean(pictureType === 'data' && mode === 'figure' && liveDataPreview && (preferLiveData || !versionId));
  const selectedArtifact = !showDraftPreview && !showLiveData && versionId && artifact?.id === versionId ? artifact : null;
  const revision = current?.draft.revisions?.[versionId] || '';
  const showResults = true;
  const saveLabel = saveState?.status === 'saving' ? '正在保存…' : saveState?.status === 'error' ? '保存失败 · 输入已保留' : '草稿已保存';
  const destinationAvailable = !destination || ideas.some(item => item.id === destination);
  const versionDate = versions.find(item => item.id === versionId)?.created;
  const generating = shelf?.generating || '';
  const generationLocked = Boolean(busy || generating);
  const hasIdea = Boolean(current?.draft.ideaId && ideas.some(item => item.id === current.draft.ideaId));
  const figureBrief = current?.draft.figureBrief || {};
  const briefComplete = figureBriefComplete(figureBrief);
  const figureProject = mode === 'figure';
  const figureTitle = current?.draft.figure?.title || '';
  const generatingHere = generating === activeId && Boolean(activeId) || busy === 'generate';
  const copy = promptCopy[illustration ? 'image' : mode];
  const emptyHint = illustration ? promptCopy.image.empty
    : mode === 'slides' ? promptCopy.slides.empty
    : pictureType === 'flow' ? '暂无流程图'
    : pictureType === 'concept' ? '暂无示意图'
    : pictureType === 'data' ? '暂无数据图'
    : copy.empty;
  const draftBrief = String(
    mode === 'slides' || illustration ? prompt || ''
      : pictureType === 'flow' ? current?.draft.flowPrompt || ''
        : pictureType === 'concept' ? current?.draft.concept || ''
          : '',
  ).trim();

  useEffect(() => {
    let active = true;
    void Promise.all([api.listStudioProjects(), api.getStudioSettings()]).then(([result, config]) => {
      if (!active) return;
      setShelf(result);
      setSettings(config);
      activeProject.current = openingProject(result);
      setActiveId(activeProject.current);
    }, failure => { if (active) { setFailedRead('initial'); notify.error(errorText(failure) || '读取制图项目失败'); } });
    return () => { active = false; };
  }, [retry]);

  useEffect(() => {
    if (!activeId) return;
    let active = true;
    void api.getStudioProject(activeId).then(result => {
      if (!active) return;
      setProject(result);
      setFailedRead('');
      setDestination(ideas.some(item => item.id === result.draft.ideaId) ? result.draft.ideaId : '');
    }, failure => { if (active) { setFailedRead('project'); notify.error(errorText(failure) || '读取项目详情失败'); } });
    return () => { active = false; };
  }, [activeId, retry]);

  useEffect(() => {
    if (!versionId) {
      setArtifact(null);
      return;
    }
    let active = true;
    void api.getStudioArtifact(versionId).then(result => {
      if (active) {
        setArtifact(result);
        setFailedRead(result ? '' : 'artifact');
      }
    }, failure => { if (active) { setFailedRead('artifact'); notify.error(errorText(failure) || '读取作品版本失败'); } });
    return () => { active = false; };
  }, [versionId, artifactRetry]);

  const canReviewTab = Boolean(selectedArtifact && (selectedArtifact.figure || selectedArtifact.concept));
  const canReviseTab = Boolean(!expanded && !current?.archived && figureProject &&
    (selectedArtifact?.concept && (settings?.hasGptImage || settings?.hasImage) ||
      selectedArtifact?.figure && selectedArtifact.figure.engine !== 'assembly' && settings?.figureAgent));
  useEffect(() => {
    if (canvasTab === 'review' && !canReviewTab) setCanvasTab('preview');
    else if (canvasTab === 'revise' && !canReviseTab) setCanvasTab('preview');
  }, [canvasTab, canReviewTab, canReviseTab]);

  useEffect(() => {
    let active = true;
    const unsubscribe = api.onStudioChanged(() => {
      void api.listStudioProjects().then(result => { if (active) setShelf(result); },
        failure => { if (active) notify.error(errorText(failure) || '刷新项目列表失败'); });
      if (activeId) void api.getStudioProject(activeId).then(result => {
        if (active) setProject(previous => previous?.id === result.id ? { ...previous, versions: result.versions } : previous);
      }, failure => { if (active) notify.error(errorText(failure) || '刷新项目版本失败'); });
    });
    return () => { active = false; unsubscribe(); };
  }, [activeId]);

  function choose(id) {
    if (id === activeProject.current) return;
    activeProject.current = id;
    setActiveId(id);
    setProjectMenuOpen(false);
    setVersion('');
    setArtifact(null);
    setWorkflowPreview(null);
    setLiveDataPreview(null);
    setDraftPreviewProject(null);
    setPreferLiveData(true);
    setCanvasZoom(1);
    setCanvasTab('preview');
    setIntakeOpen(false);
    setExpanded(false);
    setHistoryVisible(false);
    setPreviousAnswers({});
    setFailedRead('');
    setFigureFormat('svg');
    if (id) safeSet(storedProject, id);
  }

  async function run(action, operation) {
    if (busy) return;
    setBusy(action);
    try { await operation(); }
    catch (failure) {
      const msg = errorText(failure);
      if (msg) notify.error(msg);
    }
    finally { setBusy(''); }
  }

  function showPreview(value) {
    setExpanded(value);
    requestAnimationFrame(() => (value ? previewToggle : promptInput.current ? promptInput : previewToggle).current?.focus({ preventScroll: true }));
  }

  function edit(change) {
    const id = current.id;
    const draft = { ...(draftStore.getSnapshot()[id]?.draft || current.draft), ...change };
    draftStore.update(id, draft);
  }

  function setRevision(value) {
    edit({ revisions: { ...current.draft.revisions, [versionId]: value } });
  }

  async function saveBeforeAction() {
    if (!await draftStore.flush(activeId)) throw new Error('草稿尚未保存，请先重试保存再继续。');
  }

  function choosePicture(type) {
    const changes = type === 'slides' ? { type: 'slides' } : { type: 'figure', pictureType: type };
    setVersion('');
    setCanvasTab('preview');
    setPreferLiveData(type === 'data');
    setHistoryVisible(false);
    setFailedRead('');
    if (type === 'data' && current.draft.figure?.kind === 'diagram') {
      changes.flowFigure = current.draft.flowFigure || current.draft.figure;
      changes.figure = normalizeFigureDraft();
    }
    edit(changes);
  }

  function generate(variant, revise = false, engine) {
    void run('generate', async () => {
      await saveBeforeAction();
      const result = await api.generateStudio({
        ...current.draft,
        prompt,
        type: variant || (illustration ? 'image' : mode),
        pictureWorkflow: mode === 'figure' ? pictureWorkflow : undefined,
        engine,
        visionRefine,
        ...(flow && !revise ? { figure: material, conceptLayout: overviewDetailLayout } : {}),
        ...(revise ? {
          revision,
          referenceId: selectedArtifact?.id,
          ...(selectedArtifact?.figure ? { figure: selectedArtifact.figure.specification, concept: selectedArtifact.figure.concept } : {}),
        } : {}),
        projectId: activeId,
        ideaId: !variant && hasIdea ? current.draft.ideaId : '',
      });
      if (activeProject.current !== activeId) return;
      if (!result) { notify.info('已停止生成'); return; }
      const saved = await api.getStudioProject(activeId);
      if (activeProject.current !== activeId) return;
      setArtifact(result);
      setPreferLiveData(false);
      setCanvasTab('preview');
      setFailedRead('');
      setProject(previous => previous?.id === activeId ? { ...previous, versions: saved.versions } : previous);
      setVersion('');
      if (revise) setRevision('');
      setDestination(hasIdea ? current.draft.ideaId : '');
      if (result.figure?.fallback || result.figure?.qualityFallback) {
        const reason = result.figure.fallbackReason || result.figure.qualityFallbackReason || '模型绘制未能达标，已自动回退为本地合规矢量图。';
        notify.error(reason);
      } else if (result.figure || result.concept) {
        notify.success('作品已生成并保存');
        requestAnimationFrame(() => canvas.current?.scrollIntoView({ block: 'start' }));
      } else {
        notify.success(mode === 'slides' ? '演示文稿已生成' : '作品已生成');
        showPreview(true);
      }
    });
  }

  async function assembleFlow(input) {
    await saveBeforeAction();
    const result = await api.flowAssembly(activeId, input);
    if (!result || activeProject.current !== activeId) return result;
    if (!result.artifact) {
      if (result.flow) {
        setHistoryVisible(false);
        setDraftPreviewProject(activeId);
      }
      return result;
    }
    setDraftPreviewProject(null);
    setHistoryVisible(true);
    const saved = await api.getStudioProject(activeId);
    if (activeProject.current !== activeId) return result;
    setProject(previous => previous?.id === activeId ? { ...previous, versions: saved.versions } : previous);
    setArtifact(result.artifact);
    setVersion(result.artifact.id);
    notify.success('流程图已验收并保存');
    requestAnimationFrame(() => canvas.current?.scrollIntoView({ block: 'start' }));
    return result;
  }

  async function startFigure(type = 'data') {
    const id = await api.createStudioProject({
      title: creationTypes[type] + '项目',
      ideaId: defaultIdea,
      ...(type !== 'slides' ? { figure: {} } : {}),
    });
    await api.saveStudioDraft(id, { type: type === 'slides' ? 'slides' : 'figure', pictureType: type === 'slides' ? undefined : type, ideaId: defaultIdea });
    setShelf(await api.listStudioProjects());
    choose(id);
    notify.success(`已创建「${creationTypes[type]}项目」`);
  }

  async function handleQuickDropFiles(files) {
    const file = files?.[0];
    if (!file) return;
    await run('quick-drop', async () => {
      const isJSON = /\.json$/i.test(file.name);
      if (!isJSON && !/\.(csv|tsv|txt)$/i.test(file.name)) {
        throw new Error('请选择 CSV、TSV、TXT 或 Sparkseed 图稿（.json）。');
      }
      if (file.size > FIGURE_MAX_DATA * 6 + 20000) {
        throw new Error('文件太大，请先保留需要绘制的数据。');
      }
      const raw = await file.text();
      const baseTitle = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 60) || '数据图项目';
      let projectTitle = baseTitle;
      let nextDraft;
      if (isJSON) {
        let parsed;
        try { parsed = JSON.parse(raw); } catch { /* handled below */ }
        if (parsed?.format !== 'sparkseed-scientific-figure' || parsed.version !== 1 ||
            typeof parsed.specification?.data !== 'string' || !Object.hasOwn(FIGURE_TYPES, parsed.specification.kind)) {
          throw new Error('请选择由 Sparkseed 导出的科研图稿 JSON。');
        }
        if (parsed.specification.data.length > FIGURE_MAX_DATA) {
          throw new Error('图稿中的数据超出长度上限。');
        }
        const normalized = normalizeFigureDraft(parsed.specification);
        projectTitle = (normalized.title || baseTitle).slice(0, 60);
        if (normalized.kind === 'diagram') {
          nextDraft = { type: 'figure', pictureType: 'flow', flowFigure: normalized, ideaId: defaultIdea };
        } else {
          nextDraft = { type: 'figure', pictureType: 'data', figure: normalized, ideaId: defaultIdea };
        }
      } else {
        if (raw.length > FIGURE_MAX_DATA) throw new Error('文件太大，请先保留需要绘制的数据。');
        if (raw.includes('\uFFFD') || raw.includes('\0')) throw new Error('请将表格另存为 UTF-8 CSV 或 TSV 后再导入。');
        nextDraft = {
          type: 'figure',
          pictureType: 'data',
          figure: normalizeFigureDraft({ kind: 'line', title: baseTitle, data: raw }),
          ideaId: defaultIdea,
        };
      }
      const id = await api.createStudioProject({
        title: projectTitle,
        ideaId: defaultIdea,
        draft: nextDraft,
      });
      setShelf(await api.listStudioProjects());
      choose(id);
      notify.success(`已从「${file.name}」创建数据图项目`);
    });
  }

  function answerFigure(id, value) {
    if (id === 'purpose') {
      const previous = previousAnswers.purpose;
      if (previous && figureBriefKind({ purpose: previous }) !== figureBriefKind({ purpose: value })) {
        setPreviousAnswers({ source: previousAnswers.source, audience: previousAnswers.audience });
      }
    }
    const answers = { ...figureBrief, [id]: value };
    const changes = { figureBrief: answers };
    if (figureBriefComplete(answers)) {
      const suggested = figureBriefKind(answers);
      const kind = flow ? 'diagram' : suggested && suggested !== 'diagram' ? suggested : current.draft.figure?.kind || 'line';
      const sample = answers.source?.selected.includes(2) && !answers.source.selected.some(index => index < 2);
      if (!conceptVisible && !material?.data) {
        const note = answers.uncertainty?.note || answers.emphasis?.note;
        changes[materialKey] = { ...(sample ? figureExample(kind) : material), kind, ...(note ? { caption: note.slice(0, 450) } : {}) };
      }
      if (answers.purpose?.selected.length > 1) notify.info('已按你最先勾选的目标推荐图型，绘图时可切换');
      if (conceptVisible && sample && !current.draft.concept) {
        changes.concept = '示例：绘制研究数据工作流。左侧为「数据采集」，中间为「数据质检」，右侧为「结果汇总」。只用箭头表达先后顺序，不展示数值。';
      }
    }
    edit(changes);
  }

  function backFigure() {
    const ids = figureBriefQuestions(figureBrief).map(round => round.id);
    const answers = { ...figureBrief };
    const last = ids.findLast(id => answers[id]);
    if (!last) return;
    const savedAnswer = answers[last];
    setPreviousAnswers(previous => ({ ...previous, [last]: savedAnswer }));
    delete answers[last];
    edit({ figureBrief: answers });
  }

  const rasterVersions = current?.versions.filter(item => item.raster) || [];
  const imageProvider = (illustration || conceptVisible) && pictureWorkflow === 'hybrid';
  const minimaxReady = settings?.hasImageKey && settings?.capabilities?.minimax?.imageApi !== false;
  const openaiReady = settings?.hasGptImage && settings?.capabilities?.openai?.imageApi !== false;
  const rasterProvider = settings?.imageMode === 'minimax' ? (minimaxReady ? 'MiniMax' : '') :
    openaiReady ? 'GPT Image' : minimaxReady ? 'MiniMax' : '';
  const canGenerate = Boolean(imageProvider && rasterProvider || settings?.figureAgent);
  const generatorLabel = imageProvider && rasterProvider ? rasterProvider : settings?.figureAgent;
  const outputHint = imageProvider && !rasterProvider ? '未连接图片服务' : '';

  return <section className="studio-page" data-mode={mode} data-surface={studioSurface} data-expanded={expanded} aria-label="图文工作台" onKeyDown={event => {
    if (event.key === 'Escape' && expanded) showPreview(false);
  }}>
    <header className="studio-command-bar">
      <div className="studio-command-left">
        {(!current || studioSurface === 'drawio') && <div className="studio-brand-compact">
          <div>
            <h1>科研制图</h1>
          </div>
        </div>}

        <MotionSwitch className="studio-surface-switch segmented-pills" role="group" aria-label="制图方式">
          <button type="button" className="quiet" aria-pressed={studioSurface === 'ai'} onClick={() => {
            setStudioSurface('ai');
            safeSet('sparkseed.studio.surface', 'ai');
          }}>AI 制图</button>
          <button type="button" className="quiet" aria-pressed={studioSurface === 'drawio'} onClick={() => {
            setStudioSurface('drawio');
            safeSet('sparkseed.studio.surface', 'drawio');
          }}>Draw</button>
        </MotionSwitch>

        {studioSurface === 'ai' && <ProjectPicker projects={shelf?.projects || []} activeId={activeId} choose={choose}
          generating={generating} loading={!shelf} create={() => setDialog('create')}
          onDelete={item => { setDeleteTarget(item); setDialog('delete'); }} />}

        {studioSurface === 'ai' && current && <>
          <span className="studio-save-state" data-state={saveState?.status || 'saved'} role="status"
            title={current.archived ? '已归档 · 只读' : saveLabel}>
            {current.archived ? '只读' : saveState?.status === 'saving' ? '保存中' : saveState?.status === 'error' ? '未保存' : '已保存'}
          </span>
          <FloatingPopover
            open={projectMenuOpen}
            onOpenChange={setProjectMenuOpen}
            placement="bottom-end"
            className="studio-project-actions-popover"
            trigger={
              <button type="button" className="quiet icon-label studio-project-menu-trigger" aria-label="项目操作">
                <Icon name="sliders" />项目
              </button>
            }
          >
            {({ close }) => <div className="studio-project-actions">
              <button type="button" className="quiet icon-label" disabled={Boolean(busy)} onClick={() => { close(); setDialog('rename'); }}>
                <Icon name="compose" />重命名项目
              </button>
              <button type="button" className="quiet icon-label" disabled={Boolean(busy) || generating === activeId} onClick={() => {
                close();
                void run('archive', async () => {
                  await saveBeforeAction();
                  await api.archiveStudioProject(activeId, !current.archived);
                  setProject(previous => previous?.id === activeId ? { ...previous, archived: current.archived ? 0 : 1 } : previous);
                  setShelf(await api.listStudioProjects());
                  notify.success(current.archived ? '项目已恢复' : '项目已归档');
                });
              }}>
                <Icon name="layers" />{current.archived ? '恢复项目' : '归档项目'}
              </button>
              <button type="button" className="quiet icon-label studio-delete-link" disabled={Boolean(busy) || generating === activeId}
                onClick={() => { close(); setDeleteTarget(current); setDialog('delete'); }}>
                <Icon name="trash" />删除项目
              </button>
            </div>}
          </FloatingPopover>
        </>}
      </div>

      {studioSurface === 'ai' && current && !current.archived && !expanded && (
        <MotionSwitch className="studio-mode-tabs segmented-pills" role="group" aria-label="作品类型">
          {Object.entries(creationTypes).map(([id, label]) => <button type="button" className="quiet icon-label" key={id}
            aria-pressed={activeCreationType === id} disabled={generationLocked}
            onClick={() => { if (activeCreationType !== id) choosePicture(id); }}>
            <Icon name={creationIcons[id]} />{label}
          </button>)}
        </MotionSwitch>
      )}

      <div className="inline-actions studio-heading-actions">
        {studioSurface === 'ai' && current && !current.archived && <Tooltip content="制图与生成引擎设置" placement="bottom">
          <button type="button" className="quiet studio-model-pill icon-label"
            disabled={!settings} onClick={() => setDialog('settings')}>
            <span className={generatorLabel ? 'connection-dot connected' : 'connection-dot'} aria-hidden="true" />
            <span>{generatorLabel ? generatorLabel : pictureType === 'data' && mode === 'figure' ? '本地绘图引擎' : '连接生成模型'}</span>
          </button>
        </Tooltip>}
        {studioSurface === 'ai' && !current && <Tooltip content="制图与生成引擎设置" placement="bottom">
          <button type="button" className="quiet icon-label" disabled={!settings} onClick={() => setDialog('settings')}>
            <Icon name="preferences" />生成设置
          </button>
        </Tooltip>}
        {studioSurface === 'ai' && flowWorkspace && <Tooltip content={historyVisible ? '返回流程图分块审核' : '查看已保存版本'} placement="bottom">
          <button type="button" className="quiet icon-label" aria-pressed={historyVisible} onClick={() => {
            setHistoryVisible(!historyVisible);
            setCanvasTab('preview');
            if (historyVisible) setDraftPreviewProject(activeId);
            if (!historyVisible) requestAnimationFrame(() => canvas.current?.scrollIntoView({ block: 'start' }));
          }}>
            <Icon name="history" />{historyVisible ? '返回分块审核' : <>版本 · <MetricNumber value={versions.length} /></>}
          </button>
        </Tooltip>}
      </div>
    </header>

    {(dialog === 'settings' || dialog === 'image-settings') && <StudioSettings config={settings} entries={entries}
      imageContext={dialog === 'image-settings' ? conceptVisible ? 'concept' : 'illustration' : null}
      openAgents={openAgents ? () => { setDialog(''); openAgents(); } : undefined}
      close={() => setDialog('')}
      save={value => {
        setSettings(value);
        setDialog('');
      }} />}

    {(dialog === 'create' || dialog === 'rename') && <ProjectName project={dialog === 'rename' ? current : null}
      close={() => setDialog('')}
      save={async (name, kind = 'data') => {
        if (dialog === 'create') {
          const id = await api.createStudioProject({
            title: name,
            ideaId: defaultIdea,
            draft: kind === 'slides' ? { type: 'slides' } : { type: 'figure', pictureType: kind, ...(kind === 'data' ? { figure: figureExample('line') } : {}) },
          });
          setShelf(await api.listStudioProjects());
          choose(id);
          notify.success(`已创建项目「${name}」`);
        } else {
          await api.renameStudioProject(activeId, name);
          setProject(previous => previous?.id === activeId ? { ...previous, title: name } : previous);
          setShelf(await api.listStudioProjects());
          notify.success(`项目已重命名为「${name}」`);
        }
        setDialog('');
      }} />}

    {dialog === 'delete' && (deleteTarget || current) && (() => {
      const target = deleteTarget || current;
      return <DeleteProject project={target} close={() => { setDialog(''); setDeleteTarget(null); }} remove={async () => {
        if (target.id === activeProject.current) {
          try { await saveBeforeAction(); } catch { /* don't block deleting a broken/unwanted project */ }
        }
        const result = await api.removeStudioProject(target.id);
        setShelf(result);
        if (activeProject.current === target.id) choose(result.projects.find(item => !item.archived)?.id || result.projects[0]?.id || '');
        setDialog('');
        setDeleteTarget(null);
        notify.success(`已删除项目「${target.title}」`);
      }} />;
    })()}

    {studioSurface === 'drawio' ? <StudioDrawio /> : <div className="studio-layout">
      <div
        className={current && !current.archived && !expanded ? 'studio-work ant-grid-24' : 'studio-work'}
        data-mode={mode}
        data-flow={flowWorkspace}
        data-history={historyVisible}
        data-layout={current && !current.archived && !expanded ? 'editor' : 'single'}
      >
        {current ? <>
          {saveState?.status === 'error' && <div className="studio-feedback studio-save-error" role="alert">
            <span>草稿未写入磁盘：{errorText(saveState.error)}。输入仍保留在本窗口。</span>
            <button type="button" className="quiet" onClick={() => draftStore.update(activeId, current.draft)}>重试保存</button>
          </div>}

          <div className="studio-editor-column col-span-10" hidden={current.archived || expanded}>
            {!expanded && !current.archived && mode === 'figure' && !(pictureType === 'data' && pictureWorkflow === 'hybrid') && (
              <SuperAgentBar
                settings={settings}
                entries={entries}
                active={generatingHere}
                isLocalData={false}
                visionRefine={visionRefine}
                onToggleVisionRefine={setVisionRefine}
                artifact={selectedArtifact}
                onConfigure={() => setDialog(imageProvider ? 'image-settings' : 'settings')}
                onCancel={() => void api.cancelStudio().catch(() => {})}
              />
            )}
            {!expanded && !current.archived && figureProject && !illustration &&
              <section className="studio-glass figure-workflow" aria-label="科研绘图编辑器">
                <div className="studio-spec-bar">
                  <label className="figure-shared-title">
                    <span className="visually-hidden">图稿标题</span>
                    <input value={conceptVisible ? figureTitle : material?.title || ''} maxLength={FIGURE_TEXT_LIMITS.title}
                      placeholder="图稿标题" disabled={generationLocked}
                      onChange={event => edit({
                        [conceptVisible ? 'figure' : materialKey]: {
                          ...normalizeFigureDraft(conceptVisible ? current.draft.figure : material),
                          title: event.target.value,
                        },
                      })} />
                  </label>
                  {!flow && (conceptVisible || illustration) && <select className="studio-compact-select" aria-label="输出方式"
                    value={pictureWorkflow} disabled={generationLocked}
                    onChange={event => edit({ pictureWorkflow: event.target.value })}>
                    <option value="agent">可编辑 SVG</option>
                    <option value="hybrid">图片模型</option>
                  </select>}
                  {pictureType === 'data' && <select className="studio-compact-select" aria-label="绘图引擎"
                    value={pictureWorkflow} disabled={generationLocked}
                    onChange={event => edit({ pictureWorkflow: event.target.value })}>
                    <option value="hybrid">本机渲染</option>
                    <option value="agent">Agent 绘图</option>
                  </select>}
                  <button type="button" className="quiet filter-pill icon-label" aria-pressed={intakeOpen}
                    onClick={() => setIntakeOpen(v => !v)}>
                    {briefComplete ? <><Icon name="check" />绘图需求</> : '绘图需求'}
                  </button>
                </div>
                {outputHint && <p className="studio-route-hint">{outputHint}</p>}

                {intakeOpen && <div className="studio-intake-drawer">
                  {briefComplete ? <>
                    <BriefSummary record={figureBriefRecord(figureBrief, { includeSkipped: true })} />
                    <button type="button" className="quiet" disabled={generationLocked} onClick={() => {
                      setPreviousAnswers(figureBrief);
                      edit({ figureBrief: {} });
                    }}>重新填写需求</button>
                  </> : <FigureIntake key={activeId} answers={figureBrief} previous={previousAnswers}
                    answer={answerFigure} back={backFigure} disabled={generationLocked} />}
                  <details className="figure-requirements">
                    <summary>绘图技能（{builtInFigureSkills.length}）</summary>
                    <ul className="figure-skill-list">{builtInFigureSkills.map(skill => <li key={skill.name}>
                      <button type="button" className="quiet icon-label"
                        onClick={() => void api.openSourceLink(skill.source).catch(failure => notify.error(errorText(failure) || '打开链接失败'))}>
                        {skill.name}<Icon name="external" />
                      </button>
                    </li>)}</ul>
                  </details>
                </div>}

                {flow ? <FlowAssembly key={activeId} projectId={activeId} draft={current.draft} material={material}
                  edit={changes => {
                    if (Object.hasOwn(changes, 'data')) edit({ [materialKey]: { ...material, data: changes.data } });
                    else edit(changes);
                  }}
                  locked={generationLocked} model={settings?.figureAgent} openSettings={() => setDialog('settings')}
                  cancel={() => void api.cancelStudio().catch(() => {})} act={assembleFlow} onPreview={setWorkflowPreview} />
                : conceptVisible ? <FigureConcept draft={current.draft.concept || ''} change={concept => edit({ concept })}
                  layout={current.draft.conceptLayout} setLayout={conceptLayout => edit({ conceptLayout })}
                  engine={conceptEngine} enabled={canGenerate} providerLabel={generatorLabel}
                  openSettings={() => setDialog(conceptEngine === 'gpt' ? 'image-settings' : 'settings')} active={generatingHere}
                  locked={generationLocked} cancel={() => void api.cancelStudio().catch(() => {})}
                  generate={() => generate(conceptEngine === 'gpt' ? 'concept' : 'concept-vector')}
                  useSteps={((current.draft.flowFigure || (current.draft.figure?.kind === 'diagram' ? current.draft.figure : null))?.data || '').trim()
                    ? () => edit({ concept: (current.draft.flowFigure || current.draft.figure).data.slice(0, 3000) })
                    : null} />
                : <FigureEditor key={activeId + pictureType} figure={material} change={figure => {
                    if (pictureType === 'data' && versions.length) setPreferLiveData(true);
                    edit({ [materialKey]: figure });
                  }}
                  workflow={pictureWorkflow} flow={flow} canDraftImage={settings?.hasGptImage}
                  splitFlow={flow && settings?.figureAgent ? api.splitStudioFlow : null}
                  flowPrompt={current.draft.flowPrompt} setFlowPrompt={flowPrompt => edit({ flowPrompt })}
                  flowRequirements={current.draft.flowRequirements} flowConstraints={current.draft.flowConstraints} changeFlowNeeds={edit}
                  flowReferenceId={current.draft.flowReferenceId || 'auto'} setFlowReferenceId={flowReferenceId => edit({ flowReferenceId })}
                  generate={engine => generate(undefined, false, engine)}
                  onLivePreview={pictureType === 'data' ? setLiveDataPreview : undefined}
                  model={settings?.figureAgent} openSettings={() => setDialog('settings')} busy={generatingHere}
                  cancel={() => void api.cancelStudio().catch(() => {})} disabled={generationLocked}
                  review={settings?.canReviewFigure && briefComplete ? () => api.reviewStudioFigure({ ...current.draft, figure: material }) : null} />}
              </section>}

            {!expanded && !current.archived && (!figureProject || illustration) && <form className="studio-prompt studio-glass studio-composer" onSubmit={event => {
              event.preventDefault();
              if (!generationLocked && canGenerate && (prompt.trim() || hasIdea)) generate();
            }}>
              <div className="studio-prompt-heading">
                <h3><Icon name={modeIcon[mode]} />{copy.heading}</h3>
              </div>
              <div className="studio-composer-label">
                <label htmlFor="studio-prompt-input">{copy.label}</label>
                {!prompt.trim() && <button type="button" className="quiet" disabled={generationLocked} onClick={() => {
                  edit({ [promptKey]: copy.sample });
                  promptInput.current?.focus();
                }}>示例</button>}
              </div>
              <textarea id="studio-prompt-input" ref={promptInput} value={prompt} maxLength={3000} rows={illustration ? 6 : 5}
                disabled={generationLocked} onChange={event => edit({ [promptKey]: event.target.value })}
                placeholder={copy.placeholder} />
              <div className="studio-input-meta"><span>{saveLabel}</span><span>{prompt.length} / 3000</span></div>
              <div className="studio-composer-sources">
                <label>思辨
                  <select value={current.draft.ideaId || ''} disabled={generationLocked} onChange={event => edit({ ideaId: event.target.value })}>
                    <IdeaOptions ideas={ideas} selected={current.draft.ideaId || ''} empty="无" />
                  </select>
                </label>
                {current.draft.type === 'slides' && !!rasterVersions.length && <label>封面
                  <select value={current.draft.coverId || ''} disabled={generationLocked} onChange={event => edit({ coverId: event.target.value })}>
                    <option value="">无</option>
                    {rasterVersions.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                  </select>
                </label>}
              </div>
              <div className="studio-composer-footer">
                <button type="button" className="quiet icon-label" onClick={() => setDialog(imageProvider ? 'image-settings' : 'settings')}
                  disabled={!settings || generationLocked}>
                  <Icon name="preferences" /><span>{generatorLabel || '生成模型'}</span>
                </button>
                <div className="studio-generate-actions">
                  <button className="primary icon-label" disabled={generationLocked || !canGenerate || (!prompt.trim() && !hasIdea)}>
                    <Icon name="stars" />{generatingHere ? '正在生成…' : copy.action}
                  </button>
                  {(generating === activeId || busy === 'generate') && <button type="button" className="quiet" onClick={() => void api.cancelStudio().catch(() => {})}>停止</button>}
                </div>
              </div>
            </form>}
            {showResults && <button type="button" className="quiet studio-jump-results"
              onClick={() => {
                const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                document.querySelector('.studio-results')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
              }}>查看图面</button>}
          </div>

          <div className={current && !current.archived && !expanded ? 'studio-results col-span-14' : 'studio-results col-span-24'} hidden={!showResults}>
            {(() => {
              const displayArtifact = selectedArtifact || draftPreview || (pictureType === 'data' && mode === 'figure' ? liveDataPreview : null);
              const isLiveOnly = Boolean(!selectedArtifact && !draftPreview && displayArtifact?.live);
              const activeVersionIdx = Math.max(0, versions.findIndex(item => item.id === versionId));
              const fallbackNotice = selectedArtifact?.figure?.fallbackReason || selectedArtifact?.figure?.qualityFallbackReason ||
                (selectedArtifact?.figure?.fallback ? '模型未能完成绘制，当前展示本地兜底矢量图，可检查模型后重试。' : '');
              const suggestedFixes = [
                ...(selectedArtifact?.figure?.visionReview?.fixes || []),
                ...(selectedArtifact?.figure?.visualReview?.issues || []).map(i => i.fix || i.problem).filter(Boolean),
                ...(selectedArtifact?.figure?.suggestions?.checks || []),
              ].filter(Boolean);
              const effectiveFormat = figureFormat === 'zip' && !selectedArtifact?.figure?.designBrief ? 'svg'
                : figureFormat === 'd2' && !Array.isArray(selectedArtifact?.figure?.flowPlan) ? 'svg'
                : figureFormat;
              const downloadLiveSvg = item => {
                try {
                  const dataUrl = item?.data || '';
                  const raw = dataUrl.includes(';base64,')
                    ? new TextDecoder().decode(Uint8Array.from(atob(dataUrl.split(';base64,')[1]), c => c.charCodeAt(0)))
                    : decodeURIComponent(dataUrl.split(',')[1] || '');
                  const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const safeName = (item?.title || 'sparkseed-figure').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${safeName}.svg`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                  notify.success(`已导出 ${safeName}.svg`);
                } catch {
                  notify.error('导出 SVG 失败，请重试');
                }
              };
              const copySvgText = async dataUrl => {
                try {
                  const raw = dataUrl.includes(';base64,')
                    ? new TextDecoder().decode(Uint8Array.from(atob(dataUrl.split(';base64,')[1]), c => c.charCodeAt(0)))
                    : decodeURIComponent(dataUrl.split(',')[1] || '');
                  await navigator.clipboard.writeText(raw);
                  setCopiedSvg(true);
                  notify.copied('已复制 SVG 源码');
                  if (copyTimer.current) clearTimeout(copyTimer.current);
                  copyTimer.current = setTimeout(() => setCopiedSvg(false), 1600);
                } catch { notify.error('复制 SVG 失败'); }
              };
              return <section className="studio-canvas studio-glass" data-filled={Boolean(displayArtifact)} ref={canvas} aria-label="作品预览">
              <header className="studio-canvas-heading">
                <MotionSwitch className="studio-canvas-tabs segmented-pills" role="tablist" aria-label="画布视图">
                  <button type="button" role="tab" aria-selected={canvasTab === 'preview'} onClick={() => setCanvasTab('preview')}>
                    {viewingHistory ? '已保存版本' : isLiveOnly ? '实时预览' : !selectedArtifact && draftPreview ? draftPreview.title : copy.preview}
                  </button>
                  {canReviewTab && (
                    <button type="button" role="tab" aria-selected={canvasTab === 'review'} onClick={() => setCanvasTab('review')}>
                      质检与依据
                    </button>
                  )}
                  {canReviseTab && (
                    <button type="button" role="tab" aria-selected={canvasTab === 'revise'} onClick={() => setCanvasTab('revise')}>
                      版本迭代
                    </button>
                  )}
                </MotionSwitch>
                <div className="studio-canvas-tools">
                  {canvasTab === 'preview' && displayArtifact && <div className="studio-zoom-bar" role="group" aria-label="画布缩放">
                    <Tooltip content="缩小画布" placement="bottom">
                      <button type="button" className="quiet icon-only-btn" aria-label="缩小画布" disabled={canvasZoom <= 0.5}
                        onClick={() => setCanvasZoom(z => Math.max(0.5, +(z - 0.25).toFixed(2)))}>
                        <Icon name="minus" />
                      </button>
                    </Tooltip>
                    <Tooltip content="重置缩放为 100%" placement="bottom">
                      <button type="button" className="quiet studio-zoom-readout" aria-label={`当前缩放 ${Math.round(canvasZoom * 100)}%，重置为 100%`} onClick={() => setCanvasZoom(1)}>
                        <MetricNumber value={Math.round(canvasZoom * 100)} suffix="%" />
                      </button>
                    </Tooltip>
                    <Tooltip content="放大画布" placement="bottom">
                      <button type="button" className="quiet icon-only-btn" aria-label="放大画布" disabled={canvasZoom >= 2}
                        onClick={() => setCanvasZoom(z => Math.min(2, +(z + 0.25).toFixed(2)))}>
                        <Icon name="plus" />
                      </button>
                    </Tooltip>
                  </div>}
                  {canvasTab === 'preview' && <div className="studio-mat-switch" role="group" aria-label="画布底色">
                    {[['grid', '网格'], ['paper', '白底'], ['dark', '深色']].map(([id, label]) =>
                      <button key={id} type="button" className="quiet" aria-pressed={canvasMat === id}
                        onClick={() => setCanvasMat(id)}>{label}</button>)}
                  </div>}
                  {!!versions.length && <label className="studio-version">
                    <span className="visually-hidden">历史版本</span>
                    <select value={showDraftPreview ? '__draft__' : showLiveData ? '__live__' : versionId || ''} disabled={generatingHere} onChange={event => {
                      const id = event.target.value;
                      setDraftPreviewProject(id === '__draft__' ? activeId : null);
                      setPreferLiveData(id === '__live__');
                      setFailedRead('');
                      if (id !== '__draft__' && id !== '__live__') setVersion(id);
                    }}>
                      {draftPreview && <option value="__draft__">当前流程草稿</option>}
                      {pictureType === 'data' && mode === 'figure' && liveDataPreview && <option value="__live__">实时表格预览（未保存）</option>}
                      {versions.map((item, index) => <option key={item.id} value={item.id}>
                        {'V' + (versions.length - index) + ' · ' + versionLabel[item.type] + ' · ' + item.title}
                      </option>)}
                    </select>
                  </label>}
                  {displayArtifact && <Tooltip content={expanded ? '恢复双栏布局' : '全宽画布预览'} placement="bottom">
                    <button ref={previewToggle} type="button" className="quiet icon-label"
                      aria-expanded={expanded} onClick={() => { setCanvasTab('preview'); showPreview(!expanded); }}>
                      <Icon name={expanded ? 'minimize' : 'maximize'} />{expanded ? '恢复双栏' : '全宽'}
                    </button>
                  </Tooltip>}
                </div>
                {generatingHere && selectedArtifact && <span className="status-pill" data-status="running" role="status">正在渲染…</span>}
              </header>

              <div className="studio-canvas-body">
                {fallbackNotice && canvasTab === 'preview' && <div className="studio-fallback-banner" role="alert">
                  <Icon name="warning" />
                  <span>{fallbackNotice}</span>
                </div>}

                {canvasTab === 'preview' && <div className="studio-stage" data-mat={canvasMat} aria-busy={generatingHere}>
                  {viewingHistory && versions.length === 0
                    ? <div className="studio-stage-empty" role="status">
                        <span className="studio-stage-symbol"><Icon name="history" /></span>
                        <p>暂无版本</p>
                      </div>
                    : displayArtifact
                    ? <div className="studio-stage-zoom" style={{ '--studio-zoom': canvasZoom }}>
                        <ArtifactPreview key={displayArtifact.id} artifact={displayArtifact} filmstrip={mode === 'slides'} allowZoom />
                      </div>
                    : versionId && failedRead !== 'artifact' ? <PageSkeleton variant="canvas" label="正在准备作品" rows={1} />
                    : <div className="studio-stage-empty">
                          {!versionId && !generatingHere ? <PreviewPlaceholder mode={mode} pictureType={illustration ? 'illustration' : pictureType} /> :
                            <span className="studio-stage-symbol"><Icon name={generatingHere ? 'layers' : modeIcon[mode]} /></span>}
                          <p>{failedRead === 'artifact' ? '无法读取此作品版本' : generatingHere ? <AnimatedShinyText>正在绘制…</AnimatedShinyText> : '画布'}</p>
                          {failedRead === 'artifact' && <button type="button" onClick={() => {
                            setFailedRead(''); setArtifactRetry(value => value + 1);
                          }}>重试加载</button>}
                          {!versionId && !generatingHere && <small>{emptyHint}</small>}
                          {!versionId && !generatingHere && draftBrief && <div className="studio-draft-brief">
                            <strong>当前草稿</strong>
                            <p>{draftBrief.length > 280 ? draftBrief.slice(0, 280) + '…' : draftBrief}</p>
                          </div>}
                        </div>}
                </div>}

                {canvasTab === 'review' && selectedArtifact?.figure && <div className="studio-canvas-subpanel figure-saved-review">
                  {suggestedFixes.length > 0 && canReviseTab && <div className="studio-review-actionbar">
                    <span>检测到 {suggestedFixes.length} 条可应用的修订建议</span>
                    <button type="button" onClick={() => {
                      setRevision(suggestedFixes.slice(0, 6).join('；'));
                      setCanvasTab('revise');
                    }}>填入修订意见</button>
                  </div>}
                  {selectedArtifact.figure.superAgentTrace?.length > 0 && <div className="figure-review superagent-trace-card">
                    <strong>执行轨迹</strong>
                    <ol className="superagent-trace-list">
                      {selectedArtifact.figure.superAgentTrace.map(step => <li key={step.role} data-status={step.status}>
                        <span className="trace-role">{step.label}</span>
                        <span className="trace-detail">{step.detail}</span>
                      </li>)}
                    </ol>
                  </div>}
                  {selectedArtifact.figure.visionReview && <div className="figure-review">
                    <strong>
                      视觉复核
                      {selectedArtifact.figure.visionReview.score != null ? ` · ${selectedArtifact.figure.visionReview.score}/10` : ''}
                      {selectedArtifact.figure.visionReview.refined ? ` · 已自动精修 ${selectedArtifact.figure.visionReview.rounds} 轮` : ''}
                    </strong>
                    {selectedArtifact.figure.visionReview.valid
                      ? <p className="muted">视觉复核通过</p>
                      : <ul>{(selectedArtifact.figure.visionReview.issues || []).map((issue, idx) =>
                          <li key={idx}>{issue}{selectedArtifact.figure.visionReview.fixes?.[idx] ? ` → ${selectedArtifact.figure.visionReview.fixes[idx]}` : ''}</li>)}</ul>}
                  </div>}
                  <FigureReview result={selectedArtifact.figure} />
                  {selectedArtifact.figure.structure && <p className="muted">
                    结构检查：{selectedArtifact.figure.structure.stages} 个阶段，{selectedArtifact.figure.structure.nodes} 个节点，
                    {selectedArtifact.figure.structure.links} 条阶段内连线。
                    {selectedArtifact.figure.structure.isolated.length
                      ? ` ${selectedArtifact.figure.structure.isolated.length} 个节点缺少阶段内连线。` : ' 节点连接完整。'}
                  </p>}
                  {selectedArtifact.figure.flowLayout && <p className="muted">
                    自动布局：{selectedArtifact.figure.flowLayout.name} {selectedArtifact.figure.flowLayout.version} · 分层排列与连线路由
                  </p>}
                  {selectedArtifact.figure.visualReview?.issues?.length > 0 && <div className="figure-review">
                    <strong>视觉复核记录</strong>
                    <ul>{selectedArtifact.figure.visualReview.issues.map((issue, index) =>
                      <li key={index}>{issue.location} · {issue.problem}{issue.fix ? ` 建议：${issue.fix}` : ''}</li>)}</ul>
                  </div>}
                  {selectedArtifact.figure.designBrief && !selectedArtifact.figure.visualReview &&
                    <p className="muted">暂无视觉复核</p>}
                  {selectedArtifact.figure.engine === 'local' && <p className="muted">本机绘制</p>}
                  {selectedArtifact.figure.engine === 'assembly' && <div className="figure-review">
                    <strong>素材与论文依据</strong>
                    <ol>{(selectedArtifact.figure.assembly?.materials || []).map((item, index) => <li key={item.id || index}>
                      <span>{selectedArtifact.figure.assembly?.blocks?.[index]?.label || `模块 ${index + 1}`} · {item.kind === 'paper' ? '论文截取' : 'Agent 绘制'}</span>
                      {(item.citation?.title || item.citation?.location) && <p>{[item.citation?.title, item.citation?.location].filter(Boolean).join(' · ')}</p>}
                      {item.citation?.quote && <blockquote>{item.citation.quote}</blockquote>}
                    </li>)}</ol>
                  </div>}
                  {selectedArtifact.figure.designBrief && selectedArtifact.figure.engine !== 'assembly' && (() => {
                    const design = selectedArtifact.figure.designBrief;
                    const saved = current.draft.flowStyleVersion === selectedArtifact.id;
                    return <div className="figure-review">
                      <strong>绘图提示词与参考插图</strong>
                      {design.purpose && <p>{design.purpose}</p>}
                      {design.visualDraft && <p className="muted">{design.visualDraft.provider} · 构图草案</p>}
                      {design.composition && <details>
                        <summary>查看全图构图</summary>
                        <p>{design.composition.aspect}</p>
                        <p>{design.composition.readingOrder}</p>
                        <ul>{design.composition.zones.map((zone, index) => <li key={index}>
                          <strong>{zone.label}</strong> · {zone.width}% 宽 × {zone.height}% 高 · {zone.focus}
                        </li>)}</ul>
                      </details>}
                      {design.prompt && <p className="flow-design-prompt">{design.prompt}</p>}
                      {selectedArtifact.figure.flowRequirements && <p className="flow-design-prompt">绘图要求 · {selectedArtifact.figure.flowRequirements}</p>}
                      {selectedArtifact.figure.flowConstraints && <p className="flow-design-prompt">硬性约束 · {selectedArtifact.figure.flowConstraints}</p>}
                      {design.checks?.length > 0 && <><strong>成图核对项</strong><ul>{design.checks.map((item, i) => <li key={i}>{item}</li>)}</ul></>}
                      {design.concerns?.length > 0 && <><strong>待确认项</strong><ul>{design.concerns.map((item, i) => <li key={i}>{item}</li>)}</ul></>}
                      {design.error && <p className="muted">{design.error}</p>}
                      {design.styleVersionId && <p className="muted">已复用画风</p>}
                      {design.referenceProfileId && (() => {
                        const profile = getFlowReferenceProfile(design.referenceProfileId);
                        return profile ? <div className="flow-gallery-result">
                          <img src={flowReferencePreviewData(profile.id)} alt="" />
                          <div><strong>构图参考 · {profile.label}</strong><p className="muted">{design.referenceProfile?.reason || profile.description}</p></div>
                        </div> : null;
                      })()}
                      {!design.references?.length && <p className="muted">暂无论文插图</p>}
                      {!!design.references?.length && <div className="flow-reference-grid">
                        {design.references.map((item, index) => <figure key={index}>
                          <img src={item.data} alt={item.label} loading="lazy" />
                          <figcaption>
                            {item.url || item.paperId ? <button type="button" className="quiet" onClick={() => {
                              const opening = item.url ? api.openSourceLink(item.url) : api.openPaper(item.paperId);
                              void opening.catch(failure => notify.error(errorText(failure) || '打开文献失败'));
                            }}>{item.paper} · {item.label}</button> : <span>{item.paper} · {item.label}</span>}
                            <span>{item.used ? '已用于风格分析' : '已检索，未用于风格分析'}</span>
                          </figcaption>
                        </figure>)}
                      </div>}
                      {design.layout && <button type="button" className="quiet" aria-pressed={saved} disabled={generationLocked}
                        onClick={() => edit({ flowStyleVersion: saved ? '' : selectedArtifact.id })}>
                        {saved ? '取消复用此画风' : '在此项目中复用画风'}
                      </button>}
                    </div>;
                  })()}
                  {selectedArtifact.figure.literature && <div className="figure-review">
                    <strong>参考论文</strong>
                    {selectedArtifact.figure.literature.error && <p>{selectedArtifact.figure.literature.error}</p>}
                    {!selectedArtifact.figure.literature.papers.length && <p>暂无参考论文</p>}
                    <ul>{selectedArtifact.figure.literature.papers.map(paper => <li key={paper.id}>
                      {paper.url ? <button type="button" className="quiet" onClick={() => void api.openSourceLink(paper.url).catch(failure => notify.error(errorText(failure) || '打开链接失败'))}>{paper.title || paper.id}</button> : paper.title || paper.id}
                      {' · '}{paper.pages?.length || paper.sections?.length ? '已读取部分正文' : paper.abstract ? '摘要' : '题录'}
                    </li>)}</ul>
                  </div>}
                  {selectedArtifact.figure.evidence && <div className="figure-review flow-evidence">
                    <strong>原文核验 · {selectedArtifact.figure.evidence.verified}/{selectedArtifact.figure.evidence.total}</strong>
                    {selectedArtifact.figure.evidence.error && <p>{selectedArtifact.figure.evidence.error}</p>}
                    <ol>{selectedArtifact.figure.evidence.nodes.map(node => <li key={node.key}>
                      <strong>{node.stage} · {node.label}</strong>
                      {!node.citations.length && <span> · 未找到节点原文</span>}
                      {node.citations.map((citation, index) => <div key={index}>
                        <span>{citation.verified ? '✓ 原文匹配' : `未通过：${citation.reason}`} · </span>
                        {citation.url ? <button type="button" className="quiet" onClick={() => void api.openSourceLink(citation.url).catch(failure => notify.error(errorText(failure) || '打开链接失败'))}>{citation.title || citation.id}</button> : citation.title || citation.id}
                        {citation.location && ` · ${citation.location}`}
                        {citation.quote && <blockquote lang="en">{citation.quote}</blockquote>}
                      </div>)}
                    </li>)}</ol>
                  </div>}
                  {selectedArtifact.figure.engine === 'hybrid' && <p className="muted">本机绘制</p>}
                  {selectedArtifact.figure.suggestions && <div className="figure-review">
                    {selectedArtifact.figure.suggestions.title && <p>建议标题：{selectedArtifact.figure.suggestions.title}</p>}
                    {selectedArtifact.figure.suggestions.caption && <p>建议图注：{selectedArtifact.figure.suggestions.caption}</p>}
                    <ul>{selectedArtifact.figure.suggestions.checks.map((item, index) => <li key={index}>{item}</li>)}</ul>
                  </div>}
                  {selectedArtifact.figure.renderChecks && (() => {
                    const report = selectedArtifact.figure.renderChecks;
                    if (report.unavailable) return <p className="muted">版面检查未完成</p>;
                    return <p className="muted">版面检查：{report.width} × {report.height} px，{report.labels} 个文字标签。
                      {report.clipped ? ` ${report.clipped} 个疑似越界。` : ' 未发现文字越出画布。'}
                      {report.overlaps ? ` ${report.overlaps} 对文字疑似重叠。` : ''}
                      {report.smallLabels ? ` ${report.smallLabels} 个标签在缩略预览中偏小。` : ''}
                      {report.labelStrokeCollisions ? ` ${report.labelStrokeCollisions} 个标签压线。` : ''}
                      {report.edgeObstructions ? ` ${report.edgeObstructions} 条连线穿过其他节点。` : ''}
                      {report.nodeOverlaps ? ` ${report.nodeOverlaps} 对节点疑似重叠。` : ''}
                      {report.emptyPanels ? ` ${report.emptyPanels} 个详图横向留白偏多。` : ''}
                      {report.sampled ? ' 重叠检查覆盖前 250 个可见标签。' : ''}</p>;
                  })()}
                  {selectedArtifact.figure.model && <p className="muted">绘图模型：{selectedArtifact.figure.model}</p>}
                  {selectedArtifact.figure.revision && <p>修改要求：{selectedArtifact.figure.revision}</p>}
                  {selectedArtifact.figure.brief?.length > 0 && <BriefSummary record={selectedArtifact.figure.brief} />}
                </div>}

                {canvasTab === 'review' && selectedArtifact?.concept && <div className="studio-canvas-subpanel figure-saved-review">
                  <p>{selectedArtifact.concept.prompt}</p>
                  <BriefSummary record={selectedArtifact.concept.brief} />
                  {selectedArtifact.concept.revision && <p>本版本的修改要求：{selectedArtifact.concept.revision}</p>}
                </div>}

                {canvasTab === 'revise' && canReviseTab && <div className="studio-canvas-subpanel">
                  <form className="studio-prompt figure-concept studio-revision-box" onSubmit={event => {
                    event.preventDefault();
                    if (revision.trim() && !generationLocked) generate(selectedArtifact.concept ? 'concept' :
                      selectedArtifact.figure?.concept ? 'concept-vector' : 'figure', true, 'agent');
                  }}>
                    <h3><Icon name="compose" />修订</h3>
                    <label><span>修改要求</span>
                      <textarea value={revision} onChange={event => setRevision(event.target.value)}
                        disabled={generationLocked} rows={4} maxLength={1500} placeholder="修改要求" />
                    </label>
                    <div className="studio-composer-footer">
                      <span className="muted">{selectedArtifact.concept ? '图像服务' : '绘图 Agent'}</span>
                      <button className="primary icon-label" disabled={generationLocked || !revision.trim()}>
                        <Icon name="layers" />生成修订版
                      </button>
                    </div>
                  </form>
                </div>}
              </div>

              {versions.length > 1 && canvasTab === 'preview' && !viewingHistory && (
                <div className="studio-version-strip" aria-label="历史版本画廊">
                  <div className="studio-version-strip-head">
                    <span className="studio-version-strip-label">
                      <Icon name="history" />
                      <span>版本记录</span>
                      <span className="pill-counter"><MetricNumber value={versions.length} /></span>
                    </span>
                  </div>
                  <SparkCarousel
                    items={versions}
                    activeIndex={activeVersionIdx}
                    onIndexChange={idx => {
                      const target = versions[idx];
                      if (!target || generatingHere) return;
                      setDraftPreviewProject(null);
                      setPreferLiveData(false);
                      setFailedRead('');
                      setVersion(target.id);
                    }}
                    showDots={false}
                    showArrows
                    className="studio-version-carousel"
                    renderSlide={(item, idx) => {
                      const isCurrent = !showDraftPreview && !showLiveData && item.id === versionId;
                      return (
                        <button
                          type="button"
                          className="quiet studio-version-thumb"
                          disabled={generatingHere}
                          data-active={isCurrent || undefined}
                          aria-pressed={isCurrent}
                          onClick={() => {
                            setDraftPreviewProject(null);
                            setPreferLiveData(false);
                            setFailedRead('');
                            setVersion(item.id);
                          }}
                        >
                          <span className="studio-version-thumb-top">
                            <span className="mini-tag">V{versions.length - idx}</span>
                            <span className="muted">{versionLabel[item.type] || item.type}</span>
                          </span>
                          <strong title={item.title}>{item.title}</strong>
                          {item.created && Number.isFinite(Date.parse(item.created)) && (
                            <time className="muted" dateTime={item.created}>{ideaDates.format(new Date(item.created))}</time>
                          )}
                        </button>
                      );
                    }}
                  />
                </div>
              )}

              {isLiveOnly && <footer className="studio-output-actions">
                <div className="studio-output-meta">
                  <span className="muted">本机渲染{displayArtifact.figure?.summary ? ' · ' + displayArtifact.figure.summary : ''}</span>
                </div>
                <div className="studio-export">
                  <button type="button" className="quiet icon-label" onClick={() => void copySvgText(displayArtifact.data)}>
                    <Icon name={copiedSvg ? 'check' : 'copy'} />{copiedSvg ? '已复制 SVG' : '复制 SVG'}
                  </button>
                  <button type="button" className="quiet icon-label" onClick={() => downloadLiveSvg(displayArtifact)}>
                    <Icon name="export" />下载 SVG
                  </button>
                  <button type="button" className="icon-label" disabled={generationLocked}
                    onClick={() => void generate(undefined, false, 'local')}>
                    <Icon name="check" />保存版本
                  </button>
                </div>
              </footer>}

              {selectedArtifact && <footer className="studio-output-actions">
                <div className="studio-output-meta">
                  {versionDate && Number.isFinite(Date.parse(versionDate)) && <time className="studio-version-date" dateTime={versionDate}>{ideaDates.format(new Date(versionDate))}</time>}
                  {selectedArtifact.concept && <span className="mini-tag accent">AI 示意草案</span>}
                </div>
                <div className="studio-export">
                  {selectedArtifact.figure && <label>
                    <span className="visually-hidden">导出格式</span>
                    <select value={effectiveFormat}
                      onChange={event => setFigureFormat(event.target.value)}>
                      <option value="svg">SVG 矢量图</option>
                      <option value="pdf">PDF 矢量图</option>
                      <option value="png">PNG（2× 高清）</option>
                      <option value="json">可重绘图稿（JSON）</option>
                      {Array.isArray(selectedArtifact.figure.flowPlan) && <option value="d2">D2 可编辑图源（TALA）</option>}
                      {selectedArtifact.figure.designBrief && <option value="zip">流程图源文件包（ZIP）</option>}
                    </select>
                  </label>}
                  {selectedArtifact.data?.startsWith('data:image/svg+xml') && <button type="button" className="quiet icon-label"
                    title="复制 SVG 源码到剪贴板（可直接粘贴到 Illustrator / Figma）"
                    onClick={() => void copySvgText(selectedArtifact.data)}>
                    <Icon name={copiedSvg ? 'check' : 'copy'} />{copiedSvg ? '已复制 SVG' : '复制 SVG'}
                  </button>}
                  <button type="button" className="icon-label" disabled={Boolean(busy)} onClick={() => void run('export', async () => {
                    if (await api.exportStudio(selectedArtifact.id, selectedArtifact.figure ? effectiveFormat : undefined)) {
                      notify.success('文件已导出保存');
                    }
                  })}>
                    <Icon name="export" />导出{selectedArtifact.figure ? '' : selectedArtifact.type === 'slides' ? ' PPTX' : '图片'}
                  </button>
                </div>
                <div className="studio-insert">
                  <label className="visually-hidden" htmlFor="studio-destination">插入位置</label>
                  <select id="studio-destination" value={destination} onChange={event => setDestination(event.target.value)}>
                    <IdeaOptions ideas={ideas} selected={destination} empty="带入新对话" />
                  </select>
                  <button type="button" className="quiet icon-label" disabled={Boolean(busy) || !destinationAvailable}
                    onClick={() => insert(selectedArtifact, destination)}>
                    <Icon name="discussion" />插入讨论
                  </button>
                </div>
              </footer>}
            </section>;
            })()}
          </div>
        </> : (activeId || !shelf) && failedRead !== 'project' && failedRead !== 'initial' ? <PageSkeleton variant="page" label="正在准备制图项目" /> : <div className="studio-first studio-glass ds-stack">
          <div className="studio-first-hero">
            <span className="studio-stage-symbol"><Icon name="layers" /></span>
            <h2>{failedRead === 'project' || failedRead === 'initial' ? '无法读取制图项目' : '科研制图'}</h2>
            {!activeId && shelf && !failedRead && <p className="muted">选择作品类型新建项目，或拖入数据生成科研图表</p>}
            {(failedRead === 'project' || failedRead === 'initial') &&
              <button type="button" onClick={() => { setFailedRead(''); setRetry(value => value + 1); }}>重试读取</button>}
          </div>

          {!activeId && shelf && <>
            <div className="studio-start-options studio-bento-grid ant-grid-24">
              {Object.entries(creationTypes).map(([type, label]) => <button key={type} type="button"
                className="studio-start-option starter-bento-card col-span-8"
                disabled={Boolean(busy)} onClick={() => void run('figure-start', () => startFigure(type))}>
                <span className="studio-start-top">
                  <span className="studio-start-icon"><Icon name={creationIcons[type]} /></span>
                  <span className="mini-tag">{creationFormats[type]}</span>
                </span>
                <span className="studio-start-copy">
                  <strong>{label}</strong>
                </span>
                <span className="studio-start-cta">新建 <Icon name="forward" /></span>
              </button>)}
            </div>

            <SparkDropzone
              className="studio-quick-drop"
              accept={{
                'text/csv': ['.csv'],
                'text/tab-separated-values': ['.tsv'],
                'text/plain': ['.txt'],
                'application/json': ['.json'],
              }}
              label="拖入 CSV / TSV / TXT / JSON 数据文件，立即创建数据图项目"
              hint="支持表格数据或 Sparkseed 可重绘图稿（.json）"
              onFiles={files => void handleQuickDropFiles(files)}
              onReject={() => notify.error('仅支持 .csv、.tsv、.txt 或 .json 数据文件')}
            />
          </>}
        </div>}
      </div>
    </div>}
  </section>;
}
