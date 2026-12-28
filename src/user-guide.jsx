import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { GuideDemo } from './guide-demo.jsx';
import { safeGet, safeSet } from './safe-storage.mjs';
import { SparkCarousel } from './ui/carousel.jsx';
import { useNavIndicator } from './ui/settings-kit.jsx';
import './user-guide.css';

const topics = [
  {
    id: 'start', title: '概览', icon: 'guide',
    steps: [
      { title: '快速记录', scene: 'journey', action: ['capture', '打开快速记录'],
        body: '快速记录：Ctrl+Shift+Space。检索：Ctrl+K。' },
      { title: 'Agent 接入', scene: 'agent', action: ['agents', '前往 Agent 接入'],
        body: '偏好设置 → Agent 接入。' },
    ],
  },
  {
    id: 'capture', title: '快速记录', icon: 'capture',
    steps: [
      { title: '记录与出处', scene: 'capture', action: ['capture', '打开快速记录'],
        body: '快速记录：Ctrl+Shift+Space。引文、出处、论文。' },
      { title: '语音记录', scene: 'voice', action: ['capture', '打开快速记录'],
        body: '语音保存：Ctrl+Shift+Alt+Space。听写。' },
    ],
  },
  {
    id: 'discussion', title: '思辨', icon: 'socratic',
    steps: [
      { title: '思辨对话', scene: 'discussion', action: ['new', '新建思辨'],
        body: '选项：1–4。暂停追问。仅记录。' },
      { title: '记录与笔记库', scene: 'notes', action: ['notes', '打开笔记库'],
        body: '记录。笔记库。' },
    ],
  },
  {
    id: 'research', title: '后台任务', icon: 'history',
    steps: [
      { title: '文献查证', scene: 'research', action: ['tasks', '查看后台任务'],
        body: '研究。后台任务。文献初查。文献深查。' },
      { title: '灵感库', scene: 'merge', action: ['library', '打开灵感库'],
        body: '灵感库。关联星图。档案。' },
    ],
  },
  {
    id: 'search', title: '文献检索', icon: 'search',
    steps: [
      { title: '在线检索', scene: 'search-import', action: ['papers', '打开文献库'],
        body: '文献库 → 在线检索。官方地址。' },
      { title: '引文脉络', scene: 'citations', action: ['papers', '打开文献库'],
        body: '引文脉络。' },
      { title: '跨篇对比', scene: 'paper-compare', action: ['papers', '打开文献库'],
        body: '跨篇对比。存入笔记库。' },
    ],
  },
  {
    id: 'reader', title: '文献研读', icon: 'book',
    steps: [
      { title: '文献研读', scene: 'reader-mark', action: ['papers', '打开文献库'],
        body: '未读 / 在读 / 已读。目录 / 标注索引 / 全文搜索。' },
      { title: '译文与笔记', scene: 'reader-translation', action: ['papers', '打开文献库'],
        body: '原文 / 双语对照 / 逐段重排 / 纯译文。速读。本页导读。自测。' },
      { title: 'LaTeX 学术写作', scene: 'latex-writing', action: ['papers', '打开文献库'],
        body: '连续稿纸：简单 / 对照 / 专业。MathLive 可视化公式。导出 PDF。' },
    ],
  },
  {
    id: 'evidence', title: '证据台', icon: 'shield',
    steps: [
      { title: '证据台', scene: 'discussion-evidence', action: ['library', '打开灵感库'],
        body: '送入证据台。支持。反例。待核实。' },
    ],
  },
  {
    id: 'memory', title: '研究记忆', icon: 'memory',
    steps: [
      { title: '研究记忆', scene: 'memory', action: ['memory', '管理研究记忆'],
        body: '偏好设置。准则。记忆。' },
    ],
  },
  {
    id: 'studio', title: '科研制图', icon: 'layers',
    steps: [
      { title: '制图流程', scene: 'figure-intake', action: ['studio', '打开科研制图'],
        body: '数据图。流程图。概念示意。自由配图。演示文稿。' },
      { title: '数据图', scene: 'figure-output', action: ['studio', '打开科研制图'],
        body: '期刊预设。本机渲染。复制 SVG。' },
      { title: '流程图', scene: 'flow-review', action: ['studio', '打开科研制图'],
        body: '框架与风格。逐块素材。整图排版。' },
      { title: '概念图', scene: 'figure-concept', action: ['studio', '打开科研制图'],
        body: '概念示意。画布。质检与依据。版本。' },
      { title: '作品与版本', scene: 'studio-insert', action: ['studio', '打开科研制图'],
        body: '项目。版本。' },
    ],
  },
  {
    id: 'agent', title: 'Agent', icon: 'agent',
    steps: [
      { title: 'Agent 工作台', scene: 'agent-workbench', action: ['agent', '打开 Agent'],
        body: '对话 / 工作双模式。统一发送与截停（Esc）。消息支持复制、分支、回退与赞踩。' },
      { title: 'CLI 与 API', scene: 'agent', action: ['agents', '前往 Agent 接入'],
        body: '本机 CLI。API 预设。' },
      { title: 'API 预设', scene: 'api-preset', action: ['agents', '前往 Agent 接入'],
        body: 'API 预设。默认引擎。' },
      { title: '技能', scene: 'skills', action: ['skills', '打开技能管理'],
        body: '科研技能。制图技能。SKILL.md。' },
      { title: '制图技能', scene: 'figure-skills', action: ['studio-skills', '打开制图技能'],
        body: '制图技能。' },
      { title: '自动化', scene: 'automation', action: ['automation', '打开自动化规则'],
        body: '关闭。只记录。自动执行。' },
      { title: '系统托盘', scene: 'tray', action: ['tasks', '查看后台任务'],
        body: '系统托盘。后台任务。' },
    ],
  },
];

