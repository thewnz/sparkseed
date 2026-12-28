# Sparkseed（火种）苹果 App Store 上架全流程指南（移交执行手册）

> **说明**：本手册面向项目协作者（如 `dots`）编写，覆盖从苹果开发者账号注册、中国大陆 App 备案、macOS 打包签名、App Store Connect 配置到通过 Apple 审核上线 iPhone / iPad 的全部实操步骤。

---

## 一、上线前必须明确的前提与费用

1. **苹果 App Store 不是免费的**：
   - **Apple Developer Program（苹果开发者计划）** 费用为 **$99/年（中国区约 ¥688/年）**，个人与公司账号同价。
   - **唯一免年费例外**：仅经 Apple 审核通过的非营利组织（NGO）、官方认可的教育机构或政府机构可申请 [Fee Waiver（费用减免）](https://developer.apple.com/support/membership-fee-waiver/)，且**不能包含任何付费或商业盈利功能**。
   - **免费 Apple ID 的限制**：仅能在自己设备上 Xcode 真机调试，签名 **7 天自动过期**，无法上架 App Store 或使用 TestFlight 分发。
2. **必须由本人/主体完成实名认证**：
   - 注册开发者账号时，Apple 会要求**个人身份证/护照 + App 内活体人脸核验**，以及绑定本人支付方式（Visa/Mastercard 信用卡、银联卡或支付宝，以 Apple 当时支持的地区渠道为准），无法由自动化脚本或第三方代过实名。
3. **硬件前提**：
   - 打包与上传 iOS 安装包（`.ipa`）必须使用 **macOS 电脑 + 最新版 Xcode**（无法在 Windows 上直接编译 iOS 正式包）。

---

## 二、前期合规准备（与账号注册并行）

### 1. 注册 Apple Developer Program
1. 准备一个已开启 **双重认证（2FA）** 的 Apple ID。
2. 在 iPhone / iPad 上下载官方 **Apple Developer** App（或访问 [developer.apple.com/programs](https://developer.apple.com/programs/)）。
3. 选择 **个人（Individual）** 或 **公司/组织（Organization，需免费申请 D-U-N-S 邓白氏编码，耗时约 5–14 个工作日）**。
4. 完成身份核验并支付年费，通常 **24–48 小时** 审核激活。

### 2. 中国大陆区上架必办：工信部 App ICP 备案
- 如果需要在中国大陆 App Store 上架，Apple 强制要求填写 **工信部移动互联网应用程序（App）ICP 备案号**。
- **办理方式**：通过国内云厂商（如阿里云、腾讯云）的 ICP 备案系统提交「App 备案」（免费，通常 **7–20 个工作日** 出号）。
- 需提前准备：
  - App 名称：`Sparkseed`（或中文名 `火种`）
  - Bundle ID：`com.sparkseed.mobile`
  - 苹果开发者证书的 **公钥与 SHA-1 指纹**（待注册开发者账号后在 Certificates 中生成 Distribution 证书导出）
- **海外先发策略**：如果暂时不想等国内 App 备案，可在 App Store Connect 中先取消勾选「中国大陆」，优先上架美区/港区/日区等其他 174 个国家与地区，待国内备案号下来后再补充勾选中国大陆。

### 3. 准备官网合规页面（审核必查）
在现有官网 `https://thewnz.github.io/sparkseed-website/` 补充两个可公开访问的静态页面：
- **隐私政策页（Privacy Policy URL）**：说明 Sparkseed 为「本地优先（Local-First）」架构，用户的文献 PDF、译文、笔记与 API Key 均存储在本地设备，云端中继仅用于端到端加密传输且不落盘留存。
- **技术支持页（Support URL）**：提供联系邮箱与 GitHub Issues 反馈入口。

---

## 三、在 macOS 上生成并配置 iOS 工程

当前仓库 `mobile/` 目录下已配置好 `capacitor.config.json`（`appId: "com.sparkseed.mobile"`，`appName: "Sparkseed"`），但尚未在 macOS 上初始化 `mobile/ios` 原生工程。请在 **macOS** 终端依次执行：

```bash
# 1. 拉取最新代码并安装依赖
git clone https://github.com/thewnz/sparkseed.git
cd sparkseed
npm ci
npm --prefix mobile ci

# 2. 构建移动端 Web 资源包（生成 dist-mobile/）
npm run build:mobile

# 3. 首次初始化 iOS 原生工程（需要提前安装 CocoaPods: brew install cocoapods）
cd mobile
npm install @capacitor/ios
npx cap add ios
npx cap sync ios

# 4. 打开 Xcode 工程
npx cap open ios
```

> 后续每次发版更新代码，只需执行 `npm run build:mobile && cd mobile && npx cap sync ios` 即可同步到 Xcode。

---

## 四、Xcode 必配项清单（防审核被拒）

在 Xcode 中打开 `App.xcworkspace` 后，逐项检查以下配置：

### 1. 基本信息与签名（Signing & Capabilities）
- **Bundle Identifier**：`com.sparkseed.mobile`（需与 App Store Connect 中注册的一致）。
- **Version**：与项目版本一致（如 `0.10.6`）；**Build**：每次上传必须严格递增整数（如 `93`、`94`）。
- **Team**：选择已开通的 Apple Developer 团队，勾选 **Automatically manage signing**。
- **Deployment Target**：建议 `iOS 15.0` 或以上；支持设备同时勾选 **iPhone** 与 **iPad**（Sparkseed 已做手机端与 Pad 端双布局适配）。

### 2. `Info.plist` 权限与合规声明（关键！）
在 `ios/App/App/Info.plist` 中确认/添加以下键值：
- **出口合规免审声明**（避免每次上传都要手动点弹窗）：
  ```xml
  <key>ITSAppUsesNonExemptEncryption</key>
  <false/>
  ```
- **本地网络权限**（Sparkseed 含局域网设备互联同步功能，不声明会被拒）：
  ```xml
  <key>NSLocalNetworkUsageDescription</key>
  <string>用于在局域网内发现并同步您的桌面端与移动端文献、笔记与译文。</string>
  ```
- **文件选择/保存支持**（导入本地 PDF 文献）：
  ```xml
  <key>UIFileSharingEnabled</key>
  <true/>
  <key>LSSupportsOpeningDocumentsInPlace</key>
  <true/>
  ```
- **隐私清单文件**：确保工程包含 `PrivacyInfo.xcprivacy`（说明 `UserDefaults` / 文件时间戳等 API 用途，Xcode 15+ 上架强制检查）。

### 3. 图标与启动页
- 在 `Assets.xcassets -> AppIcon` 中放入 **1024×1024 px 无透明通道（RGB，无 Alpha）** 的 PNG 应用图标。
- 在 `Splash` 中配置启动页（背景色与 `capacitor.config.json` 中 `#f5f5f2` 保持一致）。

### 4. iOS 平台功能检查（避免触碰 App Store 审核红线）
- **禁止 iOS 端引导站外下载/更新包**：App Store 严格禁止应用内引导下载非商店安装包。确认 iOS 端隐藏或禁用 APK/外部下载更新提示（iOS 统一通过 App Store 更新）。
- **禁止引导站外购买数字订阅**：Sparkseed 采用用户自带 API Key（BYOK）模式，且无内购收费项，符合 Apple 3.1.1 规范；不要在 iOS 端放置第三方支付收款链接。

---

## 五、打包上传与 TestFlight 内测

1. Xcode 顶部设备选择 **Any iOS Device (arm64)**。
2. 菜单栏点击 **Product -> Archive**，等待归档完成。
3. 在弹出的 **Organizer** 窗口中点击 **Distribute App -> App Store Connect -> Upload**。
4. 上传完成后约 10–30 分钟，构建版本会出现在 [App Store Connect](https://appstoreconnect.apple.com/) 的 **TestFlight** 栏中。
5. 建议先在 **TestFlight** 中添加自己的 Apple ID 进行真机安装测试，逐项验证：
   - PDF 导入与阅读
   - 学术翻译与笔记双链
   - 手机端与 iPad 端排版
   - 局域网/云端中继同步与安全删除

---

## 六、App Store Connect 提审资料清单

登录 [App Store Connect](https://appstoreconnect.apple.com/) -> **我的 App -> 新建 App**：

1. **基础元数据**：
   - **名称**：`Sparkseed - 智能科研工作台`（限 30 字符）
   - **副标题**：`本地优先文献阅读与学术翻译`（限 30 字符）
   - **类别**：主类别 `效率（Productivity）`，副类别 `教育（Education）`
   - **价格**：免费（$0.00）
2. **截图素材（必填）**：
   - **iPhone 6.9" / 6.7"**（1290×2796 或 1320×2868）：至少 3–5 张真机/模拟器截图
   - **iPad Pro 13" / 12.9"**（2048×2732 或 2064×2752）：至少 3–5 张截图
3. **App 隐私（App Privacy）**：
   - 选择 **「不会从此 App 收集数据（Data Not Collected）」**（如确实未接入任何第三方埋点 SDK）。
4. **审核备注（App Review Information — Notes，非常关键！）**：
   直接复制以下英文说明填入 Review Notes，可大幅降低因「需要 API Key」被误拒的概率：
   > Sparkseed is a local-first research and paper reading workspace. All core features — including importing and reading local PDFs, taking Markdown notes, managing tasks, and viewing saved literature — work completely offline without signing in or configuring any API key.
   >
   > Optional AI translation and Q&A features use a Bring-Your-Own-Key (BYOK) model where users connect their own OpenAI-compatible API endpoint in Settings. No in-app purchases or external paid subscriptions are offered inside the app.
   >
   > Local network access is solely used for optional end-to-end encrypted peer-to-peer sync between the user's own desktop and mobile devices.
5. **点击「添加以供审核（Add for Review）」->「提交以供审核（Submit to App Review）」**：
   - Apple 首次审核通常耗时 **24–48 小时**；如有驳回，按 Resolution Center 提示修正后重新提交即可。

---

## 七、时间与成本总览

| 阶段 | 预计耗时 | 费用 |
| :--- | :--- | :--- |
| Apple Developer Program 注册与实名 | 1–2 个工作日 | **$99 / 年（约 ¥688/年）** |
| 工信部 App ICP 备案（仅中国大陆区需要） | 7–20 个工作日 | 免费 |
| macOS 工程初始化、Xcode 签名与 TestFlight 测试 | 0.5–1 天 | 需 Mac 设备 |
| Apple App Review 首次审核 | 1–2 天 | 免费 |
