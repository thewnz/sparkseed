import { errorText } from './ui-utils.mjs';
import { ConversationModes } from './ui/conversation-modes.jsx';
import { OrbitPrint } from './ui/orbit-print.jsx';
import { Question } from './question.jsx';
import { Component, Suspense, lazy, memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDictation } from './use-dictation.jsx';
import { safeGet, safeSet } from './safe-storage.mjs';
import { createRoot } from 'react-dom/client';
import { Icon } from './icons.jsx';
import '@fontsource-variable/geist';
import './styles.css';
import './workspace-material.css';
import { SessionRail, Sidebar, WorkspaceBrand } from './sidebar.jsx';
import { ResearchActivity, ResearchPanel, RetryAgent, useResearchJobs } from './research-work.jsx';
import { StartupSplash } from './startup-splash.jsx';
import {
  ContextTokenMeter,
  ModelPickerPill,
  contextLimitFor,
  estimateTokens,
} from './ui/composer-controls.jsx';
import {
  draftDiscussionSkill,
  formatIdeaMarkdown,
  ideaDates as dates,
  ideaDisplayStatus,
  ideaStatuses as labels,
  ideaTitle as title,
} from './idea-text.mjs';
import { workStageGroup } from '../desktop/work-stage.mjs';
import { defaultOpenings, resolveAppearance } from './mobile/appearance.mjs';
import './visual-refinement.css';
import { useWorkspaceMotion } from './workspace-motion.jsx';
import './workspace-motion.css';
import './design-system.css';
import './workspace-finish.css';
import './research-surfaces.css';
import { softenStage, useClosingPanel, useLayoutGlide, useNarrowWorkspace } from './layout-glide.mjs';
import { normalizeSidebarWidth } from '../desktop/window-layout.mjs';
import { createNavigator, earlyRequest, preloadable, readPageCache, warmPageCache, within, writePageCache } from './page-cache.mjs';
import { PageSkeleton } from './ui/page-skeleton.jsx';
import {
  prefetchProps,
  prepareRoute,
  prefetchPrimaryRoutes,
  ensureTypefaceLoaded,
  LazyPreferences,
  LazyIdeaLibrary,
  LazyPaperLibrary,
  LazyNotesLibrary,
  LazyResearchDashboard,
  LazyStudio,
  LazyAgentWorkbench,
  LazyUserGuide,
  LazyCommandPalette,
  LazySpaceBackground,
  LazyEvidencePanel,
  LazyNotebook,
} from './route-loaders.mjs';
import { SparkToaster, notify } from './ui/toast.jsx';
import { FloatingPopover, SelectionFloatingBar, Tooltip } from './ui/floating.jsx';
import { MetricNumber } from './ui/metric-number.jsx';
import { FirstLaunchStarPrompt } from './ui/star-prompt.jsx';
import { UpdatePushBanner } from './ui/update-push-banner.jsx';
import { TokenSharkBanner } from './ui/tokenshark-banner.jsx';

const LazyUsageStatsNotice = lazy(() => import('./ui/usage-stats.jsx').then(m => ({ default: m.UsageStatsNotice })));

const LazyStudioAttachment = preloadable(() => import('./studio.jsx').then(m => ({ default: m.StudioAttachment })));

import { initialStarView, loadStarPreferences, saveStarPreferences } from './star-state.mjs';

const themeLabels = {
  system: '跟随系统',
  light: '清透浅色',
  paper: '温润纸张',
  graphite: '深空石墨',
  black: '极夜纯黑',
};

function warmEvidence(id) {
  if (readPageCache('evidence:' + id)) return null;
  return warmPageCache('evidence:' + id, async () => {
    const result = await window.recorder.listEvidence(id);
    return Array.isArray(result) ? result : Array.isArray(result?.claims) ? result.claims : [];
  });
}

function RouteFallback({ variant = 'page' }) {
  return <PageSkeleton variant={variant} label="正在准备页面" />;
}

function OpeningQuotesPopover({ openings, activeIndex, onPick, onSave }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const isDefault = openings.length === defaultOpenings.length && openings.every((item, idx) => item === defaultOpenings[idx]);

  async function addQuote(event) {
    event.preventDefault();
    const text = draft.trim().slice(0, 90);
    if (!text || saving) return;
    if (openings.length >= 20 && !openings.includes(text)) {
      notify.error('最多可保存 20 条开场语录');
      return;
    }
    setSaving(true);
    try {
      const next = [text, ...openings.filter(item => item !== text)].slice(0, 20);
      if (await onSave(next, 0)) setDraft('');
    } finally { setSaving(false); }
  }

  async function removeQuote(index) {
    if (saving) return;
    setSaving(true);
    try {
      const next = openings.filter((_, i) => i !== index);
      await onSave(next);
    } finally { setSaving(false); }
  }

  async function resetQuotes() {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(defaultOpenings, 0);
    } finally { setSaving(false); }
  }

  return (
    <FloatingPopover
      open={open}
      onOpenChange={setOpen}
      placement="bottom-end"
      className="opening-popover"
      trigger={({ ref, getReferenceProps, open: isOpen }) => (
        <Tooltip content="编辑自定义语录" placement="bottom">
          <button
            ref={ref}
            type="button"
            className="quiet icon-only-btn launchpad-quote-btn"
            aria-label="编辑自定义语录"
            aria-expanded={isOpen}
            {...getReferenceProps()}
          >
            <Icon name="compose" />
          </button>
        </Tooltip>
      )}
    >
      <div className="opening-popover-head">
        <strong>自定义开场语录</strong>
        <span className="muted">{openings.length} / 20</span>
      </div>
      <form className="opening-popover-form" onSubmit={event => void addQuote(event)}>
        <input
          type="text"
          maxLength={90}
          value={draft}
          disabled={saving || openings.length >= 20}
          placeholder="输入新语录，回车添加…"
          aria-label="新增开场语录"
          onChange={event => setDraft(event.target.value)}
        />
        <button type="submit" className="primary" disabled={saving || !draft.trim() || openings.length >= 20}>
          添加
        </button>
      </form>
      <div className="opening-popover-list" role="list" aria-label="语录列表">
        {openings.length > 0 ? openings.map((quote, idx) => (
          <div key={quote} className="opening-popover-item" role="listitem" data-active={idx === activeIndex || undefined}>
            <button
              type="button"
              className="opening-popover-pick"
              onClick={() => { onPick(idx); setOpen(false); }}
            >
              {idx === activeIndex && <Icon name="check" />}
              <span>{quote}</span>
            </button>
            <button
              type="button"
              className="quiet icon-only-btn"
              aria-label={`删除语录：${quote}`}
              disabled={saving}
              onClick={() => void removeQuote(idx)}
            >
              <Icon name="close" />
            </button>
          </div>
        )) : <p className="muted">暂无自定义语录，将显示“新建思辨”。</p>}
      </div>
      <div className="opening-popover-foot">
        <button type="button" className="quiet" disabled={saving || isDefault} onClick={() => void resetQuotes()}>
          恢复默认语录
        </button>
      </div>
    </FloatingPopover>
  );
}

const api = window.recorder;
const startupData = {
  ideas: earlyRequest(() => api.list()),
  settings: earlyRequest(() => api.getSettings()),
};
let startupChanged = false;
const stopStartupWatch = api.onChanged?.(() => { startupChanged = true; });
function takeStartup(key) {
  const entry = startupData[key];
  startupData[key] = null;
  return entry;
}
const dialogueGlide = [
  ['.chat-feed > .seed-origin-banner', '.chat-feed > :is(.seed-origin-banner, .exchange, .message, .agent-activity)'],
  ['.chat-end > .reply', '.chat-end > *'],
  ['.chat-workbench-toggles', '.chat-workbench-toggles'],
];
const launchpadGlide = [['.launchpad-stage', '.launchpad-stage']];
function recentIdeaSnippet(row) {
  const normalize = value => (value || '').trim().replace(/\s+/g, ' ');
  const heading = normalize(title(row));
  for (const value of [row.paper, row.summary, row.body]) {
    const text = normalize(value);
    const snippet = text.slice(0, 56).trim();
    if (snippet && text !== heading && snippet !== heading) return snippet;
  }
  return row.discussion?.length ? row.discussion.length + ' 轮' : '未开始';
}

function recentIdeaDate(row) {
  for (const value of [row.created, row.updated]) {
    if (value && Number.isFinite(Date.parse(value))) return dates.format(new Date(value));
  }
  return '';
}

const blank = { body: '', excerpt: '', paper: '', page: '' };
const modeNames = {
  inbox: '思辨',
  new: '新建思辨',
  agent: 'Agent',
  library: '灵感库',
  papers: '文献库',
  notes: '笔记库',
  tasks: '后台任务',
  studio: '科研制图',
  guide: '使用指南',
  settings: '偏好设置',
};

const starters = [
  {
    label: '假设界定',
    desc: '梳理前提与验证条件',
    opening: '我想检验一个研究假设：\n- 核心问题：\n- 关键前提：\n- 待验证之处：',
    icon: 'compose',
  },
  {
    label: '方法迁移',
    desc: '把已有方法用于新问题',
    opening: '我想把现有方法迁移到新场景，目前卡在：',
    icon: 'socratic',
  },
  {
    label: '对照设计',
    desc: '确定变量与对照组',
    opening: '我在比较两个候选方案：\n方案 A：\n方案 B：\n核心取舍在于：',
    icon: 'split',
  },
  {
    label: '反例排查',
    desc: '寻找结论失效的条件',
    opening: '针对目前的结论，最可能失效或被质疑的场景是：',
    icon: 'shield',
  },
];