const guideGroups = [
  { label: '工作区', ids: ['start', 'capture', 'discussion'] },
  { label: '文献与证据', ids: ['search', 'reader', 'evidence', 'research', 'memory'] },
  { label: '制图与设置', ids: ['studio', 'agent'] },
];
const groupedTopics = guideGroups.map(group => ({ label: group.label, items: group.ids.map(id => topics.find(topic => topic.id === id)) }));
const orderedTopics = groupedTopics.flatMap(group => group.items);
const pages = orderedTopics.reduce((total, item) => total + item.steps.length, 0);

const researchJourney = [
  ['compose', '快速记录', 'capture'],
  ['socratic', '思辨', 'discussion'],
  ['book', '文献库', 'reader-translation'],
  ['shield', '证据台', 'discussion-evidence'],
  ['flow', '科研制图', 'flow-review'],
  ['agent', 'Agent 工作台', 'agent-workbench'],
];

const shortcutsList = [
  { keys: 'Ctrl + K', desc: '全局搜索与命令' },
  { keys: 'Ctrl + N', desc: '新建思辨' },
  { keys: 'Ctrl + B', desc: '切换主导航' },
  { keys: 'Ctrl + /', desc: '思辨记录' },
  { keys: 'Ctrl + \\', desc: '笔记分栏' },
  { keys: 'Ctrl + S', desc: '保存当前内容' },
  { keys: '[ / ]', desc: 'Agent 侧栏' },
  { keys: 'Esc', desc: '截停回复 / 关闭弹窗' },
  { keys: 'Ctrl + Shift + Space', desc: '快速记录' },
  { keys: 'Ctrl + Enter', desc: '发送或保存' },
  { keys: '1–4', desc: '快速选择追问项' },
];

const productFeatures = [
  { icon: 'socratic', title: '思辨', target: 'new', action: '新建思辨' },
  { icon: 'book', title: '文献库', target: 'papers', action: '打开文献库' },
  { icon: 'shield', title: '灵感库', target: 'library', action: '打开灵感库' },
  { icon: 'document', title: '笔记库', target: 'notes', action: '打开笔记库' },
  { icon: 'layers', title: '科研制图', target: 'studio', action: '打开科研制图' },
  { icon: 'agent', title: 'Agent', target: 'agent', action: '打开 Agent' },
];

