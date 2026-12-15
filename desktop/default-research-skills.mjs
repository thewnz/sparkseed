// 精选 GitHub 高星开源科研 Skill 规范包：覆盖思辨追问、文献查证、5C精读翻译、实验统计、论文写作与图表兜底。
// 首次启动自动种子并默认启用，用户可在「技能库」中自由编辑、停用、删除或导入更多 GitHub SKILL.md。
export const defaultResearchSkills = [
  {
    key: 'socratic-hypothesis-guard',
    scope: 'research',
    category: 'dialogue',
    name: '科研思辨与假设证伪（内置）',
    description: '源自 GitHub 高星学术技能规范（academic-research-skills）：强化可行性核查与可证伪追问，防止轻量模型迎合套话。',
    source: 'https://github.com/Imbad0202/academic-research-skills/blob/main/SKILL.md',
    text: `---
name: 科研思辨与假设证伪
description: 覆盖思辨追问、Idea 推演与假设打磨，强制优先核查可行性与可证伪性。
source: https://github.com/Imbad0202/academic-research-skills
---
# 科研思辨与假设证伪协议

1. **先证伪再展开**：收到想法后先检验物理/数学/统计约束、数据可得性与工程边界；若存在明显硬伤，直接指出漏洞并给出降维验证或修正前提的选项，禁止空泛敷衍。
2. **一问一核心变量**：每轮追问只聚焦一个决定实验成败的关键维度（核心假设、失效边界、关键基线、评价指标或数据分布），不重复已确认信息。
3. **可操作选项**：给出的 2–5 个选项必须彼此互斥或代表不同实验路径，避免「视情况而定」等无效选项。
4. **严格证据边界**：不编造文献结论或实验数字；若缺乏依据，明确建议先做文献查证或小样本对照。`,
  },
  {
    key: 'prisma-evidence-verification',
    scope: 'research',
    category: 'verification',
    name: 'PRISMA 文献查证与防幻觉核验（内置）',
    description: '源自 GitHub 高星科研技能规范（K-Dense-AI/scientific-agent-skills）：强制原文锚定、区分支持/反例/适用条件，杜绝编造引用。',
    source: 'https://github.com/K-Dense-AI/scientific-agent-skills/blob/main/SKILL.md',
    text: `---
name: PRISMA 文献查证与防幻觉核验
description: 覆盖文献初查、深查、证据台核验与跨篇对比，防止低性能模型产生引用幻觉。
source: https://github.com/K-Dense-AI/scientific-agent-skills
---
# 文献查证与防幻觉核验协议

1. **证据锁定**：每条核心论断必须绑定给定文献的逐字句段、页码或章节；未在输入资料中出现的指标、基线、年份或作者，一律标注「原文未提及」，严禁猜测补全。
2. **四维归类**：对检索与跨篇对比结果明确区分「支持」「反例」「适用条件」「证据不足」，并标注样本量、数据集与前提条件。
3. **结构化对比矩阵**：多篇论文对比必须统一对齐「研究问题 / 核心方法 / 数据与基线 / 关键指标 / 主要结论 / 局限边界」，缺失项填「—」。
4. **先找反例与冲突**：优先暴露不同论文之间的结论分歧和可复现性缺口，而非只做表面摘要堆砌。`,
  },
  {
    key: 'paper-5c-reading-translation',
    scope: 'research',
    category: 'reading',
    name: '5C 论文精读与学术忠实翻译（内置）',
    description: '源自 GitHub 高星学术写作与阅读规范（academic-writing-skills）：保障双语翻译、白话精读、术语解释与自测题的准确度下限。',
    source: 'https://github.com/WenyuChiou/academic-writing-skills/blob/main/SKILL.md',
    text: `---
name: 5C 论文精读与学术忠实翻译
description: 覆盖 PDF 翻译、白话精读、术语解释、自测题生成与自动分类。
source: https://github.com/WenyuChiou/academic-writing-skills
---
# 5C 论文精读与学术翻译协议

1. **学术翻译忠实度**：忠实保留数字、变量名、数学公式、引文编号与段落顺序；首次出现的关键专业术语在中文后括号保留英文原词；不增删、不总结、不漏译。
2. **白话解释锚定原文**：用直白学术中文拆解机制与因果链条，每条要点必须可回溯到给定原文句子，不引入原文之外的脑补结论。
3. **术语精准释义**：先给出一句话直觉定义，再说明该术语在本文语境下的具体作用，并附带原文原句作为依据。
4. **高区分度自测题**：围绕论文的核心假设、方法局限、对照实验与反例出题，避免只考死记硬背的浅层定义题。`,
  },
  {
    key: 'experiment-design-statistics',
    scope: 'research',
    category: 'experiment',
    name: '实验设计与统计严谨性审计（内置）',
    description: '源自 GitHub 高星科研工程规范（Orchestra-Research/AI-Research-SKILLs）：强化对照、消融、统计检验与复现检查。',
    source: 'https://github.com/Orchestra-Research/AI-Research-SKILLs/blob/main/SKILL.md',
    text: `---
name: 实验设计与统计严谨性审计
description: 覆盖研究整理、实验方案设计、消融规划与研究记忆提炼。
source: https://github.com/Orchestra-Research/AI-Research-SKILLs
---
# 实验设计与统计严谨性检查清单

1. **变量与对照清晰**：任何实验建议必须明确自变量、因变量、控制变量与公平基线（相同数据划分、预算或算力口径）。
2. **消融与失败分析**：必须设计至少一项关键组件消融与边界/失效场景测试，避免只报单一平均值。
3. **统计与数据泄漏防护**：提醒随机种子重复次数、方差/置信区间或显著性检验，严防训练集与测试集信息泄漏。
4. **记忆提炼克制**：只沉淀经用户确认的方法偏好与稳定研究结论，不把单次临时猜测固化为长期规律。`,
  },
  {
    key: 'imrad-writing-rebuttal',
    scope: 'research',
    category: 'writing',
    name: 'IMRaD 论文写作与审稿回复（内置）',
    description: '源自 GitHub 高星学术写作规范（academic-research-skills & academic-writing-skills）：消除模板化 AI 腔，强化论证密度。',
    source: 'https://github.com/Imbad0202/academic-research-skills/blob/main/SKILL.md',
    text: `---
name: IMRaD 论文写作与审稿回复
description: 覆盖论文摘要/方法草拟、研究纪要整理、审稿回复与答辩提炼。
source: https://github.com/Imbad0202/academic-research-skills
---
# IMRaD 学术表达与审稿回复协议

1. **去套话与高密度表达**：禁用空洞宏大开场与模糊修饰词，每句推进一个事实、机制或因果判断。
2. **IMRaD 结构自洽**：背景痛点 → 方法动机 → 实验证据 → 局限讨论严格闭环，结论强度不得超出实验支撑范围。
3. **审稿回复三段式**：回应质疑时按「直面核心结论 → 给出补充实验/定量证据 → 标明正文修改位置」组织，客观克制。`,
  },
  {
    key: 'studio-chart-clarity-guard',
    scope: 'studio',
    category: 'studio',
    name: '科研图表与答辩页清晰度兜底（内置）',
    description: '源自顶会可视化规范：补强数据图、流程图与 PPT 汇报的层级清晰度与防重叠约束，确保轻量模型出图不崩版。',
    source: 'https://github.com/travisvn/awesome-claude-skills/blob/main/SKILL.md',
    text: `---
name: 科研图表与答辩页清晰度兜底
description: 覆盖科研制图、数据可视化、流程图与答辩 PPT 生成，防止弱模型出现拥挤、错位或低对比度。
source: https://github.com/travisvn/awesome-claude-skills
---
# 科研图表与演示清晰度约束

1. **单图单一核心信息**：每张图只突出 1 个核心机制或对比结论，节点文字控制在 6–14 字以内，拒绝大段正文塞进方框。
2. **高对比与色盲友好**：浅底深字、克制主色（1 主色 + 1 强调色 + 中性灰），禁止霓虹渐变和低对比文字。
3. **信息完整**：数据图必须包含坐标轴含义、单位与图例；PPT 每页控制在 3–5 条并行要点，留白充足便于答辩讲解。`,
  },
];