function IdeaComposer({
  quick = false,
  voiceRequest = 0,
  enabled = true,
  provider,
  entries = [],
  onSettings,
  onRefreshSettings,
  draft,
  setDraft,
  onClose,
  onPickPaper,
  onNotebook,
  notebookOpen = false,
  artifact,
  removeArtifact,
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showSources, setShowSources] = useState(false);
  const { listen, listening, partial, stop } = useDictation(enabled);
  const [voiceSaving, setVoiceSaving] = useState(false);
  const body = useRef(null);
  const saving = useRef(false);
  const latestDraft = useRef(draft);
  useEffect(() => { latestDraft.current = draft; }, [draft]);
  const draftId = quick ? 'quick-draft' : 'draft';
  const sourceId = quick ? 'quick-sources' : 'capture-sources';
  const ready = Boolean(artifact) || Object.values(draft).some(value => value.trim());

  async function dictate(saveWhenDone = false) {
    if (busy) return;
    if (listening) return stop();
    setVoiceSaving(saveWhenDone);
    setError('');
    try {
      const text = await listen();
      if (text) {
        const current = latestDraft.current;
        const spokenDraft = { ...current, body: [current.body, text].filter(Boolean).join('\n').slice(0, 8000) };
        setDraft(spokenDraft);
        if (saveWhenDone) await save(false, spokenDraft);
        else body.current?.focus();
      }
    } catch (err) { setError(errorText(err)); }
  }

  const runVoiceRequest = useEffectEvent(() => { if (!listening) void dictate(true); });
  const handledVoiceRequest = useRef(0);
  useEffect(() => {
    if (voiceRequest && voiceRequest !== handledVoiceRequest.current) {
      handledVoiceRequest.current = voiceRequest;
      runVoiceRequest();
    }
  }, [voiceRequest]);

  function field(key) {
    return { value: draft[key], onChange: event => setDraft({ ...draft, [key]: event.target.value }) };
  }

  async function save(discuss, spokenDraft) {
    if ((!spokenDraft && (!ready || listening)) || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await api.create({ ...(spokenDraft || draft), artifact: artifact?.id }, !quick || discuss);
      setDraft(blank);
      removeArtifact?.();
      setShowSources(false);
      if (quick) onClose(!discuss);
    } catch (err) { setError(errorText(err)); }
    finally { saving.current = false; setBusy(false); }
  }

  async function attach() {
    try {
      const excerpt = await api.readClipboard();
      if (excerpt.trim()) {
        setDraft(previous => ({ ...previous, excerpt }));
        setError('');
      } else setError('剪贴板里没有可带入的文字。');
    } catch (err) { setError(errorText(err)); }
  }

  return <section className={quick ? 'capture quick-composer' : 'capture embedded'} onKeyDown={event => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape' && quick && !saving.current) onClose();
    if (event.key === 'Enter' && event.ctrlKey) {
      event.preventDefault();
      void save(event.shiftKey);
    }
  }}>
    <form className="composer studio-composer-box" onSubmit={event => { event.preventDefault(); void save(false); }}>
      <label className="visually-hidden" htmlFor={draftId}>第一条消息</label>
      <textarea id={draftId} ref={body} autoFocus rows={quick ? 5 : 4} maxLength={8000}
        placeholder="研究问题" {...field('body')} />

      {showSources && <div className="sources composer-source-drawer" id={sourceId}>
        <label><span>论文</span><input maxLength={1000} placeholder="论文" {...field('paper')} /></label>
        <label><span>页码</span><input maxLength={80} placeholder="页码" {...field('page')} /></label>
      </div>}

      {(draft.excerpt || (!showSources && draft.paper) || artifact) && <div className="composer-attachments-tray">
        {!showSources && draft.paper && <div className="attachment-pill">
          <Icon name="location" />
          <span>{[draft.paper, draft.page && '第 ' + draft.page + ' 页'].filter(Boolean).join(' · ')}</span>
          <button type="button" className="quiet" onClick={() => setShowSources(true)}>修改</button>
          <button type="button" className="quiet" onClick={() => setDraft(prev => ({ ...prev, paper: '', page: '' }))}>移除</button>
        </div>}
        {draft.excerpt && <div className="excerpt attachment-excerpt-card">
          <Icon name="quote" />
          <span>{draft.excerpt}</span>
          <button type="button" className="quiet" onClick={() => setDraft(prev => ({ ...prev, excerpt: '' }))}>移除</button>
        </div>}
        {artifact && <Suspense fallback={null}><LazyStudioAttachment key={artifact.id} attachment={artifact} remove={removeArtifact} /></Suspense>}
      </div>}

      {listening && <p className="voice-live-banner" role="status">
        <span className="pulse-dot" aria-hidden="true" />
        {partial
          ? `正在听写：${partial}`
          : (voiceSaving ? '正在听写，识别结束后自动保存…' : '正在听写，识别结果将填入草稿…')}
      </p>}
      {error && <p className="error voice-feedback" role="alert">{error}</p>}

      <div className="composer-bottom-bar">
        <div className="attachment-actions composer-tools" role="group" aria-label="输入和引用">
          <button className="quiet" type="button" title={draft.excerpt ? '替换剪贴板引文' : '带入剪贴板原文'} aria-label={draft.excerpt ? '替换引文' : '粘贴引文'} onClick={() => void attach()}>
            <Icon name="excerpt" />{draft.excerpt ? '替换引文' : '引文'}
          </button>
          <button className="quiet" type="button" aria-expanded={showSources} aria-controls={sourceId}
            title={draft.paper || draft.page ? '编辑论文出处与页码' : '记录灵感出处的论文与页码'}
            onClick={() => setShowSources(!showSources)}>
            <Icon name="location" />{draft.paper || draft.page ? '已填出处' : '出处'}
          </button>
          <button className="quiet" type="button" title="从文献库选择并引用论文片段" onClick={onPickPaper}>
            <Icon name="book" />论文
          </button>
          <button className="quiet" type="button" aria-pressed={listening && !voiceSaving} title="使用语音听写到草稿"
            disabled={busy || (listening && voiceSaving)} onClick={() => void dictate(false)}>
            <Icon name="microphone" />{listening && !voiceSaving ? '停止听写' : '听写'}
          </button>
          {!quick && onNotebook && <button type="button" className="quiet" aria-pressed={notebookOpen} title="打开记录" onClick={onNotebook}>
            <Icon name="document" />记录
          </button>}
        </div>

        <footer className="capture-actions">
          {!quick ? <>
            <ContextTokenMeter
              historyTokens={0}
              draftTokens={estimateTokens(`${draft.body || ''}\n${draft.excerpt || ''}`)}
              limit={contextLimitFor(provider, entries.find(e => e.id === provider)?.model)}
            />
            <ModelPickerPill
              entries={entries}
              provider={provider}
              disabled={busy}
              onOpenSettings={onSettings}
              onRefreshSettings={onRefreshSettings}
            />
            <button type="submit" className="primary send-cta icon-label" disabled={!ready || busy || listening}
              aria-label={provider ? '发送' : '保存消息'} title={provider ? '发送并开始追问 · Ctrl+Enter' : '保存到本机 · Ctrl+Enter'}>
              <span>{provider ? '开始思辨' : '保存记录'}</span>
              <Icon name="send" />
            </button>
          </> : <>
            <button type="button" className="quiet icon-label voice-action" disabled={busy || (listening && !voiceSaving)}
              title={listening && voiceSaving ? '取消语音保存' : '语音保存'}
              onClick={() => void dictate(true)}>
              <Icon name="microphone" />{listening && voiceSaving ? '取消语音保存' : '语音保存'}
            </button>
            <div className="capture-submit">
              {draft.body.length > 0 && <span className="composer-char-hint">{draft.body.length} / 8000</span>}
              <button type="submit" className="quiet" disabled={!ready || busy || listening}>仅保存</button>
              <button type="button" className="primary icon-label" disabled={!ready || busy || listening}
                onClick={() => void save(true)}>
                保存并讨论 <Icon name="forward" />
              </button>
            </div>
          </>}
        </footer>
      </div>
    </form>
  </section>;
}

const Message = memo(function Message({ type, roleLabel, copyText, onQuoteEvidence, children }) {
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  const isAgent = type === 'agent-message';
  const tools = (copyText || onQuoteEvidence) && <span className="message-hover-tools">
    {onQuoteEvidence && copyText && <button type="button" className="quiet" title="将此条内容作为结论带入证据台"
      onClick={() => onQuoteEvidence(copyText)}>
      <Icon name="shield" />送入证据台
    </button>}
    {copyText && <button type="button" className="quiet" title="复制内容" onClick={async () => {
      try {
        await navigator.clipboard.writeText(copyText);
        setCopied(true);
        notify.copied();
        clearTimeout(copyTimer.current);
        copyTimer.current = setTimeout(() => setCopied(false), 1400);
      } catch { /* ignore */ }
    }}>
      <Icon name={copied ? 'check' : 'copy'} />{copied ? '已复制' : '复制'}
    </button>}
  </span>;

  if (!isAgent) {
    return <div className="message user-message" role="group" aria-label="用户消息">
      <div className="message-user-stack">
        <div className="message-card">
          <div className="message-body">{children}</div>
        </div>
        {tools && <div className="message-user-meta">{tools}</div>}
      </div>
    </div>;
  }

  return <div className="message agent-message" role="group" aria-label="Agent 回复">
    <div className="message-card">
      <div className="message-body">{children}</div>
      {tools && <div className="message-meta-row">{tools}</div>}
    </div>
  </div>;
});

function AgentActivity({ activity }) {
  if (!activity) return null;
  const memory = [activity.soul && '准则', activity.memory && '记忆'].filter(Boolean);
  const elapsed = typeof activity.elapsed === 'number'
    ? (activity.elapsed < 1000 ? activity.elapsed + ' 毫秒' : (activity.elapsed / 1000).toFixed(1) + ' 秒')
    : String(activity.elapsed || '');
  return <details className="agent-activity">
    <summary><Icon name="layers" />上下文与推理轨迹 {elapsed && <span>· {elapsed}</span>}</summary>
    <ul>
      <li>读取了当前记录{activity.turns > 0 && '和最近 ' + activity.turns + ' 条讨论记录'}。</li>
      {memory.length > 0 && <li>载入了已保存的 {memory.join(' 与 ')}。</li>}
      {activity.skills?.length > 0 && <li>注入了技能：{activity.skills.join('、')}。</li>}
      <li>已完成追问与选项结构校验。{elapsed && `耗时 ${elapsed}。`}</li>
    </ul>
  </details>;
}

function PaperReference({ paper, remove }) {
  if (!paper) return null;
  return <div className="reply-paper">
    <span className="reply-paper-head">
      <Icon name="book" />
      <strong>{paper.title}</strong>
      <span>第 {paper.page} 页</span>
      {remove && <button type="button" className="quiet" onClick={remove}>移除</button>}
    </span>
    {!remove && (paper.excerpt || paper.translation) && <details><summary>展开引用原文</summary>
      {paper.excerpt && <blockquote>{paper.excerpt}</blockquote>}
      {paper.translation && <blockquote><strong>译文</strong>{'\n'}{paper.translation}</blockquote>}
    </details>}
  </div>;
}

function ReplyInput({ waiting, draft, setDraft, custom = false }) {
  const fields = <>
    <label htmlFor="reply" className={custom ? undefined : 'visually-hidden'}>{custom ? '补充判断' : '回复'}</label>
    <textarea id="reply" form="idea-reply" rows={2} maxLength={waiting ? 1500 : 8000} value={draft}
      placeholder={custom ? '补充判断' : '回复'}
      onChange={event => setDraft(event.target.value)} onKeyDown={event => {
        if (event.key === 'Enter' && event.ctrlKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }
      }} />
  </>;
  return custom ? <div className="custom-choice-answer">{fields}</div> : fields;
}