function ProductIntro({ onNavigate }) {
  const go = target => onNavigate?.(target);
  const [journeyIndex, setJourneyIndex] = useState(0);
  return <section className="guide-product" aria-labelledby="guide-product-title">
    <div className="guide-product-lead">
      <div className="guide-product-heading">
        <p className="guide-product-eyebrow">Sparkseed</p>
        <h2 id="guide-product-title">Sparkseed <span>火种</span></h2>
        <div className="guide-product-hero-actions">
          {onNavigate && <><button type="button" className="primary icon-label" onClick={() => go('new')}>
            <Icon name="compose" />新建思辨</button>
          <button type="button" className="quiet icon-label" onClick={() => go('papers')}>
            <Icon name="book" />打开文献库</button>
          <button type="button" className="quiet icon-label" onClick={() => go('studio')}>
            <Icon name="layers" />打开科研制图</button></>}
        </div>
        <ul className="guide-product-facts" aria-label="核心模块">
          <li>思辨</li><li>18 源文献库</li><li>LaTeX 写作</li><li>科研制图</li><li>Agent 工作台</li>
        </ul>
      </div>
      <div className="guide-product-emblem" aria-hidden="true">
        <img src={import.meta.env.BASE_URL + 'brand-mark.png'} alt="" />
        <span>Sparkseed<br />火种</span>
      </div>
    </div>

    <section className="guide-product-block guide-shortcuts-block" aria-labelledby="guide-shortcuts-title">
      <div className="guide-product-block-heading">
        <div><p>效率</p><h3 id="guide-shortcuts-title">快捷键</h3></div>
      </div>
      <div className="guide-shortcuts-grid">
        {shortcutsList.map((item, idx) => <div key={item.keys} className="guide-shortcut-item" style={{ '--guide-i': idx }}>
          <kbd>{item.keys}</kbd>
          <span>{item.desc}</span>
        </div>)}
      </div>
    </section>

    <section className="guide-product-block" aria-labelledby="guide-journey-title">
      <div className="guide-product-block-heading"><div><p>演示</p><h3 id="guide-journey-title">研究主流程</h3></div></div>
      <ol className="guide-product-journey" aria-label="研究流程" style={{ '--guide-journey': (journeyIndex + 1) / researchJourney.length }}>
        {researchJourney.map(([icon, title, id], idx) => <li key={id}>
          <button type="button" className="quiet" aria-pressed={journeyIndex === idx} aria-controls="guide-intro-demo" onClick={() => setJourneyIndex(idx)}>
            <span className="guide-journey-icon"><Icon name={icon} /></span>
            <span><strong>{title}</strong></span>
          </button>
        </li>)}
      </ol>
      <div className="guide-stage guide-intro-stage" id="guide-intro-demo">
        <SparkCarousel
          items={researchJourney}
          activeIndex={journeyIndex}
          onIndexChange={setJourneyIndex}
          showDots
          showArrows
          className="guide-journey-carousel"
          renderSlide={([, , id], idx) => (
            <GuideDemo id={id} autoPlay={journeyIndex === idx} />
          )}
        />
      </div>
    </section>

    <section className="guide-product-block" aria-labelledby="guide-features-title">
      <div className="guide-product-block-heading"><div><p>导航</p><h3 id="guide-features-title">工作区</h3></div></div>
      <div className="guide-feature-grid">
        {productFeatures.map((feature, idx) => <article className="guide-feature-card" key={feature.title} style={{ '--guide-i': idx }}>
          <header><span><Icon name={feature.icon} /></span></header>
          <h4>{feature.title}</h4>
          {onNavigate && <button type="button" className="quiet icon-label" onClick={() => go(feature.target)}>{feature.action}<Icon name="forward" /></button>}
        </article>)}
      </div>
    </section>

    <section className="guide-product-block guide-product-drawing" aria-labelledby="guide-drawing-title">
      <div className="guide-product-block-heading"><div><p>规范</p><h3 id="guide-drawing-title">科研制图</h3></div>
        {onNavigate && <button type="button" className="quiet icon-label" onClick={() => go('studio')}><Icon name="layers" />打开科研制图</button>}</div>
      <div className="guide-drawing-layout">
        <ol className="guide-drawing-steps">
          <li><span>1</span><div><strong>框架与风格</strong></div></li>
          <li><span>2</span><div><strong>逐块素材</strong></div></li>
          <li><span>3</span><div><strong>整图排版</strong></div></li>
          <li><span>4</span><div><strong>导出与版本</strong></div></li>
        </ol>
        <div className="guide-drawing-standard"><h4>视觉约束</h4>
          <div className="guide-benchmark-strip" aria-label="方法图基准">
            <div><strong>100</strong><span>开放方法图</span></div>
            <div><strong>77</strong><span>方法/架构图</span></div>
            <div><strong>11</strong><span>学科领域</span></div>
            <div><strong>1.23</strong><span>宽高比中位</span></div>
            <div><strong>72.8%</strong><span>近白留白</span></div>
          </div>
          <ul>
            <li>白底。阶段色不超过三种。</li>
            <li>细线。小箭头。小圆角。</li>
            <li>面板标记。阶段标题。</li>
          </ul>
        </div>
      </div>
    </section>
  </section>;
}

