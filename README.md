<div align="center">

<p>
  <b>🇨🇳 简体中文</b> &nbsp;｜&nbsp; <a href="README.en.md">🇺🇸 English</a> &nbsp;｜&nbsp; <a href="使用说明.md">📘 使用说明</a>
</p>

<img src="docs/media/v040/hero_banner_zh.png" alt="Sparkseed 火种 · 本地多智能体科研桌面工作台" width="100%" />

<p>
  <img src="https://img.shields.io/badge/Release-v0.7.4-E85D3F?style=for-the-badge&logo=github&logoColor=white" alt="Release v0.7.4" />
  <img src="https://img.shields.io/badge/Platform-Windows%20%26%20macOS-1D2645?style=for-the-badge" alt="Windows & macOS" />
  <img src="https://img.shields.io/badge/Workspaces-9%20Native%20Modules-3B49DF?style=for-the-badge" alt="9 Workspaces" />
  <img src="https://img.shields.io/badge/Writing%20%26%20Figures-LaTeX%20%2B%20Draw.io-176B52?style=for-the-badge" alt="LaTeX + Draw.io" />
  <img src="https://img.shields.io/badge/Open%20Compute-4%20CLIs%20%2B%20MCP-7C3AED?style=for-the-badge" alt="4 CLIs + MCP" />
  <img src="https://img.shields.io/badge/Tests-319%20Passing-10B981?style=for-the-badge" alt="319 Tests Passing" />
  <img src="https://img.shields.io/badge/Privacy-100%25%20Local%20SQLite-F59E0B?style=for-the-badge" alt="100% Local SQLite" />
</p>

<h3>面向科研人员、高校课题组与企业研发团队的本地多智能体科研桌面工作台</h3>

