import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { guideExamples, guideScenes } from './guide-scenes.mjs';
import './guide-demo.css';

const {
  example, excerpt, idea, paper, question, claim, translationSource, translationText,
  latexFormula,
} = guideExamples;

const screens = {
  workspace: ['guide', 'Sparkseed'], capture: ['capture', '快速记录'], discussion: ['socratic', '思辨'],
  notes: ['document', '笔记库'], research: ['search', '后台任务'], merge: ['constellation', '灵感库'],
  papers: ['book', '文献库'], reader: ['book', '文献研读'], memory: ['memory', '研究记忆'],
  studio: ['layers', '科研制图'], agent: ['agent', '偏好设置'], skills: ['skill', '科研技能'], tasks: ['queue', '后台任务'],
  figure: ['layers', '科研制图'], api: ['agent', 'Agent 接入'], automation: ['bolt', '自动化规则'],
  figureSkills: ['skill', '制图技能'], citations: ['connection', '论文详情'], compare: ['split', '跨篇对比'],
  evidence: ['shield', '证据台'], translation: ['book', '研读'], flow: ['flow', '科研制图'],
  agentWorkbench: ['agent', 'Agent 工作台'], latex: ['document', 'LaTeX 学术写作'],
};

const studioTypes = [['chart', '数据图'], ['flow', '流程图'], ['constellation', '概念示意'], ['media', '自由配图'], ['document', '演示文稿']];
const navigation = [
  ['socratic', '思辨'], ['agent', 'Agent'], ['constellation', '灵感库'],
  ['book', '文献'], ['document', '笔记'], ['queue', '任务'], ['layers', '制图'],
  ['bolt', '快速记录'], ['preferences', '偏好设置'],
];
const searchSources = ['OpenAlex', 'arXiv', 'Crossref', 'OpenReview', 'PubMed'];

