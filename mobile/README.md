# Sparkseed 手机端与平板端（Pad）

基于现有 `sparkseed` 源码复用构建的移动与平板适配版。由于手机和平板无法运行本机 CLI，移动端**仅保留 API Key 接入与解析方式**（已彻底隐藏并拦截 `codex`、`claude`、`kimi`、`agy`、`stdio` MCP、桌面热键与桌面操控）。

## 已完成能力

- **纯 API Key 接入与解析**：支持 OpenAI / Anthropic 兼容协议（Anthropic 直连已附带 `anthropic-dangerous-direct-browser-access: true`）、DeepSeek、Google Gemini、通义千问、智谱 GLM、安农 Token鲨校园网接口与自定义服务；内置 `/models` 在线拉取排序、四阶段诊断测试（配置 / 鉴权 / 生成 / 中断）、`<think>` 推理块剥离与 JSON 选择题解析。
- **真实本地持久化（IndexedDB）**：灵感与多轮思辨、证据台、文献元数据与完整 PDF 字节、批注、笔记、双语译文、自测题、科研制图项目、Agent 会话（含分支与回退）、研究记忆与 HTTP MCP 均写入设备本地 IndexedDB，并支持在「偏好设置 → 全局与存储」导出/导入 JSON 备份（默认不包含 API Key）。
- **浏览器端 PDF 解析与检索**：支持从手机/iPad 文件选择器导入 PDF，本地使用 `pdfjs-dist` 解析页数与正文，支持全文检索、阅读、批注与通过 API Key 翻译/导读/生成自测题。
- **跨设备学术检索**：直连 OpenAlex、Crossref、Europe PMC、PubMed（可选 Semantic Scholar）公开接口并自动去重与分级。
- **手机与平板自适应布局**：
  - 手机端（`<= 719px`）：`100dvh`、`env(safe-area-inset-*)` 全面屏适配、底部导航栏、横向滚动设置标签、滑出式侧边抽屉、视口弹窗、`16px` 输入框防 iOS 自动缩放。
  - 平板竖屏（`720px–1023px`）与横屏（`1024px–1366px`）：左侧紧凑停靠栏、可收起双栏布局、触控 `>= 40–48px` 目标与 `hover: none` 操作常显。
- **PWA 离线安装壳**：支持 iOS Safari / Android Chrome / iPadOS「添加到主屏幕」以独立全屏 App 运行。

## 方式一：局域网 / PWA 直接运行与安装

```powershell
# 在 sparkseed 根目录运行
npm run build:mobile
npm run preview:mobile
```

- 开发调试：`npm run dev:mobile`（默认监听局域网 `5178` 端口，打开 `/mobile.html`）。
- 手机/iPad 访问 `http://<电脑局域网IP>:4178/mobile.html`（生产环境建议部署在 HTTPS 下以启用完整 PWA Service Worker 与系统剪贴板/语音听写）。
- iOS Safari / iPadOS Safari：点击「分享 → 添加到主屏幕」。
- Android Chrome：点击菜单「安装应用 / 添加到主屏幕」。

> **关于 CORS 跨域**：部分模型服务商 API 对纯浏览器网页存在 CORS 限制。打包为 Capacitor 原生 App 后（`CapacitorHttp.enabled: true`）走原生网络栈，**无浏览器 CORS 限制**。

## 方式二：打包原生 Android APK / iOS IPA（Capacitor）

当前 Windows 开发机未安装 Android SDK（`adb` / `gradle`），iOS 打包需要 macOS 与 Xcode。在已安装 Android Studio（Android）或 Xcode（iOS）的机器上执行：

```powershell
# 1. 构建移动端静态产物
cd sparkseed
npm run build:mobile

# 2. 安装 Capacitor 壳依赖并添加平台
cd mobile
npm install
npx cap add android   # 或 npx cap add ios（需 macOS）

# 3. 同步 Web 产物与配置
npx cap sync

# 4. 打开原生工程并签名构建 APK / IPA
npx cap open android  # 或 npx cap open ios
```

## 安全说明

- 所有 API Key 仅保存在本机隔离 IndexedDB 中，默认不随 JSON 备份导出；界面已提供「移除已保存的 API Key」与 6 位 PIN 隐私锁屏。
- 接入 URL 严格校验协议：公网仅允许 `https://`，`http://` 仅放行校园网 / VPN / 局域网地址，并阻断云元数据地址（如 `169.254.169.254`）。
- 如需硬件级密钥托管，可在原生 Capacitor 壳中进一步接入 Android Keystore / iOS Keychain 插件。