function readGuideProgress() {
  try {
    const saved = JSON.parse(safeGet('sparkseed:guide-progress') || '');
    const topic = orderedTopics.find(item => item.id === saved?.topicId);
    if (!topic) return { topicId: orderedTopics[0].id, index: 0 };
    const index = Number(saved.index);
    return { topicId: topic.id, index: Number.isInteger(index) ? Math.max(0, Math.min(index, topic.steps.length - 1)) : 0 };
  } catch {
    return { topicId: orderedTopics[0].id, index: 0 };
  }
}

export function UserGuide({ onNavigate, onClose }) {
  const restored = useRef(readGuideProgress());
  const [view, setView] = useState('guide');
  const [topicId, setTopicId] = useState(restored.current.topicId);
  const [index, setIndex] = useState(restored.current.index);
  const [direction, setDirection] = useState('next');
  const pageRef = useRef(null);
  const guideLayoutRef = useRef(null);
  const swipe = useRef(null);
  const [topicsRef, topicsIndicator] = useNavIndicator(`${view}:${topicId}`);
  const [lessonsRef, lessonsIndicator] = useNavIndicator(`${view}:${topicId}:${index}`);
  useLayoutEffect(() => {
    guideLayoutRef.current?.scrollTo({ top: 0 });
    pageRef.current?.scrollTo({ top: 0 });
  }, [topicId, index, view]);
  useEffect(() => {
    safeSet('sparkseed:guide-progress', JSON.stringify({ topicId, index }));
  }, [topicId, index]);
  useEffect(() => {
    if (!onClose) return undefined;
    function onKey(event) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const tag = event.target?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || event.target?.isContentEditable) return;
      onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const topic = orderedTopics.find(item => item.id === topicId) || orderedTopics[0];
  const step = topic.steps[Math.min(index, topic.steps.length - 1)];
  const position = orderedTopics.indexOf(topic);
  const page = orderedTopics.slice(0, position).reduce((total, item) => total + item.steps.length, 0) + index + 1;

  function go(id, lesson = 0) {
    const target = orderedTopics.findIndex(item => item.id === id);
    setDirection(target < position || (target === position && lesson < index) ? 'back' : 'next');
    setTopicId(id);
    setIndex(lesson);
  }
  function back() {
    if (index > 0) go(topic.id, index - 1);
    else if (position > 0) go(orderedTopics[position - 1].id, orderedTopics[position - 1].steps.length - 1);
  }
  function next() {
    if (index < topic.steps.length - 1) go(topic.id, index + 1);
    else if (position < orderedTopics.length - 1) go(orderedTopics[position + 1].id);
  }
  function swipeStart(event) {
    const touch = event.touches[0];
    swipe.current = event.touches.length === 1 && !event.target.closest?.('.guide-demo-player')
      ? { x: touch.clientX, y: touch.clientY } : null;
  }
  function swipeEnd(event) {
    const from = swipe.current;
    swipe.current = null;
    if (!from) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - from.x;
    const dy = touch.clientY - from.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    if (dx < 0) next(); else back();
  }

  return <section className="user-guide guide-page" aria-label="使用指南" ref={pageRef} onKeyDown={event => {
    if (view !== 'guide' || event.defaultPrevented || event.target?.closest?.('.guide-sections') ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); back(); }
    if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
  }}>
    <header className="guide-command-bar">
      <div className="guide-brand">
        <span className="guide-brand-icon"><Icon name="guide" /></span>
        <h1>使用指南</h1>
        <span className="guide-subtitle-pill">{view === 'guide' ? `第 ${page} / ${pages} 节 · ${topic.title}` : '概览'}</span>
      </div>
      <div className="guide-command-actions">
        <nav className="guide-sections library-views segmented-pills" aria-label="指南视图">
          <button type="button" className="quiet" aria-pressed={view === 'guide'} onClick={() => setView('guide')}>分步</button>
          <button type="button" className="quiet" aria-pressed={view === 'product'} onClick={() => setView('product')}>概览</button>
        </nav>
        {onClose && <button type="button" className="quiet icon-label guide-close" onClick={onClose} aria-label="返回工作区">
          <Icon name="back" /><span>返回工作区</span></button>}
      </div>
    </header>
    {view === 'product' ? <ProductIntro onNavigate={onNavigate} /> : <div className="guide-layout" ref={guideLayoutRef}>
      <nav className="guide-topics" aria-label="指南目录" ref={topicsRef}>
        <span className="guide-nav-indicator" ref={topicsIndicator} aria-hidden="true" />
        {groupedTopics.map(group => <div className="guide-topic-group" key={group.label} role="group" aria-label={group.label}>
          <span>{group.label}</span>
          {group.items.map(item => <button key={item.id} type="button" className="quiet icon-label"
            aria-current={item.id === topic.id ? 'page' : undefined} onClick={() => go(item.id)}>
            <Icon name={item.icon} />{item.title}</button>)}
        </div>)}
      </nav>
      <div className="guide-view" data-direction={direction}>
        {topic.steps.length > 1 && <nav className="guide-lessons" aria-label={topic.title + '的演示'} ref={lessonsRef}>
          <span className="guide-nav-indicator" ref={lessonsIndicator} aria-hidden="true" />
          {topic.steps.map((lesson, lessonIndex) => <button key={lesson.title + ':' + lessonIndex} type="button" className="quiet"
            aria-current={index === lessonIndex ? 'step' : undefined} onClick={() => go(topic.id, lessonIndex)}>{lesson.title}</button>)}
        </nav>}
        <div className="guide-lesson" onTouchStart={swipeStart} onTouchEnd={swipeEnd}>
          <div className="guide-copy" key={page} aria-live="polite">
            <p className="muted">{topic.title}{topic.steps.length > 1 && ' · ' + (index + 1) + '/' + topic.steps.length}</p>
            <h2>{step.title}</h2>
            <p>{step.body}</p>
          </div>
          {onNavigate && <button type="button" key={'try-' + page} className="primary icon-label guide-try" onClick={() => onNavigate(step.action[0])}>
            {step.action[1]}<Icon name="forward" />
          </button>}
          <div className="guide-stage" key={'stage-' + page}>
            <GuideDemo id={step.scene} />
          </div>
        </div>
        <div className="guide-footer">
          <button type="button" className="quiet icon-label" onClick={back} disabled={page <= 1}><Icon name="back" />上一步</button>
          <span className="guide-progress" aria-label={`第 ${page} 步，共 ${pages} 步`}>
            <i className="guide-progress-track" aria-hidden="true"><b style={{ transform: `scaleX(${page / pages})` }} /></i>
            {page} / {pages}
          </span>
          {page < pages ? <button type="button" className="quiet icon-label" onClick={next}>下一步<Icon name="forward" /></button>
            : <button type="button" className="quiet" onClick={() => go(orderedTopics[0].id)}>返回概览</button>}
        </div>
      </div>
    </div>}
  </section>;
}