function DemoScreen({ name, state: s, action, typed }) {
  const target = label => action.target === label ? 'true' : undefined;
  const control = (label, icon, variant, extraClass = '') => (
    <span
      key={label}
      className={['demo-control', extraClass].filter(Boolean).join(' ')}
      data-target={target(label)}
      data-variant={variant}
    >
      {icon && <Icon name={icon} />}
      {variant !== 'icon' && label}
    </span>
  );
  const iconButton = (label, icon, variant, extraClass = '') => (
    <span
      key={label}
      className={['demo-control', 'demo-icon-btn', extraClass].filter(Boolean).join(' ')}
      aria-label={label}
      title={label}
      data-target={target(label)}
      data-variant={variant}
    >
      <Icon name={icon} />
    </span>
  );
  const field = (label, value, placeholder) => (
    <div className="demo-field" data-target={target(label)}>
      <small>{label}</small>
      <p>
        {action.kind === 'type' && action.target === label
          ? <>{typed}<i className="demo-caret" /></>
          : value || (placeholder && <span className="demo-placeholder">{placeholder}</span>)}
      </p>
    </div>
  );
  const status = (title, detail, icon = 'check', pulsing = false) => (
    <div className="demo-result" data-pulsing={pulsing || undefined}>
      <Icon name={icon} />
      <div><strong>{title}</strong>{detail && <p>{detail}</p>}</div>
    </div>
  );
  const bar = (...controls) => <div className="demo-toolbar">{controls}</div>;
  const tabs = (...controls) => <div className="demo-tabs">{controls}</div>;
  const nav = labels => <aside className="demo-nav">{labels.map(([icon, label]) => control(label, icon))}</aside>;
  const studioTabs = selected => tabs(...studioTypes.map(([icon, label]) =>
    control(label, icon, selected === label ? 'selected' : undefined)));
  const composerFooter = (roundLabel = '发送', roundIcon = 'send', roundClass = '', extraLeft = null) => (
    <div className="demo-composer-bar">
      <div className="demo-composer-left">
        {extraLeft}
        <span className="demo-meta-chip"><i className="demo-status-dot" />claude-sonnet-4-6</span>
        <span className="demo-token-meter" aria-label="Token 占用">
          <i className="demo-token-fill" style={{ transform: `scaleX(${s.streaming || s.replied ? 0.34 : s.sent ? 0.22 : 0.08})` }} />
        </span>
        <small className="demo-token-text">{s.streaming || s.replied ? '34% · 68K' : s.sent ? '22% · 44K' : '8% · 16K'}</small>
      </div>
      <div className="demo-composer-right">
        <span className="demo-meta-chip">思考: 中</span>
        {iconButton(roundLabel, roundIcon, roundClass === 'is-stop' ? 'stop' : 'icon', ['demo-round-btn', roundClass].filter(Boolean).join(' '))}
      </div>
    </div>
  );

  const discussion = <>
    <div className="demo-row"><strong>{idea}</strong>{bar(control('研究', 'search'), control('记录', 'document'))}</div>
    <div className="demo-message demo-user">{example}</div>
    {!s.sent && <div className="demo-message"><strong>你想先比较哪个环节？</strong>
      {bar(control('采样方法', s.picked ? 'check' : null, s.picked ? 'selected' : undefined),
        control('评估指标'), control('自己补充'), control('朗读问题'))}</div>}
    {s.sent && <div className="demo-message demo-user">{s.sent}</div>}
    {s.voice && status('正在听写，识别结束后发送…', '先比较分层采样和随机采样。', 'microphone', true)}
    {s.attachment && status('小样本研究汇报 · PPT', '讨论附件', 'document')}
    <div className="demo-compose-box">
      <div className="demo-compose-top">
        {s.picked ? <small className="demo-saved">已选 1 项</small> : <small className="demo-placeholder">继续追问或补充观点…</small>}
        {bar(control('跳过'), control('语音发送', 'microphone'))}
      </div>
      {composerFooter('发送', 'send')}
    </div>
  </>;

  switch (name) {
    case 'workspace':
      return <div className="demo-workspace">{nav(navigation)}
        <div className="demo-stack">{s.notebook ? <>
          <div className="demo-row"><strong>笔记库</strong><small className="demo-saved">TXT / Markdown / LaTeX</small></div>
          {status('待查：样本量对区间覆盖率的影响。', idea + ' · Markdown 记录', 'document')}
        </> : <><strong>{s.saved ? '讨论记录' : '新讨论'}</strong>
          {s.saved ? status(s.saved, '刚刚 · 已保存', 'discussion') : field('第一条消息', '', '研究问题')}</>}
        </div></div>;
    case 'capture':
      return <>
        {field('第一条消息', s.body, '研究问题')}
        {s.sources && <div className="demo-split demo-source-fields">
          {field('论文名或链接', s.paper, '选填')}{field('页码', s.page, '选填')}
        </div>}
        {s.excerpt && <blockquote className="demo-quote">{s.excerpt}</blockquote>}
        {s.voice && status('正在听写，识别结束后自动保存…', '分层采样能改善小样本估计吗？', 'microphone', true)}
        {bar(control(s.excerpt ? '替换引文' : '粘贴引文', 'excerpt'), control(s.paper ? '已填出处' : '出处', 'location'),
          control('论文', 'book'), control('听写', 'microphone'))}
        {s.discussion ? bar(control('发送', 'send', 'icon')) : bar(control(s.voice ? '取消语音保存' : '语音保存', 'microphone'),
          control('保存', null, 'primary'), control('保存并讨论', 'forward'))}
      </>;
    case 'discussion':
      return discussion;
    case 'notes':
      return <div className="demo-workspace">{nav([['document', '笔记库']])}
        <div className="demo-notes" data-split={s.split}>
          <div className="demo-message"><strong>{idea}</strong><p>{example}</p></div>
          <div className="demo-panel demo-note">
            <div className="demo-row"><strong>记录</strong>{bar(control(s.split ? '悬浮' : '并排'), control('关闭'))}</div>
            <div className="demo-format-pills">
              {['TXT', 'Markdown', 'LaTeX'].map(fmt =>
                control(fmt, null, (s.format || 'TXT') === fmt ? 'selected' : undefined))}
            </div>
            {field('记录', s.note, '输入笔记内容…')}
            {s.note && <small className="demo-saved"><Icon name="check" /> 已归档到笔记库</small>}
          </div>
        </div></div>;
    case 'research':
      return <>
        {tabs(control('查论文', 'search'), control('查证假设'), control('整理关联', 'stars'))}
        {s.running && status(s.running, '', 'history', true)}
        {s.initial && <div className="demo-panel"><small>查证问题</small>
          <div className="demo-option" data-target={target('开始深查')}><span>{question}</span><small>开始深查 →</small></div>
        </div>}
        {s.findings && <>
          {status('证据卡 · 适用条件', '各层需要有足够观测值。· 论文 A，第 3 页', 'book')}
          {bar(control(s.comparison ? '收起论文对照' : '展开论文对照'))}
          {s.comparison && <table className="demo-table"><thead><tr><th>来源</th><th>样本与方法</th></tr></thead>
            <tbody><tr><td>论文 A · 第 3 页</td><td>分层随机抽样</td></tr><tr><td>论文 B · 第 5 页</td><td>简单随机抽样</td></tr></tbody></table>}
        </>}
      </>;
    case 'merge':
      return s.saved ? status('用区间覆盖率评价小样本分层采样', '来源：小样本分层采样、用覆盖率评价区间估计', 'library') : <>
        <div className="demo-option" data-target={target('互补 · 用覆盖率评价区间估计')}>
          <span>{s.open ? '▾' : '▸'} 互补 · 用覆盖率评价区间估计</span></div>
        {s.open && <><p>当前记录提供采样方法，关联记录提供评估指标。</p>
          {bar(control('查看原记录'), control('确认关系'), control('忽略'))}
          {s.draft ? <>{field('组合草稿', s.draft)}{bar(control('保存为新灵感', 'compose', 'primary'))}</>
            : bar(control('生成组合草稿', 'compose'))}</>}
      </>;
    case 'papers':
      return <>
        {tabs(control('本地文献', null, s.search ? undefined : 'selected'),
          s.search ? <strong key="search">在线检索</strong> : control('在线检索'),
          control('跨篇对比'))}
        {s.search ? <>
          <div className="demo-input-row">{field('检索词', s.query, '检索词')}{control('检索', 'search', 'primary')}</div>
          <div className="demo-source-strip">
            <span className="demo-source-badge">18 学术源</span>
            {searchSources.map(src => control(src, 'check', 'selected'))}
          </div>
          {s.results && <div className="demo-row"><div><strong>{paper}</strong><p>OpenAlex · arXiv · 开放获取 · 演示样例</p></div>
            {control('收录并阅读', 'import', 'primary')}</div>}
        </> : status('文献库', '支持本地馆藏表格、18 源在线检索与双语精读', 'book')}
      </>;
    case 'reader':
      return <>
        <div className="demo-row"><strong>{paper}</strong><small>第 {s.page || 3} 页</small></div>
        <div className="demo-reader"><aside>目录<br />研究方法<br />实验设置</aside>
          <div className="demo-sheet"><strong>研究方法</strong><p><span className="demo-paper-selection" data-selected={s.selected} data-highlighted={s.highlighted}
            data-target={target('论文选区')}>{excerpt}</span></p><p>两组方案都使用相同的评估指标。</p></div></div>
        {s.selected && <div className="demo-selection">
          {bar(control('高亮'), control('下划线'), control('批注'), control('翻译'),
            s.binding ? control('绑定证据', 'plus') : control('引用'))}</div>}
        {s.highlighted && (s.evidence ? bar(control('返回证据台', 'back')) : <small>批注 1 · 第 3 页</small>)}
      </>;
    case 'translation': {
      const view = s.view || 'original';
      const original = <div className="demo-panel demo-translation-page" key="source"><strong>原文 · 第 3 页</strong><p lang="en">{translationSource}</p></div>;
      const translated = <div className="demo-panel demo-translation-page" key="translation"><strong>本页译文 · 第 3 页</strong>
        {bar(control('翻译本页', null, 'primary'), control('翻译全文'))}
        {s.translated ? <p>{translationText}</p> : <p>暂无译文</p>}</div>;
      return <>
        <div className="demo-row"><strong>{paper}</strong><small>PDF 第 3 页</small></div>
        {tabs(control('原文', null, view === 'original' ? 'selected' : undefined),
          control('双语对照', null, view === 'parallel' ? 'selected' : undefined),
          control('译文', null, view === 'translated' ? 'selected' : undefined),
          ...(view === 'parallel' ? [control('上下排列'), control('交换顺序')] : []))}
        <div className={view === 'parallel' ? 'demo-adaptive-panes' : 'demo-stack'}>
          {view === 'original' ? original : view === 'translated' ? translated : s.swapped ? [translated, original] : [original, translated]}
        </div>
      </>;
    }
    case 'latex': {
      const mode = s.mode || 'simple';
      const sheet = <div className="demo-latex-sheet">
        <small className="demo-latex-meta">Section 3 · Methodology</small>
        <strong>分层估计量的方差上界</strong>
        <p>在各层独立随机抽样时，整体方差由层内方差与权重平方共同决定。</p>
        {s.formula && <div className="demo-formula-chip">
          <code>{latexFormula}</code>
          <small>MathLive 可视化公式</small>
        </div>}
      </div>;
      return <>
        <div className="demo-row">
          <strong>draft.tex</strong>
          <div className="demo-format-pills">
            {control('简单', null, mode === 'simple' ? 'selected' : undefined)}
            {control('对照', null, mode === 'split' ? 'selected' : undefined)}
            {control('专业', null, mode === 'pro' ? 'selected' : undefined)}
          </div>
        </div>
        {bar(control('插入公式', 'spark'), control('导出 PDF', 'export'))}
        {mode === 'simple' ? sheet : (
          <div className="demo-latex-split">
            <pre className="demo-latex-source">{`\\section{Methodology}\n分层估计量方差：\n\\begin{equation}\n${latexFormula}\n\\end{equation}`}</pre>
            {sheet}
          </div>
        )}
      </>;
    }
    case 'evidence':
      if (s.confirm) return <div className="demo-panel">
        <strong>绑定到「{claim}」</strong><small>{paper} · PDF 第 3 页</small>
        <blockquote className="demo-quote">{excerpt}</blockquote>
        <small>证据关系 · {s.relation || '待核实'}</small>
        {bar(...['支持', '反例', '待核实'].map(label =>
          control(label, null, label === (s.relation || '待核实') ? 'selected' : undefined)))}
        {field('备注', '', '备注')}
        {bar(control('取消'), control('保存证据', null, 'primary'))}
      </div>;
      return <>
        <div className="demo-row"><strong>{idea}</strong>{bar(control('研究'), control('记录'), control('证据台', 'book'))}</div>
        <div className="demo-message demo-user"><span className="demo-paper-selection" data-selected={s.selected}
          data-target={target('讨论结论')}>{claim}</span></div>
        {(s.draft || s.saved) && <div className="demo-panel"><strong>证据台</strong>
          {s.draft ? <>{field('新建结论', claim)}{bar(control('保存结论', null, 'primary'))}</>
            : <><strong>{claim}</strong>{bar(control('添加论文证据', 'plus'))}
              {s.linked && <div className="demo-panel"><small>支持 · {paper} · PDF 第 3 页</small>
                <blockquote className="demo-quote">{excerpt}</blockquote>{bar(control('查看原文', 'forward'))}</div>}</>}
        </div>}
      </>;
    case 'flow':
      return <>
        <div className="demo-row"><strong>项目 · 小样本研究</strong><small>草稿已保存</small></div>
        {studioTabs('流程图')}
        {tabs(...['确认框架', '审核素材', '排版保存'].map((step, i) =>
          control(step, null, i === (!s.phase ? 0 : s.phase === 'review' ? 1 : 2) ? 'selected' : undefined)),
          control('Draw.io 画布', 'layers'))}
        {s.phase === 'review' ? <>
          <div className="demo-adaptive-panes">
            <div className="demo-panel"><strong>框架参考</strong><p>收集样本 → 分层抽样 → 汇总估计</p></div>
            <div className="demo-panel"><strong>{s.candidate ? '待审核图稿' : '当前模块'}</strong><p>第 1 块 · 收集样本</p>
              {s.candidate && field('修改要求', '', '描述需要修订的部分')}</div>
          </div>
          {bar(s.candidate ? control('通过，进入下一块', 'check', 'primary') : control('生成本块', 'stars', 'primary'))}
        </> : <div className="demo-panel">
          <strong>{s.phase === 'saved' ? '整图已保存' : s.phase === 'layout' ? '整图布局' : '研究流程与框架'}</strong>
          {s.phase === 'layout' && !s.preview ? <p>3 块素材已审核</p>
            : bar(control('收集样本'), control('分层抽样', 'forward'), control('汇总估计', 'forward'))}
          {bar(!s.phase ? control('确认框架', 'check', 'primary')
            : s.phase === 'saved' ? control('作品版本 · 1', 'history')
            : s.preview ? control('验收并保存', 'check', 'primary')
            : control('生成布局预览', 'stars', 'primary'), ...(s.phase === 'layout' && !s.preview ? [control('本地排版')] : []))}
        </div>}
      </>;
    case 'memory':
      return <>
        {tabs(control('准则'), control('记忆', null, 'selected'))}
        <div className="demo-panel"><strong>Agent 总结</strong><p>以后优先核对论文正文里的适用条件。</p>
          {s.accepted ? <>{status('已采纳到研究记忆')}{bar(control('查看来源讨论', 'discussion'))}</>
            : bar(control('采纳', 'check', 'primary'), control('忽略'), control('查看来源讨论'))}</div>
      </>;
    case 'studio':
      if (s.creating) return <div className="demo-panel"><strong>新建项目</strong>
        {field('项目名称', s.name, '项目名称')}{bar(control('取消'), control('创建项目', null, 'primary'))}</div>;
      if (s.preview) return <>
        <div className="demo-slide"><small>第 1 页 / 3</small><strong>小样本研究汇报</strong><p>研究问题 · 抽样方法 · 评估计划</p></div>
        <div className="demo-row"><small>插入位置 · {idea}</small>{bar(control('导出 PPTX'), control('插入讨论', 'discussion'))}</div>
      </>;
      if (!s.project) return <div className="demo-row"><strong>项目</strong>{control('新建项目', 'plus', 'primary')}</div>;
      return <>
        <div className="demo-row"><strong>项目 · 小样本研究汇报</strong><small>草稿已保存</small></div>
        {studioTabs(s.slides ? '演示文稿' : '数据图')}
        <div className="demo-option" data-target={target('参考讨论')}><span>参考讨论</span>
          <span>{s.linked ? idea : '生成要求'} ▾</span></div>
        {s.menu && <div className="demo-menu"><small>生成要求</small>{control(idea, 'discussion')}</div>}
        {bar(control('生成演示文稿', 'stars', 'primary'))}
      </>;
    case 'agentWorkbench':
      return <div className="demo-awb-layout">
        <aside className="demo-awb-side">
          <small>默认工作区</small>
          <span className="demo-awb-item" data-active={!s.branched || undefined}>
            <Icon name="discussion" />小样本分层采样
          </span>
          {s.branched && (
            <span className="demo-awb-item demo-branch-row" data-active="true">
              <Icon name="branch" />小样本分层采样（分支）
            </span>
          )}
        </aside>
        <div className="demo-awb-main">
          <div className="demo-row demo-awb-head">
            <small>{s.branched ? '默认工作区 / 分支会话' : '默认工作区'}</small>
            <div className="demo-format-pills">
              {control('对话', null, s.mode === 'chat' ? 'selected' : undefined)}
              {control('工作', null, s.mode === 'work' ? 'selected' : undefined)}
            </div>
          </div>
          <div className="demo-awb-stream">
            {s.prompt && <div className="demo-message demo-user">{s.prompt}</div>}
            {s.streaming && (
              <div className="demo-awb-assistant demo-stream-line">
                <span>正在分析方差分解与小样本边界</span>
                <span className="demo-stream-dots" aria-hidden="true"><i /><i /><i /></span>
              </div>
            )}
            {s.reply && (
              <div className="demo-awb-reply-wrap">
                <p className="demo-awb-assistant">{s.reply}</p>
                <div className="demo-action-bar" aria-label="消息操作">
                  {iconButton('复制', 'copy')}
                  {iconButton('分支', 'branch')}
                  {iconButton('回退', 'rewind')}
                  {iconButton('有帮助', 'thumbsUp')}
                  {iconButton('待改进', 'thumbsDown')}
                  {iconButton('更多', 'more')}
                  <span className="demo-action-time">刚刚</span>
                </div>
              </div>
            )}
            {s.rewound && status('已回退到本条输入，可直接修改或重新发送', '', 'rewind')}
          </div>
          <div className="demo-compose-box">
            {field('任务输入', s.draft, '随时提问，输入任务目标或研究问题…')}
            {composerFooter(
              s.streaming ? '截停' : '发送',
              s.streaming ? 'stop' : 'send',
              s.streaming ? 'is-stop' : '',
              iconButton('附件', 'plus'),
            )}
          </div>
        </div>
        <aside className="demo-awb-inspector">
          <small>概览</small>
          <small>轨迹</small>
          <small>插件</small>
          <small>环境</small>
        </aside>
      </div>;
    case 'figure': {
      const briefOptions = {
        purpose: ['这张图最想让读者看懂什么？', '随时间或步骤变化的趋势', '方法或实验组之间的差异'],
        source: ['你打算用什么材料来出图？', '粘贴自己的材料', '导入本地文件'],
        audience: ['这张图准备在哪里使用？', '论文或投稿', '组会或答辩'],
      };
      if (s.phase === 'start') return <><div className="demo-row"><strong>项目 · 小样本研究</strong>
        {control('新建项目', 'plus')}</div>{studioTabs()}</>;
      if (Object.hasOwn(briefOptions, s.phase)) {
        const [briefQuestion, ...options] = briefOptions[s.phase];
        return <div className="demo-panel"><strong>确认绘图需求</strong>
          {s.phase === 'audience' && <small>已完成 2 问 · 材料已跳过</small>}
          <strong>{briefQuestion}</strong>{bar(...options.map((option, i) =>
            control(option, s.picked && i === 0 ? 'check' : null, s.picked && i === 0 ? 'selected' : undefined)))}
          {bar(control('自己补充'), control('跳过此问'), control('继续', 'forward', 'primary'))}
        </div>;
      }
      if (s.phase === 'editor') return <div className="demo-panel">
        {studioTabs('数据图')}{field('绘制方式', s.agent ? 'Agent 绘图' : '本机渲染')}
        {bar(control('绘图需求'))}
        {field('数据表', s.sample ? '轮次,准确率 · 1,78 · 2,85 · 3,90' : '', '数据表')}
        {bar(control('载入示例'), control('导入文件', 'import'), s.agent ?
          control('生成图稿', 'stars', 'primary') : control('本机渲染', 'stars', 'primary'))}
      </div>;
      if (s.phase === 'concept') return <div className="demo-panel">
        {studioTabs('概念示意')}{field('输出方式', '可编辑 SVG')}
        {field('画面内容与关系', s.description ? '从采样、质检到汇总，按顺序排列三个步骤。' : '', '画面内容与关系')}
        {bar(control('发送并生成草案', 'stars', 'primary'))}
      </div>;
      if (s.phase === 'concept-preview') return <div className="demo-panel"><strong>概念示意预览</strong>
        {bar(control('采样'), control('质检', 'forward'), control('汇总', 'forward'))}</div>;
      return <><div className="demo-panel">
        <div className="demo-row"><strong>科研图预览</strong><small>历史版本 · 版本 {s.revised ? 2 : 1}</small></div>
        <b className="demo-chart-label">{s.revised ? '准确率（%）' : '准确率'}</b>
        <div className="demo-figure-chart" role="img" aria-label="三轮准确率分别为 78%、85%、90%">
          {[78, 85, 90].map((value, idx) => <span key={value} style={{ '--bar-delay': `${idx * 70}ms` }}><i />第 {idx + 1} 轮</span>)}
        </div>{bar(control('导出', 'import'))}
      </div>
      {!s.revised && !s.local && <div className="demo-panel">{field('修改要求', s.revision, '描述需要调整的内容')}
        {bar(control('发送并修改', 'stars', 'primary'))}</div>}</>;
    }
    case 'api':
      return <div className="demo-panel"><strong>兼容 API</strong>
        {tabs(control('OpenAI'), control('DeepSeek', null, s.phase ? 'selected' : undefined), control('自定义兼容 API'))}
        {s.phase === 'form' && <>{field('API 地址', 'https://api.deepseek.com/v1')}{field('模型', '预设模型')}
          {field('API Key', s.filled ? '••••••••' : '', '按服务要求填写')}
          {bar(control('保存连接', null, 'primary'))}</>}
        {['saved', 'ready', 'default'].includes(s.phase) && <div className="demo-row">
          <div><strong>DeepSeek</strong><p>{s.phase === 'saved' ? '已配置 · 待测试' : s.phase === 'default' ? '默认 · 连接可用' : '连接可用'}</p></div>
          {bar(control('测试'), control(s.phase === 'default' ? '编辑' : '设为默认'))}
        </div>}
      </div>;
    case 'automation':
      return <><strong>运行方式</strong>
        {tabs(control('关闭'), control('只记录', null, s.ticket || s.finished ? 'selected' : undefined), control('自动执行'))}
        <div className="demo-panel"><strong>自动任务</strong>{s.ticket || s.finished ? <>
          {status('生成论文摘要', s.finished ? '已结束' : '待确认', 'book')}
          {s.ticket && bar(control('批准执行', 'check', 'primary'), control('忽略'))}
        </> : <p>暂无自动任务</p>}</div></>;
    case 'figureSkills':
      return <div className="demo-panel"><strong>{s.editing ? '编辑技能' : 'FigGenie · 论文插图（默认）'}</strong>
        {s.editing ? <>{field('SKILL.md', '根据研究目标选图，检查构图、标签和可读性。')}
          {bar(control('保存技能', null, 'primary'))}</> : bar(control('已启用', 'check', 'selected'), control('编辑'))}
      </div>;
    case 'citations':
      return <div className="demo-panel"><div className="demo-row"><strong>引文脉络</strong>{!s.loaded && control('梳理', 'connection')}</div>
        {s.loaded && <>{tabs(control('参考文献', null, s.cited ? undefined : 'selected'), control('被引文献', null, s.cited ? 'selected' : undefined))}
          <div className="demo-row"><strong>{s.cited ? '小样本下的覆盖率评估' : '分层随机抽样方法'}</strong>
            {control(s.saved ? '已收录' : '收录', s.saved ? 'check' : 'import')}</div></>}
      </div>;
    case 'compare':
      return s.result ? <table className="demo-table"><thead><tr><th>维度</th><th>分层抽样</th><th>简单抽样</th></tr></thead>
        <tbody><tr><th>方法</th><td>按层抽取</td><td>统一抽取</td></tr><tr><th>数据</th><td>分组样本</td><td>总体样本</td></tr></tbody></table>
        : <div className="demo-panel"><strong>选择对比论文</strong>
          {bar(control('分层随机抽样', s.first ? 'check' : null, s.first ? 'selected' : undefined),
            control('简单随机抽样', s.second ? 'check' : null, s.second ? 'selected' : undefined))}
          {s.second && bar(control('生成对比', 'stars', 'primary'))}
        </div>;
    case 'agent':
      return <>
        {tabs(control('Agent 接入', 'agent', s.tab ? 'selected' : undefined), control('外观与排版'), control('通用与数据'))}
        {s.model ? <div className="demo-panel"><strong>Codex CLI 模型</strong>
          {field('模型', '', '模型')}{bar(control('取消'), control('保存模型', null, 'primary'))}</div>
          : s.tab ? <div className="demo-panel"><div className="demo-row"><strong>Codex CLI</strong>
          {s.primary && <small className="demo-saved">默认</small>}</div>
          <p>{s.testing ? '测试中…' : s.tested ? '连接可用' : '已安装 · 待测试'}</p>
          {(s.testing || s.tested) && <div className="demo-diagnostics">{['安装', '登录', '实际生成', '取消请求'].map((label, idx) =>
            <span key={label}>{label}<small>{s.testing && idx > 1 ? '检测中…' : '通过'}</small></span>)}</div>}
          {bar(control('模型'), control(s.testing ? '停止测试' : '测试'), ...(!s.primary ? [control('设为默认', null, 'primary')] : []))}
        </div> : field('偏好设置', 'Agent 接入')}
      </>;
    case 'skills':
      return <>
        {tabs(control('科研技能', null, 'selected'), control('制图技能'))}
        {s.saved ? status('文献综述', '已启用 · 科研技能', 'skill') : s.draft ? <div className="demo-panel">
          {field('SKILL.md', '总结研究问题、纳入条件和关键证据，并列出来源。')}
          {bar(control('保存后启用', s.enabled ? 'check' : null, s.enabled ? 'selected' : undefined), control('保存技能', null, 'primary'))}
        </div> : <>
          <div className="demo-input-row">{field('技能检索', s.query, '技能检索')}
            {control('检索技能', 'search', 'primary')}</div>
          {s.found && <div className="demo-row"><div><strong>文献综述</strong><p>GitHub · SKILL.md · 演示样例</p></div>{control('导入', 'import')}</div>}
        </>}
      </>;
    case 'tasks':
      return s.tray ? <div className="demo-menu demo-tray"><strong>Windows 系统托盘 · Sparkseed</strong>
        <small>快速记录</small><small>语音记录</small>{control('打开 Sparkseed', 'forward')}<small>退出</small>
      </div> : <>
        {tabs(control('待处理'), control('运行中', null, s.complete ? undefined : 'selected'),
          control('已完成', null, s.complete ? 'selected' : undefined))}
        <div className="demo-row"><div><strong>文献初查 · {idea}</strong><p>{s.complete ? '已完成' : '正在后台运行'}</p></div>
          {control(s.complete ? '查看结果' : '打开任务', 'forward')}</div>
      </>;
    default:
      return null;
  }
}