function Reply({ enabled, provider, entries, pending, waiting, selected, choices = [], custom, send, onSettings, onRefreshSettings, historyTokens = 0, paper, onPickPaper, onRemovePaper, draft, setDraft, artifact, removeArtifact, autoFollowup, setAutoFollowup }) {
  const [sending, setSending] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const { listen, listening, partial, stop } = useDictation(enabled && !pending);
  const latest = useRef({ draft, selected, paper, artifact });
  useEffect(() => { latest.current = { draft, selected, paper, artifact }; }, [draft, selected, paper, artifact]);
  const canSend = Boolean(draft.trim() || selected.length || paper || artifact);
  const count = selected.length + (custom && draft.trim() ? 1 : 0);

  async function submit(mode = 'send', spoken) {
    const skip = mode === 'skip';
    const pause = mode === 'pause';
    if ((!skip && !pause && !spoken && !canSend) || pending || sending || (!spoken && listening)) return;
    const message = spoken || { draft, selected, paper, artifact };
    setSending(true);
    try {
      const payload = pause
        ? { pause: true, note: message.draft, options: message.selected, paper: message.paper, artifact: message.artifact?.id }
        : skip
          ? { skip: true }
          : { note: message.draft, options: message.selected, paper: message.paper, artifact: message.artifact?.id, recordOnly: !autoFollowup };
      if (await send(payload)) {
        setDraft('');
        if (!skip && message.paper) onRemovePaper();
        if (!skip && message.artifact) removeArtifact();
        if (pause) setAutoFollowup(false);
      }
    } finally { setSending(false); }
  }

  const [voiceSends, setVoiceSends] = useState(false);
  async function replyByVoice(sendImmediately) {
    if (listening) return stop();
    setVoiceSends(sendImmediately);
    window.speechSynthesis?.cancel();
    setVoiceError('');
    try {
      const text = await listen();
      if (!text) return;
      const message = latest.current;
      const note = [message.draft, text].filter(Boolean).join('\n').slice(0, waiting ? 1500 : 8000);
      setDraft(note);
      if (sendImmediately) await submit('send', { ...message, draft: note });
      else requestAnimationFrame(() => document.getElementById('reply')?.focus());
    } catch (err) { setVoiceError(errorText(err)); }
  }

  return <form id="idea-reply" className="reply composer studio-composer-box" onSubmit={event => { event.preventDefault(); void submit(); }}>
    {!custom && <ReplyInput waiting={waiting} draft={draft} setDraft={setDraft} />}
    {waiting && selected.length > 0 && <p className="reply-selection-summary" role="status">
      将发送：{selected.map(index => choices[index]).filter(Boolean).join('；')}
    </p>}
    {(paper || artifact) && <div className="composer-attachments-tray">
      <PaperReference paper={paper} remove={onRemovePaper} />
      {artifact && <Suspense fallback={null}><LazyStudioAttachment key={artifact.id} attachment={artifact} remove={removeArtifact} /></Suspense>}
    </div>}
    {voiceError && <p className="error voice-feedback" role="alert">{voiceError}</p>}
    {listening && <p className="voice-live-banner" role="status">
      <span className="pulse-dot" aria-hidden="true" />
      {partial
        ? `正在听写：${partial}`
        : (voiceSends ? '正在听写，识别结束后自动发送…' : '正在听写，识别结果将填入草稿…')}
    </p>}
    <div className="composer-bottom-bar">
      <div className="attachment-actions composer-tools" role="group" aria-label="输入和引用">
        <ContextTokenMeter
          historyTokens={historyTokens}
          draftTokens={estimateTokens(draft)}
          limit={contextLimitFor(provider, entries.find(e => e.id === provider)?.model)}
        />
        <ModelPickerPill
          entries={entries}
          provider={provider}
          disabled={pending || sending}
          onOpenSettings={onSettings}
          onRefreshSettings={onRefreshSettings}
        />
        {provider && <button type="button" className="quiet icon-label" aria-pressed={!autoFollowup}
          title={autoFollowup ? '继续追问' : '仅记录'}
          onClick={() => setAutoFollowup(v => !v)}>
          <Icon name={autoFollowup ? 'socratic' : 'pause'} />{autoFollowup ? '自动追问' : '仅记录'}
        </button>}
        <button className="quiet" type="button" title="引用本地文献片段" onClick={onPickPaper}><Icon name="book" />论文</button>
        <button className="quiet" type="button" disabled={pending || sending || (listening && voiceSends)}
          title={listening && !voiceSends ? '取消听写' : '使用语音听写到草稿'}
          aria-pressed={listening && !voiceSends} onClick={() => void replyByVoice(false)}>
          <Icon name="microphone" />{listening && !voiceSends ? '停止听写' : '听写'}
        </button>
      </div>
      <footer className="capture-actions">
        {count > 0 && <span className="selected-count">已选 {count} 项</span>}
        {waiting && <button type="button" className="quiet reply-secondary-action" onClick={() => void submit('pause')} disabled={pending || sending || listening}
          title="结束当前追问并切换为自主记录模式">暂停追问</button>}
        {waiting && <button type="button" className="quiet reply-secondary-action" onClick={() => void submit('skip')} disabled={pending || sending || listening}
          title="跳过本轮追问">跳过</button>}
        <button className="quiet icon-label voice-action"
          type="button" disabled={pending || sending || (listening && !voiceSends)}
          aria-pressed={listening && voiceSends}
          aria-label={listening && voiceSends ? '取消语音发送' : '语音发送'}
          title={listening && voiceSends ? '取消语音发送' : '语音发送'}
          onClick={() => void replyByVoice(true)}>
          <span>{listening && voiceSends ? '取消发送' : '语音发送'}</span>
        </button>
        <button type="submit" className="primary send-icon icon-label" disabled={!canSend || pending || sending || listening}
          aria-label={provider && autoFollowup ? '发送' : '保存'} title={provider && autoFollowup ? '发送并继续 · Ctrl+Enter' : '仅保存到本机 · Ctrl+Enter'}>
          <span>{provider && autoFollowup ? '发送' : '记录'}</span>
          <Icon name="send" />
        </button>
      </footer>
    </div>
  </form>;
}

