<div align="center">

<p>
  <b>🇨🇳 简体中文</b> &nbsp;｜&nbsp; <a href="README.en.md">🇺🇸 English</a> &nbsp;｜&nbsp; <a href="https://thewnz.github.io/sparkseed-website/">🌐 官方网站</a>
</p>

<img src="docs/media/v040/hero_banner_zh.png" alt="Sparkseed 火种 · 全端本地多智能体科研工作台" width="100%" />

<p>
  <a href="https://github.com/thewnz/sparkseed/releases/latest"><img src="https://img.shields.io/badge/Release-v0.7.8-C9431F?style=for-the-badge&logo=github&logoColor=white" alt="Release v0.7.8" /></a>
  <img src="https://img.shields.io/badge/Platform-Win%20%7C%20macOS%20%7C%20Android%20%7C%20PWA-1D2645?style=for-the-badge" alt="Windows, macOS, Android, PWA" />
  <img src="https://img.shields.io/badge/Workspaces-9%20Native%20Modules-3B49DF?style=for-the-badge" alt="9 Workspaces" />
  <img src="https://img.shields.io/badge/Writing%20%26%20Figures-LaTeX%20%2B%20Draw.io-176B52?style=for-the-badge" alt="LaTeX + Draw.io" />
  <img src="https://img.shields.io/badge/Open%20Compute-4%20CLIs%20%2B%20MCP-7C3AED?style=for-the-badge" alt="4 CLIs + MCP" />
  <img src="https://img.shields.io/badge/Tests-346%20Passing-10B981?style=for-the-badge" alt="346 Tests Passing" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge" alt="MIT License" /></a>
</p>

<h3>面向科研人员、高校课题组与企业研发团队的全端本地多智能体科研工作台</h3>