[**📦 下载 v0.7.4（Windows / macOS）**](https://github.com/thewnz/sparkseed/releases/latest)　·　[**🗂️ 全部发布版本**](https://github.com/thewnz/sparkseed/releases)　·　[**📘 完整使用说明**](使用说明.md)　·　[**🚀 从源码运行**](#-安装与从源码运行)　·　[**🇺🇸 English Docs**](README.en.md)

</div>

---

> [!TIP]
> ### ✨ v0.7.4 核心能力一览
> - 🤖 **v0.7.4 升级 · 三栏 Agent 工作台**：`思辨 / 聊天 / 工作` 三模式，支持草稿转交、斜杠命令与代码高亮，统一圆形 **发送 / 截停** 按键（支持 `Esc` 瞬时中断）；消息底部提供极简操作栏（**复制 / 创建独立分支 / 回退重编辑 / 赞踩反馈 / 更多菜单 / 相对时间**），底层由 SQLite 事务级 `branchSession` / `rewindSession` 持久化；右栏集成概览、轨迹、插件与环境检查，高风险写操作强制人工审批，底层由 `realpath` 边界校验与 SSRF（回环 / CGNAT / IPv4 映射 IPv6）守卫保护。
> - ✍️ **v0.7.3 升级 · LaTeX 学术写作台**：深度集成于本地文献库，支持 **简单 / 对照 / 专业** 连续稿纸模式、**`MathLive` 可视化公式编辑器**、本地文献与 `.bib` 一键 `\cite{}` 联动、优先调用本机 XeLaTeX / Tectonic 实时编译 PDF（无 TeX 环境亦支持隔离分区实时分页预览，日志上限 `128 KB`）与 **源码级越界读取安全编译防护**。
> - 📖 **18 源并发检索 × 四视图双语 PDF 研读**：免配置聚合 OpenAlex / Crossref / Semantic Scholar / PubMed / Europe PMC / DBLP / DOAJ / OpenAIRE / arXiv / OpenReview / bioRxiv/medRxiv / HAL / DataCite / Zenodo / ERIC / PLOS / CORE 与公开学术网页（含学科预设与 AI 自定义排序）；版面感知分块与图表原位保留，支持 **原文 / 双语对照 / 逐段重排 / 纯译文** 秒切、悬停双向框选原文、双端多色批注、5C 速读与 **2–4 篇跨篇方法对比矩阵**。
> - 🗂️ **TXT / Markdown / LaTeX 三格式笔记库**：三栏可折叠专注工作区，支持 `TXT / Markdown / LaTeX` 三格式分屏与阅读稿纸、`[[双链]]`、反向链接、文档大纲与 4 套学术模板，思辨共识、5C 速读与跨篇对比自动归档。
> - 🎨 **双引擎科研矢量制图**：**Studio 四角色 AI 制图**（规划验收 / 依据核验 / 矢量绘制 / 视觉精修，改表或 CSV 实时刷新可编辑 SVG，流程图三步逐块审核，光谱压线实测 `17 → 0`）+ **Draw.io 独立矢量画板**（内置研究模板、深浅主题同步、断网回落本机画板，原生导出 `.drawio` / SVG / PNG / PDF / PPTX）。
> - ⚡ **离线快记 × 三轮思辨 × 32 页原文核验 × 互动指南**：`Ctrl+Shift+Space` 断网快记，`1–4` 键三轮收敛假设，直读开放 PDF 前 32 页逐字锁证防幻觉，三维关联星图 + 12 版本可回滚双层记忆（Soul & Memory）；全新 **28 节 / 27 场景互动指南**（含 Agent 工作台与 LaTeX 写作实时演示、播放器进度条、主题适配光标与 `prefers-reduced-motion` 适配）。
> - 🔐 **全本地加密基座 × 开放算力与性能精修**：Electron 45 + React 19 + Vite 8 + 本地 SQLite + **191+ 隔离 IPC 通道**；`lucide-react` **97 枚**统一 `1.6px` 单线图标、`backdrop-filter` 收敛至 **9**、入口 JS **`145.7 KB`**；自动检测 **Antigravity CLI（`agy`）/ Codex / Claude Code / Kimi Code** 四大本机 CLI，兼容主流 API 与 Ollama / vLLM 内网私有模型，内置 **7 项高星开源科研技能**，**319 项自动化测试全部通过**。

---

## 🎯 为什么选择 Sparkseed？

将原本分散在**便签快记、文献管理、双语翻译、LaTeX 编辑器、双链笔记、科研绘图与通用对话**里的割裂环节，收束进同一个 100% 本地优先的开源桌面工作台：

| 核心科研维度 | 🔥 Sparkseed v0.7.4（本机原生） | 通用对话工具 | 传统文献软件 | 传统双链笔记 |
| :--- | :--- | :---: | :---: | :---: |
| ⚡ **全局离线快记** | `Ctrl+Shift+Space` 文字/语音断网即时落盘 | ▲ 需联网切窗 | × 无快记入口 | ▲ 缺科研引导 |
| 🧠 **苏格拉底思辨** | 数字键 `1–4` 三轮收敛 + 4 套思辨框架 | ▲ 长篇泛谈缺追问 | × 不支持 | × 静态文本 |
| 🔎 **原文防幻觉核验** | 两轮直读开放 PDF 前 32 页，无命中拦截 | × 高频编造出处 | ▲ 人工逐篇复核 | × 无自动核验 |
| 📖 **18 源 + 双语精读** | 18 源免登 + 四视图双向框选 + 跨篇对比矩阵 | ▲ 难沉淀馆藏 | ▲ 依赖翻译插件 | × 无原生 PDF 台 |
| ✍️ **LaTeX 学术写作** | 简单/对照/专业 + `MathLive` 公式 + 实时 PDF | × 纯文本复制 | × 无写作环境 | × 无实时编译 |
| 🗂️ **三格式双链笔记** | TXT / MD / LaTeX + `[[双链]]` / 反链 / 大纲 | × 对话易沉底 | ▲ 批注孤立 | ▲ 与检索脱节 |
| 🎨 **双引擎科研制图** | 四角色 AI 矢量（`17 → 0`）+ Draw.io 独立画板 | × 位图不可二改 | × 无制图引擎 | × 无科研规范 |
| 🤖 **可控 Agent 工作台** | 思辨/聊天/工作三模式 + 发送/截停 + 分支/回退 | × 缺本地边界与分支 | × 不支持 | × 不支持 |
| 🔐 **本地隐私与算力** | 100% 本地 SQLite + 4 CLI / 私有算力 + MCP | × 云端托管锁定 | ▲ 缺 Agent 生态 | ▲ 配置割裂 |

---

## ✍️ v0.7 新增：LaTeX 学术写作台

<table>
  <tr>
    <td width="44%" valign="top">
      <h3>📄 所写即所刊：文献库内原生撰写与实时编译</h3>
      <ul>
        <li>🔀 <b>简单 / 专业双模式无缝切换</b>：简单模式结构化填写题目、摘要、章节与数学公式，零语法门槛起稿；专业模式提供完整 LaTeX 源码编辑、命令自动补全与常用片段快插。</li>
        <li>📚 <b>本地文献库与 <code>.bib</code> 原生联动</b>：直接勾选本地馆藏论文一键插入 <code>\cite{}</code> 并自动维护参考文献表，支持拖拽导入与导出 <code>.bib</code> / <code>.tex</code>。</li>
        <li>📑 <b>双引擎实时 PDF 对照</b>：本机安装 <b>XeLaTeX / Tectonic</b> 时优先原生编译；无 TeX 环境亦通过系统渲染自动生成分页 PDF 实时对照与导出。</li>
        <li>🛡️ <b>源码级编译安全守卫</b>：严格隔离当前文稿目录，阻断 <code>\input</code> / <code>\include</code> 越界读取文稿外本机文件；可选 AI 写作指导仅在用户确认后采纳。</li>
      </ul>
    </td>
    <td width="56%" align="center" valign="middle">
      <img src="docs/media/v072/ss_v072_latex.png" alt="Sparkseed v0.7.2 LaTeX 学术写作台实机截图" width="100%" />
      <br />
      <sub><em>v0.7.2 实机截图：可收起文稿栏 + LaTeX 编辑区 + 右侧实时 PDF 分页对照</em></sub>
    </td>
  </tr>
</table>

---

## ⚡ 离线快记 · 苏格拉底思辨 · 32 页原文核验 · 三维星图

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🧠 瞬时捕捉，三轮收敛</h3>
      <ul>
        <li><b>全局离线快记</b>：<code>Ctrl+Shift+Space</code> 随时唤起，支持文字、语音转写与剪贴板引文，断网即时落盘。</li>
        <li><b>1–4 键三轮收敛</b>：内置假设界定、方法迁移、对照设计、反例排查 4 套框架，每轮聚焦 1 个核心分歧。</li>
        <li><b>v0.7.2 对齐记录卡片</b>：划词一键送入原文证据台、绑定本地 PDF 页码或转交 Agent 工作台继续执行。</li>
      </ul>
      <img src="docs/media/v072/ss_v072_dialogue.png" alt="Sparkseed v0.7.2 思辨对话工作舱" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h3>🌌 原文逐字核验与三维关联星图</h3>
      <ul>
        <li><b>两轮 32 页原文核验</b>：后台自动拉取开放 PDF 直读前 32 页正文，无真实页码命中即拦截，杜绝编造出处。</li>
        <li><b>三维关联星图</b>：画廊、清单、完整档案与星图四视图，自动发现不同时间与课题间的互补研究脉络。</li>
        <li><b>Soul &amp; Memory 双层记忆</b>：分离方法偏好与长期事实记忆，人工确认方才生效，保留 12 版快照随时回滚。</li>
      </ul>
      <img src="docs/media/v040/ss_idea_starmap.png" alt="三维灵感关联星图" width="100%" />
    </td>
  </tr>
</table>

<details>
<summary>🎬 查看应用内交互动图演示（快记追问 & 原文证据绑定）</summary>
<br />
<p align="center">
  <img src="docs/media/guide-journey.gif" alt="快记与苏格拉底追问演示" width="48%" />
  <img src="docs/media/guide-evidence.gif" alt="PDF 原文证据绑定演示" width="48%" />
</p>
</details>

---

## 📖 18 源并发检索 × 四视图双语精排 PDF 研读台

<table>
  <tr>
    <td width="56%" valign="top">
      <h3>🌟 像读母语文章一样精读外文顶刊 PDF</h3>
      <ul>
        <li>🔍 <b>免配置 18 源并发检索</b>：聚合 OpenAlex / Crossref / Semantic Scholar / PubMed / Europe PMC / DBLP / DOAJ / OpenAIRE / arXiv / OpenReview / bioRxiv/medRxiv / HAL / DataCite / Zenodo / ERIC / PLOS / CORE 与公开网页，内置 6 组学科范围预设、自动去重、期刊权威分层与 AI 排序。</li>
        <li>📑 <b>四视图瞬切与版面感知精排</b>：<code>原文</code> · <code>双语对照</code> · <code>逐段重排</code> · <code>纯译文</code> 秒切；自动识别单双栏、原位裁剪图表并过滤竖排水印与页眉页脚。</li>
        <li>🎯 <b>双向坐标框选与双端批注</b>：悬停译文段落即可双向框选左侧原文对应位置；原文与译文共享多色高亮与内联批注卡。</li>
        <li>📊 <b>5C 速读与跨篇对比矩阵</b>：内置 5 分钟 5C 速读、对照摘录、术语表、自测题与 <b>2–4 篇本地文献多维对比矩阵</b>，差异项自动高亮并一键存入笔记。</li>
      </ul>
    </td>
    <td width="44%" align="center" valign="middle">
      <img src="docs/media/v040/illus_reading_lantern.png" alt="六源研读意象插画" width="100%" />
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_pdf_desk.png" alt="Sparkseed 四视图双语 PDF 研读台实机截图" width="96%" />
  <br />
  <sub><em>实机截图：36 页顶刊论文双语对照模式 — 左侧连续平滑滚动与原文蓝色双向同步框选，右侧版面重排译文</em></sub>
</p>

---

## 🗂️ 三栏可折叠双向链接 Markdown 笔记库

<table>
  <tr>
    <td width="44%" align="center" valign="middle">
      <img src="docs/media/v040/illus_writing_journal.png" alt="学术写作笔记本插画" width="100%" />
    </td>
    <td width="56%" valign="top">
      <h3>🧩 讨论共识自动归档，专注双链沉淀</h3>
      <ul>
        <li>📐 <b>三栏可折叠专注工作区</b>：多标签页并行，<code>Ctrl+E</code> 即时切换 <code>编辑 / 分屏 / 阅读</code>，一键收起双侧栏进入纯净写作。</li>
        <li>🔗 <b>双向链接与结构索引</b>：输入 <code>[[</code> 自动联想全库笔记并支持点击新建；右侧实时呈现 <b>文档大纲</b>、<b>反向链接（Backlinks）</b> 与 <code>#标签</code> 聚合。</li>
        <li>⚡ <b>结构化写作组件</b>：内置 <code>/</code> 斜杠命令菜单、Callout 学术提示块、交互式实验待办清单与实时表格渲染。</li>
        <li>📄 <b>4 套学术模板 + 自动归档</b>：内置文献精读、实验记录、组会提纲、审稿回复模板；思辨共识、5C 速读与跨篇对比一键入库并支持导出标准 <code>.md</code>。</li>
      </ul>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_notes_library.png" alt="Sparkseed 三栏双链 Markdown 笔记库实机截图" width="96%" />
</p>

---

## 🎨 v0.7 双引擎科研制图：Studio AI 矢量 × Draw.io 画板

<table>
  <tr>
    <td width="46%" valign="top">
      <h3>🔬 AI 自动成图与精准手绘双轨并进</h3>
      <ul>
        <li><b>Studio 四角色协同制图</b>：规划验收、依据核验、矢量绘制、视觉精修清晰分工；改表或导入 CSV 实时刷新可编辑 SVG，内置 <b>20 套顶刊视觉预设</b>，自动执行字号/线宽/重叠质检（真实光谱压线实测 <code>17 → 0</code>）。</li>
        <li><b>流程图三步逐块审核</b>：先定整体框架，再逐块审核与局部重做，最后执行防交叉正交矢量排版。</li>
        <li><b>v0.7 新增 · Draw.io 独立矢量画板</b>：与 AI 制图解耦的精准手绘画板，内置研究流程模板、自适应深浅主题、可收起图稿栏与断网本机离线兜底，原生导出 <code>.drawio</code> / SVG / PNG / PDF / PPTX。</li>
      </ul>
    </td>
    <td width="54%" align="center" valign="middle">
      <img src="docs/media/v040/ss_studio_v4.png" alt="Studio 四角色矢量科研制图" width="100%" />
      <br />
      <sub><em>Studio 实机截图：数据表/CSV 驱动可编辑 SVG 折线图与顶刊规范预设</em></sub>
    </td>
  </tr>
</table>

---

## 🤖 自主 Agent 工作台 × 开放算力与技能生态

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🛡️ 自主 Agent 工作台与四通道守护</h3>
      <ul>
        <li><b>边界可控的自主执行</b>：支持工作区文件读写、网页查证与 MCP 外部工具调用；凡涉及文件改写一律经人工审批，底层由 <code>realpath</code> 校验与 SSRF 防护严守边界。</li>
        <li><b>四通道后台静默续跑</b>：规划调度、文献初查、深度查证、跨轮整理异步并行；支持三档自主策略、断网重启断点续跑与内容指纹去重。</li>
      </ul>
      <img src="docs/media/v072/ss_v072_agent.png" alt="Sparkseed v0.7.2 自主 Agent 工作台" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h3>🔌 算力中立 × 7 项内置科研技能</h3>
      <ul>
        <li><b>4 大本机 CLI 免密直连</b>：自动检测 <b>Antigravity CLI（<code>agy</code>）</b>、<b>Codex CLI</b>、<b>Claude Code</b> 与 <b>Kimi Code CLI</b>，直接复用本机既有配额。</li>
        <li><b>主流 + 私有算力 + MCP</b>：内置 6 大主流模型与校园/企业内网槽位，无限兼容 Ollama / vLLM 等接口；默认启用 <b>7 项高星科研技能</b>，支持导入 <code>SKILL.md</code> 与 stdio/HTTP MCP。</li>
      </ul>
      <img src="docs/media/v040/ss_agent_providers.png" alt="4 大本机 CLI 与开放算力中心" width="100%" />
    </td>
  </tr>
</table>

<details>
<summary>🧩 查看内置 7 项高星开源科研技能面板实机截图</summary>
<br />
<p align="center">
  <img src="docs/media/v040/ss_skills_panel.png" alt="内置 7 项高星开源科研技能" width="90%" />
</p>
</details>

---

## 🏛️ 四层本地架构与源码级安全防线

<table>
  <tr>
    <td width="38%" align="center" valign="middle">
      <img src="docs/media/v040/illus_four_layer_pavilion.png" alt="四层本地科研工坊架构" width="100%" />
    </td>
    <td width="62%" valign="top">
      <h3>🔐 面向高校涉密课题组与企业研发内网的本地底座</h3>
      <ol>
        <li><b>L4 · 克制精致桌面交互层</b><br />九大工作舱统一顶栏 · 4 套低疲劳护眼主题 · <b>97 枚</b> <code>lucide-react</code> 单线图标 · <code>Ctrl+K</code> 全局指令中心 · <b>28 节 / 27 场景</b>互动演示指南 · <code>backdrop-filter ≤ 12</code>（当前 9）· 入口 JS <code>145.7 KB</code>。</li>
        <li><b>L3 · 多智能体调度层</b><br />三轮思辨追问 · 32 页原文核验 · 四角色矢量制图 · <b>支持截停 / 独立分支 / 回退重编辑</b>的三栏 Agent 工作台 · 四通道断点续跑守护。</li>
        <li><b>L2 · 开放算力与协议廊桥</b><br />4 大本机 CLI 免密直连（含路径缓存与失效回退）· 6 大主流与内网私有模型（Ollama / vLLM）· 7 项内置技能 · stdio / HTTP MCP 协议。</li>
        <li><b>L1 · 本地加密持久化底座与安全防线</b><br />33 类结构化 SQLite 数据表 · <b>191+ IPC 隔离通道</b> · <code>nodeIntegration: false</code> 与学术浏览器 <code>will-navigate</code> 拦截 · <b>系统级密钥加密</b> · <b>SSRF（回环 / CGNAT / IPv4 映射 IPv6）穿透拦截</b> · <b>LaTeX 隔离分区编译（日志封顶 128 KB）与越界读取防护</b> · <b>零云端上传</b> · <b>319 项自动化测试全部通过</b>。</li>
      </ol>
    </td>
  </tr>
</table>

---

## 🚀 安装与从源码运行

### 方式一：直接安装桌面客户端（Windows & macOS）
1. 前往 [**Releases 页面**](https://github.com/thewnz/sparkseed/releases/latest) 下载对应平台安装包并核对 SHA-256：
   - **Windows 10/11 (x64)**：`Sparkseed-0.7.4.exe`
   - **macOS Apple Silicon (M1/M2/M3/M4)**：`Sparkseed-0.7.4-mac-arm64.dmg`（或 `.zip`）
   - **macOS Intel (x64)**：`Sparkseed-0.7.4-mac-x64.dmg`（或 `.zip`）
2. macOS 首次打开若系统提示未公证，请将 `Sparkseed.app` 拖入「应用程序」后在终端执行 `xattr -cr /Applications/Sparkseed.app` 即可正常启动。
3. 快记、PDF 阅读、双链笔记与离线画板均可**完全离线使用**；如需启用 AI 追问、原文核验、双语精排或智能制图，在「偏好设置 → Agent 接入」中启用本机 CLI 或配置任意主流 / 私有模型接口。

### 方式二：从源码运行（推荐开发者）
在 Windows 上安装 **Node.js 22+**（推荐 Node.js 24），在仓库根目录打开 PowerShell：

```powershell
npm.cmd ci
npm.cmd start
```

<details>
<summary>🛠️ 常用开发、测试与打包命令</summary>

```powershell
# 运行全部 319 项自动化测试
npm.cmd test

# 构建前端产物
npm.cmd run build

# 打包 Windows NSIS 独立安装包
npm.cmd run dist:win

# 在 macOS 上打包 Apple Silicon + Intel 双架构安装包 (.dmg / .zip)
npm run dist:mac
```

应用基于 Electron 45、React 19、Vite 8、PDF.js 与本地 SQLite 构建。Sparkseed 自有代码采用 [MIT License](LICENSE)；第三方组件、资源及其原有许可与致谢见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)，不因本项目采用 MIT 而变更，详细操作指引见 [使用说明.md](使用说明.md)。

</details>
 

欢迎贡献：请参阅 [贡献指南](CONTRIBUTING.md) 与 [安全报告政策](SECURITY.md)。
