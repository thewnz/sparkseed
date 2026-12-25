const example = '这篇论文里的分层采样能用在小样本上吗？';
const excerpt = '在各层内分别随机抽样，再合并各层估计结果。';
const paper = '分层抽样与区间估计';
const keyword = '小样本 分层抽样';
const idea = '小样本分层采样';
const note = '待查：样本量对区间覆盖率的影响。';
const question = '小样本下，分层抽样会改变区间覆盖率吗？';
const claim = '分层抽样可能降低估计方差。';
const translationSource = 'Samples were drawn independently within each stratum.';
const translationText = '在每一层内独立抽取样本。';
const agentPrompt = '对比分层抽样与简单随机抽样在小样本下的方差界';
const agentReply = '分层抽样通过消除层间方差降低整体估计方差；但在小样本下，若某层观测值不足，方差估计会偏不稳定。';
const latexFormula = '\\operatorname{Var}(\\hat{\\mu}_{st}) = \\sum_{h=1}^{H} W_h^2 \\frac{\\sigma_h^2}{n_h}';

const click = (target, caption) => ({ target, caption, kind: 'click' });
const type = (target, text, caption) => ({ target, text, caption, kind: 'type' });
const drag = (target, caption) => ({ target, caption, kind: 'drag' });
const wait = caption => ({ caption, kind: 'wait' });

