<p align="center">
  <img src="public/brand-mark.png" width="96" alt="Sparkseed 火种 logo" />
</p>

<h1 align="center">Sparkseed · 火种</h1>

<p align="center">
  <b>简体中文</b> · <a href="README.en.md">English</a> · <a href="https://thewnz.github.io/sparkseed-website/">官网</a> · <a href="https://github.com/thewnz/sparkseed/releases/latest">下载 v0.10.1</a>
</p>

本地优先的多智能体科研工作台，覆盖 Windows、macOS、Android 手机/平板与 iPad PWA，将灵感捕捉、双语 PDF 精读、全文翻译入库问答、LaTeX 写作、双链笔记与矢量科研制图收束在同一套本地工具内。

<p align="center">
  <img src="docs/media/v040/ss_pdf_desk.png" alt="Sparkseed 双语 PDF 精读与科研工作台界面" />
</p>

日常科研往往被割裂在五六个工具之间：便签记下灵感、文献软件管 PDF、翻译插件看英文、在线编辑器写 LaTeX、独立软件画流程图，最后再把片段复制到云端对话里追问。每次切换窗口，上下文与引用出处都会丢失。

Sparkseed 把论文原文件、双语译文、批注、笔记、对话与科研图稿全部保存在本机（桌面端采用 37 张 SQLite 表，移动端采用独立 IndexedDB）。不联网、不配置任何 AI 账号，也能正常快记、阅读 PDF、管理双链笔记与编写 LaTeX；需要思辨追问、全文翻译或文献核验时，再按需接入本机 CLI、校园网或任意兼容 API。

## v0.10.1 更新要点

- **账户页重做与本地研究统计**：重构邮箱验证码登录（6 格验证码）与个人资料页，新增纯本机计算、永不上传的研究统计（已翻译文献/页数/字数、批注、灵感、笔记、近 30 天柱状图、阅读进度与最近翻译）。
- **全栈安全加固**：桌面与手机端修改 API 地址时自动清除旧密钥；统一移动端备份导出/导入白名单与 50 MB 体积上限；审批卡片支持展开全部参数与完整内容；局域网同步强制内网校验、禁止重定向转发 Token 并在深链接配对时展示目标地址；同步导入防原型污染；PDF 下载与网页抓取增加 DNS 重绑定 SSRF 拦截；Electron 默认会话默认拒绝敏感权限。
- **PDF 分段与科学翻译引擎修复**：修复窄栏双栏跨栏误并、上标劫持行基线、居中双行标题误拆、首页双栏正文误判作者与中文跨栏续段；修复 `[[F0]]` 占位符还原残留、二分后缺占位符未重试与短句未译漏检。
- **桌面与移动端体验适配**：修复 `思辨` 侧栏筛选排序重叠与 `科研制图` 底部遮挡；手机端 Toast 自动避让底栏、笔记格式工具栏单行横向滑动，并在移动端在线检索隐藏桌面专用学术浏览器入口。
- **邮箱账户与云端互联**：支持邮箱验证码注册/登录、端到端加密跨设备云端互联、局域网免登录同步及签名校验更新直达。

## 灵感快记、苏格拉底思辨与证据核验

研究想法往往诞生在读论文或做实验的瞬间。Sparkseed 把「捕捉 → 收敛 → 核验」串成连续工作流，而不是把想法丢进一条很快沉底的聊天记录。

- **全局离线快记**：按 `Ctrl+Shift+Space` 在任意窗口呼出快记，支持文字、语音与剪贴板引文，断网状态下即时落盘。
- **三轮苏格拉底思辨**：内置 4 套思辨框架，按数字键 `1–4` 三轮收敛核心分歧，避免冗长泛谈；支持随时将段落转入原文证据台或 Agent 工作台。
- **32 页原文防幻觉核验与三维星图**：两轮直读开放获取 PDF 前 32 页正文，无真实页码命中即拦截；通过画廊、清单、档案与三维星图四视图发现跨课题关联。
- **可控双层研究记忆**：区分 `Soul` 与 `Memory` 两层画像，所有自动提炼的记忆条目须经人工确认才生效，并保留 12 版快照随时回滚。

