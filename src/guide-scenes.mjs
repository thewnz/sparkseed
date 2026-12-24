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

const click = (target, caption) => ({ target, caption, kind: 'click' });
const type = (target, text, caption) => ({ target, text, caption, kind: 'type' });
const drag = (target, caption) => ({ target, caption, kind: 'drag' });
const wait = caption => ({ caption, kind: 'wait' });

export const guideScenes = {
  journey: [
    ['workspace', {}, click('快速记录', '快速记录')],
    ['capture', {}, type('第一条消息', example, '第一条消息')],
    ['capture', { body: example }, click('保存并讨论', '保存并讨论')],
    ['discussion', {}, wait('暂停追问')],
    ['discussion', {}, click('采样方法', '选项')],
    ['discussion', { picked: true }, click('发送', '发送')],
    ['discussion', { sent: '采样方法' }, wait('回复')],
  ],
  capture: [
    ['workspace', {}, click('快速记录', '快速记录')],
    ['capture', {}, type('第一条消息', example, '第一条消息')],
    ['capture', { body: example }, click('粘贴引文', '粘贴引文')],
    ['capture', { body: example, excerpt }, click('出处', '出处')],
    ['capture', { body: example, excerpt, sources: true }, type('论文名或链接', paper, '论文名或链接')],
    ['capture', { body: example, excerpt, sources: true, paper }, type('页码', '3', '页码')],
    ['capture', { body: example, excerpt, sources: true, paper, page: '3' }, click('保存', '保存')],
    ['workspace', { saved: idea }, wait('灵感库')],
  ],
  voice: [
    ['capture', {}, click('语音保存', '语音保存')],
    ['capture', { voice: true }, wait('语音记录')],
    ['workspace', { saved: '分层采样能改善小样本估计吗？' }, wait('思辨记录')],
  ],
  discussion: [
    ['discussion', {}, click('采样方法', '选项')],
    ['discussion', { picked: true }, click('朗读问题', '朗读问题')],
    ['discussion', { picked: true }, click('语音发送', '语音发送')],
    ['discussion', { picked: true, voice: true }, wait('听写')],
    ['discussion', { sent: 'A · 采样方法｜先比较分层采样和随机采样。' }, wait('回复')],
  ],
  notes: [
    ['discussion', {}, click('记录', '记录')],
    ['notes', {}, click('并排', '并排')],
    ['notes', { split: true }, type('记录', note, '记录')],
    ['notes', { split: true, note }, click('笔记库', '笔记库')],
    ['workspace', { notebook: true }, wait('笔记库')],
  ],
  research: [
    ['discussion', {}, click('研究', '研究')],
    ['research', {}, click('查论文', '查论文')],
    ['research', { running: '正在初查相似论文…' }, wait('文献初查')],
    ['research', { initial: true }, click('开始深查', '开始深查')],
    ['research', { running: '深查进行中 · 正在找支持证据和反例…' }, wait('文献深查')],
    ['research', { findings: true }, click('展开论文对照', '论文对照')],
    ['research', { findings: true, comparison: true }, wait('文献深查')],
  ],
  merge: [
    ['research', {}, click('整理关联', '整理关联')],
    ['merge', {}, click('互补 · 用覆盖率评价区间估计', '关联条目')],
    ['merge', { open: true }, click('生成组合草稿', '生成组合草稿')],
    ['merge', { open: true, draft: '用区间覆盖率评价小样本分层采样。' }, click('保存为新灵感', '保存为新灵感')],
    ['merge', { saved: true }, wait('灵感库')],
  ],
  'search-import': [
    ['papers', {}, click('在线检索', '在线检索')],
    ['papers', { search: true }, type('检索词', keyword, '检索词')],
    ['papers', { search: true, query: keyword }, click('检索', '检索')],
    ['papers', { search: true, query: keyword, results: true }, click('收录并阅读', '收录并阅读')],
    ['reader', { page: 1 }, wait('文献研读')],
  ],
  'reader-mark': [
    ['reader', {}, drag('论文选区', '论文选区')],
    ['reader', { selected: true }, click('高亮', '高亮')],
    ['reader', { highlighted: true }, drag('论文选区', '论文选区')],
    ['reader', { highlighted: true, selected: true }, click('引用', '引用')],
    ['capture', { excerpt, sources: true, paper, page: '3', discussion: true }, wait('引用')],
  ],
  'reader-translation': [
    ['translation', {}, click('双语对照', '双语对照')],
    ['translation', { view: 'parallel' }, click('翻译本页', '翻译本页')],
    ['translation', { view: 'parallel', translated: true }, click('交换顺序', '交换顺序')],
    ['translation', { view: 'parallel', translated: true, swapped: true }, click('译文', '译文')],
    ['translation', { view: 'translated', translated: true }, wait('原文')],
  ],
  'discussion-evidence': [
    ['evidence', {}, drag('讨论结论', '讨论结论')],
    ['evidence', { selected: true }, click('证据台', '证据台')],
    ['evidence', { draft: true }, click('保存结论', '保存结论')],
    ['evidence', { saved: true }, click('添加论文证据', '添加论文证据')],
    ['reader', { binding: true }, drag('论文选区', '论文选区')],
    ['reader', { binding: true, selected: true }, click('绑定证据', '绑定证据')],
    ['evidence', { confirm: true }, click('支持', '支持')],
    ['evidence', { confirm: true, relation: '支持' }, click('保存证据', '保存证据')],
    ['evidence', { saved: true, linked: true }, click('查看原文', '查看原文')],
    ['reader', { highlighted: true, evidence: true }, wait('证据台')],
  ],
  'flow-review': [
    ['flow', {}, click('确认框架', '确认框架')],
    ['flow', { phase: 'review' }, click('生成本块', '生成本块')],
    ['flow', { phase: 'review', candidate: true }, click('通过，进入下一块', '通过')],
    ['flow', { phase: 'layout' }, click('生成布局预览', '生成布局预览')],
    ['flow', { phase: 'layout', preview: true }, click('验收并保存', '验收并保存')],
    ['flow', { phase: 'saved' }, wait('版本')],
  ],
  memory: [
    ['memory', {}, click('采纳', '采纳')],
    ['memory', { accepted: true }, click('查看来源讨论', '查看来源讨论')],
    ['discussion', { sent: '以后优先核对论文正文里的适用条件。' }, wait('研究记忆')],
  ],
  'studio-insert': [
    ['studio', {}, click('新建项目', '新建项目')],
    ['studio', { creating: true }, type('项目名称', '小样本研究汇报', '项目名称')],
    ['studio', { creating: true, name: '小样本研究汇报' }, click('创建项目', '创建项目')],
    ['studio', { project: true }, click('演示文稿', '演示文稿')],
    ['studio', { project: true, slides: true }, click('参考讨论', '参考讨论')],
    ['studio', { project: true, slides: true, menu: true }, click(idea, '思辨')],
    ['studio', { project: true, slides: true, linked: true }, click('生成演示文稿', '生成演示文稿')],
    ['studio', { preview: true }, click('插入讨论', '插入讨论')],
    ['discussion', { attachment: true }, wait('演示文稿')],
  ],
  agent: [
    ['workspace', {}, click('偏好设置', '偏好设置')],
    ['agent', {}, click('Agent 接入', 'Agent 接入')],
    ['agent', { tab: true }, click('测试', '诊断测试')],
    ['agent', { tab: true, testing: true }, wait('测试中')],
    ['agent', { tab: true, tested: true }, click('设为默认', '设为默认')],
    ['agent', { tab: true, tested: true, primary: true }, click('模型', '模型')],
    ['agent', { model: true }, click('保存模型', '保存模型')],
    ['agent', { tab: true, primary: true }, wait('Agent 接入')],
  ],
  skills: [
    ['skills', {}, type('技能检索', '文献综述', '技能检索')],
    ['skills', { query: '文献综述' }, click('检索技能', '检索技能')],
    ['skills', { found: true }, click('导入', '导入')],
    ['skills', { draft: true }, click('保存后启用', '保存后启用')],
    ['skills', { draft: true, enabled: true }, click('保存技能', '保存技能')],
    ['skills', { saved: true }, wait('科研技能')],
  ],
  tray: [
    ['tasks', { tray: true }, click('打开 Sparkseed', '打开 Sparkseed')],
    ['workspace', {}, click('后台任务', '后台任务')],
    ['tasks', {}, click('已完成', '已完成')],
    ['tasks', { complete: true }, click('查看结果', '查看结果')],
    ['research', { findings: true }, wait('后台任务')],
  ],
  'figure-intake': [
    ['figure', { phase: 'start' }, click('数据图', '数据图')],
    ['figure', { phase: 'editor' }, click('绘图需求', '绘图需求')],
    ['figure', { phase: 'purpose' }, click('随时间或步骤变化的趋势', '选项')],
    ['figure', { phase: 'purpose', picked: true }, click('继续', '继续')],
    ['figure', { phase: 'source' }, click('跳过此问', '跳过此问')],
    ['figure', { phase: 'audience' }, wait('绘图需求')],
  ],
  'figure-output': [
    ['figure', { phase: 'editor' }, click('载入示例', '载入示例')],
    ['figure', { phase: 'editor', sample: true }, click('本机渲染', '本机渲染')],
    ['figure', { phase: 'preview', local: true }, wait('本机渲染')],
    ['figure', { phase: 'editor', sample: true }, click('绘制方式', '绘制方式')],
    ['figure', { phase: 'editor', sample: true, agent: true }, click('生成图稿', '生成图稿')],
    ['figure', { phase: 'preview' }, type('修改要求', '补全纵轴的单位', '修改要求')],
    ['figure', { phase: 'preview', revision: '补全纵轴的单位' }, click('发送并修改', '发送并修改')],
    ['figure', { phase: 'preview', revised: true }, click('导出', '导出')],
    ['figure', { phase: 'preview', revised: true }, wait('版本')],
  ],
  'figure-concept': [
    ['figure', { phase: 'editor' }, click('概念示意', '概念示意')],
    ['figure', { phase: 'concept' }, type('画面内容与关系', '从采样、质检到汇总，按顺序排列三个步骤。', '画面内容与关系')],
    ['figure', { phase: 'concept', description: true }, click('输出方式', '输出方式')],
    ['figure', { phase: 'concept', description: true }, click('发送并生成草案', '发送并生成草案')],
    ['figure', { phase: 'concept-preview' }, wait('概念示意')],
  ],
  'api-preset': [
    ['api', {}, click('DeepSeek', 'DeepSeek')],
    ['api', { phase: 'form' }, type('API Key', '••••••••', 'API Key')],
    ['api', { phase: 'form', filled: true }, click('保存连接', '保存连接')],
    ['api', { phase: 'saved' }, click('测试', '测试')],
    ['api', { phase: 'ready' }, click('设为默认', '设为默认')],
    ['api', { phase: 'default' }, wait('API 预设')],
  ],
  automation: [
    ['automation', {}, click('只记录', '只记录')],
    ['automation', { ticket: true }, click('批准执行', '批准执行')],
    ['automation', { finished: true }, wait('自动任务')],
  ],
  'figure-skills': [
    ['figureSkills', {}, click('编辑', '制图技能')],
    ['figureSkills', { editing: true }, wait('制图技能')],
  ],
  citations: [
    ['citations', {}, click('梳理', '引文脉络')],
    ['citations', { loaded: true }, click('被引文献', '被引文献')],
    ['citations', { loaded: true, cited: true }, click('收录', '收录')],
    ['citations', { loaded: true, cited: true, saved: true }, wait('引文脉络')],
  ],
  'paper-compare': [
    ['compare', {}, click('分层随机抽样', '跨篇对比')],
    ['compare', { first: true }, click('简单随机抽样', '跨篇对比')],
    ['compare', { first: true, second: true }, click('生成对比', '生成对比')],
    ['compare', { result: true }, wait('跨篇对比')],
  ],
};

export const guideExamples = { example, excerpt, idea, paper, question, claim, translationSource, translationText };
