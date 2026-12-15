<div align="center">

<img src="docs/media/v040/hero_cover.jpg" alt="Sparkseed 火种 · 科研多智能体桌面工作台" width="100%" style="border-radius: 14px;" />

<br />

<img src="public/brand-mark.png" alt="Sparkseed Logo" width="72" />

# 🔥 Sparkseed · 火种 `v0.4.0`

**把闪现的半句科研灵感，炼成有据可查、可直接发表的研究成果。**  
*Turn fleeting research sparks into source-verified notes, insights, and publication-ready figures — 100% local-first.*

<p>
  <img src="https://img.shields.io/badge/Release-v0.4.0-E85D3F?style=for-the-badge&logo=github&logoColor=white" alt="v0.4.0" />
  <img src="https://img.shields.io/badge/Platform-Windows%20Desktop-3B49DF?style=for-the-badge&logo=windows&logoColor=white" alt="Windows" />
  <img src="https://img.shields.io/badge/Built--in%20Skills-7%20High--Star%20Academic-176B52?style=for-the-badge&logo=sparkles&logoColor=white" alt="7 Skills" />
  <img src="https://img.shields.io/badge/CLI%20Agents-4%20Local%20CLIs%20%2B%20Custom-7C3AED?style=for-the-badge&logo=gnubash&logoColor=white" alt="4 CLIs" />
  <img src="https://img.shields.io/badge/Tests-238%20Passing-10B981?style=for-the-badge&logo=checkmarx&logoColor=white" alt="238 Tests" />
  <img src="https://img.shields.io/badge/Privacy-100%25%20Local%20SQLite-F59E0B?style=for-the-badge&logo=sqlite&logoColor=white" alt="100% Local" />
</p>

