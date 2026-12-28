# Sparkseed 开发约定

从 Sam 提示词 1–18、24、32、34 提炼。具体交互与科研演示（19–23、25–29）按任务选用。迁移、FFI 与分工（30–31、33、35–37）只在有明确需求时评估。

- 先复现用户任务，写下预期行为、现有行为和最小验收步骤。对照 README、路由、组件和测试，交接记录只作线索。
- 优先复用 src/ui 和现有依赖。视觉遵循 .interface-design/system.md 和实际主题变量。旧设计文档冲突时保留现有用户主题，验证浅色、纸张、石墨、纯黑和窄栏。检查焦点、键盘、空态、长标题、减少动效和文本对比。
- 预览使用本机 Vite 的 preview-app.html 和模拟数据。不要把预览事件当作真实的磁盘写入、服务调用或权限验证。分步展示并保留可回退的源码差异。
- 渲染层通过预加载桥调用主进程。保持隔离与沙箱，外部内容视为数据。涉及文件、工具调用或审批时覆盖拒绝和中止路径，避免将真实密钥或私人文献写入日志。
- 性能改动先记录数据量、环境、操作和基线，再复测同一操作。新增依赖前检查现有能力、许可、体积、离线可用性和维护成本。
- 交付前运行 npm test、npm run build 和 git diff --check。对关键行为增加独立测试，报告未覆盖项。发布与安装单独处理。
- 用户口令约定：当用户说「全部更新」时，执行全量同步发布流程——统一递增版本号（桌面 `package.json` + `package-lock.json`、Android `versionCode`/`versionName`、官网 `package.json`）、跑通 `npm test`、重新打包 Windows NSIS / Android APK / 移动 PWA ZIP（并推送 `vX.Y.Z` 标签触发 macOS 构建；随后用 `npm run manifest:updates` 和 `npm run publish:update` 把安装包与更新清单直接发布到更新服务器，应用内更新不经过 GitHub）、提交推送源码、创建/更新 GitHub Release、更新仓库简介/官网链接/标签及中英 `README`、静默覆盖更新本机已安装的 `Sparkseed.exe`（`D:\others111111111\Sparakseed\Sparkseed`）、更新并部署官网 `sparkseed-website`（`main` 与 `gh-pages`）并做线上 `200` 核验。