| 思辨对话工作舱 | 三维灵感关联星图 |
| --- | --- |
| <img src="docs/media/v072/ss_v072_dialogue.png" alt="Sparkseed 思辨对话工作舱" /> | <img src="docs/media/v040/ss_idea_starmap.png" alt="三维灵感关联星图" /> |

## 18 源检索、双语 PDF 精读与全文入库问答

外文论文精读的痛点在于反复切窗查词、翻译浪费 Token 以及读完难检索。Sparkseed 将在线检索、双语排版与本地问答整合在同一工作区。

- **免配置 18 源并发检索**：聚合 OpenAlex、Crossref、Semantic Scholar、PubMed、Europe PMC、DBLP、DOAJ、OpenAIRE、arXiv、OpenReview、bioRxiv/medRxiv、HAL、DataCite、Zenodo、ERIC、PLOS、CORE 与公开学术网页，自动去重并标注开放获取与期刊分层。
- **四视图双语精读**：在「原文、双语对照、逐段重排、纯译文」间瞬时切换，原位保留图表并过滤水印、页眉页脚，支持双向悬停定位与高亮批注。
- **一键全文翻译入库与 KaTeX 学术排版**：融合 11 个高星科研翻译开源项目机制——采用带状 XY-Cut 双栏分块与首行缩进断段、全谱系公式/统计/化学式/引文占位符保护与自愈回填、零成本自动术语抽取与跨段上下文窗口，并用 KaTeX 渲染行内/展示公式；译文分块持久化写入本地数据库，支持带页码引用问答。
- **三端局域网同步（电脑 ↔ 手机 ↔ 平板）**：电脑端按需开启本地同步服务，Android 端可自动发现附近的电脑，手机/平板核对确认码完成配对，也保留扫码方式。同步会双向合并灵感、笔记与已译文献（含分块译文、QA 索引与批注，免重译）；无电脑时支持手机↔平板直传同步包。

## LaTeX 学术写作、双链笔记与双引擎制图

读完文献后，整理笔记、绘制机制图与撰写论文稿件可以在本地直接衔接，无需反复导出搬运。

- **LaTeX 学术写作台**：提供「简单 / 对照 / 专业」三模式连续稿纸与 `MathLive` 可视化公式编辑器，直接勾选本地文献一键生成 `\cite{}` 与 `.bib`；优先调用本机 XeLaTeX / Tectonic 实时编译 PDF，无 TeX 环境亦支持隔离分页预览与 `\input` 越界防护。
- **三格式双链笔记库**：支持 `TXT / Markdown / LaTeX` 三栏可折叠专注写作，内置 `[[双链]]`、反向链接、实时大纲、待办解析与 4 套学术模板。
- **双引擎科研制图**：**Studio 四角色 AI 矢量制图**支持数据表 / CSV 实时刷新可编辑 SVG 与 20 套顶刊视觉预设；内置 **Draw.io 独立矢量画板**支持深浅主题同步与断网离线兜底，原生导出 `.drawio` / SVG / PNG / PDF / PPTX。

| LaTeX 学术写作台 | Studio 矢量科研制图 |
| --- | --- |
| <img src="docs/media/v072/ss_v072_latex.png" alt="LaTeX 学术写作台" /> | <img src="docs/media/v040/ss_studio_v4.png" alt="Studio 矢量科研制图" /> |

| 三格式双链笔记库 | 内置 7 项科研技能面板 |
| --- | --- |
| <img src="docs/media/v040/ss_notes_library.png" alt="三格式双链笔记库" /> | <img src="docs/media/v040/ss_skills_panel.png" alt="内置 7 项科研技能面板" /> |