[**📦 下载最新 Windows 版 · Download v0.4.0**](https://github.com/thewnz/sparkseed/releases/tag/v0.4.0)　·　[**🗂️ 全部版本 · All Releases**](https://github.com/thewnz/sparkseed/releases)　·　[**🚀 从源码运行 · Quick Start**](#-从源码运行--run-from-source)

</div>

---

> [!TIP]
> ### ✨ `v0.4.0` 重大版本亮点 · What's New in `v0.4.0`
> - 📖 **NeoRead 级四视图双语 PDF 研读引擎**：全新版面感知分块（支持单栏/双栏/图表原位嵌回/水印过滤）、**原文 / 双语对照 / 逐段重排 / 纯译文** 四视图秒切、36 页长文连续平滑滚动、悬停译文**双向框选原文对应段**、原文与译文**双端共享多色标注 & 内联批注卡**、文内引文预览与返回跳转。
> - 🗂️ **类 Obsidian 三栏可折叠 Markdown 双链知识库**：多标签页并行、**编辑 / 分屏 / 阅读**（`Ctrl+E`）即时切换、`[[双向链接]]` 自动联想与点击跳转/新建、右侧实时大纲与反向链接（Backlinks）、`/` 斜杠命令、Callout 提示块、可勾选待办与 `#标签` 索引。
> - 🤖 **4 大本机 CLI + 精简主流/无限自定义模型 + 7 项高星科研技能托底**：新增 **Antigravity CLI（`agy`）** 免填密钥自动检测；精简保留 6 家主流模型 + 校园算力预留位 + 无限自定义 OpenAI/Anthropic 兼容接口；内置 **7 项 GitHub 高星开源科研技能** 默认启用，稳稳抬高轻量模型的能力下限。
> - 🛡️ **后端全面加固 & 238 项自动化验证全通过**：全局模态弹窗传送至 `document.body` 彻底根治删除会话卡死问题；33 类本地结构化 SQLite 知识表 + 密钥系统级加密 + 零云端上传。

---

## 🎯 核心全景 · Why Sparkseed?

把原本分散在**对话 AI、文献软件、翻译插件、双链笔记、绘图工具**里的五个割裂步骤，收进同一个温润克制的本地桌面科研工作台：

| 核心科研环节 | 🔥 Sparkseed `v0.4.0` 原生闭环 | 通用对话 AI | 传统文献软件 | 通用双链笔记 |
| :--- | :--- | :---: | :---: | :---: |
| ⚡ **全局离线快记** | `Ctrl+Shift+Space` 文字/语音瞬存本机 | ▲ 需切网页且联网 | × 无快记入口 | ▲ 缺科研引导 |
| 🧠 **苏格拉底追问** | 数字键 `1–5` 速选 + 4 套科研思辨框架 | ▲ 长篇泛谈缺追问 | × 不支持 | × 静态文本 |
| 🔎 **防幻觉原文核验** | 两轮原文直读前 32 页 + 逐字引文校验 | × 易编造虚假引文 | ▲ 需人工核对 | × 无自动核验 |
| 📖 **六源检索 + 四视图研读** | 免登聚合六库 + 四视图双语联动 + 双端标注 | ▲ 难沉淀馆藏 | ▲ 依赖插件 | × 无原生 PDF 台 |
| 🌌 **关联星图 × 研究记忆** | 自动评分星图 + 12 版本可回滚研究画像 | ▲ 黑盒难溯源 | × 仅静态标签 | ▲ 需手工建链 |
| 🎨 **四角色顶刊矢量制图** | 规划/核验/绘制/精修 + 实时 SVG 压线归零 | × 乱码难二次修改 | × 无制图能力 | × 无学术规范 |
| 🔐 **本地隐私 × 开放算力** | 100% 本地加密 + 4 CLI / 自定义 + 7 项技能 | × 云端绑定 | ▲ 缺 AI 生态 | ▲ 配置割裂 |

---

## 📖 四视图双语精排 PDF 研读台 · Layout-Aware Bilingual Reader

<table>
  <tr>
    <td width="58%" valign="top">
      <h3>🌟 像阅读中文母语文章一样精读顶刊 PDF</h3>
      <ul>
        <li>🔍 <b>免配置六源并发检索</b>：聚合 Crossref / arXiv / OpenAlex / Semantic Scholar / Europe PMC / 公开网页，自动去重并一键下载开放 PDF。</li>
        <li>📑 <b>四视图无缝切换</b>：支持 <code>原文</code> · <code>双语对照</code> · <code>逐段重排</code> · <code>纯译文</code>，左右分栏自由拖拽，侧栏一键折叠。</li>
        <li>🎯 <b>段落级双向坐标联动</b>：悬停译文段落即可在左侧 PDF 原文上精准框选对应位置；支持「稳态对齐 / 自由滚动」切换与单段悬停重译。</li>
        <li>🖍️ <b>双端直接多色标注</b>：原文与译文共享高亮与内联批注卡，图表原位裁剪嵌回且支持放大查看，配合 <b>5 分钟 5C 速读</b> 一键沉淀进笔记。</li>
      </ul>
    </td>
    <td width="42%" align="center" valign="middle">
      <img src="docs/media/v040/illus_reading_lantern.jpg" alt="六源研读意象插画" width="100%" style="border-radius: 10px;" />
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_pdf_desk.png" alt="Sparkseed v0.4.0 四视图双语 PDF 研读台实机截图" width="96%" style="border-radius: 10px;" />
  <br />
  <sub><em>实机截图：36 页 Mamba 论文双语对照模式 — 左侧连续平滑滚动与原文蓝色双向同步框选，右侧版面重排译文与悬停操作栏</em></sub>
</p>

---

## 🗂️ 类 Obsidian 三栏双链知识库 · Bidirectional Markdown Vault

<table>
  <tr>
    <td width="42%" align="center" valign="middle">
      <img src="docs/media/v040/illus_writing_journal.jpg" alt="学术写作笔记本插画" width="100%" style="border-radius: 10px;" />
    </td>
    <td width="58%" valign="top">
      <h3>✍️ 讨论共识自动归档，沉浸式双链学术写作</h3>
      <ul>
        <li>🧩 <b>三栏可折叠布局</b>：多标签页并行，支持 <code>编辑 / 分屏 / 阅读</code>（<code>Ctrl+E</code>）实时切换，一键收起双侧栏进入专注写作模式。</li>
        <li>🔗 <b>真·双向链接网络</b>：输入 <code>[[</code> 自动联想全库笔记，点击即跳转或一键新建；右侧实时呈现 <b>文档大纲（Outline）</b>、<b>反向链接（Backlinks）</b> 与 <code>#标签</code> 聚合。</li>
        <li>⚡ <b>高效写作语法</b>：内置 <code>/</code> 斜杠命令菜单、Callout 提示块、可交互勾选待办清单与表格渲染。</li>
        <li>📄 <b>4 套学术模板 + 自动沉淀</b>：内置文献精读、实验记录、组会汇报、审稿回复模板；对话结论与 5C 速读自动入库，支持一键导出 <code>.md</code>。</li>
      </ul>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_notes_library.png" alt="Sparkseed v0.4.0 类 Obsidian 三栏 Markdown 笔记库实机截图" width="96%" style="border-radius: 10px;" />
  <br />
  <sub><em>实机截图：三栏可折叠 Markdown 知识库 — 多标签页、实时分屏渲染（提示块/双链/表格/待办）与右侧大纲</em></sub>
</p>

---

## 🤖 多模型自由接入 × 7 项高星科研技能 · Open Agent & Skill Ecosystem

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🔌 4 大本机 CLI + 主流 / 无限自定义模型</h3>
      <ul>
        <li><b>4 大本机 CLI 免填密钥复用</b>：自动检测并直连 <b>Codex CLI</b>、<b>Claude Code</b>、<b>Kimi Code CLI</b> 与全新接入的 <b>Antigravity CLI（<code>agy</code>）</b>。</li>
        <li><b>精简清晰不臃肿</b>：保留 OpenAI / Claude / Gemini / DeepSeek / 通义千问 / 智谱 GLM 六大主流入口 + 校园算力预留位 + <b>无限自定义 OpenAI/Anthropic 兼容服务</b>（轻松接入 Ollama / vLLM / SiliconFlow / OpenRouter）。</li>
      </ul>
      <img src="docs/media/v040/ss_agent_providers.png" alt="多模型与 CLI 接入中心" width="100%" style="border-radius: 8px;" />
    </td>
    <td width="50%" valign="top">
      <h3>🧩 7 项内置高星科研技能，稳托能力下限</h3>
      <ul>
        <li><b>全链路方法论护航</b>：精选 GitHub 高星开源科研 Skill 内置默认启用，覆盖 <b>苏格拉底追问 · PRISMA 文献查证 · 5C 翻译研读 · 实验统计 · IMRaD 论文写作 · 审稿回复 · FigGenie 科研制图</b>。</li>
        <li><b>轻量模型也能稳出专业水准</b>：按当前任务自动精准注入对应技能规范；同时支持一键导入 <code>SKILL.md</code> 与 <b>MCP 外部工具</b> 扩展。</li>
      </ul>
      <img src="docs/media/v040/ss_skills_panel.png" alt="内置 7 项高星开源科研技能" width="100%" style="border-radius: 8px;" />
    </td>
  </tr>
</table>

---

## 🔎 灵感追问 · 防幻觉核验 · 关联星图 · 四角色科研制图

<table>
  <tr>
    <td width="58%" valign="top">
      <h3>🔥 从半句问题到有据可查的证据与顶刊矢量图</h3>
      <ul>
        <li>⚡ <b>全局快记 + 苏格拉底三轮追问</b>：随时按 <code>Ctrl+Shift+Space</code> 离线记下想法，用数字键 <code>1–5</code> 在三轮内把模糊念头收敛成可验证假设。</li>
        <li>🛡️ <b>两轮原文逐字核验</b>：后台自动拉取开放 arXiv 论文直读前 32 页，引文必须真实出现在原文页码中才放行，拒绝 AI 编造出处。</li>
        <li>🌌 <b>灵感关联星图 & 双层研究记忆</b>：自动发现跨课题互补想法，记录 12 版本可回滚的研究画像。</li>
        <li>🎨 <b>四角色 Studio v4 科研制图</b>：规划、核验、绘制、视觉精修分工协作，实时预览可编辑 SVG 矢量图并自动完成防压线自检。</li>
      </ul>
    </td>
    <td width="42%" align="center" valign="middle">
      <img src="docs/media/v040/illus_evidence_lens.jpg" alt="两轮原文逐字核验插画" width="100%" style="border-radius: 10px;" />
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/v040/ss_idea_starmap.jpg" alt="灵感关联星图" width="100%" style="border-radius: 8px;" />
      <br />
      <sub><em>灵感关联星图：自动聚合跨课题互补想法与演化脉络</em></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/v040/ss_studio_v4.png" alt="Studio v4 四角色矢量制图" width="100%" style="border-radius: 8px;" />
      <br />
      <sub><em>Studio v4：四角色协同生成学术矢量图，支持实时精修与导出</em></sub>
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

## 🏛️ 四层本地隐私架构 · Four-Layer Local-First Architecture

<table>
  <tr>
    <td width="38%" align="center" valign="middle">
      <img src="docs/media/v040/illus_four_layer_pavilion.jpg" alt="四层科研玻璃工坊架构" width="100%" style="border-radius: 10px;" />
    </td>
    <td width="62%" valign="top">
      <h3>✨ 如同一座四层通透的本地科研工坊</h3>
      <ol>
        <li><b>🎨 顶层 · 纸面科研书房</b><br />八大桌面工作区 · 四视图双语 PDF 研读 · 三栏双链 Markdown 笔记 · <code>Ctrl+K</code> 全局指令中心 · 76 枚专属手绘图标与 4 套低疲劳护眼主题。</li>
        <li><b>🧠 三层 · 多智能体调度中枢</b><br />三轮苏格拉底追问 · 两轮原文逐字核验 · 四通道后台静默续跑 · 四角色分工矢量制图。</li>
        <li><b>🌉 二层 · 开放生态廊桥</b><br />4 大本机 CLI + 主流/自定义模型 + 7 项内置高星科研技能 + MCP 外部工具 + 六源学术文献库。</li>
        <li><b>🔐 基座 · 100% 本地加密知识库</b><br />33 类结构化 SQLite 知识表 · 断网断点续存 · 未发表科研构思零云端上传 · 个人密钥系统级加密保护 · <b>238 项自动化验证全通过</b>。</li>
      </ol>
    </td>
  </tr>
</table>

---

## 🚀 安装与从源码运行 · Install & Run from Source

### 方式一：直接安装 Windows 客户端
1. 前往 [**Releases 页面**](https://github.com/thewnz/sparkseed/releases) 下载最新 Windows x64 安装包运行即可。
2. 本地记录、PDF 阅读、双链笔记均可**完全离线使用**；如需启用 AI 追问、原文查证或双语翻译，在「偏好设置 → Agent 接入」中启用本机 CLI 或配置任意主流/自定义 API。

### 方式二：从源码运行（推荐开发者）
在 Windows 上安装 **Node.js 22+**（推荐 Node.js 24），在仓库根目录打开 PowerShell：

```powershell
npm.cmd ci
npm.cmd start
```

<details>
<summary>🛠️ 常用开发、测试与打包命令 · Development Commands & Credits</summary>

```powershell
# 运行全部 238 项自动化测试
npm.cmd test

# 构建前端产物
npm.cmd run build

# 打包 Windows NSIS 安装包
npm.cmd run dist:win
```

应用基于 Electron、React 19、Vite 8、PDF.js 与本地 SQLite 构建。CLI 适配参考 [NeoRead](https://github.com/cynicalight/NeoRead)，后台研究任务参考 [DeepSeek SuperAgent](https://github.com/deepseek-ai/dsh-superagent-prototype)。完整开源许可与第三方致谢见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

</details>