[**🌐 访问官网**](https://thewnz.github.io/sparkseed-website/)　·　[**📦 下载 v0.7.8（电脑 / 平板 / 手机）**](https://github.com/thewnz/sparkseed/releases/latest)　·　[**🗂️ 全部版本**](https://github.com/thewnz/sparkseed/releases)　·　[**🚀 从源码运行**](#-安装与从源码运行)　·　[**🇺🇸 English Docs**](README.en.md)

</div>

---

> [!TIP]
> ### ✨ v0.7.8 核心能力一览（三端同步）
> - 🛡️ **v0.7.8 全库审计、防卡顿提速与三端逐屏加固**：完成 191 个源码文件逐模块全面审计与优化——桌面 SQLite 新增 16 MB 页缓存、`qaIndex` SQL 预过滤、预编译热语句与集合级删除/合并事务；移动端 IndexedDB 消除多余双/三倍深拷贝并减半 PDF 内存峰值；Agent 消息、双语阅读器与文献检索卡片全面 `React.memo` 隔离 + 星图/输入框 `rAF` 合并防抖，裁剪 600 行旧表单与 350+ 行冗余样式；修复桌面端新增自定义 API 失败、模型切换覆盖自定义协议、Agent 串会话/误截停、中文输入法（IME）回车误提交及平板端溢出 `更多` 键 / LaTeX 卡片挤压问题；**自动化测试增至 346 项全部通过**。
> - 📱 **全端覆盖 · 电脑 / 平板 / 手机**：**Windows & macOS（`arm64` / `x64`）** + **Android 手机与平板独立 APK（build 82）** + **iPad / iPhone 通用离线 PWA**。平板（`>= 720px`）完整沿用桌面多栏布局；手机（`<= 719px`）重塑为 `18:9` 五栏底栏与下钻式交互，**内置独立 API Key 直连内核（免跨域限制）**，无需连接电脑即可独立使用。
> - 🔌 **v0.7.6 重构 · Agent 接入工作台**：参考成熟开源客户端重构为桌面/平板双栏主从视图与手机下钻目录，划分为 **`本机 CLI` / `校园网接入` / `主流大模型` / `自定义与本地服务`** 四大分组，内置 **8 套一键模板**（`SiliconFlow`、`OpenRouter`、`Kimi / Moonshot`、`OneAPI`、`Ollama`、`LM Studio`、`DeepSeek Anthropic`、`智谱 Anthropic`），支持 Base URL 端点实时预览（末尾 `#` 启用原始路径覆盖防 `/v1/v1`）、免保存拉取模型列表、置顶常用模型与响应延迟测速。
> - 📖 **v0.7.6 升级 · 18 源检索 × 一键全文翻译入库问答**：免配置聚合 18 个开放学术源并自动去重；四视图双语 PDF 精读（`原文 / 双语 / 重排 / 译文`）新增共享 `paper-qa.mjs` 引擎——**自动去跨行连字符、识别并跳过纯参考文献页省 Token、分块持久化入库（桌面 SQLite / 移动 IndexedDB）**，在「问答」抽屉与 Agent 对话中直接按页码精确引用回答。
> - 🤖 **三栏 Agent 工作台**：`思辨 / 聊天 / 工作` 三模式，统一圆形 **发送 / 截停** 按键（`Esc` 瞬时中断），消息支持 **复制 / 创建独立分支 / 回退重编辑**（SQLite 事务级 `branchSession` / `rewindSession`），高风险文件写操作强制人工审批，底层由 `realpath` 与 SSRF 守卫保护。
> - ✍️ **LaTeX 学术写作台**：深度集成于本地文献库，支持 **简单 / 对照 / 专业** 连续稿纸模式、**`MathLive` 可视化公式编辑器**、本地文献一键 `\cite{}` 与 `.bib` 同步、优先调用本机 XeLaTeX / Tectonic 实时编译 PDF（无 TeX 环境亦支持隔离分页预览与 `\input` 越界读取防护）。
> - 🎨 **双引擎科研矢量制图 & 双链笔记库**：**Studio 四角色 AI 制图**（CSV 实时驱动可编辑 SVG，20 套顶刊预设，压线实测 `17 → 0`）+ **Draw.io 独立离线矢量画板**；`TXT / Markdown / LaTeX` 三格式专注双链笔记库，支持 `[[双链]]`、反向链接、大纲与 4 套学术模板。
> - 🔐 **100% 本地基座 × 开源 MIT**：Electron 45 + React 19 + Vite 8 + Capacitor + **37 张 SQLite 数据表** + **200+ 隔离 IPC 通道**；桌面自动探测 **Antigravity (`agy`) / Codex / Claude Code / Kimi Code** 四大本机 CLI，内置 **7 项高星科研技能** 与 **MCP** 扩展，**346 项自动化测试全部通过**，客户端零遥测。

---

## 📱 全端原生体验：电脑 · 平板 · 手机

<table>
  <tr>
    <td width="52%" align="center" valign="middle">
      <img src="docs/media/v076/ss_mobile_home.png" alt="Sparkseed 手机端首页思辨" width="46%" />
      &nbsp;
      <img src="docs/media/v076/ss_mobile_agent.png" alt="Sparkseed 手机端 Agent 接入分组目录" width="46%" />
      <br />
      <sub><em>手机端 18:9 原生布局：首页思辨（左）与下钻分组式 Agent 接入目录（右）</em></sub>
    </td>
    <td width="48%" align="center" valign="middle">
      <img src="docs/media/v076/ss_pad_desk.png" alt="Sparkseed 平板端桌面级多栏布局" width="100%" />
      <br />
      <sub><em>平板端（&gt;= 720px）横屏实机：完整沿用桌面侧栏与多栏效率</em></sub>
    </td>
  </tr>
</table>

- **手机端（`<= 719px`）**：5 栏底栏（`对话 / 灵感库 / 文献 / 笔记 / 更多`）+ 底部抽屉，逐屏校准 `360×720`（18:9），禁用触控端滞留悬浮气泡。
- **平板端（`>= 720px`）**：不显示冗余手机底栏，直接继承桌面端完整多栏工作流，兼顾 Android Pad APK 与 iPadOS 离线 PWA。
- **移动端纯 API Key 内核**：由于移动端系统环境无法运行本机 CLI，手机与平板仅保留简洁的 API Key 直连模式，无跨域限制，直接访问主流云端、校园网 VPN 或局域网模型。

---

## 🎯 为什么选择 Sparkseed？

将原本分散在**便签快记、文献管理、双语翻译、LaTeX 编辑器、双链笔记、科研绘图与对话工具**里的割裂环节，收束进同一个 100% 本地优先的开源全端工作台：

| 核心科研维度 | 🔥 Sparkseed v0.7.8（全端原生） | 通用对话工具 | 传统文献软件 | 传统双链笔记 |
| :--- | :--- | :---: | :---: | :---: |
| 📱 **全端原生体验** | 桌面 + 平板大屏 + 手机 18:9（含离线 PWA） | ● 多端但无本地库 | ▲ 移动功能精简 | ▲ 缺科研模块 |
| ⚡ **全局离线快记** | `Ctrl+Shift+Space` 文字/语音断网即时落盘 | ▲ 需联网切窗 | × 无快记入口 | ▲ 缺科研引导 |
| 🧠 **苏格拉底思辨** | 数字键 `1–4` 三轮收敛 + 4 套思辨框架 | ▲ 长篇泛谈缺追问 | × 不支持 | × 静态文本 |
| 🔎 **原文防幻觉核验** | 两轮直读开放 PDF 前 32 页，无命中拦截 | × 高频编造出处 | ▲ 人工逐篇复核 | × 无自动核验 |
| 📖 **18 源 + 全文翻译问答** | 跳参考文献省 Token + 四视图双语 + 译文入库问答 | ▲ 难沉淀馆藏 | ▲ 依赖翻译插件 | × 无原生 PDF 台 |
| ✍️ **LaTeX 学术写作** | 简单/对照/专业 + `MathLive` 公式 + 实时 PDF | × 纯文本复制 | × 无写作环境 | × 无实时编译 |
| 🗂️ **三格式双链笔记** | TXT / MD / LaTeX + `[[双链]]` / 反链 / 大纲 | × 对话易沉底 | ▲ 批注孤立 | ▲ 与检索脱节 |
| 🎨 **双引擎科研制图** | 四角色 AI 矢量（`17 → 0`）+ Draw.io 独立画板 | × 位图不可二改 | × 无制图引擎 | × 无科研规范 |
| 🤖 **可控 Agent 工作台** | 思辨/聊天/工作三模式 + 发送/截停 + 分支/回退 | × 缺本地边界与分支 | × 不支持 | × 不支持 |
| 🔌 **模型接入与隐私** | 37 张 SQLite 表 + 4 CLI / 校园网 / 8 套模板 + MCP | × 云端托管锁定 | ▲ 缺 Agent 生态 | ▲ 配置割裂 |

---

## 🔌 v0.7.6 重构：Agent 接入中心 × 开放技能生态

<table>
  <tr>
    <td width="52%" align="center" valign="middle">
      <img src="docs/media/v076/ss_v076_providers.png" alt="Sparkseed v0.7.6 重构版 Agent 接入中心" width="100%" />
      <br />
      <sub><em>v0.7.6 实机截图：双栏主从接入目录、实时端点预览与模型管理</em></sub>
    </td>
    <td width="48%" valign="top">
      <h3>🧭 算力中立、开箱即用、排查直观</h3>
      <ul>
        <li><b>四分组接入目录</b>：<code>本机 CLI</code> · <code>校园网接入</code> · <code>主流大模型</code> · <code>自定义与本地服务</code>。</li>
        <li><b>4 大本机 CLI 免密直连</b>：桌面端自动探测 <b>Antigravity (<code>agy</code>)</b>、<b>Codex CLI</b>、<b>Claude Code</b> 与 <b>Kimi Code</b>。</li>
        <li><b>8 套快捷模板</b>：<code>SiliconFlow</code>、<code>OpenRouter</code>、<code>Kimi / Moonshot</code>、<code>OneAPI</code>、<code>Ollama</code>、<code>LM Studio</code>、<code>DeepSeek Anthropic</code>、<code>智谱 Anthropic</code>。</li>
        <li><b>端点预览 &amp; 免保存拉取</b>：Base URL 下方实时展示请求路径（末尾加 <code>#</code> 启用原始路径覆盖防 <code>/v1/v1</code>），支持免保存拉取模型、置顶常用模型与延迟测速。</li>
      </ul>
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

## ✍️ LaTeX 学术写作台 & 双引擎科研制图

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>📄 LaTeX 学术写作台</h3>
      <ul>
        <li><b>简单 / 对照 / 专业</b> 三模式连续稿纸 + <code>MathLive</code> 可视化公式。</li>
        <li>直接勾选本地文献一键 <code>\cite{}</code> 并自动维护 <code>.bib</code>，支持拖拽导入导出。</li>
        <li>优先本机 <b>XeLaTeX / Tectonic</b> 实时编译；无 TeX 环境亦支持隔离分页预览与 <code>\input</code> 越界防护。</li>
      </ul>
      <img src="docs/media/v072/ss_v072_latex.png" alt="Sparkseed LaTeX 学术写作台" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h3>🎨 Studio AI 矢量 × Draw.io 画板</h3>
      <ul>
        <li><b>Studio 四角色协同</b>：改表或 CSV 实时刷新可编辑 SVG，内置 <b>20 套顶刊预设</b>，压线实测 <code>17 → 0</code>。</li>
        <li>流程图三步逐块审核与正交防交叉排版。</li>
        <li><b>Draw.io 独立画板</b>：深浅主题同步、断网回落本机画板，原生导出 <code>.drawio</code> / SVG / PNG / PDF / PPTX。</li>
      </ul>
      <img src="docs/media/v040/ss_studio_v4.png" alt="Studio 四角色矢量科研制图" width="100%" />
    </td>
  </tr>
</table>

---

## 📖 18 源检索 × 双语 PDF × 全文翻译入库问答

<table>
  <tr>
    <td width="56%" valign="top">
      <h3>🌟 一次翻译持久化入库，省 Token 反复问答</h3>
      <ul>
        <li>🔍 <b>免配置 18 源并发检索</b>：聚合 OpenAlex / Crossref / Semantic Scholar / PubMed / Europe PMC / DBLP / DOAJ / OpenAIRE / arXiv / OpenReview / bioRxiv/medRxiv / HAL / DataCite / Zenodo / ERIC / PLOS / CORE 与公开学术网页，自动去重与权威分层。</li>
        <li>📑 <b>四视图瞬切与双向框选</b>：<code>原文 / 双语对照 / 逐段重排 / 纯译文</code> 秒切，原位保留图表并过滤水印与页眉页脚，悬停即可双向定位。</li>
        <li>💬 <b>共享 <code>paper-qa.mjs</code> 全文翻译入库引擎</b>：自动去除跨行连字符、识别并跳过纯参考文献页（<code>References / 参考文献</code>），译文分块存入桌面 SQLite / 移动 IndexedDB，在「问答」抽屉与 Agent 对话中直接按页码精确引用回答。</li>
      </ul>
    </td>
    <td width="44%" align="center" valign="middle">
      <img src="docs/media/v040/illus_reading_lantern.png" alt="学术研读意象插画" width="100%" />
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_pdf_desk.png" alt="Sparkseed 四视图双语 PDF 研读台实机截图" width="96%" />
</p>

---

## ⚡ 离线快记 · 思辨 · 32 页核验 · 双链笔记 · 三维星图

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🧠 瞬时捕捉与三轮收敛</h3>
      <ul>
        <li><code>Ctrl+Shift+Space</code> 断网快记文字、语音与剪贴板引文。</li>
        <li>4 套思辨框架 + 数字键 <code>1–4</code> 三轮聚焦收敛核心分歧。</li>
        <li>划词送入原文证据台、绑定 PDF 页码或转交 Agent 工作台。</li>
      </ul>
      <img src="docs/media/v072/ss_v072_dialogue.png" alt="Sparkseed 思辨对话工作舱" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h3>🌌 32 页原文核验与三维星图</h3>
      <ul>
        <li>两轮直读开放 PDF 前 32 页正文，无真实页码命中即拦截。</li>
        <li>画廊 / 清单 / 档案 / 三维星图四视图发现跨课题脉络。</li>
        <li>Soul &amp; Memory 双层记忆，人工确认生效，支持 12 版快照回滚。</li>
      </ul>
      <img src="docs/media/v040/ss_idea_starmap.png" alt="三维灵感关联星图" width="100%" />
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_notes_library.png" alt="Sparkseed 三栏双链 Markdown 笔记库实机截图" width="96%" />
</p>

---

## 🏛️ 四层本地架构与安全防线

<table>
  <tr>
    <td width="38%" align="center" valign="middle">
      <img src="docs/media/v040/illus_four_layer_pavilion.png" alt="四层本地科研工坊架构" width="100%" />
    </td>
    <td width="62%" valign="top">
      <h3>🔐 面向高校涉密课题组与企业研发内网的本地底座</h3>
      <ol>
        <li><b>L4 · 全端克制交互层</b><br />桌面与平板（<code>&gt;= 720px</code>）共享多栏布局 · 手机（<code>&lt;= 719px</code>）18:9 五栏底栏 · 4 套低疲劳护眼主题 · <code>Ctrl+K</code> 全局指令 · <b>28 节 / 27 场景</b>互动指南 · 首次启动 GitHub 点星引导。</li>
        <li><b>L3 · 多智能体调度层</b><br />三轮思辨 · 32 页原文核验 · 共享 <code>paper-qa.mjs</code> 全文翻译入库问答 · 四角色矢量制图 · 支持截停 / 分支 / 回退的三栏 Agent 工作台 · 四通道断点续跑守护。</li>
        <li><b>L2 · 开放算力与协议层</b><br />4 大本机 CLI 免密直连 · 校园网 / VPN 接入 · 8 套快捷 API 模板与 <code>#</code> 原始端点覆盖 · 移动端独立 API Key 内核 · 7 项内置技能 · stdio / HTTP MCP。</li>
        <li><b>L1 · 本地加密持久化与安全底座</b><br /><b>37 张 SQLite 数据表</b>（移动/平板为 IndexedDB）· <b>200+ 隔离 IPC 通道</b> · 系统级密钥加密 · <b>SSRF 与 <code>will-navigate</code> 拦截</b> · <b>LaTeX 隔离编译与 <code>\input</code> 越界防护</b> · <b>零云端上传 / 零遥测</b> · <b>338 项自动化测试全部通过</b>。</li>
      </ol>
    </td>
  </tr>
</table>

---

## 🚀 安装与从源码运行

### 方式一：下载安装包（全端 `v0.7.8`）
前往 [**Releases 页面**](https://github.com/thewnz/sparkseed/releases/latest) 或 [**官网下载中心**](https://thewnz.github.io/sparkseed-website/#download) 获取并核对 SHA-256（`SHA256SUMS-win.txt` / `SHA256SUMS-mac.txt` / `SHA256SUMS-mobile.txt`）：

| 平台 | 文件 | 说明 |
| :--- | :--- | :--- |
| **Windows 10/11 (x64)** | `Sparkseed-0.7.8.exe` | NSIS 安装包，支持自定义路径、卸载保留数据与应用内更新推送（`updates.json`） |
| **macOS Apple Silicon** | `Sparkseed-0.7.8-mac-arm64.dmg` / `.zip` | M1–M4 原生构建；未公证提示请执行 `xattr -cr /Applications/Sparkseed.app` |
| **macOS Intel (x64)** | `Sparkseed-0.7.8-mac-x64.dmg` / `.zip` | Intel Mac 原生构建；首次启动命令同上 |
| **Android 手机 & 平板** | `Sparkseed-Mobile-0.7.8-android-debug.apk` | 独立运行（build 82），内置 API Key 直连内核；平板沿用桌面布局，手机为 5 栏底栏 |
| **iPad / iPhone / 通用离线版** | `Sparkseed-Mobile-0.7.8-PWA.zip` | 解压后运行 `node serve-mobile.mjs`（默认 `:4178`）或静态托管，添加到主屏即可离线使用 |

### 方式二：从源码运行（Node.js 22+）

```powershell
# 克隆仓库并启动桌面端
git clone https://github.com/thewnz/sparkseed.git
cd sparkseed
npm ci
npm start
```

<details>
<summary>🛠️ 常用开发、移动端构建、测试与打包命令</summary>

```powershell
# 运行全量 346 项自动化测试
npm test

# 构建桌面前端 / 移动与平板前端
npm run build
npm run build:mobile

# 打包桌面端安装包 / 移动端 PWA 离线包
npm run dist:win
npm run dist:mac    # 需在 macOS 上执行
npm run pack:mobile
```

应用基于 Electron 45、React 19、Vite 8、PDF.js、Capacitor 与本地 SQLite 构建。Sparkseed 自有代码采用 [MIT License](LICENSE)；第三方组件、资源及其原有许可与致谢见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

</details>

欢迎贡献与反馈：请参阅 [贡献指南](CONTRIBUTING.md) 与 [安全报告政策](SECURITY.md)。