function IdeaConversation({ draftCache,
  visible,
  idea,
  ideas,
  openIdea,
  openPaper,
  provider,
  entries,
  onSettings,
  onRefreshSettings,
  paper,
  onPickPaper,
  onRemovePaper,
  targetJob,
  notebookOpen,
  onToggleNotebook,
  onCloseNotebook,
  artifact,
  removeArtifact,
  onBindEvidence,
  onHandoffAgent,
  railOpen,
}) {
  const [inspector, commitInspector] = useState(() => targetJob ? 'research' : '');
  const [setInspector] = useState(() => createNavigator(next => {
    if (next === 'notebook') return prepareRoute('notebook');
    if (next !== 'evidence') return null;
    const route = prepareRoute('evidence');
    const data = warmEvidence(idea.id);
    return route || data ? Promise.all([route, data && within(data, 300)]) : null;
  }, commitInspector));
  const [workbenchFull, setWorkbenchFull] = useState(false);
  const [claimSeed, setClaimSeed] = useState(null);
  const evidenceButton = useRef(null);
  const feed = useRef(null);
  const prevNotebookOpen = useRef(notebookOpen);

  useLayoutEffect(() => {
    if (prevNotebookOpen.current === notebookOpen) return;
    prevNotebookOpen.current = notebookOpen;
    if (notebookOpen) setInspector('notebook');
    else setInspector(cur => cur === 'notebook' ? '' : cur);
  }, [notebookOpen]);

  function selectInspector(next) {
    const target = inspector === next ? '' : next;
    setInspector(target);
    if (target === 'notebook' && !notebookOpen) onToggleNotebook();
    if (target !== 'notebook' && notebookOpen) onCloseNotebook();
    if (!target) setWorkbenchFull(false);
  }

  function closeEvidence() {
    setInspector('');
    setWorkbenchFull(false);
    setClaimSeed(null);
    evidenceButton.current?.focus();
  }

  function sendToEvidence(text) {
    setClaimSeed({ text: (text || '').trim().slice(0, 2000), seq: Date.now() });
    if (notebookOpen) onCloseNotebook();
    setInspector('evidence', () => requestAnimationFrame(() => document.querySelector('.evidence-panel textarea')?.focus({ preventScroll: true })));
  }

  const [error, setError] = useState('');
  const [selected, setSelected] = useState([]);
  const [custom, setCustom] = useState(false);
  const [replyDraft, setReplyDraft] = useState(() => draftCache.current.get(idea.id) || '');
  useLayoutEffect(() => {
    if (replyDraft) draftCache.current.set(idea.id, replyDraft);
    else draftCache.current.delete(idea.id);
  }, [replyDraft, idea.id, draftCache]);
  const [autoFollowup, setAutoFollowup] = useState(true);
  const [copiedThread, setCopiedThread] = useState(false);
  const [selectionBar, setSelectionBar] = useState(null);
  const { jobs } = useResearchJobs(idea.id);
  const ideaHistoryTokens = useMemo(() => estimateTokens([
    idea.body,
    idea.excerpt,
    ...(idea.discussion || []).map(item => [item.message, item.question, item.answer?.note, ...(item.answer?.options || [])].filter(Boolean).join('\n')),
  ].filter(Boolean).join('\n')), [idea.id, idea.body, idea.excerpt, idea.discussion]);

  const latest = useRef(null);
  const previousPaper = useRef(paper);
  const pending = ['queued', 'running'].includes(idea.status);
  const round = idea.discussion.at(-1);
  const waitingForAnswer = round?.question && !round.answer;
  const activeJobsCount = jobs.filter(job => job.status !== 'superseded').length;
  const displayState = ideaDisplayStatus(idea);

  useEffect(() => {
    if (!visible || !waitingForAnswer || !round?.options?.length) return;
    function onNumberKey(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const choiceFocused = event.target?.closest?.('.choice');
      if (!choiceFocused && event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      const num = Number(event.key);
      if (!Number.isInteger(num) || num < 1 || num > round.options.length) return;
      const idx = num - 1;
      event.preventDefault();
      setSelected(prev => prev.includes(idx) ? prev.filter(item => item !== idx) : [...prev, idx]);
    }
    window.addEventListener('keydown', onNumberKey);
    return () => window.removeEventListener('keydown', onNumberKey);
  }, [visible, waitingForAnswer, round?.options?.length]);

  function handleFeedSelection() {
    const sel = window.getSelection();
    const text = sel?.toString().trim() || '';
    if (!text || !feed.current) { setSelectionBar(null); return; }
    const anchor = sel.anchorNode?.parentElement || sel.anchorNode;
    const focus = sel.focusNode?.parentElement || sel.focusNode;
    if (!feed.current.contains(anchor) || !feed.current.contains(focus)) { setSelectionBar(null); return; }
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) { setSelectionBar(null); return; }
    setSelectionBar({
      text: text.slice(0, 2000),
      rect: {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        width: rect.width,
        height: rect.height,
        x: rect.x,
        y: rect.y,
      },
    });
  }

  useEffect(() => {
    if (!selectionBar) return;
    const clear = () => setSelectionBar(null);
    const onPointerDown = event => {
      if (!event.target.closest?.('.ss-selection-bar, .feed-selection-popover')) clear();
    };
    const onKeyDown = event => { if (event.key === 'Escape') clear(); };
    const el = feed.current;
    el?.addEventListener('scroll', clear, { passive: true });
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      el?.removeEventListener('scroll', clear);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectionBar]);

  const copiedThreadTimer = useRef(null);
  useEffect(() => () => clearTimeout(copiedThreadTimer.current), []);
  async function copyThreadMarkdown() {
    try {
      await navigator.clipboard.writeText(formatIdeaMarkdown(idea));
      setCopiedThread(true);
      notify.copied('已复制思辨记录 Markdown');
      clearTimeout(copiedThreadTimer.current);
      copiedThreadTimer.current = setTimeout(() => setCopiedThread(false), 1600);
    } catch { /* ignore */ }
  }

  function exportThreadMarkdown() {
    try {
      const md = formatIdeaMarkdown(idea);
      const safeName = title(idea).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60) || 'sparkseed-discussion';
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeName}.md`;
      a.click();
      notify.success('已导出 Markdown');
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { /* ignore */ }
  }

  useEffect(() => () => window.speechSynthesis?.cancel(), [round?.question, inspector, visible]);

  function readQuestion() {
    const speech = window.speechSynthesis;
    if (!speech || !waitingForAnswer) return;
    if (speech.speaking) { speech.cancel(); return; }
    const utterance = new SpeechSynthesisUtterance([round.question,
      ...round.options.map((option, index) => `选项 ${index + 1}，${option}`)].join('。'));
    utterance.lang = 'zh-CN';
    utterance.onerror = event => {
      if (!['interrupted', 'canceled'].includes(event.error)) setError('朗读失败，请检查 Windows 语音设置。');
    };
    speech.speak(utterance);
  }

  useEffect(() => {
    if (targetJob) {
      if (notebookOpen) onCloseNotebook();
      setInspector('research');
    }
  }, [targetJob]);

  useEffect(() => {
    if (paper && previousPaper.current !== paper) {
      if (workbenchFull) setWorkbenchFull(false);
      requestAnimationFrame(() => document.getElementById('reply')?.focus());
    }
    previousPaper.current = paper;
  }, [paper, workbenchFull]);

  const prevDiscussionCount = useRef(idea.discussion.length);
  useLayoutEffect(() => {
    const grew = idea.discussion.length > prevDiscussionCount.current;
    prevDiscussionCount.current = idea.discussion.length;
    if (grew || idea.discussion.length > 1) latest.current?.scrollIntoView({ block: 'nearest' });
  }, [idea.discussion.length, idea.status]);

  async function ask(response, selectedProvider) {
    setError('');
    try {
      await api.ask(idea.id, response, selectedProvider);
      setSelected([]);
      setCustom(false);
      return true;
    } catch (err) { setError(errorText(err)); return false; }
  }

  const hideChatThread = Boolean(inspector && workbenchFull);
  const workbenchRef = useRef(null);
  useLayoutGlide(workbenchRef, (inspector ? (workbenchFull ? 'full' : 'open') : 'closed') + (railOpen ? ':rail' : ''), dialogueGlide);

  const dockRef = useRef(null);
  const closingDock = useClosingPanel(inspector, dockRef);
  const dock = inspector || closingDock?.value || '';
  const coveredChat = useNarrowWorkspace(workbenchRef, Boolean(inspector) && !workbenchFull);

  return <div ref={workbenchRef} className="dialogue-workbench" data-inspector={inspector || undefined} data-full={workbenchFull || undefined}>
    <article className="idea chat" hidden={hideChatThread} inert={coveredChat || undefined}>
      <header className="chat-header research-chat-header">
        <div className="chat-title-block">
          <div className="chat-title-row">
            <h1 title={title(idea)}>{title(idea)}</h1>
            <span className="status-pill" data-status={displayState.key}>{displayState.label}</span>
          </div>
          <div className="chat-subtitle-meta">
            {idea.created && Number.isFinite(Date.parse(idea.created)) && (
              <time dateTime={idea.created}>{dates.format(new Date(idea.created))}</time>
            )}
            <span>· {idea.discussion.length + 1} 条记录</span>
            {idea.paper && <span className="chat-subtitle-paper" title={idea.paper}>· <Icon name="book" /><span>{idea.paper}</span></span>}
          </div>
        </div>

        <div className="chat-workbench-toggles">
          <div className="chat-utility-actions">
            {waitingForAnswer && window.speechSynthesis && <button type="button" className="quiet icon-only-btn"
              title="朗读追问" aria-label="朗读追问" onClick={readQuestion}>
              <Icon name="play" />
            </button>}
            <button type="button" className="quiet icon-only-btn"
              title={copiedThread ? '已复制' : '复制'}
              aria-label={copiedThread ? '已复制' : '复制'}
              onClick={() => void copyThreadMarkdown()}>
              <Icon name={copiedThread ? 'check' : 'copy'} />
            </button>
            <button type="button" className="quiet icon-only-btn" title="导出"
              aria-label="导出" onClick={exportThreadMarkdown}>
              <Icon name="export" />
            </button>
            {onHandoffAgent && (
              <button type="button" className="quiet icon-label" aria-label="带入工作模式" title="将思辨记录带入工作草稿"
                onClick={() => onHandoffAgent({
                  mode: 'work',
                  title: title(idea),
                  prompt: `请基于以下思辨记录继续制定可执行方案或代码实现：\n\n${formatIdeaMarkdown(idea).slice(0, 2600)}`,
                  seq: Date.now(),
                })}>
                <Icon name="agent" />
                <span>转工作</span>
              </button>
            )}
          </div>
          <span className="chat-header-divider" aria-hidden="true" />
          <div className="segmented-pills" role="group" aria-label="思辨面板">
            <button type="button" className="quiet icon-label" aria-label="研究" aria-pressed={inspector === 'research'}
              onClick={() => selectInspector('research')}>
              <Icon name="search" /><span>研究</span>{activeJobsCount > 0 && <em className="mini-badge">{activeJobsCount}</em>}
            </button>
            <button ref={evidenceButton} type="button" className="quiet icon-label" aria-label="证据" aria-expanded={inspector === 'evidence'}
              aria-pressed={inspector === 'evidence'}
              {...prefetchProps('evidence')}
              onPointerOver={() => { void warmEvidence(idea.id); }}
              onPointerDown={event => { if (window.getSelection()?.toString().trim()) event.preventDefault(); }}
              onClick={() => {
                const sel = window.getSelection();
                const msg = node => (node?.parentElement || node)?.closest?.('.message');
                const from = msg(sel?.anchorNode);
                const to = msg(sel?.focusNode);
                const picked = from && from === to && feed.current?.contains(from)
                  ? sel.toString().trim().slice(0, 2000) : '';
                if (picked) {
                  sel.removeAllRanges();
                  sendToEvidence(picked);
                } else if (inspector === 'evidence') {
                  closeEvidence();
                } else {
                  if (notebookOpen) onCloseNotebook();
                  setInspector('evidence', () => requestAnimationFrame(() => document.querySelector('.evidence-panel textarea')?.focus({ preventScroll: true })));
                }
              }}>
              <Icon name="shield" /><span>证据</span>
            </button>
            <button type="button" className="quiet icon-label" aria-label="记录" aria-pressed={inspector === 'notebook'} {...prefetchProps('notebook')}
              onClick={() => selectInspector('notebook')}>
              <Icon name="document" /><span>记录</span>
            </button>
          </div>
        </div>
      </header>

      <div className="chat-feed" ref={feed} onMouseUp={handleFeedSelection} onKeyUp={handleFeedSelection}>
        <SelectionFloatingBar
          rect={selectionBar?.rect}
          open={Boolean(selectionBar)}
          onClose={() => setSelectionBar(null)}
          className="feed-selection-popover"
        >
          <button type="button" className="quiet icon-label" onMouseDown={e => e.preventDefault()} onClick={() => {
            const text = selectionBar?.text || '';
            window.getSelection()?.removeAllRanges();
            setSelectionBar(null);
            if (text) sendToEvidence(text);
          }}>
            <Icon name="shield" />送入证据台
          </button>
          <span className="popover-divider" aria-hidden="true" />
          <button type="button" className="quiet icon-label" onMouseDown={e => e.preventDefault()} onClick={async () => {
            const text = selectionBar?.text || '';
            try {
              await navigator.clipboard.writeText(text);
              notify.copied();
            } catch { /* ignore */ }
            window.getSelection()?.removeAllRanges();
            setSelectionBar(null);
          }}>
            <Icon name="copy" />复制
          </button>
        </SelectionFloatingBar>
        <div className="seed-origin-banner">
          <Message type="user-message" roleLabel="原始记录" copyText={idea.body || idea.excerpt} onQuoteEvidence={sendToEvidence}>
            {idea.body && <p className="body-text">{idea.body}</p>}
            {(idea.paper || idea.page) && <p className="source seed-source-pill">
              <Icon name="location" />{[idea.paper, idea.page && '第 ' + idea.page + ' 页'].filter(Boolean).join(' · ')}
            </p>}
            {idea.excerpt && <blockquote>{idea.excerpt}</blockquote>}
          </Message>
        </div>

        {idea.discussion.map((item, index) => 'message' in item
          ? <Message key={index} type="user-message" roleLabel={`补充 · 第 ${index + 1} 步`}
              copyText={item.message} onQuoteEvidence={sendToEvidence}>
              {item.message && <p className="body-text">{item.message}</p>}
              <PaperReference paper={item.paper} />
              {item.artifact && <Suspense fallback={null}><LazyStudioAttachment attachment={item.artifact} /></Suspense>}
            </Message>
          : <div key={index} className="exchange">
              <Message type="agent-message" roleLabel={`追问 · 第 ${index + 1} 轮`}
                copyText={item.question} onQuoteEvidence={sendToEvidence}>
                {item.answer
                  ? <p className="resolved-question-text">{item.question}</p>
                  : <Question round={item} roundIndex={idea.discussion.filter(r => r.question).length} selected={selected} onSelect={setSelected} custom={custom}
                      hint="可多选"
                      onCustom={checked => {
                        setCustom(checked);
                        if (checked) requestAnimationFrame(() => document.getElementById('reply')?.focus());
                      }}>
                      <ReplyInput waiting draft={replyDraft} setDraft={setReplyDraft} custom />
                    </Question>}
                <AgentActivity activity={item.activity} />
              </Message>
              {item.answer && <Message type="user-message" roleLabel="你的回应"
                copyText={item.answer.skipped ? '' : [...item.answer.options, item.answer.note].filter(Boolean).join('\n')}
                onQuoteEvidence={sendToEvidence}>
                <p className="body-text">
                  {item.answer.skipped ? '这题先跳过' : [...item.answer.options, item.answer.note].filter(Boolean).join('\n')}
                </p>
                <PaperReference paper={item.answer.paper} />
                {item.answer.artifact && <Suspense fallback={null}><LazyStudioAttachment attachment={item.answer.artifact} /></Suspense>}
              </Message>}
            </div>)}

        <ResearchActivity jobs={jobs} open={() => {
          if (notebookOpen) onCloseNotebook();
          setInspector('research');
        }} />
        <div ref={latest} />
      </div>

      <div className="chat-end">
        {pending && <div className="status-line active-thinking-bar" role="status">
          <span className="thinking-lead">
            <span className="pulse-dot" aria-hidden="true" />
            <span>{labels[idea.status]}…</span>
          </span>
          <button className="quiet" onClick={() => void api.cancel(idea.id).catch(() => {})}>停止</button>
        </div>}
        {!pending && !waitingForAnswer && (idea.status === 'failed' || idea.error) && <div className="status-line error-retry-bar">
          <span>{idea.error || '上次请求未完成'}</span>
          <RetryAgent entries={entries} provider={idea.provider || provider} label="重试" run={agent => ask(undefined, agent)} />
        </div>}
        {!pending && !waitingForAnswer && provider && idea.status !== 'failed' && !idea.error &&
          <div className="status-line chat-idle-bar">
            <span className="muted">
              {autoFollowup ? '已暂停追问' : '仅记录'}
            </span>
            <button className="quiet icon-label" onClick={() => { setAutoFollowup(true); void ask(); }}>
              <Icon name="socratic" />发起追问
            </button>
          </div>}
        <Reply enabled={visible && !hideChatThread} provider={provider} entries={entries} pending={pending}
          waiting={waitingForAnswer} selected={selected} choices={round?.options || []} custom={!hideChatThread && Boolean(waitingForAnswer) && custom}
          send={ask} onSettings={onSettings} onRefreshSettings={onRefreshSettings}
          historyTokens={ideaHistoryTokens}
          paper={paper} onPickPaper={onPickPaper} onRemovePaper={onRemovePaper}
          draft={replyDraft} setDraft={setReplyDraft} artifact={artifact} removeArtifact={removeArtifact}
          autoFollowup={autoFollowup} setAutoFollowup={setAutoFollowup} />
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </article>

    {dock && <section ref={dockRef} className="dialogue-side-dock" aria-label="思辨工作区"
      data-closing={closingDock ? '' : undefined} inert={closingDock ? true : undefined}
      style={closingDock ? { width: closingDock.width } : undefined}>
      {dock === 'research' && <div className="research-dock-shell">
        <header className="workbench-pane-header">
          <div className="workbench-pane-title">
            <span className="workbench-pane-icon"><Icon name="search" /></span>
            <div className="workbench-pane-copy">
              <div className="workbench-pane-title-row">
                <h2>文献研究</h2>
                {activeJobsCount > 0 && <span className="pill-counter">{activeJobsCount}</span>}
              </div>
              <p title={title(idea)}>{title(idea)}</p>
            </div>
          </div>
          <div className="inline-actions workbench-pane-actions">
            <button type="button" className="quiet icon-only-btn" title={workbenchFull ? '分栏' : '全宽'}
              aria-label={workbenchFull ? '分栏' : '全宽'} onClick={() => setWorkbenchFull(v => !v)}>
              <Icon name={workbenchFull ? 'minimize' : 'maximize'} />
            </button>
            <button type="button" className="quiet icon-only-btn" title="关闭文献研究" aria-label="关闭文献研究"
              onClick={() => { setInspector(''); setWorkbenchFull(false); }}>
              <Icon name="close" />
            </button>
          </div>
        </header>
        <div className="research-dock-scroll">
          <ResearchPanel key={idea.id} docked idea={idea} ideas={ideas} entries={entries} openIdea={openIdea} openPaper={openPaper}
            targetJob={targetJob} useRevision={revision => {
              setReplyDraft(previous => [previous, '根据论文查证，想进一步修改这条灵感。\n' + revision].filter(Boolean).join('\n\n')
                .slice(0, waitingForAnswer ? 1500 : 8000));
              setWorkbenchFull(false);
              if (coveredChat) setInspector('');
              requestAnimationFrame(() => document.getElementById('reply')?.focus());
            }} />
        </div>
      </div>}

      {dock === 'evidence' && <Suspense fallback={<RouteFallback variant="panel" />}><LazyEvidencePanel ideaId={idea.id} visible={visible} selectedText={claimSeed}
        onClose={closeEvidence} onBind={(claim, button) => onBindEvidence(idea.id, claim, button)} onOpen={openPaper} /></Suspense>}

      {dock === 'notebook' && <Suspense fallback={<RouteFallback variant="panel" />}><LazyNotebook key={idea.id} mode="split" docked
        setMode={next => { if (!next) { onCloseNotebook(); setInspector(''); } }} ideaId={idea.id} /></Suspense>}
    </section>}
  </div>;
}

function ResearchWorkspace({ appearance }) {
  const [boot] = useState(() => ({ ideas: takeStartup('ideas'), settings: takeStartup('settings') }));
  const bootIdeas = Array.isArray(boot.ideas?.value) ? boot.ideas.value : null;
  const [ideas, setIdeas] = useState(() => bootIdeas || []);
  const [active, setActive] = useState(() => bootIdeas?.[0]?.id || '');
  const [settings, setSettings] = useState(() => boot.settings?.value || null);
  const [ideasReady, setIdeasReady] = useState(Boolean(bootIdeas));
  const [mode, commitMode] = useState('inbox');
  const [setMode] = useState(() => createNavigator(prepareRoute, commitMode));
  useWorkspaceMotion(mode);
  useEffect(() => { prefetchPrimaryRoutes(); }, []);
  const [sessionRailOpen, setSessionRailOpen] = useState(() => {
    if (typeof matchMedia === 'function' && matchMedia('(max-width: 960px)').matches) return false;
    return safeGet('sparkseed:session-rail') !== 'false';
  });
  const [notebookMode, commitNotebookMode] = useState('');
  const [setNotebookMode] = useState(() => createNavigator(next => (next ? prepareRoute('notebook') : null), commitNotebookMode));
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandMounted, setCommandMounted] = useState(false);
  const [voiceRequest, setVoiceRequest] = useState(0);
  const [counts, setCounts] = useState({ papers: 0, notes: 0, tasks: 0, attention: 0 });
  const [navTarget, setNavTarget] = useState({ id: '', seq: 0 });
  const openings = Array.isArray(appearance?.openings) ? appearance.openings : defaultOpenings;
  const openingsLenRef = useRef(openings.length);
  openingsLenRef.current = openings.length;
  const [openingIndex, setOpeningIndex] = useState(() => (openings.length ? Math.floor(Math.random() * openings.length) : 0));
  const safeOpeningIndex = openings.length ? ((openingIndex % openings.length) + openings.length) % openings.length : 0;
  const activeOpening = openings[safeOpeningIndex] || '';

  const nextOpening = useCallback(() => {
    setOpeningIndex(prev => (openings.length > 1 ? (prev + 1) % openings.length : 0));
  }, [openings.length]);

  const saveOpenings = useCallback(async (nextOpenings, nextIdx) => {
    if (!appearance) return false;
    try {
      await api.saveAppearance({ ...appearance, openings: nextOpenings });
      if (typeof nextIdx === 'number') setOpeningIndex(nextIdx);
      else setOpeningIndex(prev => (nextOpenings.length ? Math.min(prev, nextOpenings.length - 1) : 0));
      notify.success('开场语录已保存');
      return true;
    } catch (err) {
      notify.error(errorText(err));
      return false;
    }
  }, [appearance]);

  const openCommandPalette = useCallback(() => {
    setCommandMounted(true);
    setCommandOpen(true);
  }, []);

  const toggleCommandPalette = useCallback(() => {
    setCommandMounted(true);
    setCommandOpen(current => !current);
  }, []);

  useEffect(() => {
    if (typeof matchMedia === 'function' && matchMedia('(max-width: 960px)').matches) return;
    safeSet('sparkseed:session-rail', String(sessionRailOpen));
  }, [sessionRailOpen]);

  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined;
    const media = matchMedia('(max-width: 960px)');
    const sync = () => {
      if (media.matches) setSessionRailOpen(false);
      else setSessionRailOpen(safeGet('sparkseed:session-rail') !== 'false');
    };
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const isDialogueMode = ['inbox', 'new'].includes(mode);
  const toggleNotebook = () => setNotebookMode(previous => previous ? '' : 'float');
  const closeNotebook = () => setNotebookMode('');

  const [libraryId, setLibraryId] = useState('');
  const [starView, setStarView] = useState(initialStarView);
  const [starOptions, setStarOptions] = useState(loadStarPreferences);
  const [starRenderInfo, setStarRenderInfo] = useState();
  const [reducedStarMotion, setReducedStarMotion] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined;
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReducedStarMotion(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);

  useEffect(() => { saveStarPreferences(starOptions); }, [starOptions]);

  const [section, setSection] = useState('appearance');
  const [agentHandoff, setAgentHandoff] = useState(null);
  const [draft, setDraft] = useState(blank);

  const [navCollapsed, setNavCollapsed] = useState(() => safeGet('sparkseed:nav-collapsed') === 'true');
  const toggleNavRail = useCallback(() => {
    setNavCollapsed(prev => {
      const next = !prev;
      safeSet('sparkseed:nav-collapsed', String(next));
      return next;
    });
  }, []);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickDraft, setQuickDraft] = useState(blank);
  const [paperPicker, commitPaperPicker] = useState(null);
  const [setPaperPicker] = useState(() => createNavigator(next => (next ? prepareRoute('papers') : null), commitPaperPicker));
  const [researchTarget, setResearchTarget] = useState(null);
  const [replyPapers, setReplyPapers] = useState({});
  const [draftArtifacts, setDraftArtifacts] = useState({});
  const [researchDrafts, setResearchDrafts] = useState({});
  const [skillDraft, setSkillDraft] = useState(null);
  const [settingsError, setSettingsError] = useState('');
  const [ideasError, setIdeasError] = useState('');
  const beforeSettings = useRef('inbox');
  const beforeGuide = useRef('inbox');
  const navSeqRef = useRef(0);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const content = useRef(null);
  const scrollPositions = useRef({});
  const restoringScroll = useRef(false);
  const lastScrollTop = useRef(0);

  // Refresh global telemetry counts for Dock & Topbar badges (per-resource, versioned)
  const countSeq = useRef({ papers: 0, notes: 0, tasks: 0 });
  const refreshPapersCount = useCallback(() => {
    const seq = ++countSeq.current.papers;
    void api.listPapers?.().then(rows => {
      if (seq === countSeq.current.papers && Array.isArray(rows)) {
        writePageCache('papers', rows);
        setCounts(prev => prev.papers === rows.length ? prev : { ...prev, papers: rows.length });
      }
    }, () => {});
  }, []);
  const refreshNotesCount = useCallback(() => {
    const seq = ++countSeq.current.notes;
    void api.listNotes?.().then(rows => {
      if (seq === countSeq.current.notes && Array.isArray(rows)) {
        writePageCache('notes', rows);
        setCounts(prev => prev.notes === rows.length ? prev : { ...prev, notes: rows.length });
      }
    }, () => {});
  }, []);
  const refreshTasksCount = useCallback(() => {
    const seq = ++countSeq.current.tasks;
    void api.researchDashboard?.().then(jobs => {
      if (seq === countSeq.current.tasks && Array.isArray(jobs)) {
        writePageCache('tasks', jobs);
        const attention = jobs.filter(row => workStageGroup(row.workStage) === 'attention').length;
        const activeJobs = jobs.filter(row => ['attention', 'active'].includes(workStageGroup(row.workStage))).length;
        setCounts(prev => (prev.tasks === activeJobs && prev.attention === attention) ? prev : { ...prev, tasks: activeJobs, attention });
      }
    }, () => {});
  }, []);

  useEffect(() => {
    refreshPapersCount();
    refreshNotesCount();
    refreshTasksCount();
    let workTimer = null;
    const scheduleTasks = () => {
      clearTimeout(workTimer);
      workTimer = setTimeout(refreshTasksCount, 200);
    };
    const offPapers = api.onPapersChanged?.(refreshPapersCount);
    const offNotes = api.onNotesChanged?.(refreshNotesCount);
    const offWork = api.onResearchWorkChanged?.(scheduleTasks);
    return () => {
      clearTimeout(workTimer);
      offPapers?.();
      offNotes?.();
      offWork?.();
    };
  }, [refreshPapersCount, refreshNotesCount, refreshTasksCount]);

  // Global keyboard shortcuts: Ctrl+K (Command Palette), Ctrl+N (New Spark), Ctrl+/ (Toggle Session Rail)
  const shortcutState = useRef({ openNew: null, isDialogueMode: true });
  useEffect(() => {
    function onKeyDown(event) {
      if (event.isComposing || event.nativeEvent?.isComposing || event.keyCode === 229) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        toggleCommandPalette();
        return;
      }
      if (event.target.closest?.('dialog[open]')) return;
      if (mod && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        shortcutState.current.openNew?.();
      } else if (mod && event.key === '/' && shortcutState.current.isDialogueMode) {
        event.preventDefault();
        setSessionRailOpen(current => !current);
      } else if (mod && event.key.toLowerCase() === 'b' && (event.shiftKey || !event.target?.isContentEditable && !['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName))) {
        event.preventDefault();
        toggleNavRail();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleCommandPalette, toggleNavRail]);

  useLayoutEffect(() => {
    const element = content.current;
    if (!element) return;
    const target = scrollPositions.current[mode] || 0;
    if (!target && !lastScrollTop.current) return undefined;
    restoringScroll.current = true;
    let settled = false;
    let settleTimer = null;
    const stop = () => {
      if (settled) return;
      settled = true;
      restoringScroll.current = false;
      clearTimeout(settleTimer);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
    const restore = () => {
      element.scrollTop = target;
      lastScrollTop.current = element.scrollTop;
      if (Math.abs(element.scrollTop - target) < 1 && target === 0) return;
      if (Math.abs(element.scrollTop - target) < 1) stop();
    };
    const observeChild = () => {
      resizeObserver.disconnect();
      if (element.firstElementChild) resizeObserver.observe(element.firstElementChild);
      restore();
    };
    const resizeObserver = new ResizeObserver(restore);
    const mutationObserver = new MutationObserver(observeChild);
    observeChild();
    mutationObserver.observe(element, { childList: true });
    settleTimer = setTimeout(stop, 1200);
    element.addEventListener('wheel', stop, { passive: true });
    element.addEventListener('pointerdown', stop);
    element.addEventListener('keydown', stop);
    return () => {
      stop();
      element.removeEventListener('wheel', stop);
      element.removeEventListener('pointerdown', stop);
      element.removeEventListener('keydown', stop);
    };
  }, [mode]);

  const quickReturnFocus = useRef(null);
  const paperReturnFocus = useRef(null);
  const settingsRequest = useRef(0);
  const starSurface = mode === 'library' && settings?.libraryView === 'stars' &&
    !ideas.some(idea => idea.id === libraryId) && !quickOpen && !paperPicker;

  useEffect(() => {
    void api.setStarSurface(starSurface).catch(() => {});
    if (!starSurface) setStarRenderInfo(undefined);
  }, [starSurface]);

  const loadSettings = useCallback(async () => {
    const request = ++settingsRequest.current;
    try {
      const next = await api.getSettings();
      if (settingsRequest.current === request) { setSettings(next); setSettingsError(''); }
    } catch (err) {
      if (settingsRequest.current === request) setSettingsError(errorText(err));
      throw err;
    }
  }, []);

  const openSettings = useCallback((targetSection = 'appearance') => {
    if (modeRef.current !== 'settings') beforeSettings.current = modeRef.current;
    void loadSettings().catch(() => {});
    setQuickOpen(false);
    setPaperPicker(null);
    setMode('settings', () => setSection(targetSection));
  }, [loadSettings]);

  const selectTheme = useCallback(async nextMode => {
    if (!appearance) return;
    try {
      await api.saveAppearance({ ...appearance, mode: nextMode });
      notify.info(`已切换主题：${themeLabels[nextMode] || nextMode}`);
    } catch { /* ignore */ }
  }, [appearance]);

  const cycleTheme = useCallback(async () => {
    if (!appearance) return;
    const order = ['light', 'paper', 'graphite', 'black'];
    const currentIdx = order.indexOf(appearance.palette);
    const nextMode = order[(currentIdx + 1) % order.length];
    await selectTheme(nextMode);
  }, [appearance, selectTheme]);

  const toggleGlass = useCallback(async () => {
    if (!appearance) return;
    const nextGlass = appearance.glass === false;
    try {
      await api.saveAppearance({ ...appearance, glass: nextGlass });
      notify.info(nextGlass ? '已开启玻璃材质' : '已关闭玻璃材质');
    } catch { /* ignore */ }
  }, [appearance]);

  function useSource(result) {
    const excerpt = result.entries.length
      ? result.entries.map(item => [item.title, item.url, item.description].filter(Boolean).join('\n')).join('\n\n')
      : result.text;
    setDraft(previous => ({
      ...previous,
      paper: previous.paper || result.source + ' · ' + result.query,
      excerpt: [excerpt, previous.excerpt].filter(Boolean).join('\n\n').slice(0, 16000),
    }));
    openNew();
  }

  const openNew = useCallback(() => {
    setQuickOpen(false);
    setPaperPicker(null);
    setNotebookMode('');
    if (modeRef.current !== 'new' && openingsLenRef.current > 1) {
      setOpeningIndex(prev => (prev + 1) % openingsLenRef.current);
    }
    setMode('new');
  }, []);
  shortcutState.current = { openNew, isDialogueMode };

  useEffect(() => {
    let mounted = true;
    let version = 0;
    async function refresh(next, pending) {
      if (next) { setActive(next); setResearchTarget(null); setMode('inbox'); }
      const request = ++version;
      try {
        const rows = await (pending || api.list());
        if (mounted && request === version) {
          setIdeasError('');
          setIdeas(rows);
          setActive(previous => rows.some(row => row.id === previous) ? previous : rows[0]?.id || '');
          setLibraryId(previous => rows.some(row => row.id === previous) ? previous : '');
        }
      } catch (err) {
        if (mounted && request === version) setIdeasError(errorText(err));
      } finally {
        if (mounted) setIdeasReady(true);
      }
    }
    const unsubscribe = api.onChanged(next => void refresh(next));
    stopStartupWatch?.();
    void refresh(undefined, startupChanged ? undefined : boot.ideas?.promise);
    startupChanged = true;
    if (boot.settings) {
      const request = ++settingsRequest.current;
      void boot.settings.promise.then(next => {
        if (mounted && settingsRequest.current === request) { setSettings(next); setSettingsError(''); }
      }, err => {
        if (mounted && settingsRequest.current === request) setSettingsError(errorText(err));
      });
    } else void loadSettings().catch(() => {});
    return () => { mounted = false; unsubscribe(); };
  }, []);

  const openQuickCapture = useCallback((voice = false) => {
    setPaperPicker(null);
    setVoiceRequest(previous => voice === true ? previous + 1 : 0);
    const input = document.getElementById('quick-draft');
    if (input) {
      requestAnimationFrame(() => input.focus());
      return;
    }
    quickReturnFocus.current = document.activeElement;
    setQuickOpen(true);
  }, []);

  useEffect(() => { if (!quickOpen) setVoiceRequest(0); }, [quickOpen]);

  function closeQuickCapture(restore = true) {
    const previous = quickReturnFocus.current;
    setQuickOpen(false);
    setVoiceRequest(0);
    if (restore) requestAnimationFrame(() => {
      if (previous?.isConnected && previous.getClientRects().length) previous.focus({ preventScroll: true });
      else content.current?.focus({ preventScroll: true });
    });
  }

  useEffect(() => {
    let mounted = true;
    async function checkRequest() {
      const request = await api.takeCaptureRequest();
      if (request && mounted) openQuickCapture(request === 'voice');
    }
    const unsubscribe = api.onCaptureRequest(() => void checkRequest());
    void checkRequest();
    return () => { mounted = false; unsubscribe(); };
  }, []);

  const idea = ideas.find(row => row.id === active) || ideas[0];

  const openDiscussion = useCallback(id => {
    setResearchTarget(null);
    setQuickOpen(false);
    setPaperPicker(null);
    setNotebookMode('');
    setActive(id);
    setMode('inbox');
    content.current?.focus({ preventScroll: true });
  }, []);

  function openResearchJob(target) {
    openDiscussion(target.ideaId);
    setResearchTarget(target);
  }

  useEffect(() => api.onOpenResearchWork(openResearchJob), []);
  useEffect(() => api.onLanPairLink?.(() => {
    openSettings('general');
    window.dispatchEvent(new Event('sparkseed:lan-pair'));
  }), [openSettings]);
  useEffect(() => api.onAppNavigate?.(target => {
    if (target === 'settings') openSettings('appearance');
    else if (target === 'new') openNew();
    else if (target) openWorkspacePage(target);
  }), []);

  function usePaper(material) {
    const attach = previous => ({
      ...previous,
      paper: material.title,
      page: String(material.page),
      excerpt: material.translation
        ? (material.excerpt.slice(0, 3950) + '\n\n译文\n' + material.translation.slice(0, 3950))
        : material.excerpt,
    });
    if (paperPicker?.type === 'reply' || (paperPicker?.type === 'evidence' && paperPicker.ideaId)) {
      const id = paperPicker.id || paperPicker.ideaId;
      setReplyPapers(previous => ({ ...previous, [id]: material }));
      if (paperPicker.type === 'evidence' && mode !== 'inbox') openDiscussion(id);
    } else if (paperPicker?.type === 'quick') setQuickDraft(attach);
    else {
      setDraft(attach);
      if (!paperPicker) openNew();
    }
    setPaperPicker(null);
  }

  function openEvidencePaper(id, page, link) {
    paperReturnFocus.current = document.activeElement;
    setPaperPicker({ type: 'evidence', target: { id, page, link }, ideaId: mode === 'library' ? libraryId : idea?.id });
  }

  function bindDiscussionEvidence(ideaId, claim, button) {
    paperReturnFocus.current = button;
    setPaperPicker({ type: 'bind-evidence', ideaId, claim });
  }

  async function saveDiscussionEvidence(input) {
    const { ideaId, claim } = paperPicker;
    await api.changeEvidence(ideaId, { ...input, action: 'bind', claimId: claim.id });
    closePaperPicker();
  }

  function closePaperPicker() {
    setPaperPicker(null);
    if (paperPicker?.type === 'evidence' || paperPicker?.type === 'bind-evidence') {
      requestAnimationFrame(() => paperReturnFocus.current?.focus({ preventScroll: true }));
    }
  }

  function attachStudio(artifact, id) {
    const key = id || 'new';
    setDraftArtifacts(previous => ({ ...previous, [key]: { id: artifact.id, title: artifact.title, type: artifact.type } }));
    if (id) openDiscussion(id);
    else openNew();
  }

  function removeStudio(key) {
    setDraftArtifacts(previous => ({ ...previous, [key]: undefined }));
  }

  const openWorkspacePage = useCallback((page, targetId = '', before) => {
    if (page === 'guide' && modeRef.current !== 'guide') beforeGuide.current = modeRef.current;
    setQuickOpen(false);
    setPaperPicker(null);
    navSeqRef.current += 1;
    const seq = navSeqRef.current;
    setMode(page, () => {
      setNotebookMode('');
      setNavTarget({ id: targetId, seq });
      before?.();
    });
  }, []);

  const openLibrary = useCallback(() => openWorkspacePage('library'), [openWorkspacePage]);
  const openPapers = useCallback(() => openWorkspacePage('papers'), [openWorkspacePage]);
  const openPapersTable = useCallback(() => {
    let tries = 0;
    const activateTable = () => {
      const btn = document.querySelector('.view-switch button[aria-label="表格视图"]');
      if (btn) {
        if (btn.getAttribute('aria-pressed') !== 'true') btn.click();
        return;
      }
      if (++tries < 30) requestAnimationFrame(activateTable);
    };
    openWorkspacePage('papers', '', () => requestAnimationFrame(activateTable));
  }, [openWorkspacePage]);
  const openNotes = useCallback(() => openWorkspacePage('notes'), [openWorkspacePage]);
  const openTasks = useCallback(() => openWorkspacePage('tasks'), [openWorkspacePage]);
  const openStudio = useCallback(() => openWorkspacePage('studio'), [openWorkspacePage]);
  const [agentMode, setAgentMode] = useState('chat');
  const [agentBusy, setAgentBusy] = useState(false);
  const thinkDrafts = useRef(new Map());
  const agentDrafts = useRef(new Map());
  const agentSessions = useRef(new Map());
  const lastConversation = useRef('think');
  const lastThinkPage = useRef('inbox');
  const inConversation = isDialogueMode || mode === 'agent';
  const launchpadVisible = mode === 'new' || (mode === 'inbox' && !idea && ideasReady);
  const stageRef = useRef(null);
  const launchpadRef = useRef(null);
  const coveredLaunchpad = useNarrowWorkspace(launchpadRef, launchpadVisible && Boolean(notebookMode));
  const launchDockRef = useRef(null);
  const closingLaunchDock = useClosingPanel(launchpadVisible ? notebookMode : '', launchDockRef);
  useLayoutGlide(launchpadRef, launchpadVisible ? (notebookMode ? 'open' : 'closed') + (sessionRailOpen ? ':rail' : '') : null, launchpadGlide);
  const railWidth = normalizeSidebarWidth(settings?.sidebarWidth);
  useLayoutEffect(() => {
    stageRef.current?.parentElement?.style.setProperty('--session-rail-width', railWidth + 'px');
  }, [railWidth]);
  const previousDialogue = useRef(isDialogueMode);
  useLayoutEffect(() => {
    if (previousDialogue.current === isDialogueMode) return;
    previousDialogue.current = isDialogueMode;
    softenStage(stageRef.current);
  }, [isDialogueMode]);
  useLayoutEffect(() => {
    if (isDialogueMode) lastThinkPage.current = mode;
    if (inConversation) lastConversation.current = isDialogueMode ? 'think' : agentMode;
  }, [inConversation, isDialogueMode, mode, agentMode]);
  function transferConversation(payload) {
    openWorkspacePage('agent', '', () => {
      setAgentMode(payload.mode === 'chat' ? 'chat' : 'work');
      setAgentHandoff(payload);
    });
  }
  function changeConversation(next) {
    if (mode === 'agent' && agentBusy) return;
    if (next === 'think') openWorkspacePage(idea ? lastThinkPage.current : 'new');
    else {
      openWorkspacePage('agent', '', () => setAgentMode(next));
    }
  }
  const inConversationRef = useRef(inConversation);
  inConversationRef.current = inConversation;
  const changeConversationRef = useRef(changeConversation);
  changeConversationRef.current = changeConversation;
  const handleOpenConversation = useCallback(() => {
    if (!inConversationRef.current) changeConversationRef.current(lastConversation.current);
  }, []);
  const handleCloseCommand = useCallback(() => setCommandOpen(false), []);
  const handleOpenLibraryIdea = useCallback(id => {
    openWorkspacePage('library', '', () => setLibraryId(id));
  }, [openWorkspacePage]);
  const handleVoiceCapture = useCallback(() => openQuickCapture(true), [openQuickCapture]);
  const handleCycleTheme = useCallback(() => { void cycleTheme(); }, [cycleTheme]);
  const handleSelectTheme = useCallback(nextMode => { void selectTheme(nextMode); }, [selectTheme]);
  const handleToggleGlass = useCallback(() => { void toggleGlass(); }, [toggleGlass]);
  const openGuide = useCallback(() => openWorkspacePage('guide'), [openWorkspacePage]);
  const openSettingsAppearance = useCallback(() => openSettings('appearance'), [openSettings]);
  const handleSaveSidebarWidth = useCallback(width => {
    setSettings(previous => previous && { ...previous, sidebarWidth: width });
    void api.setSidebarWidth(width).catch(() => loadSettings().catch(() => {}));
  }, [loadSettings]);

  function navigateFromGuide(target) {
    if (target === 'capture') return openQuickCapture(false);
    if (target === 'new') return openNew();
    if (['agents', 'skills', 'studio-skills', 'automation'].includes(target)) return openSettings(target);
    if (target === 'memory') return openSettings('research');
    openWorkspacePage(target);
  }

  return <div className="workspace"
    data-surface={starSurface ? 'stars' : paperPicker || mode === 'papers' ? 'papers' : mode}
    data-nav-collapsed={navCollapsed ? 'true' : undefined}
    data-star-motion={starSurface && (!starOptions.motion || reducedStarMotion) ? 'paused' : undefined}>

    {starSurface && <div className="workspace-star-background"><Suspense fallback={null}><LazySpaceBackground camera={starView.camera}
      preferences={starOptions} mapActive selectedId={starView.selectedId} ideas={ideas} onRenderInfo={setStarRenderInfo} /></Suspense></div>}

    <header className="workspace-topbar">
      <div className="topbar-left">
        <Tooltip content={navCollapsed ? '展开主导航' : '收起主导航'} shortcut="Ctrl+B" placement="bottom">
          <button type="button" className="quiet icon-only-btn topbar-nav-toggle"
            aria-pressed={navCollapsed}
            aria-label={navCollapsed ? '展开主导航栏' : '收起主导航栏'}
            onClick={toggleNavRail}>
            <Icon name="sidebar" />
          </button>
        </Tooltip>
        <WorkspaceBrand />
        <span className="topbar-divider" aria-hidden="true" />
        <span className="topbar-context-pill">
          {paperPicker ? '选择引用文献' : quickOpen ? '快速记录' : inConversation ? '对话' : modeNames[mode] || '工作区'}
        </span>
        {isDialogueMode && !sessionRailOpen && !paperPicker && <Tooltip content="展开对话列表" shortcut="Ctrl+/" placement="bottom">
          <button type="button"
            className="quiet topbar-rail-trigger icon-label"
            onClick={() => setSessionRailOpen(true)}>
            <Icon name="sidebar" />列表 · {ideas.length}
          </button>
        </Tooltip>}
      </div>

      {inConversation && !paperPicker && !quickOpen ? <ConversationModes
        value={isDialogueMode ? 'think' : agentMode} busy={mode === 'agent' && agentBusy}
        onChange={changeConversation} /> : <button type="button" className="topbar-omni-search"
        {...prefetchProps('command')}
        onClick={openCommandPalette}
        aria-label="全局检索">
        <Icon name="search" />
        <span>搜索</span>
        <kbd>Ctrl+K</kbd>
      </button>}

      <div className="topbar-right">
        {inConversation && !paperPicker && !quickOpen && <button type="button"
          className="quiet topbar-theme-btn" {...prefetchProps('command')} onClick={openCommandPalette}
          title="全局检索 · Ctrl+K" aria-label="全局检索"><Icon name="search" /></button>}
        <Tooltip content="快速记录" shortcut={settings?.shortcut || settings?.shortcutChoice || 'Ctrl+Shift+Space'} placement="bottom">
          <button type="button" className="quiet topbar-pill icon-label"
            aria-label="快速记录"
            onClick={() => openQuickCapture(false)}>
            <Icon name="bolt" />
            <span>快速记录</span>
          </button>
        </Tooltip>
        <Tooltip content="切换视觉主题" placement="bottom">
          <button type="button" className="quiet topbar-theme-btn icon-label"
            aria-label="切换外观主题"
            onClick={() => void cycleTheme()}>
            <Icon name={appearance?.palette === 'graphite' || appearance?.palette === 'black' ? 'moon' : 'sun'} />
            <span>{{ light: '清透', paper: '纸张', graphite: '石墨', black: '纯黑' }[appearance?.palette] || '主题'}</span>
          </button>
        </Tooltip>
      </div>
    </header>

    <Sidebar ideas={ideas} counts={counts}
      mode={paperPicker ? 'papers' : quickOpen ? 'capture' : mode}
      openNew={openNew}
      openLibrary={openLibrary}
      openPapers={openPapers}
      openNotes={openNotes}
      openTasks={openTasks}
      openStudio={openStudio}
      openConversation={handleOpenConversation}
      openSettings={openSettingsAppearance}
      quickCapture={openQuickCapture}
      openGuide={openGuide} />

    <div ref={stageRef} className="workspace-stage" inert={Boolean(paperPicker) || (quickOpen && !paperPicker) || undefined}>
      {isDialogueMode && <SessionRail ideas={ideas} active={idea?.id} mode={mode}
        open={sessionRailOpen} onToggle={setSessionRailOpen}
        openNew={openNew} openDiscussion={openDiscussion}
        savedWidth={settings?.sidebarWidth}
        onSaveWidth={handleSaveSidebarWidth} />}

      <main className="workspace-content" ref={content} tabIndex={-1}
        onScroll={event => { lastScrollTop.current = event.currentTarget.scrollTop; if (!restoringScroll.current) scrollPositions.current[mode] = event.currentTarget.scrollTop; }}>
        {ideasError && ['inbox', 'library'].includes(mode) && <p className="workspace-load-error error" role="alert">无法读取讨论记录。{ideasError}</p>}

        {mode === 'settings' ? settings
          ? <Suspense fallback={<RouteFallback />}><LazyPreferences section={section} onSection={setSection} data={settings} appearance={appearance}
              reload={loadSettings} close={() => setMode(beforeSettings.current)}
              researchDrafts={researchDrafts} setResearchDrafts={setResearchDrafts}
              onUseSource={useSource} openIdea={openDiscussion} skillDraft={skillDraft} setSkillDraft={setSkillDraft} /></Suspense>
          : settingsError ? <div className="idea workspace-load-error"><p className="error" role="alert">无法读取偏好设置。{settingsError}</p>
              <button type="button" onClick={() => void loadSettings().catch(() => {})}>重试</button>
            </div> : <RouteFallback />

          : mode === 'library' ? <Suspense fallback={<RouteFallback />}><LazyIdeaLibrary ideas={ideas} selected={libraryId} select={setLibraryId}
              starView={starView} setStarView={setStarView}
              starOptions={starOptions} changeStarOptions={change => setStarOptions(previous => ({ ...previous, ...change }))}
              starRenderInfo={starRenderInfo} reducedStarMotion={reducedStarMotion}
              openDiscussion={openDiscussion} openPaper={openEvidencePaper} newIdea={openNew}
              entries={settings?.entries || []} provider={settings?.provider} view={settings?.libraryView || 'cards'}
              changeView={async view => {
                await api.setLibraryView(view);
                await loadSettings();
              }}
              createSkill={targetIdea => { setSkillDraft(draftDiscussionSkill(targetIdea)); openSettings('skills'); }} /></Suspense>

          : mode === 'guide' ? <Suspense fallback={<RouteFallback />}><LazyUserGuide onNavigate={navigateFromGuide} onClose={() => setMode(beforeGuide.current || 'inbox')} /></Suspense>
          : mode === 'papers' ? <Suspense fallback={<RouteFallback />}><LazyPaperLibrary key={navTarget.id ? 'p-' + navTarget.seq : 'papers'} use={usePaper} initialPaperId={navTarget.id} /></Suspense>
          : mode === 'notes' ? <Suspense fallback={<RouteFallback />}><LazyNotesLibrary key={navTarget.id ? 'n-' + navTarget.seq : 'notes'} ideas={ideas} openIdea={openDiscussion} initialNoteId={navTarget.id} /></Suspense>
          : mode === 'tasks' ? <Suspense fallback={<RouteFallback />}><LazyResearchDashboard ideas={ideas} entries={settings?.entries || []} openJob={openResearchJob} /></Suspense>
          : mode === 'studio' ? <Suspense fallback={<RouteFallback />}><LazyStudio ideas={ideas} defaultIdea={idea?.id} entries={settings?.entries || []}
              insert={attachStudio} openAgents={() => openSettings('agents')} /></Suspense>
          : mode === 'agent' ? <Suspense fallback={<RouteFallback />}><LazyAgentWorkbench key={agentMode} wbMode={agentMode} onBusy={setAgentBusy} sessionCache={agentSessions} draftCache={agentDrafts} entries={settings?.entries || []} provider={settings?.provider}
              handoff={agentHandoff} onTransfer={transferConversation} onConsumeHandoff={() => setAgentHandoff(null)}
              onRefreshSettings={() => loadSettings().catch(() => {})}
              onOpenSettings={nextSection => openSettings(nextSection || 'agents')} /></Suspense>

          : idea && mode !== 'new' ? <IdeaConversation railOpen={sessionRailOpen} draftCache={thinkDrafts} key={idea.id} visible={!quickOpen && !paperPicker}
              idea={idea} ideas={ideas} openIdea={openDiscussion} openPaper={openEvidencePaper}
              onBindEvidence={bindDiscussionEvidence}
              onHandoffAgent={transferConversation}
              notebookOpen={Boolean(notebookMode)} onToggleNotebook={toggleNotebook} onCloseNotebook={closeNotebook}
              artifact={draftArtifacts[idea.id]} removeArtifact={() => removeStudio(idea.id)}
              targetJob={researchTarget?.ideaId === idea.id ? researchTarget.jobId : ''}
              provider={settings?.provider} entries={settings?.entries || []}
              onSettings={() => openSettings('agents')}
              onRefreshSettings={() => loadSettings().catch(() => {})}
              paper={replyPapers[idea.id]} onPickPaper={() => setPaperPicker({ type: 'reply', id: idea.id })}
              onRemovePaper={() => setReplyPapers(previous => ({ ...previous, [idea.id]: undefined }))} />

          : !ideasReady && mode !== 'new' ? <RouteFallback />

          : <div ref={launchpadRef} className="launchpad-layout" data-notebook={notebookMode ? 'open' : undefined}>
              <div className="empty launchpad-stage" inert={coveredLaunchpad || undefined}>
                <div className="launchpad-hero">
                  <OrbitPrint />
                  <div className="launchpad-eyebrow">
                    <span className="launchpad-kicker">思辨</span>
                  </div>
                  <div className="launchpad-hero-quote-row">
                    <h1 key={safeOpeningIndex}>{activeOpening || '新建思辨'}</h1>
                    <div className="launchpad-quote-actions">
                      {openings.length > 1 && <Tooltip content="换一条语录" placement="bottom">
                        <button type="button" className="quiet icon-only-btn launchpad-quote-btn" aria-label="换一条语录"
                          onClick={nextOpening}>
                          <Icon name="refresh" />
                        </button>
                      </Tooltip>}
                      <OpeningQuotesPopover
                        openings={openings}
                        activeIndex={safeOpeningIndex}
                        onPick={setOpeningIndex}
                        onSave={saveOpenings}
                      />
                    </div>
                  </div>
                </div>

                <div className="launchpad-pulse-strip">
                  <button type="button" className="launchpad-pulse-pill" {...prefetchProps('library')} onClick={openLibrary}>
                    <Icon name="library" />灵感库<strong><MetricNumber value={ideas.length} /></strong>
                  </button>
                  <button type="button" className="launchpad-pulse-pill" {...prefetchProps('papers')} onClick={openPapers}>
                    <Icon name="book" />文献库<strong><MetricNumber value={counts.papers || 0} /></strong>
                  </button>
                  <button type="button" className="launchpad-pulse-pill" {...prefetchProps('notes')} onClick={openNotes}>
                    <Icon name="document" />笔记库<strong><MetricNumber value={counts.notes || 0} /></strong>
                  </button>
                  <button type="button" className="launchpad-pulse-pill" data-tone={counts.attention > 0 ? 'amber' : undefined}
                    {...prefetchProps('tasks')} onClick={openTasks}>
                    <Icon name="queue" />{counts.attention > 0 ? '待确认任务' : '后台任务'}
                    <strong><MetricNumber value={counts.attention > 0 ? counts.attention : (counts.tasks || 0)} /></strong>
                  </button>
                </div>

                <IdeaComposer enabled={!quickOpen && !paperPicker} provider={settings?.provider}
                  entries={settings?.entries || []} onSettings={() => openSettings('agents')}
                  onRefreshSettings={() => loadSettings().catch(() => {})}
                  draft={draft} setDraft={setDraft}
                  onNotebook={toggleNotebook} notebookOpen={Boolean(notebookMode)}
                  artifact={draftArtifacts.new} removeArtifact={() => removeStudio('new')}
                  onPickPaper={() => setPaperPicker({ type: 'new' })} />

                <div className="launchpad-starters-grid ant-grid-24" aria-label="思辨模板">
                  {starters.map(({ label, desc, opening: promptSeed, icon }) => <button key={label}
                    className="starter-bento-card col-span-6" type="button" onClick={() => {
                      setDraft(previous => ({ ...previous, body: previous.body ? previous.body + '\n' + promptSeed : promptSeed }));
                      document.getElementById('draft')?.focus();
                    }}>
                    <span className="starter-card-icon"><Icon name={icon} /></span>
                    <span className="starter-card-copy">
                      <strong>{label}</strong><small>{desc}</small>
                    </span>
                    <Icon name="forward" className="starter-card-arrow" />
                  </button>)}
                </div>

                {ideas.length > 0 && <div className="launchpad-recent-strip">
                  <div className="launchpad-recent-head">
                    <span>近期思辨</span>
                    <button type="button" className="quiet" onClick={openLibrary}>全部 {ideas.length} 条</button>
                  </div>
                  <div className="launchpad-recent-grid ant-grid-24">
                    {ideas.slice(0, 4).map(row => {
                      const status = ideaDisplayStatus(row);
                      return <button key={row.id} type="button" className="recent-spark-card col-span-6"
                        onClick={() => openDiscussion(row.id)}>
                        <span className="recent-spark-head">
                          <Icon name={row.pinned_at ? 'pin' : 'discussion'} />
                          <strong>{title(row)}</strong>
                        </span>
                        <span className="recent-spark-snippet">{recentIdeaSnippet(row)}</span>
                        <span className="recent-spark-meta">
                          <span className="recent-spark-status" data-status={status.key}>{status.label}</span>
                          <span className="recent-spark-date">{recentIdeaDate(row)}</span>
                        </span>
                      </button>;
                    })}
                  </div>
                </div>}
              </div>

              {(notebookMode || closingLaunchDock) && <aside ref={launchDockRef} className="dialogue-side-dock"
                data-closing={closingLaunchDock ? '' : undefined} inert={closingLaunchDock ? true : undefined}
                style={closingLaunchDock ? { width: closingLaunchDock.width } : undefined}>
                <Suspense fallback={<RouteFallback variant="panel" />}><LazyNotebook key="draft" mode="split" docked setMode={setNotebookMode} ideaId="" /></Suspense>
              </aside>}
            </div>}
      </main>
    </div>

    {quickOpen && !paperPicker && <div className="spotlight-capture-overlay" role="dialog" aria-modal="true"
      aria-labelledby="quick-capture-title" onClick={event => {
        if (event.target === event.currentTarget) closeQuickCapture();
      }}>
      <section className="quick-capture-sheet">
        <header className="quick-capture-head">
          <div className="quick-capture-title-group">
            <span className="workbench-pane-icon"><Icon name="bolt" /></span>
            <div>
              <h1 id="quick-capture-title">快速记录</h1>
            </div>
          </div>
          <button type="button" className="quiet icon-only-btn" aria-label="关闭" title="关闭 (Esc)"
            onClick={() => closeQuickCapture()}>
            <Icon name="close" />
          </button>
        </header>
        <IdeaComposer quick enabled={!paperPicker} voiceRequest={voiceRequest} draft={quickDraft} setDraft={setQuickDraft}
          onClose={closeQuickCapture} onPickPaper={() => setPaperPicker({ type: 'quick' })} />
        <footer className="quick-capture-tips">
          <span><kbd>Ctrl+Enter</kbd> 保存</span>
          <span><kbd>Ctrl+Shift+Enter</kbd> 保存并讨论</span>
          <span><kbd>Esc</kbd> 关闭</span>
        </footer>
      </section>
    </div>}

    {paperPicker && <div className="paper-picker-overlay">
      <Suspense fallback={<RouteFallback />}>
        <LazyPaperLibrary
          use={paperPicker.claim ? undefined : usePaper}
          close={closePaperPicker}
          target={paperPicker.target}
          evidenceClaim={paperPicker.claim}
          saveEvidence={paperPicker.claim ? saveDiscussionEvidence : undefined} />
      </Suspense>
    </div>}

    {(commandMounted || commandOpen) && <Suspense fallback={null}>
      <LazyCommandPalette
        open={commandOpen}
        onClose={handleCloseCommand}
        ideas={ideas}
        shortcut={settings?.shortcut || settings?.shortcutChoice || 'Ctrl+Shift+Space'}
        onOpenIdea={openDiscussion}
        onOpenLibraryIdea={handleOpenLibraryIdea}
        onNavigate={openWorkspacePage}
        onOpenPapersTable={openPapersTable}
        onQuickCapture={openQuickCapture}
        onVoiceCapture={handleVoiceCapture}
        onCycleTheme={handleCycleTheme}
        onSelectTheme={handleSelectTheme}
        onToggleGlass={handleToggleGlass}
        glassEnabled={appearance?.glass !== false}
        currentThemeMode={appearance?.mode || 'system'}
        onOpenSettings={openSettings}
      />
    </Suspense>}
  </div>;
}

class WorkspaceErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    console.error('[Sparkseed UI ErrorBoundary]', error);
  }
  render() {
    if (this.state.error) {
      return <div className="workspace-error-fallback" role="alert">
        <div className="workspace-error-card">
          <span className="workbench-pane-icon"><Icon name="notice" /></span>
          <h2>页面异常</h2>
          <p className="muted">本地数据已保存。</p>
          <pre className="workspace-error-detail">{String(this.state.error?.message || this.state.error)}</pre>
          <div className="inline-actions">
            <button type="button" className="primary" onClick={() => this.setState({ error: null })}>恢复工作区</button>
            <button type="button" className="quiet" onClick={() => window.location.reload()}>重新加载页面</button>
          </div>
        </div>
      </div>;
    }
    return this.props.children;
  }
}

function App() {
  const [appearance, setAppearance] = useState(null);
  const [startup, setStartup] = useState(false);
  const finishStartup = useCallback(() => setStartup(false), []);
  useEffect(() => {
    let current = true;
    let changed = false;
    let first = true;
    function apply(next) {
      if (first) {
        first = false;
        setStartup(!matchMedia('(prefers-reduced-motion: reduce)').matches);
      }
      const prevPalette = document.documentElement.dataset.palette;
      const switching = prevPalette && prevPalette !== next.palette;
      if (switching) document.documentElement.dataset.themeSwitching = 'true';
      document.documentElement.dataset.palette = next.palette;
      document.documentElement.dataset.accent = next.accent;
      document.documentElement.dataset.typeface = next.typeface;
      ensureTypefaceLoaded(next.typeface);
      document.documentElement.dataset.fontSize = next.fontSize;
      document.documentElement.dataset.bold = next.bold;
      document.documentElement.dataset.glass = next.glass === false ? 'off' : 'on';
      if (switching) {
        void document.documentElement.offsetHeight;
        requestAnimationFrame(() => { delete document.documentElement.dataset.themeSwitching; });
      }
      setAppearance(next);
    }
    const off = api.onAppearance(next => { changed = true; apply(next); });
    void api.getAppearance().catch(() => resolveAppearance(undefined, matchMedia('(prefers-color-scheme: dark)').matches))
      .then(async next => {
        await within(Promise.allSettled([startupData.ideas?.promise, startupData.settings?.promise]), 120);
        if (current && !changed) apply(next);
      });
    return () => { current = false; off(); };
  }, []);
  useEffect(() => {
    const announced = new Set();
    return api.onFullTranslationProgress?.(event => {
      if (!event || event.status !== 'done') return;
      const key = event.request || `${event.paperId}:${event.done}`;
      if (announced.has(key)) return;
      announced.add(key);
      if (announced.size > 40) announced.clear();
      if (globalThis.__sparkseedActivePaperId === event.paperId) return;
      const name = String(event.title || '').trim();
      const label = name ? `《${name.slice(0, 26)}${name.length > 26 ? '…' : ''}》` : '文献';
      notify.success(`${label}后台全文翻译已完成（${event.done || 0}/${event.total || 0} 页），可直接阅读与问答`);
    });
  }, []);
  if (!appearance) return null;
  return <>
    <WorkspaceErrorBoundary><ResearchWorkspace appearance={appearance} /></WorkspaceErrorBoundary>
    <UpdatePushBanner />
    <TokenSharkBanner />
    <Suspense fallback={null}><LazyUsageStatsNotice ready={!startup} /></Suspense>
    <SparkToaster palette={appearance.palette} />
    <FirstLaunchStarPrompt ready={!startup} />
    {startup && <StartupSplash finish={finishStartup} />}
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