## Agent 工作台、开放接入与本地安全

Sparkseed 保持算力中立，不绑定任何单一厂商，同时把本地文件改写与网络访问严格关在沙箱边界内。

- **三栏可控 Agent 工作台**：集成「思辨 / 聊天 / 工作」三模式，支持 `Esc` 瞬时截停、SQLite 事务级消息分支与回退重编辑（`branchSession` / `rewindSession`）；所有高风险工作区写操作均强制人工审批，并受 `realpath` 目录边界与 SSRF 守卫保护。
- **主从式 Agent 接入中心**：划分为「本机 CLI / 校园网接入 / 主流大模型 / 自定义与本地服务」四组。桌面端自动探测 **Antigravity (`agy`) / Codex / Claude Code / Kimi Code** 四大本机 CLI；内置 **8 套快捷模板**（SiliconFlow、OpenRouter、Kimi、OneAPI、Ollama、LM Studio、DeepSeek Anthropic、智谱 Anthropic），支持 Base URL 端点实时预览（末尾加 `#` 启用原始路径覆盖防 `/v1/v1`）、免保存拉取模型列表与延迟诊断。
- **安农 Token鲨快速接入**：内置校园网地址，粘贴密钥即可检测连接并自动选择模型，报错按常见原因给出说明。
- **开放技能与 MCP 扩展**：内置 7 项高星科研技能，桌面端支持本地 Stdio 与远程 StreamableHTTP MCP 服务。

<p align="center">
  <img src="docs/media/v076/ss_v076_providers.png" alt="Sparkseed Agent 接入中心：四分组主从目录、端点实时预览与模型管理" />
</p>

## 全端原生：电脑、平板与 18:9 手机

在 `v0.8.0` 中，桌面端（`src/` + `desktop/`）与移动端/平板端（`mobile-src/` + `mobile/`）已完成**源码级物理隔离**，互不干扰、各自保持最佳体验。

- **平板端（`>= 720px`）**：与电脑比例一致，不显示冗余手机底栏，直接完整沿用桌面多栏与左侧导航栏。
- **手机端（`<= 719px`，18:9）**：采用底部 5 栏（`对话 / 灵感库 / 文献 / 笔记 / 更多`）与抽屉下钻布局，逐屏适配 `360×720` / `390×780` / `412×824`。
- **移动端独立 API Key 内核**：手机与平板端仅保留简洁的 API Key 直连模式，内置原生网络栈（无跨域限制），无需连接电脑即可独立使用。

| 手机端 18:9 首页思辨 | 手机端 Agent 接入目录 | 平板端桌面级多栏布局 |
| --- | --- | --- |
| <img src="docs/media/v076/ss_mobile_home.png" alt="手机端首页思辨" /> | <img src="docs/media/v076/ss_mobile_agent.png" alt="手机端 Agent 接入目录" /> | <img src="docs/media/v076/ss_pad_desk.png" alt="平板端桌面级多栏布局" /> |

## 下载与本地数据