export const guideScenes = {
  journey: [
    ['workspace', {}, click('快速记录', '打开快速记录')],
    ['capture', {}, type('第一条消息', example, '写下研究问题')],
    ['capture', { body: example }, click('保存并讨论', '保存并进入思辨')],
    ['discussion', {}, wait('底栏集成 Token、模型、思考强度与发送/截停')],
    ['discussion', {}, click('采样方法', '点选追问选项')],
    ['discussion', { picked: true }, click('发送', '发送本轮回复')],
    ['discussion', { sent: '采样方法' }, wait('查看新一轮追问')],
  ],
  capture: [
    ['workspace', {}, click('快速记录', '打开快速记录')],
    ['capture', {}, type('第一条消息', example, '输入研究问题')],
    ['capture', { body: example }, click('粘贴引文', '附上论文原文引文')],
    ['capture', { body: example, excerpt }, click('出处', '补充论文出处信息')],
    ['capture', { body: example, excerpt, sources: true }, type('论文名或链接', paper, '填写论文名或链接')],
    ['capture', { body: example, excerpt, sources: true, paper }, type('页码', '3', '标注引用页码')],
    ['capture', { body: example, excerpt, sources: true, paper, page: '3' }, click('保存', '保存到灵感库')],
    ['workspace', { saved: idea }, wait('已归档到灵感库')],
  ],
  voice: [
    ['capture', {}, click('语音保存', '开启语音保存')],
    ['capture', { voice: true }, wait('实时听写结束后自动归档')],
    ['workspace', { saved: '分层采样能改善小样本估计吗？' }, wait('查看思辨记录')],
  ],
  discussion: [
    ['discussion', {}, click('采样方法', '选择追问方向')],
    ['discussion', { picked: true }, click('朗读问题', '朗读当前问题')],
    ['discussion', { picked: true }, click('语音发送', '使用语音回复')],
    ['discussion', { picked: true, voice: true }, wait('听写结束后自动填入并发送')],
    ['discussion', { sent: 'A · 采样方法｜先比较分层采样和随机采样。' }, wait('查看回复与底栏状态')],
  ],
  notes: [
    ['discussion', {}, click('记录', '打开思辨记录栏')],
    ['notes', { format: 'TXT' }, click('并排', '切换为分屏并排')],
    ['notes', { split: true, format: 'TXT' }, click('Markdown', '在 TXT / Markdown / LaTeX 间切换')],
    ['notes', { split: true, format: 'Markdown' }, type('记录', note, '边讨论边记要点')],
    ['notes', { split: true, format: 'Markdown', note }, click('笔记库', '同步到笔记库')],
    ['workspace', { notebook: true }, wait('已在笔记库归档')],
  ],
  research: [
    ['discussion', {}, click('研究', '打开研究面板')],
    ['research', {}, click('查论文', '启动文献初查')],
    ['research', { running: '正在初查相似论文…' }, wait('后台初查进行中')],
    ['research', { initial: true }, click('开始深查', '确认查证问题并深查')],
    ['research', { running: '深查进行中 · 正在找支持证据和反例…' }, wait('后台深查进行中')],
    ['research', { findings: true }, click('展开论文对照', '查看结构化对照表')],
    ['research', { findings: true, comparison: true }, wait('证据卡与对照已生成')],
  ],
  merge: [
    ['research', {}, click('整理关联', '查看关联灵感')],
    ['merge', {}, click('互补 · 用覆盖率评价区间估计', '展开互补条目')],
    ['merge', { open: true }, click('生成组合草稿', '生成合并草稿')],
    ['merge', { open: true, draft: '用区间覆盖率评价小样本分层采样。' }, click('保存为新灵感', '保存为新灵感')],
    ['merge', { saved: true }, wait('已收入灵感库')],
  ],
  'search-import': [
    ['papers', {}, click('在线检索', '进入 18 源在线学术检索')],
    ['papers', { search: true }, type('检索词', keyword, '输入检索关键词')],
    ['papers', { search: true, query: keyword }, click('检索', '并行检索多个学术源')],
    ['papers', { search: true, query: keyword, results: true }, click('收录并阅读', '一键收录到本地馆藏')],
    ['reader', { page: 1 }, wait('在文献研读器中打开')],
  ],
  'reader-mark': [
    ['reader', {}, drag('论文选区', '拖选正文关键句')],
    ['reader', { selected: true }, click('高亮', '添加高亮标记')],
    ['reader', { highlighted: true }, drag('论文选区', '再次选中需引用片段')],
    ['reader', { highlighted: true, selected: true }, click('引用', '带着出处引用到讨论')],
    ['capture', { excerpt, sources: true, paper, page: '3', discussion: true }, wait('引文与页码已自动带入')],
  ],
  'reader-translation': [
    ['translation', {}, click('双语对照', '切换为双语对照视图')],
    ['translation', { view: 'parallel' }, click('翻译本页', '按页生成中文译文')],
    ['translation', { view: 'parallel', translated: true }, click('交换顺序', '调整原文与译文左右顺序')],
    ['translation', { view: 'parallel', translated: true, swapped: true }, click('译文', '切换纯译文沉浸阅读')],
    ['translation', { view: 'translated', translated: true }, wait('可随时切回原文或逐段重排')],
  ],
  'latex-writing': [
    ['latex', { mode: 'simple' }, click('插入公式', '唤起 MathLive 可视化公式栏')],
    ['latex', { mode: 'simple', formula: true }, click('对照', '切换为源码与稿纸对照')],
    ['latex', { mode: 'split', formula: true }, click('专业', '进入专业连续稿纸模式')],
    ['latex', { mode: 'pro', formula: true }, wait('实时预览公式、章节与排版')],
  ],
  'discussion-evidence': [
    ['evidence', {}, drag('讨论结论', '选中要核验的结论')],
    ['evidence', { selected: true }, click('证据台', '送入证据台')],
    ['evidence', { draft: true }, click('保存结论', '创建待核验结论')],
    ['evidence', { saved: true }, click('添加论文证据', '前往文献绑定证据')],
    ['reader', { binding: true }, drag('论文选区', '拖选论文原文段落')],
    ['reader', { binding: true, selected: true }, click('绑定证据', '关联到当前结论')],
    ['evidence', { confirm: true }, click('支持', '标注证据关系为支持')],
    ['evidence', { confirm: true, relation: '支持' }, click('保存证据', '保存证据卡片')],
    ['evidence', { saved: true, linked: true }, click('查看原文', '一键回溯 PDF 原文位置')],
    ['reader', { highlighted: true, evidence: true }, wait('高亮定位原文段落')],
  ],
  'flow-review': [
    ['flow', {}, click('确认框架', '先锁定框架与阶段结构')],
    ['flow', { phase: 'review' }, click('生成本块', '逐块生成可审核素材')],
    ['flow', { phase: 'review', candidate: true }, click('通过，进入下一块', '审核通过进入下一模块')],
    ['flow', { phase: 'layout' }, click('生成布局预览', '生成整图排版预览')],
    ['flow', { phase: 'layout', preview: true }, click('验收并保存', '保存图稿与版本记录')],
    ['flow', { phase: 'saved' }, wait('已保存版本，可随时用 Draw.io 精修')],
  ],
  memory: [
    ['memory', {}, click('采纳', '将经验采纳进研究记忆')],
    ['memory', { accepted: true }, click('查看来源讨论', '回看对应的原始讨论')],
    ['discussion', { sent: '以后优先核对论文正文里的适用条件。' }, wait('后续对话将自动沿用')],
  ],
  'studio-insert': [
    ['studio', {}, click('新建项目', '新建科研制图项目')],
    ['studio', { creating: true }, type('项目名称', '小样本研究汇报', '输入项目名称')],
    ['studio', { creating: true, name: '小样本研究汇报' }, click('创建项目', '创建并进入项目')],
    ['studio', { project: true }, click('演示文稿', '切换至演示文稿标签')],
    ['studio', { project: true, slides: true }, click('参考讨论', '选择关联思辨记录')],
    ['studio', { project: true, slides: true, menu: true }, click(idea, '绑定「小样本分层采样」')],
    ['studio', { project: true, slides: true, linked: true }, click('生成演示文稿', '生成结构化汇报稿')],
    ['studio', { preview: true }, click('插入讨论', '将成品插入当前讨论')],
    ['discussion', { attachment: true }, wait('已作为讨论附件保存')],
  ],
  'agent-workbench': [
    ['agentWorkbench', { mode: 'chat' }, click('工作', '在「对话 / 工作」双模式间切换')],
    ['agentWorkbench', { mode: 'work' }, type('任务输入', agentPrompt, '输入任务目标或研究问题')],
    ['agentWorkbench', { mode: 'work', draft: agentPrompt }, click('发送', '点击圆形发送键提交任务')],
    ['agentWorkbench', { mode: 'work', streaming: true, prompt: agentPrompt }, click('截停', '生成时同键变为截停（也可按 Esc）')],
    ['agentWorkbench', { mode: 'work', replied: true, prompt: agentPrompt, reply: agentReply }, click('分支', '从当前回复创建独立分支会话')],
    ['agentWorkbench', { mode: 'work', replied: true, branched: true, prompt: agentPrompt, reply: agentReply }, click('回退', '回退到此消息重新编辑或重跑')],
    ['agentWorkbench', { mode: 'work', rewound: true, branched: true, draft: agentPrompt }, wait('原会话与分支互不覆盖，可随时切换')],
  ],
  agent: [
    ['workspace', {}, click('偏好设置', '打开偏好设置')],
    ['agent', {}, click('Agent 接入', '进入 Agent 接入配置')],
    ['agent', { tab: true }, click('测试', '运行本机连接诊断')],
    ['agent', { tab: true, testing: true }, wait('逐项检查安装、登录与生成')],
    ['agent', { tab: true, tested: true }, click('设为默认', '设为默认执行引擎')],
    ['agent', { tab: true, tested: true, primary: true }, click('模型', '调整默认模型')],
    ['agent', { model: true }, click('保存模型', '保存模型选择')],
    ['agent', { tab: true, primary: true }, wait('Agent 接入已就绪')],
  ],
  skills: [
    ['skills', {}, type('技能检索', '文献综述', '输入技能关键词')],
    ['skills', { query: '文献综述' }, click('检索技能', '检索可扩展技能')],
    ['skills', { found: true }, click('导入', '导入 SKILL.md')],
    ['skills', { draft: true }, click('保存后启用', '勾选保存后立即启用')],
    ['skills', { draft: true, enabled: true }, click('保存技能', '保存技能定义')],
    ['skills', { saved: true }, wait('已在科研技能列表中启用')],
  ],
  tray: [
    ['tasks', { tray: true }, click('打开 Sparkseed', '从系统托盘快速唤起')],
    ['workspace', {}, click('任务', '打开后台任务仪表盘')],
    ['tasks', {}, click('已完成', '筛选已完成任务')],
    ['tasks', { complete: true }, click('查看结果', '打开查证结果')],
    ['research', { findings: true }, wait('查看证据卡与对照表')],
  ],
  'figure-intake': [
    ['figure', { phase: 'start' }, click('数据图', '选择科研图类型')],
    ['figure', { phase: 'editor' }, click('绘图需求', '打开需求向导')],
    ['figure', { phase: 'purpose' }, click('随时间或步骤变化的趋势', '明确表达目标')],
    ['figure', { phase: 'purpose', picked: true }, click('继续', '进入下一步')],
    ['figure', { phase: 'source' }, click('跳过此问', '跳过可选材料提问')],
    ['figure', { phase: 'audience' }, wait('按使用场景匹配期刊规格')],
  ],
  'figure-output': [
    ['figure', { phase: 'editor' }, click('载入示例', '载入示例数据表')],
    ['figure', { phase: 'editor', sample: true }, click('本机渲染', '本机快速渲染图表')],
    ['figure', { phase: 'preview', local: true }, wait('生成高分辨率图表预览')],
    ['figure', { phase: 'editor', sample: true }, click('绘制方式', '切换为 Agent 绘图')],
    ['figure', { phase: 'editor', sample: true, agent: true }, click('生成图稿', '生成可修订图稿')],
    ['figure', { phase: 'preview' }, type('修改要求', '补全纵轴的单位', '输入局部修改指令')],
    ['figure', { phase: 'preview', revision: '补全纵轴的单位' }, click('发送并修改', '迭代生成新版本')],
    ['figure', { phase: 'preview', revised: true }, click('导出', '导出 SVG / PNG 等成图')],
    ['figure', { phase: 'preview', revised: true }, wait('自动保留历史版本')],
  ],
  'figure-concept': [
    ['figure', { phase: 'editor' }, click('概念示意', '切换至概念示意图')],
    ['figure', { phase: 'concept' }, type('画面内容与关系', '从采样、质检到汇总，按顺序排列三个步骤。', '描述画面元素与关系')],
    ['figure', { phase: 'concept', description: true }, click('输出方式', '选择可编辑 SVG 输出')],
    ['figure', { phase: 'concept', description: true }, click('发送并生成草案', '生成初始草案')],
    ['figure', { phase: 'concept-preview' }, wait('草案生成完成，可继续精修')],
  ],
  'api-preset': [
    ['api', {}, click('DeepSeek', '选择兼容 API 预设')],
    ['api', { phase: 'form' }, type('API Key', '••••••••', '填写 API Key')],
    ['api', { phase: 'form', filled: true }, click('保存连接', '保存连接配置')],
    ['api', { phase: 'saved' }, click('测试', '验证连通性')],
    ['api', { phase: 'ready' }, click('设为默认', '设为默认引擎')],
    ['api', { phase: 'default' }, wait('API 预设已生效')],
  ],
  automation: [
    ['automation', {}, click('只记录', '切换为只记录确认模式')],
    ['automation', { ticket: true }, click('批准执行', '审核后批准执行')],
    ['automation', { finished: true }, wait('自动任务执行完成')],
  ],
  'figure-skills': [
    ['figureSkills', {}, click('编辑', '打开制图技能配置')],
    ['figureSkills', { editing: true }, wait('按需微调 SKILL.md 约束')],
  ],
  citations: [
    ['citations', {}, click('梳理', '梳理引用与被引脉络')],
    ['citations', { loaded: true }, click('被引文献', '切换至被引文献')],
    ['citations', { loaded: true, cited: true }, click('收录', '收入本地文献库')],
    ['citations', { loaded: true, cited: true, saved: true }, wait('已完成引文收录')],
  ],
  'paper-compare': [
    ['compare', {}, click('分层随机抽样', '勾选第一篇论文')],
    ['compare', { first: true }, click('简单随机抽样', '勾选第二篇论文')],
    ['compare', { first: true, second: true }, click('生成对比', '生成结构化对比表')],
    ['compare', { result: true }, wait('跨篇差异一目了然')],
  ],
};

export const guideExamples = {
  example, excerpt, idea, paper, question, claim, translationSource, translationText,
  agentPrompt, agentReply, latexFormula,
};
