import { SortMenu } from './ui/sort-menu.jsx';
import { IdeaPrint } from './ui/idea-print.jsx';
import { MotionSwitch } from './ui/motion-switch.jsx';
import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { IdeaInspector, IdeaStarMap, ScorePips } from './idea-star-map.jsx';
import { StarPreferences } from './star-preferences.jsx';
import { buildIdeaMap, ideaUsability, sortIdeasByUsability } from './idea-map.mjs';
import { formatIdeaMarkdown, ideaDates, ideaDisplayStatus, ideaLead, ideaLeadNote, ideaPreview, ideaTitle } from './idea-text.mjs';
import { ResearchPanel, useIdeaRelations } from './research-work.jsx';
import { IdeaRecordActions } from './idea-record-actions.jsx';
import { MetricNumber } from './ui/metric-number.jsx';
import { DateRangeFilter } from './ui/date-filter.jsx';
import { notify } from './ui/toast.jsx';

const usabilityLabels = ['仅有线索', '方向待明确', '可开始查证', '推进路径较清楚', '可直接推进'];

function inDateRange(value, range) {
  if (!range?.from) return true;
  const ts = Date.parse(value);
  if (!Number.isFinite(ts)) return false;
  const fromStart = new Date(range.from.getFullYear(), range.from.getMonth(), range.from.getDate(), 0, 0, 0, 0).getTime();
  if (ts < fromStart) return false;
  if (!range.to) return true;
  const toEnd = new Date(range.to.getFullYear(), range.to.getMonth(), range.to.getDate(), 23, 59, 59, 999).getTime();
  return ts <= toEnd;
}

const IdeaCard = React.memo(function IdeaCard({ featured, idea, open, openDossier, openDiscussion, previewed }) {
  const intro = ideaLead(idea);
  const introNote = intro ? '' : ideaLeadNote(idea);
  const usability = ideaUsability(idea);
  const state = ideaDisplayStatus(idea);

  return <article className="library-card bento-idea-card" data-featured={featured || undefined} data-idea-id={idea.id} data-previewed={previewed || undefined}>
    <button type="button" className="library-card-open" aria-label={ideaTitle(idea)} aria-expanded={previewed}
      aria-controls={previewed ? 'idea-card-inspector' : undefined} onClick={event => open(idea.id, event.currentTarget)}>
      {featured && <IdeaPrint />}
      <span className="library-card-top">
        <span className="library-card-badges">
          <span className="library-card-status status-pill" data-status={state.key}><Icon name={state.key === 'waiting' ? 'discussion' : state.key === 'progressed' ? 'layers' : 'spark'} />{state.label}</span>
          {idea.pinned_at && <span className="library-card-pin-mark" title="已置顶" aria-label="已置顶"><Icon name="pin" /></span>}
          {idea.analysis && <span className="mini-tag accent">已整理</span>}
        </span>
        {idea.created && Number.isFinite(Date.parse(idea.created)) && (
          <time className="library-card-meta" dateTime={idea.created}>{ideaDates.format(new Date(idea.created))}</time>
        )}
      </span>

      <strong className="library-card-heading">{ideaTitle(idea)}</strong>
      {intro && intro !== ideaTitle(idea) && <span className="library-card-intro">{intro}</span>}
      {introNote && <span className="library-card-intro">{introNote}</span>}

      {idea.paper && <span className="library-card-paper">
        <Icon name="book" /><span>{idea.paper}</span>
      </span>}

      {[usability, idea.importance, idea.research_value].some(v => Number(v) > 0) && <span className="library-card-scores">
        <ScorePips label="可用" value={usability} />
        <ScorePips label="重要" value={idea.importance} />
        <ScorePips label="价值" value={idea.research_value} />
      </span>}
    </button>

    <footer className="library-card-footer">
      <div className="library-card-actions">
        <button type="button" className="quiet" title="打开完整档案" onClick={() => openDossier(idea.id)}>
          档案
        </button>
        <button type="button" className="quiet card-discuss-btn icon-label" title="打开思辨"
          onClick={() => openDiscussion(idea.id)}>
          <Icon name="discussion" />思辨
        </button>
        <IdeaRecordActions idea={idea} />
      </div>
    </footer>
  </article>;
});