可从[官网下载中心](https://thewnz.github.io/sparkseed-website/#download)或 [GitHub Releases](https://github.com/thewnz/sparkseed/releases/latest) 获取 `v0.10.1` 全端安装包，并对照各平台 `SHA256SUMS` 文件校验完整性：

| 平台 | 文件 | 说明 |
| --- | --- | --- |
| **Windows 10 / 11 (x64)** | `Sparkseed-0.10.1.exe` | NSIS 安装包，支持自定义路径、卸载保留数据与应用内更新推送 |
| **macOS Apple Silicon** | `Sparkseed-0.10.1-mac-arm64.dmg` / `.zip` | M1–M4 原生构建；未公证提示请执行 `xattr -cr /Applications/Sparkseed.app` |
| **macOS Intel (x64)** | `Sparkseed-0.10.1-mac-x64.dmg` / `.zip` | Intel Mac 原生构建；首次启动命令同上 |
| **Android 手机 & 平板** | `Sparkseed-Mobile-0.10.1-android-debug.apk` | 独立运行（build 88），支持实时更新推送、全比例阅读与局域网同步 |
| **iPhone / iPad 侧载版** | `Sparkseed-Mobile-0.10.1-ios-unsigned.ipa` | 未签名 IPA，需使用 AltStore、Sideloadly 等工具自行签名安装 |
| **iPad / iPhone / 通用离线版** | `Sparkseed-Mobile-0.10.1-PWA.zip` | 解压后运行 `node serve-mobile.mjs`（默认 `:4178`）或静态托管，添加到主屏离线使用 |

桌面端全部数据以 SQLite（37 张表，16 MB 页缓存）与本地原文件形式保存在系统应用数据目录，支持在「偏好设置 → 通用与数据」中一键打开数据目录；移动端保存在本机隔离 IndexedDB 中，支持脱敏或含密钥的 JSON 一键备份迁移。客户端不上传研究资料。默认开启的匿名使用统计只发送功能使用次数、系统类型和软件版本，不包含内容，也不与账户关联，可以在「偏好设置 → 通用与数据」中关闭。

## 从源码运行

本地开发与编译需要 **Node.js 22+**。

```powershell
git clone https://github.com/thewnz/sparkseed.git
cd sparkseed
npm ci
npm start
```

常用开发、测试与打包命令：

```powershell
npm test              # 运行全量 457 项自动化单元与回归测试
npm run build         # 构建桌面端前端（src/ -> dist/）
npm run build:mobile  # 构建移动与平板端前端（mobile-src/ -> dist-mobile/）
npm run dist:win      # 打包 Windows NSIS 安装包
npm run dist:mac      # 打包 macOS DMG / ZIP（需在 macOS 上执行）
npm run pack:mobile   # 打包移动端离线 PWA ZIP
```

仓库主要目录一览（桌面与移动源码物理隔离）：

```text
sparkseed/
├── desktop/      # Electron 主进程、200+ 隔离 IPC、37 表 SQLite 存储与安全守卫
├── src/          # 纯桌面端 React 界面与样式（零移动端分支）
├── mobile-src/   # 独立手机端与平板端 React 界面、API-Key 内核与 IndexedDB 存储
├── mobile/       # Capacitor Android / iOS 原生工程壳层
├── scripts/      # 构建、校验、更新发布与本地预览脚本
├── test/         # 457 项自动化单元、安全与跨端回归测试
└── docs/         # 实机截图与说明文档
```

**当前边界与说明**：
- 移动端与平板端因系统沙箱限制，仅保留 API Key 直连与远程 HTTP MCP，不包含本机 CLI、本地磁盘目录挂载与桌面操控。
- macOS 安装包暂未经过 Apple 公证，首次打开如遇系统拦截，请在终端执行 `xattr -cr /Applications/Sparkseed.app` 后启动。
- 账户与云端互联的部署方法见 [账户与云端互联](docs/cloud-sync.md)。服务器只转发加密内容，不保存研究资料。
- 维护者发布更新提醒的方法见 [推送更新说明](docs/update-push.md)。

## 开源许可（Open Core）与参与贡献

Sparkseed 采用 **Open Core（开放核心）** 双重许可模式：本仓库公开核心代码采用 [AGPL-3.0](LICENSE) 开源，供个人科研、高校师生与社区免费使用与审计；若用于闭源分发、商业 SaaS 封装或采购商业增值服务 / 课题组私有化部署，请参阅 [商业许可说明（LICENSE-COMMERCIAL.md）](LICENSE-COMMERCIAL.md)。第三方依赖及其许可声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。欢迎通过 Issue 与 Pull Request 参与改进，详见 [贡献指南](CONTRIBUTING.md) 与 [安全报告政策](SECURITY.md)。
