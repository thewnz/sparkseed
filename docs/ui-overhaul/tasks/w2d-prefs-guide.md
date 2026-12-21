# Task W2-D — Fix Screen 8 (`偏好设置` & `使用指南`) Layout & Text-Box Flaws

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Fix every concrete layout, full-width button, path, alignment, dark-mode logo, and border defect found during hostile `1440x900` & `1280x760` inspection of Screen 8.

### Exact Files In Scope (ONLY edit these 7 files)
1. `src/preview-mock.js` (ONLY fix the malformed `"C:预览"` demo path!)
2. `src/preferences.jsx`
3. `src/skill-settings.jsx`
4. `src/research-tools.jsx`
5. `src/styles.css`
6. `src/user-guide.jsx`
7. `src/user-guide.css`

### Exact Fixes Required
1. **Fix Malformed `"C:预览"` Path (`src/preview-mock.js`)**:
   - Change the preview `dataFolder` mock from `'C:预览'` (missing slashes) to `'C:\\Users\\Researcher\\Sparkseed\\Vault'`.
2. **Prevent Utility Buttons From Stretching 100% Width (`src/styles.css`)**:
   - Inside `.preference-group` (`flex-direction: column`), direct `<button>` children (`恢复默认字体与字号`, `在资源管理器中打开`, `在 GitHub 搜索`, `在浏览器搜索`) stretch to full `~960px` width!
   - Fix: add `.preference-group > button { align-self: flex-start; width: auto; }` (and `.tools-panel > button { align-self: flex-start; width: auto; }`) so EVERY utility button sizes cleanly to its label!
3. **Align `系统桌面通知` Button Consistently (`src/preferences.jsx` + `src/styles.css`)**:
   - Place `发送测试通知` cleanly right-aligned on its row (or inline beside the notification label/status) matching the clean scanline alignment of `系统全局热键` and `后台自动初查`!
4. **CLI Card Empty-State Balance (`src/preferences.jsx` + `src/styles.css`)**:
   - Give `.connection-card` `height: 100%;` with `footer { margin-top: auto; }`.
   - For uninstalled local CLI cards (like `Kimi Code` when `!entry.installed`), render a subtle helpful footer note (`未检测到可执行文件 · 安装后点击扫描`) so it balances cleanly beside `Codex` and `Claude Code` instead of leaving an empty bottom half!
   - Normalize `.connection-message` (`预览：已连接`) to `font-size: max(12px, 0.76rem); color: var(--muted);` matching sibling status metadata!
5. **Remove Redundant Toggle in `技能管理` & Balance `skill-item` (`src/skill-settings.jsx` + `src/styles.css`)**:
   - Keep `.skill-item` clean and well-proportioned (`display: flex; align-items: center; justify-content: space-between; gap: 14px;`), and add a subtle metadata badge (`科研讨论` / `图文生成` / `已启用` or `未启用`) so the middle space feels purposeful.
   - Only show the top `[科研讨论 | 图文生成]` segmented pills inside `SkillSettings` when `!onScopeChange` (since the Preferences left sidebar already provides `科研技能` / `制图技能` navigation — zero duplicate switcher!).
6. **Fix `指南 → 功能与快捷键` Dark-Mode Emblem, Uneven Card Rows & Broken Curved KPI Border (`src/user-guide.css` + `src/user-guide.jsx`)**:
   - Ensure `.guide-product-emblem img` has `opacity: 1; display: block; width: 48%; height: auto;` with zero CSS filter/animation hiding it on `石墨` dark-mode switch, and tighten `.guide-product-emblem` slightly (`width: min(100%, 144px);`).
   - Add `align-items: stretch;` to `.guide-feature-grid` (`grid-auto-rows: 1fr;`) and `.guide-feature-card` (`display: flex; flex-direction: column; height: 100%;` with footer button `margin-top: auto;`) so ALL 6 feature cards share even heights across every row!
   - In `.guide-drawing-layout`: set `align-items: stretch;` and replace `.guide-drawing-standard`'s jarring curved `border-left: 3px solid var(--accent)` on `border-radius: 12px` with a clean uniform `border: 1px solid color-mix(in srgb, var(--accent) 26%, var(--line)); border-radius: var(--radius-md); background: var(--surface-subtle); box-shadow: inset 3px 0 0 var(--accent);` (actually, clean uniform `border: 1px solid color-mix(in srgb, var(--accent) 26%, var(--line)); background: var(--surface-subtle);` with NO curved hook!).
7. **Keep `指南 → 分步演示` Sub-Tabs on 1 Row & Playback Above `760px` (`src/user-guide.css`)**:
   - Make `.guide-lessons` compact horizontal single-row scroll (`flex-wrap: nowrap; overflow-x: auto; scrollbar-width: thin;`) with `button { flex: none; white-space: nowrap; min-height: 28px; padding: 3px 9px; font-size: 0.78rem; }` so 5 sub-tabs (`科研制图工作台`) never wrap into `4 + 1 orphan` pushing playback controls below `760px`!
   - Compact `.guide-stage` (`min-height: 280px;`) and give `.guide-actions-row button.quiet` & `.guide-footer button.quiet` subtle crisp bordered pill styling (`border: 1px solid var(--line); background: var(--paper);`) so `重播演示` / `上一步` / `下一步` read clearly as buttons!

### Guardrails & Fast Verification
- ZERO `!important` additions anywhere.
- ZERO `"Obsidian"` or `"NeoRead"` strings.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
