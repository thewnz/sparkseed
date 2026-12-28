# Sparkseed 组件筛选

按 Sam 收藏第二节原顺序。前 63 项同时来自本次附件。依据清单描述与 v0.7.3 的组件需求筛选，未逐仓核实上游版本、许可、星数或运行质量。下表保留首轮筛选。后续接入情况见下。

## 第二轮实现

- Anime.js 4.5.0 用于按顺序呈现少量内容，支持减少动态效果。
- Magic UI Animated Shiny Text 改写为 JSX 和主题 CSS，用于 Agent 和制图等待状态。
- 参考 Motion Primitives 的 Animated Background，自行实现 MotionSwitch，使用 motion 12.43.0 支持选中背景切换。
- react-medium-image-zoom 5.4.9 接入制图图片作品及 Agent 截图。许可证见 THIRD_PARTY_NOTICES.md。

## 布局与控件更新

Base UI 1.10.0 已实际接入。Select 用于灵感排序，Checkbox 用于思辨多选，Meter 展示任务总览及各类任务的已完成数与总数。灵感画廊首卡按当前排序展示，波纹为装饰插图。制图类型缩略图为静态示意。笔记信息栏在可用宽度低于 1130 像素时改为浮层。

## 首轮清单

|序号|仓库|用途|决策|依据|
|---:|---|---|---|---|
|1|[Floating UI](https://github.com/floating-ui/floating-ui)|自动定位浮层|复用|浮层、表格、拖排、通知、命令面板均有现成入口|
|2|[TanStack Table](https://github.com/TanStack/table)|数据表格状态与逻辑|复用|浮层、表格、拖排、通知、命令面板均有现成入口|
|3|[dnd-kit](https://github.com/clauderic/dnd-kit)|拖放与排序|复用|浮层、表格、拖排、通知、命令面板均有现成入口|
|4|[Sonner](https://github.com/emilkowalski/sonner)|消息提示|复用|浮层、表格、拖排、通知、命令面板均有现成入口|
|5|[cmdk](https://github.com/dip/cmdk)|全局命令搜索栏|复用|浮层、表格、拖排、通知、命令面板均有现成入口|
|6|[Base UI](https://github.com/mui/base-ui)|交互控件原语|暂缓|与现有基础控件重复|
|7|[react-dropzone](https://github.com/react-dropzone/react-dropzone)|文件选择和拖放|复用|保留各自现有场景，文献库使用计数、日期与导入|
|8|[Embla Carousel](https://github.com/davidjerleke/embla-carousel)|轮播|复用|保留各自现有场景，文献库使用计数、日期与导入|
|9|[Number Flow](https://github.com/barvian/number-flow)|数字变化动画|复用|保留各自现有场景，文献库使用计数、日期与导入|
|10|[React DayPicker](https://github.com/gpbl/react-day-picker)|日期选择|复用|保留各自现有场景，文献库使用计数、日期与导入|
|11|[input-otp](https://github.com/guilhermerodz/input-otp)|验证码输入|移除|随工作区隐私锁一并移除|
|12|[React Bits](https://github.com/DavidHDev/react-bits)|React 视觉和动效组件|参考|只取状态切换与焦点反馈，避免正文持续运动|
|13|[Magic UI](https://github.com/magicuidesign/magicui)|网站视觉与动效组件|参考|只取状态切换与焦点反馈，避免正文持续运动|
|14|[Cult UI](https://github.com/nolly-studio/cult-ui)|创意 UI 控件|参考|只取状态切换与焦点反馈，避免正文持续运动|
|15|[Motion Primitives](https://github.com/ibelick/motion-primitives)|微交互与动效|参考|只取状态切换与焦点反馈，避免正文持续运动|
|16|[Animate UI](https://github.com/imskyleen/animate-ui)|工具 UI 动效|参考|只取状态切换与焦点反馈，避免正文持续运动|
|17|[UI Moments](https://github.com/guanmo-ai/ui-moments)|交互案例图鉴|参考|只取状态切换与焦点反馈，避免正文持续运动|
|18|[Remotion](https://github.com/remotion-dev/remotion)|程序化视频|暂缓|演示动画与滚动接管不适合长文阅读|
|19|[Anime.js](https://github.com/juliangarnier/anime)|通用网页动画|暂缓|演示动画与滚动接管不适合长文阅读|
|20|[GSAP](https://github.com/greensock/GSAP)|复杂网页动画|暂缓|演示动画与滚动接管不适合长文阅读|
|21|[Motion Canvas](https://github.com/motion-canvas/motion-canvas)|程序化解释视频|暂缓|演示动画与滚动接管不适合长文阅读|
|22|[Lenis](https://github.com/darkroomengineering/lenis)|平滑滚动|暂缓|演示动画与滚动接管不适合长文阅读|
|23|[Mermaid](https://github.com/mermaid-js/mermaid)|结构化绘图|候选|研究流程图需先验证离线渲染与不可信输入|
|24|[KaTeX](https://github.com/KaTeX/KaTeX)|数学公式渲染|复用|沿用现有公式链路|
|25|[Shiki](https://github.com/shikijs/shiki)|代码语法高亮|候选|代码高亮需按需加载语言包|
|26|[assistant-ui](https://github.com/assistant-ui/assistant-ui)|AI 对话界面|参考|保留本地会话和审批协议|
|27|[WaveSurfer.js](https://github.com/katspaugh/wavesurfer.js)|音频波形/播放|暂缓|当前无音频编辑需求|
|28|[Streamdown](https://github.com/vercel/streamdown)|流式 Markdown 渲染|候选|流式富文本须验证未闭合公式和链接处理|
|29|[react-medium-image-zoom](https://github.com/rpearce/react-medium-image-zoom)|图片放大|候选|先评估 PDF 原有缩放与键盘退出|
|30|[use-stick-to-bottom](https://github.com/stackblitz-labs/use-stick-to-bottom)|聊天自动滚动|参考|用户上滚暂停跟随，显式返回最新位置|
|31|[git-diff-view](https://github.com/MrWangJustToDo/git-diff-view)|代码差异可视化|候选|评估工具审批差异展示及长文件性能|
|32|[shadcn/ui](https://github.com/shadcn-ui/ui)|可复用 UI 组件体系|参考|借用工具栏、键盘与状态分组规则|
|33|[React Spectrum / React Aria](https://github.com/adobe/react-spectrum)|无障碍组件与交互|参考|借用工具栏、键盘与状态分组规则|
|34|[AffectUI](https://github.com/flohoeller/affectui)|Agent 专用界面|参考|借用工具栏、键盘与状态分组规则|
|35|[Hugeicons](https://github.com/hugeicons/hugeicons)|图标资源|暂缓|沿用当前图标系统|
|36|[Sandpack](https://github.com/codesandbox/sandpack)|在线 JS 运行预览|暂缓|在线代码执行增加隔离成本|
|37|[Paper Shaders](https://github.com/paper-design/shaders)|着色器视觉效果|暂缓|展示和视频场景不进入核心阅读路径|
|38|[Vanilla Tilt.js](https://github.com/micku7zu/vanilla-tilt.js)|3D 倾斜|暂缓|展示和视频场景不进入核心阅读路径|
|39|[Liquid Glass](https://github.com/zakisheriff/Liquid-Glass)|玻璃质感组件|暂缓|展示和视频场景不进入核心阅读路径|
|40|[Keyframery](https://github.com/keyframery/keyframery)|动效设计参考|暂缓|展示和视频场景不进入核心阅读路径|
|41|[dissect](https://github.com/0xpratzyy/dissect)|视频拆解分析 Skill|暂缓|展示和视频场景不进入核心阅读路径|
|42|[anthropics/skills](https://github.com/anthropics/skills)|官方 Skill 集合|参考|只用于设计复查，不自动执行外部技能|
|43|[nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)|UI/UX 设计方案|参考|只用于设计复查，不自动执行外部技能|
|44|[Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill)|UI 艺术指导|参考|只用于设计复查，不自动执行外部技能|
|45|[pbakaus/impeccable](https://github.com/pbakaus/impeccable)|界面设计审查与修复|参考|只用于设计复查，不自动执行外部技能|
|46|[Nutlope/hallmark](https://github.com/Nutlope/hallmark)|品牌一致性|参考|只用于设计复查，不自动执行外部技能|
|47|[emilkowalski/skills](https://github.com/emilkowalski/skills)|交互细节优化|参考|只用于设计复查，不自动执行外部技能|
|48|[google-gemini/demolab](https://github.com/google-gemini/demolab)|创意、设计、调研与研究图形 Skill|参考|只用于设计复查，不自动执行外部技能|
|49|[uizze/uizze](https://github.com/uizze/uizze)|作者关联设计资源项目|参考|只用于设计复查，不自动执行外部技能|
|50|[LeoStehlik/no-slop-ui](https://github.com/LeoStehlik/no-slop-ui)|信息密集 UI 审查|参考|只用于设计复查，不自动执行外部技能|
|51|[agshinrajabov/no-slop-design](https://github.com/agshinrajabov/no-slop-design)|设计调研与定位|参考|只用于设计复查，不自动执行外部技能|
|52|[excalidraw/excalidraw](https://github.com/excalidraw/excalidraw)|手绘白板和关系图|暂缓|已有画板和截图路径，先验证兼容性|
|53|[flameshot-org/flameshot](https://github.com/flameshot-org/flameshot)|截图标注|暂缓|已有画板和截图路径，先验证兼容性|
|54|[jgraph/drawio](https://github.com/jgraph/drawio)|精确流程和结构图|暂缓|已有画板和截图路径，先验证兼容性|
|55|[steveruizok/perfect-freehand](https://github.com/steveruizok/perfect-freehand)|手写笔迹算法|候选|手写标注需解决缩放与跨页坐标|
|56|[dai-shi/excalidraw-animate](https://github.com/dai-shi/excalidraw-animate)|白板图转动画|暂缓|优先复用现有图形与连线能力|
|57|[pierpo/react-archer](https://github.com/pierpo/react-archer)|React 元素连线|暂缓|优先复用现有图形与连线能力|
|58|[DmytroVasin/DrawPen](https://github.com/DmytroVasin/DrawPen)|屏幕实时标注|暂缓|优先复用现有图形与连线能力|
|59|[Eliav2/react-xarrows](https://github.com/Eliav2/react-xarrows)|React 元素间画箭头|暂缓|优先复用现有图形与连线能力|
|60|[shader-effects-inc/shaders](https://github.com/shader-effects-inc/shaders)|网页着色器特效|暂缓|GPU 效果应独立测功耗与降级|
|61|[Jakubantalik/Libraries.dev](https://github.com/Jakubantalik/Libraries.dev)|创意交互动效|暂缓|GPU 效果应独立测功耗与降级|
|62|[vercel-labs/vgpu](https://github.com/vercel-labs/vgpu)|WebGPU 图形开发|暂缓|GPU 效果应独立测功耗与降级|
|63|[gokayfem/glsl-studies](https://github.com/gokayfem/glsl-studies)|GLSL 学习示例|暂缓|GPU 效果应独立测功耗与降级|
|64|[f/prompts.chat](https://github.com/f/prompts.chat)|提示词/Skill 收藏平台|参考|供提示词和控件审查|
|65|[meta/astryx](https://github.com/meta/astryx)|Meta 开源设计体系|参考|供提示词和控件审查|
|66|[starc007/ui-components](https://github.com/starc007/ui-components)|beUI Web React 组件|参考|供提示词和控件审查|
|67|[starc007/beui-native](https://github.com/starc007/beui-native)|React Native 组件|暂缓|当前为 Electron 渲染层|
|68|[hugohe3/ppt-master](https://github.com/hugohe3/ppt-master)|文档转原生 PowerPoint|暂缓|独立汇报工作流，避免进入启动包|
|69|[zarazhangrui/frontend-slides](https://github.com/zarazhangrui/frontend-slides)|网页式交互幻灯片|暂缓|独立汇报工作流，避免进入启动包|
|70|[sunbigfly/ppt-agent-skills](https://github.com/sunbigfly/ppt-agent-skills)|多 Agent PPT 工作流|暂缓|独立汇报工作流，避免进入启动包|
|71|[addsumtech/slides_maker](https://github.com/addsumtech/slides_maker)|科研论文或代码库转 PPT|暂缓|独立汇报工作流，避免进入启动包|
|72|[mucsbr/ppt-agent-workflow-san](https://github.com/mucsbr/ppt-agent-workflow-san)|可讨论的 PPT 工作流|暂缓|独立汇报工作流，避免进入启动包|
|73|[zhouwei713/luobo-ppt](https://github.com/zhouwei713/luobo-ppt)|中文原生 PPTX 生成和美化|暂缓|独立汇报工作流，避免进入启动包|
|74|[sunchaokun/PPT-Design-Skill](https://github.com/sunchaokun/PPT-Design-Skill)|PPT 视觉设计|暂缓|独立汇报工作流，避免进入启动包|
|75|[likaku/Mck-ppt-design-skill](https://github.com/likaku/Mck-ppt-design-skill)|咨询风格 PPT|暂缓|独立汇报工作流，避免进入启动包|
|76|[jakubkrehel/skills](https://github.com/jakubkrehel/skills)|better-colors 配色技能|参考|核对四主题色板、对比和科研图例|
|77|[jezweb/claude-skills](https://github.com/jezweb/claude-skills)|color-palette、tailwind-theme-builder|参考|核对四主题色板、对比和科研图例|
|78|[meodai/skill.color-expert](https://github.com/meodai/skill.color-expert)|配色图形专家 Skill|参考|核对四主题色板、对比和科研图例|
|79|[dembrandt/dembrandt-skills](https://github.com/dembrandt/dembrandt-skills)|algorithmic-color-palette、color-mode-and-theme|参考|核对四主题色板、对比和科研图例|
|80|[Jakubantalik/transitions.dev](https://github.com/Jakubantalik/transitions.dev)|UI 过渡动效|参考|仅取低运动过渡|
|81|[legions-developer/evilcharts](https://github.com/legions-developer/evilcharts)|交互数据图表|参考|用于后续研究指标与任务面板评审|
|82|[BoardUI/boardui](https://github.com/BoardUI/boardui)|AI 助手和仪表盘界面|参考|用于后续研究指标与任务面板评审|
|83|[kuratlielia/uiarc](https://github.com/kuratlielia/uiarc)|Arc UI 组件/区块|参考|用于后续研究指标与任务面板评审|
|84|[cabralorenzo/bencho](https://github.com/cabralorenzo/bencho)|UI 交互组件案例|参考|用于后续研究指标与任务面板评审|
|85|[Mdx2025/horizonx-agent-plugin](https://github.com/Mdx2025/horizonx-agent-plugin)|HorizonX Agent 插件|参考|用于后续研究指标与任务面板评审|
|86|[Mdx2025/horizonx-ui](https://github.com/Mdx2025/horizonx-ui)|HorizonX 相关免费 UI 样本|参考|用于后续研究指标与任务面板评审|
|87|[Aaryan1524/Visualize](https://github.com/Aaryan1524/Visualize)|Agent Skill 生成逐步可视化讲解|候选|先用孤立示例检验交互讲解|
|88|[oven-sh/bun](https://github.com/oven-sh/bun)|JS/TS 运行时、包管理、打包、测试|暂缓|取得真实热点数据后再讨论运行时迁移|
|89|[longbridge/gpui-kit](https://github.com/longbridge/gpui-kit)|Rust 原生 GUI 开发|暂缓|取得真实热点数据后再讨论运行时迁移|
|90|[erkamyaman/rust-anything](https://github.com/erkamyaman/rust-anything)|AI 辅助逐块迁移 Rust|暂缓|取得真实热点数据后再讨论运行时迁移|
|91|[EL4CTEO/fast-anything](https://github.com/EL4CTEO/fast-anything)|性能与内存验证、Agent 优化试验|暂缓|取得真实热点数据后再讨论运行时迁移|
|92|[omacom/ttfx](https://github.com/omacom/ttfx)|TerminalTextEffects 的 Rust CLI 移植|暂缓|取得真实热点数据后再讨论运行时迁移|