function CardInspector({ idea, ideas, choose, close, open, openDiscussion }) {
  const graph = useMemo(() => buildIdeaMap(ideas), [ideas]);
  const rows = useMemo(() => new Map(ideas.map(row => [row.id, row])), [ideas]);
  const relations = useIdeaRelations();
  const confirmed = relations.flatMap(row => {
    if (row.status !== 'confirmed') return [];
    const other = rows.get(row.first_id === idea.id ? row.second_id : row.second_id === idea.id ? row.first_id : '');
    return other ? [{ ...row, idea: other }] : [];
  });
  return <IdeaInspector id="idea-card-inspector" variant="docked" idea={idea}
    headerActions={<IdeaRecordActions idea={idea} />}
    related={(graph.neighbors.get(idea.id) || []).map(item => rows.get(item.id)).filter(Boolean)}
    confirmed={confirmed} choose={choose} close={close} open={open} openDiscussion={openDiscussion} />;
}

function RatingField({ idea, field, label, value }) {
  const [error, setError] = useState('');
  const [optimistic, setOptimistic] = useState(null);
  const latest = useRef(0);
  const saved = String(value ?? '');
  const activeValue = optimistic ?? saved;
  const activeNumber = Number(activeValue) || 0;

  useLayoutEffect(() => {
    if (optimistic === null || optimistic !== saved) return;
    setOptimistic(null);
  }, [optimistic, saved]);

  async function rate(input) {
    const request = ++latest.current;
    setOptimistic(input);
    setError('');
    try { await window.recorder.rateIdea(idea.id, field, input ? Number(input) : null); }
    catch (err) {
      if (request !== latest.current) return;
      setOptimistic(null);
      setError(String(err?.message || err || '').replace(/^Error invoking remote method '[^']+': Error: /, ''));
    }
  }

  return <div className="idea-score-field studio-score-card">
    <div className="rating-field-head">
      <span className="score-field-label">{label}</span>
      <span className="score-axis-value" aria-live="polite">
        {activeNumber ? activeNumber + ' 分' + (field === 'usability' ? ' · ' + usabilityLabels[activeNumber - 1] : '') : '未评分'}
      </span>
    </div>
    <div className="score-quick-bar" role="group" aria-label={label + '快速点选'}>
      {[1, 2, 3, 4, 5].map(score => <button key={score} type="button" className="score-step-btn"
        data-active={activeNumber >= score || undefined}
        aria-pressed={activeNumber === score}
        onClick={() => void rate(activeNumber === score ? '' : String(score))}>
        {score}
      </button>)}
    </div>
    {error && <p role="alert" className="error">{error}</p>}
  </div>;
}

function IdeaRatings({ idea }) {
  const options = [
    ['usability', '可用程度', ideaUsability(idea)],
    ['importance', '重要性', idea.importance],
    ['researchValue', '研究价值', idea.research_value],
  ];
  return <section className="dossier-section idea-ratings">
    <header className="dossier-section-head">
      <h2><Icon name="star" />价值评估</h2>
    </header>
    <div className="idea-rating-fields">
      {options.map(([field, label, value]) => <RatingField key={field} idea={idea} field={field} label={label} value={value} />)}
    </div>
  </section>;
}

function DiscussionSummary({ idea, connected }) {
  const summary = idea.analysis;
  const running = ['queued', 'running'].includes(idea.synthesisStatus);
  const state = running ? (summary ? '正在更新…' : '正在整理…') :
    idea.synthesisStatus === 'failed' ? '整理失败' :
      idea.synthesisStatus === 'paused' ? '整理已暂停' :
        !summary ? connected ? '待整理' : '未接入 Agent' : '';

  const hasSplitColumns = Boolean(summary?.confirmed?.length || summary?.open?.length);

  return <section className="dossier-section detail-summary">
    <header className="dossier-section-head">
      <h2><Icon name="soul" />讨论整理</h2>
      {running && <span className="status-pill" data-status="running">提炼中</span>}
    </header>
    {state && <p className="dossier-status-note muted" role="status">{state}</p>}
    {summary && <div className="synthesis-layout">
      {(summary.abstract || summary.hypothesis) && <div className="synthesis-lead-block">
        <h3>核心假设与摘要</h3>
        <p className="summary-lead">{summary.abstract || summary.hypothesis}</p>
      </div>}
      {hasSplitColumns && <div className="synthesis-columns">
        {!!summary.confirmed?.length && <div className="synthesis-column confirmed">
          <h3>已确认共识</h3>
          <ul>{summary.confirmed.map((item, idx) => <li key={item + ':' + idx}>{item}</li>)}</ul>
        </div>}
        {!!summary.open?.length && <div className="synthesis-column open">
          <h3>待查证问题</h3>
          <ul>{summary.open.map((item, idx) => <li key={item + ':' + idx}>{item}</li>)}</ul>
        </div>}
      </div>}
      {summary.next && <div className="synthesis-next-block">
        <h3>下一步</h3>
        <p>{summary.next}</p>
      </div>}
    </div>}
  </section>;
}

export function IdeaLibrary({
  ideas,
  selected,
  select,
  openDiscussion,
  openPaper,
  newIdea,
  createSkill,
  view,
  changeView,
  entries,
  provider,
  starView,
  setStarView,
  starOptions,
  changeStarOptions,
  starRenderInfo,
  reducedStarMotion,
}) {
  const [viewError, setViewError] = useState('');
  const [starSettingsOpen, setStarSettingsOpen] = useState(false);
  const [cardPreview, setCardPreview] = useState('');
  const [layoutMode, setLayoutMode] = useState('grid'); // 'grid' | 'compact' inside 'cards' view
  const [quickFilter, setQuickFilter] = useState('all');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [dateRange, setDateRange] = useState(undefined);
  const [sort, setSort] = useState('usability');
  const [copiedDossier, setCopiedDossier] = useState(false);
  const copiedTimer = useRef(null);
  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  const stats = useMemo(() => ({
    total: ideas.length,
    highPotential: ideas.filter(item => (ideaUsability(item) || 0) >= 4).length,
    pinned: ideas.filter(item => item.pinned_at).length,
    waiting: ideas.filter(item => item.discussion?.at(-1)?.question && !item.discussion.at(-1)?.answer).length,
    synthesized: ideas.filter(item => item.analysis).length,
  }), [ideas]);

  const cardIdeas = useMemo(() => {
    const term = deferredQuery.trim().toLocaleLowerCase();
    const matching = ideas.filter(item => {
      if (quickFilter === 'pinned' && !item.pinned_at) return false;
      if (quickFilter === 'high' && (ideaUsability(item) || 0) < 4) return false;
      if (quickFilter === 'waiting' && !(item.discussion?.at(-1)?.question && !item.discussion.at(-1)?.answer)) return false;
      if (quickFilter === 'synthesized' && !item.analysis) return false;
      if (!inDateRange(item.created, dateRange)) return false;
      if (!term) return true;
      return [ideaTitle(item), ideaLead(item), ideaPreview(item), item.body, item.paper]
        .filter(Boolean).join(' ').toLocaleLowerCase().includes(term);
    });
    if (sort === 'recent') return [...matching].sort((a, b) => (Date.parse(b.created) || 0) - (Date.parse(a.created) || 0));
    if (sort === 'researchValue') return [...matching].sort((a, b) => (b.research_value || 0) - (a.research_value || 0));
    if (sort === 'importance') return [...matching].sort((a, b) => (b.importance || 0) - (a.importance || 0));
    return sortIdeasByUsability(matching);
  }, [ideas, deferredQuery, dateRange, sort, quickFilter]);

  const cardTrigger = useRef(null);
  const handleOpenDossier = useCallback(id => {
    setCardPreview('');
    select(id);
  }, [select]);
  const handleTogglePreview = useCallback((id, trigger) => {
    cardTrigger.current = trigger;
    setCardPreview(current => current === id ? '' : id);
  }, []);
  const idea = ideas.find(item => item.id === selected);
  const previewIdea = view === 'cards' && ideas.find(item => item.id === cardPreview);
  const connected = Boolean(provider);
  const isFiltered = Boolean(query.trim()) || quickFilter !== 'all' || Boolean(dateRange?.from);

  function closeCardPreview() {
    setCardPreview('');
    cardTrigger.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (selected) void window.recorder.organizeIdea(selected).catch(() => {});
  }, [selected]);

  if (idea) {
    const state = ideaDisplayStatus(idea);
    const title = ideaTitle(idea);
    const body = idea.body?.trim();
    const excerpt = idea.excerpt?.trim();
    const paper = idea.paper?.trim();
    const showPaper = paper && paper !== title.trim() && paper !== body && paper !== excerpt;
    const showBody = body && body !== title.trim();
    const showExcerpt = excerpt && excerpt !== title.trim() && excerpt !== body;
    const hasSkillMaterial = Boolean(idea.discussion?.some(turn => turn.message || (turn.answer && !turn.answer.skipped)));
    return <article className="library-page library-detail dossier-shell" key={idea.id}>
      <header className="dossier-topbar">
        <div className="dossier-topbar-lead">
          <button type="button" className="quiet icon-label" onClick={() => select('')}><Icon name="back" />返回灵感库</button>
          <span className="dossier-topbar-sep" aria-hidden="true" />
          <span className="dossier-topbar-title" title={title}>{title}</span>
          <span className="status-pill" data-status={state.key}>{state.label}</span>
        </div>
        <div className="inline-actions dossier-topbar-actions">
          <button type="button" className="quiet icon-label" onClick={async () => {
            try {
              await navigator.clipboard.writeText(formatIdeaMarkdown(idea));
              setCopiedDossier(true);
              notify.copied('已复制灵感档案 Markdown');
              clearTimeout(copiedTimer.current);
              copiedTimer.current = setTimeout(() => setCopiedDossier(false), 1500);
            } catch { notify.error('复制失败，请检查剪贴板权限'); }
          }}>
            <Icon name={copiedDossier ? 'check' : 'copy'} />{copiedDossier ? '已复制' : '复制档案'}
          </button>
          {hasSkillMaterial &&
            <button type="button" className="quiet icon-label" onClick={() => createSkill(idea)}><Icon name="skill" />生成技能</button>}
          <IdeaRecordActions idea={idea} />
          <button type="button" className="primary icon-label" onClick={() => openDiscussion(idea.id)}>
            <Icon name="discussion" />打开思辨
          </button>
        </div>
      </header>

      <div className="dossier-body">
        <div className="dossier-split-grid ant-grid-24">
          <div className="dossier-left-col col-span-15">
            <header className="dossier-hero">
              <div className="dossier-hero-meta">
                <span className="status-pill" data-status={state.key}>{state.label}</span>
                {idea.created && Number.isFinite(Date.parse(idea.created)) && (
                  <time dateTime={idea.created}>{ideaDates.format(new Date(idea.created))}</time>
                )}
                {idea.pinned_at && <span className="mini-tag"><Icon name="pin" />已置顶</span>}
                {!idea.analysis?.title && <span className="muted provisional-title">原始标题</span>}
                {idea.paper && <span className="mini-tag"><Icon name="book" />{idea.paper}</span>}
              </div>
              <h1 className="dossier-hero-title">{title}</h1>
            </header>
            <DiscussionSummary idea={idea} connected={connected} />
            <IdeaRatings key={idea.id} idea={idea} />
            {idea.discussion?.length > 0 && <details className="dossier-section detail-original">
              <summary>
                <Icon name="chevronRight" className="dossier-disclosure-chevron" />
                <Icon name="discussion" />
                <span>讨论记录</span>
                <span className="pill-counter">{idea.discussion.length} 轮</span>
              </summary>
              <div className="detail-original-body dossier-thread-replay">
                {idea.discussion.map((turn, idx) => 'message' in turn
                  ? <div key={idx} className="dossier-turn-row">
                      <div className="dossier-turn-head">
                        <span className="mini-tag">补充</span>
                        <span className="dossier-turn-index">#{String(idx + 1).padStart(2, '0')}</span>
                      </div>
                      <p className="dossier-turn-copy">{turn.message}</p>
                    </div>
                  : <div key={idx} className="dossier-turn-row">
                      <div className="dossier-turn-head">
                        <span className="mini-tag accent">追问</span>
                        <span className="dossier-turn-index">#{String(idx + 1).padStart(2, '0')}</span>
                      </div>
                      <strong className="dossier-turn-question">{turn.question}</strong>
                      <p className="dossier-turn-copy muted">
                        {turn.answer
                          ? turn.answer.skipped ? '（已跳过）' : [...(turn.answer.options || []), turn.answer.note].filter(Boolean).join('；')
                          : '（待回答）'}
                      </p>
                    </div>)}
              </div>
            </details>}
            {(showBody || showExcerpt || showPaper || idea.page) && <details className="dossier-section detail-original" open={!idea.analysis}>
              <summary>
                <Icon name="chevronRight" className="dossier-disclosure-chevron" />
                <Icon name="quote" />
                <span>原始记录与引文</span>
              </summary>
              <div className="detail-original-body">
                {showBody && <p className="body-text">{idea.body}</p>}
                {(showPaper || idea.page) && <p className="source">
                  {[showPaper && paper, idea.page && '第 ' + idea.page + ' 页'].filter(Boolean).join(' · ')}
                </p>}
                {showExcerpt && <blockquote>{idea.excerpt}</blockquote>}
              </div>
            </details>}
          </div>

          <aside className="dossier-right-col col-span-9" aria-label="文献研究">
            <ResearchPanel key={idea.id} idea={idea} ideas={ideas} entries={entries} openIdea={select} openPaper={openPaper} />
          </aside>
        </div>
      </div>
    </article>;
  }

  return <section className={view === 'stars' ? 'library-page cosmic-library star-library' : 'library-page card-library'} key="library"
    onKeyDown={event => {
      if (previewIdea && !starSettingsOpen && event.key === 'Escape') { event.stopPropagation(); closeCardPreview(); }
    }}>
    <header className={view === 'stars' ? 'library-actions library-toolbar' : 'library-actions library-toolbar library-command-bar'}>
      {view === 'stars' ? <div className="star-hud-brand">
        <Icon name="constellation" />
        <h1>关联星图</h1>
        {ideas.length > 0 && <span className="star-hud-count"><MetricNumber value={stats.total} /></span>}
      </div> : <div className="library-heading-group">
        <h1>灵感库</h1>
        {ideas.length > 0 && <span className="library-count-pill">
          <MetricNumber value={stats.total} /> 条{stats.highPotential > 0 ? <> · 高价值 <MetricNumber value={stats.highPotential} /></> : ''}
        </span>}
      </div>}

      <div className="inline-actions library-toolbar-actions">
        <MotionSwitch className="library-views segmented-pills" role="group" aria-label="灵感库视图">
          <button className="quiet icon-label" type="button"
            aria-pressed={view === 'cards' && layoutMode === 'grid'}
            onClick={async () => {
              setViewError('');
              setStarSettingsOpen(false);
              setLayoutMode('grid');
              if (view !== 'cards') {
                setStarView(previous => ({ ...previous, selectedId: '' }));
                try { await changeView('cards'); } catch { setViewError('保存视图偏好失败，请重试。'); }
              }
            }}><Icon name="grid" />画廊</button>
          <button className="quiet icon-label" type="button"
            aria-pressed={view === 'cards' && layoutMode === 'compact'}
            onClick={async () => {
              setViewError('');
              setStarSettingsOpen(false);
              setLayoutMode('compact');
              if (view !== 'cards') {
                setStarView(previous => ({ ...previous, selectedId: '' }));
                try { await changeView('cards'); } catch { setViewError('保存视图偏好失败，请重试。'); }
              }
            }}><Icon name="list" />清单</button>
          <button className="quiet icon-label" type="button"
            aria-pressed={view === 'stars'}
            onClick={async () => {
              setViewError('');
              setCardPreview('');
              setStarSettingsOpen(false);
              setStarView(previous => ({ ...previous, selectedId: '' }));
              try { await changeView('stars'); } catch { setViewError('保存视图偏好失败，请重试。'); }
            }}><Icon name="constellation" />星图</button>
        </MotionSwitch>
        {view === 'stars' && <button type="button" className="quiet icon-label star-settings-toggle"
          title="星图渲染偏好" aria-label="星图偏好" aria-haspopup="dialog"
          onClick={() => setStarSettingsOpen(true)}><Icon name="sliders" />星图设置</button>}
        <button type="button" className="primary icon-label" onClick={newIdea}><Icon name="compose" />新建灵感</button>
      </div>
    </header>

    {viewError && <p role="alert" className="error library-inline-error">{viewError}</p>}

    {view === 'cards' && ideas.length > 0 && <div className="library-findbar">
      <label className="library-search search-input-box">
        <Icon name="search" />
        <span className="visually-hidden">搜索灵感</span>
        <input type="search" value={query} onChange={event => { setQuery(event.target.value); setCardPreview(''); }}
          placeholder="搜索灵感" />
        {query && <button type="button" className="quiet library-search-clear" aria-label="清空搜索"
          onClick={() => { setQuery(''); setCardPreview(''); }}><Icon name="close" /></button>}
      </label>

      <div className="chip-filter-bar" role="group" aria-label="快速筛选">
        {[
          ['all', '全部', null],
          ['high', '高价值', stats.highPotential],
          ['pinned', '置顶', stats.pinned],
          ['waiting', '待答', stats.waiting],
          ['synthesized', '已整理', stats.synthesized],
        ].map(([id, label, count]) => <button key={id} type="button" className="filter-pill"
          aria-pressed={quickFilter === id} onClick={() => setQuickFilter(id)}>
          <span>{label}</span>
          {count !== null && count > 0 && <small>{count}</small>}
        </button>)}
      </div>

      <div className="library-findbar-right">
        <DateRangeFilter range={dateRange} onChange={setDateRange} label="记录日期" />
        <span className="library-result-count" role="status">
          {isFiltered ? `${cardIdeas.length} / ${ideas.length} 条` : `共 ${ideas.length} 条`}
        </span>
        {isFiltered && <button type="button" className="quiet library-reset-btn"
          onClick={() => { setQuery(''); setQuickFilter('all'); setDateRange(undefined); }}>重置</button>}
        <SortMenu label="排列方式" value={sort} onChange={setSort} options={[
          { value: 'usability', label: '按可用度' },
          { value: 'researchValue', label: '按研究价值' },
          { value: 'importance', label: '按重要性' },
          { value: 'recent', label: '按最新记录' },
        ]} />
      </div>
    </div>}

    {view === 'stars'
      ? <IdeaStarMap ideas={ideas} openIdea={select} openDiscussion={openDiscussion} view={starView} setView={setStarView}
          preferences={starOptions} changePreferences={changeStarOptions} reducedMotion={reducedStarMotion} />
      : ideas.length ? <div className="library-master-detail" data-inspector={Boolean(previewIdea) || undefined}>
          <div className="library-main-stage">
            {cardIdeas.length ? (layoutMode === 'grid'
              ? <div className="library-grid">
                  {cardIdeas.map((item, index) => <IdeaCard featured={index === 0 && cardIdeas.length !== 2} key={item.id} idea={item}
                    previewed={cardPreview === item.id}
                    openDossier={handleOpenDossier}
                    openDiscussion={openDiscussion}
                    open={handleTogglePreview} />)}
                </div>
              : <div className="library-compact-table">
                  <div className="compact-table-head" aria-hidden="true">
                    <span>灵感与来源</span>
                    <span className="compact-col-status">状态</span>
                    <span className="compact-col-score">可用度</span>
                    <span className="compact-col-date">记录时间</span>
                    <span className="compact-col-actions">操作</span>
                  </div>
                  {cardIdeas.map(item => {
                    const state = ideaDisplayStatus(item);
                    const previewed = cardPreview === item.id;
                    return <div key={item.id} className="compact-idea-row" data-previewed={previewed || undefined}>
                      <button type="button" className="compact-idea-main"
                        aria-expanded={previewed}
                        aria-controls={previewed ? 'idea-card-inspector' : undefined}
                        onClick={event => {
                          cardTrigger.current = event.currentTarget;
                          setCardPreview(current => current === item.id ? '' : item.id);
                        }}>
                        <span className="session-status-dot" data-status={state.key} title={state.label} />
                        {item.pinned_at && <Icon name="pin" className="compact-pin-icon" />}
                        <span className="compact-idea-title-group">
                          <strong>{ideaTitle(item)}</strong>
                          {ideaLead(item) && ideaLead(item) !== ideaTitle(item) && <span className="compact-idea-paper">{ideaLead(item)}</span>}
                          {item.paper && <span className="compact-idea-paper">
                            <Icon name="book" /><span>{item.paper}</span>
                          </span>}
                        </span>
                      </button>
                      <span className="compact-col-status">
                        <span className="status-pill" data-status={state.key}>{state.label}</span>
                      </span>
                      <span className="compact-col-score">
                        <ScorePips value={ideaUsability(item)} showValue />
                      </span>
                      <time className="compact-col-date compact-idea-date" dateTime={item.created}>
                        {item.created && Number.isFinite(Date.parse(item.created)) ? ideaDates.format(new Date(item.created)) : '—'}
                      </time>
                      <div className="compact-col-actions compact-row-actions inline-actions">
                        <button type="button" className="quiet" onClick={() => select(item.id)}>档案</button>
                        <button type="button" className="quiet card-discuss-btn" onClick={() => openDiscussion(item.id)}>思辨</button>
                        <IdeaRecordActions idea={item} />
                      </div>
                    </div>;
                  })}
                </div>)
              : <div className="library-no-results page-empty-state">
                  <Icon name="search" />
                  <h2>没有匹配的灵感</h2>
                  <button type="button" onClick={() => { setQuery(''); setQuickFilter('all'); setDateRange(undefined); }}>清除筛选</button>
                </div>}
          </div>

          {previewIdea && <aside className="library-inspector-pane" aria-label="灵感预览侧栏">
            <CardInspector idea={previewIdea} ideas={ideas} choose={setCardPreview}
              close={closeCardPreview} openDiscussion={openDiscussion}
              open={id => { setCardPreview(''); select(id); }} />
          </aside>}
        </div>
      : <div className="library-empty-stage">
          <div className="page-empty-state">
            <Icon name="stars" />
            <h2>灵感库</h2>
            <button type="button" className="primary icon-label" onClick={newIdea}><Icon name="compose" />新建灵感</button>
          </div>
        </div>}

    {view === 'stars' && starSettingsOpen && <StarPreferences value={starOptions} onChange={changeStarOptions}
      close={() => setStarSettingsOpen(false)} info={starRenderInfo} reducedMotion={reducedStarMotion} />}
  </section>;
}