const actionLabels = { click: '点击', drag: '拖选', type: '输入', wait: '查看结果' };
const duration = { click: 2400, drag: 2900, type: 3000, wait: 2200 };
const typingStart = 760;
const typingDuration = 1480;

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function GuideDemo({ id, autoPlay = true }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(() => autoPlay && !reducedMotion());
  const [started, setStarted] = useState(playing);
  const [visible, setVisible] = useState(true);
  const [typed, setTyped] = useState('');
  const root = useRef(null);
  const screen = useRef(null);
  const pointer = useRef(null);
  const progressBar = useRef(null);
  const lastPoint = useRef(null);
  const steps = guideScenes[id] || guideScenes.journey;
  const [name, state, action] = steps[Math.min(index, steps.length - 1)];
  const [icon, page] = screens[name];
  const last = index === steps.length - 1;
  const actionAt = useRef(0);
  const running = playing && visible;

  const lastAutoPlayRef = useRef(false);
  useEffect(() => {
    if (autoPlay && !lastAutoPlayRef.current && !reducedMotion() && !last) {
      setStarted(true);
      setPlaying(true);
    } else if (!autoPlay) {
      setPlaying(false);
    }
    lastAutoPlayRef.current = Boolean(autoPlay);
  }, [autoPlay, last]);

  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const stop = () => { if (motion.matches) setPlaying(false); };
    motion.addEventListener('change', stop);
    return () => motion.removeEventListener('change', stop);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver !== 'function' || !root.current) return undefined;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.2 });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const bar = progressBar.current;
    const paint = value => { if (bar) bar.style.transform = `scaleX(${value})`; };
    if (last || !started) {
      paint(last ? 1 : (index + 1) / steps.length);
      return undefined;
    }
    const total = duration[action.kind];
    paint((index + Math.min(1, actionAt.current / total)) / steps.length);
    if (!running) return undefined;
    let frame;
    let previous;
    const tick = now => {
      if (document.hidden) {
        previous = now;
        frame = requestAnimationFrame(tick);
        return;
      }
      if (previous !== undefined) actionAt.current += Math.min(now - previous, 100);
      previous = now;
      const stepPct = Math.max(0, Math.min(1, actionAt.current / total));
      paint((index + stepPct) / steps.length);
      if (actionAt.current >= total) {
        actionAt.current = 0;
        setTyped('');
        setIndex(index + 1);
        if (index + 1 === steps.length - 1) setPlaying(false);
        return;
      }
      if (action.kind === 'type') {
        const progress = Math.max(0, Math.min(1, (actionAt.current - typingStart) / typingDuration));
        setTyped(action.text.slice(0, Math.ceil(action.text.length * progress)));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [action, index, last, running, started, steps.length]);

  useLayoutEffect(() => {
    const area = screen.current;
    const target = area?.querySelector('[data-target="true"]');
    const cursor = pointer.current;
    if (!target || !cursor) {
      lastPoint.current = null;
      return undefined;
    }
    const from = lastPoint.current;
    const locate = () => {
      const bounds = area.getBoundingClientRect();
      const parts = target.getClientRects();
      const first = parts[0];
      const final = parts[parts.length - 1];
      if (!first || !final) return;
      const drag = action.kind === 'drag';
      const x = drag ? first.left - bounds.left : final.left - bounds.left + final.width * 0.55;
      const y = first.top - bounds.top + first.height * 0.65;
      cursor.style.left = x + 'px';
      cursor.style.top = y + 'px';
      cursor.style.setProperty('--demo-from-x', (from ? from.x - x : -34) + 'px');
      cursor.style.setProperty('--demo-from-y', (from ? from.y - y : -20) + 'px');
      cursor.style.setProperty('--demo-from-o', from ? '1' : '0');
      cursor.style.setProperty('--demo-drag-x', final.right - first.left + 'px');
      cursor.style.setProperty('--demo-drag-y', final.top - first.top + 'px');
      lastPoint.current = drag
        ? { x: x + final.right - first.left, y: y + final.top - first.top }
        : { x, y };
    };
    locate();
    const resize = new ResizeObserver(locate);
    resize.observe(area);
    resize.observe(target);
    document.fonts?.ready.then(() => { if (cursor.isConnected) locate(); }).catch(() => {});
    return () => resize.disconnect();
  }, [action, started]);

  function choose(next) {
    setPlaying(false);
    setStarted(false);
    setIndex(next);
    actionAt.current = 0;
    lastPoint.current = null;
    setTyped('');
  }
  function toggle() {
    if (last) choose(0);
    setStarted(true);
    setPlaying(last || !playing);
  }

  return <div className="guide-demo" data-playing={running} ref={root}>
    <div className="guide-demo-window">
      <header>
        <Icon name={icon} />
        <strong>{page}</strong>
        <span className="guide-demo-badge">{playing ? '演示中' : last ? '已完成' : '演示'}</span>
        <i className="guide-demo-progress-track" ref={progressBar} aria-hidden="true" />
      </header>
      <div className="guide-demo-screen" ref={screen} data-action={action.kind} data-started={started}>
        <div className="demo-screen-stage" key={name}>
          <DemoScreen name={name} state={state} action={action} typed={started ? typed : action.text} />
        </div>
        {action.target && <div className="guide-demo-pointer-target" data-action={action.kind} ref={pointer} key={'pointer-' + index} aria-hidden="true"
          style={steps[index + 1]?.[2].target ? { '--demo-to-o': 1 } : undefined}>
          <span className="guide-demo-pointer" /><i className="guide-demo-click" />
        </div>}
      </div>
    </div>
    <p className="guide-demo-caption" key={'caption-' + index}>
      <strong>{actionLabels[action.kind]}{action.target ? ' · ' + action.target : ''}</strong>
      <span>{action.caption}</span>
    </p>
    <div className="guide-demo-player" role="group" aria-label="控制操作演示">
      <button type="button" className="quiet icon-label" onClick={toggle}>
        <Icon name={last ? 'refresh' : playing ? 'pause' : 'play'} />{last ? '重播' : playing ? '暂停' : '播放'}
      </button>
      <span className="guide-demo-counter" aria-label={`第 ${index + 1} 步，共 ${steps.length} 步`}>{index + 1} / {steps.length}</span>
      <div className="guide-demo-steps" role="group" aria-label="逐步查看演示">
        {steps.map(([, , step], position) => <button key={position} type="button" className="quiet"
          aria-pressed={index === position} data-complete={position < index || undefined}
          aria-label={`第 ${position + 1} 步 · ${step.target || step.caption}`}
          title={step.caption} onClick={() => choose(position)}><span>{position + 1}</span></button>)}
      </div>
    </div>
  </div>;
}
