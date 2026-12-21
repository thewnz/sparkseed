# Task M7-A — Settings, Agent/CLI Providers, Skills, Tools & Automation Overhaul

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Bring **Preferences (`preferences.jsx`)**, **Skills Manager (`skill-settings.jsx`)**, **Research Tools (`research-tools.jsx`)**, and **Automation (`automation-settings.jsx`)** into full v3.0 **Luminous Atelier** harmony — unified flush `54px` command bar, sticky sculpted nav, accurate v3.0 jewel theme & accent swatches, live `--typeface` typography preview, rich double-bezel cards, zero hardcoded status hexes, and zero `!important` additions.

### Exact Files In Scope (ONLY edit these 5 files)
1. `src/preferences.jsx`
2. `src/skill-settings.jsx`
3. `src/research-tools.jsx`
4. `src/automation-settings.jsx`
5. `src/styles.css` (Section 8 Preferences / Connections / Tools / Skills / Automation)

---

### Exact Specification

#### 1. Unified Flush `54px` Command Bar & Shell (`src/preferences.jsx` + `src/styles.css`)
- Replace `<header className="preferences-header academic-command-bar">` in `Preferences` (`src/preferences.jsx` line 740) with a flush `54px` `<header className="preferences-command-bar">`:
  - Left (`.preferences-brand`): `<span className="preferences-brand-icon"><Icon name="appearance" /></span>`, `<h1>偏好设置</h1>`, and sleek version/engine telemetry pill `<span className="preferences-engine-pill">v{data.appVersion || '0.4.0'} · {activeAgentLabel}</span>`.
  - Right: `<button className="quiet icon-label" onClick={close}><Icon name="back" />返回工作区</button>`.
- Wrap `.preferences-layout` inside a scrollable `.preferences-scroll` container (`flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; background: var(--canvas);`) so `.preferences-command-bar` stays cleanly pinned at the top (`height: 54px; flex: none; background: var(--glass-chrome); backdrop-filter: var(--glass-blur); border-bottom: 1px solid var(--line);`).
- Make `.preferences-nav` sticky (`position: sticky; top: 16px;`) with double-bezel elevation (`background: var(--paper); border: 1px solid var(--line); border-radius: var(--radius-lg); box-shadow: var(--card-rim), var(--shadow-xs);`).

#### 2. Live v3.0 Jewel Theme & Accent Swatches (`src/styles.css`)
- Update `.theme-sample` mini-UI previews (around lines 4989-5014) to accurately match our v3.0 **Luminous Atelier** palettes:
  - Default (`light` / 清透浅色): `background: #f3f5fa; border-color: #dbe0ec;`, `i { background: #e6ebf6; }`, `b { background: #ffffff; }`, `em { background: linear-gradient(90deg, #4f46e5, #0ea5e9); opacity: 0.34; }`
  - `[data-sample="paper"]`: `background: #f5f0e6; border-color: #dfd5c4;`, `i { background: #ebe3d3; }`, `b { background: #fdfaf3; }`, `em { background: linear-gradient(90deg, #4f46e5, #d97706); opacity: 0.32; }`
  - `[data-sample="graphite"]`: `background: #141824; border-color: #2c334a;`, `i { background: #1c2233; }`, `b { background: #232a3e; }`, `em { background: linear-gradient(90deg, #818cf8, #38bdf8); opacity: 0.48; }`
  - `[data-sample="black"]`: `background: #08090e; border-color: #24293b;`, `i { background: #121520; }`, `b { background: #181c2a; }`, `em { background: linear-gradient(90deg, #818cf8, #34d399); opacity: 0.45; }`
  - `[data-sample="system"]`: `background: linear-gradient(135deg, #f3f5fa 50%, #141824 50%);`
- Update `.accent-choice .swatch` (around lines 5047-5060) to jewel-gradient spheres matching our v3.0 accents:
  - Default / `iris`: `background: linear-gradient(135deg, #4f46e5, #818cf8); box-shadow: 0 2px 6px rgba(79, 70, 229, 0.32);`
  - `[data-swatch="blue"]`: `background: linear-gradient(135deg, #0284c7, #38bdf8); box-shadow: 0 2px 6px rgba(2, 132, 199, 0.32);`
  - `[data-swatch="jade"]`: `background: linear-gradient(135deg, #059669, #34d399); box-shadow: 0 2px 6px rgba(5, 150, 105, 0.30);`
  - `[data-swatch="amber"]`: `background: linear-gradient(135deg, #d97706, #fbbf24); box-shadow: 0 2px 6px rgba(217, 119, 6, 0.30);`
- Remove `!important` from `.weight-control` (line 5078) by using `.typography-controls label.weight-control, label.weight-control { flex-direction: row; ... }`.
- Give `.typography-preview strong` `font-family: var(--typeface); font-size: 1.02rem; line-height: 1.6;` so switching between `Noto Serif SC` / `Geist` / system font gives immediate visual feedback!

#### 3. Agent & CLI Providers (`src/preferences.jsx` + `src/styles.css`)
- Keep ALL provider functionality 100% intact: `ahau-tokenshark` campus slot (`campus-chip`, `预留位`, `.campus-network-hint`), local CLIs (including Antigravity CLI / Codex / Claude / Kimi), presets, custom API add/edit/remove, and diagnostics!
- Upgrade `.preference-group`, `.default-row`, `.connection-card`, `.api-form`, and `.api-configured-row` in `src/styles.css` with double-bezel depth (`box-shadow: var(--card-rim), var(--shadow-xs); border-radius: var(--radius-lg);`), clean hover lift on `.connection-card`, and subtle jewel tint on `.default-row`.
- Fix `.connection-status` (lines 5182-5189): replace hardcoded `#1f6f50` / `#8dd6b8` with `var(--ok)` and style the indicator dot `.connection-status > span` (`display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; background: var(--edge-strong); vertical-align: middle;`) turning `var(--ok)` on `[data-status="ready"]`, `var(--error)` on `[data-status="failed"]`, and `var(--accent)` on `[data-status="running"]`!

#### 4. Skills Manager, Research Tools & Automation Polish (`src/skill-settings.jsx`, `src/research-tools.jsx`, `src/automation-settings.jsx`, `src/styles.css`)
- **`src/skill-settings.jsx`**:
  - Add a clean `.preference-section-intro` at top (`<h2>{scope === 'studio' ? '制图技能' : '科研技能'}</h2>`, concise subtitle) paired with the `.segmented-pills` scope switch (`科研讨论` / `图文生成`) in a clean `.preference-title` header row!
  - Add `data-enabled={skill.enabled || undefined}` on `<article className="skill-item">` so enabled skills display a crisp `--ok-edge` / `--ok-bg` status highlight and `已启用` pill uses `--ok`/`--ok-bg`!
- **`src/research-tools.jsx`**:
  - Replace bare `<h2>研究工具</h2>` with `.preference-section-intro` (`<h2>外部学术检索源</h2>`, `<p className="muted">免费公开检索 GitHub、学术索引与网页资料，也支持绑定自定义 MCP 检索工具。</p>`).
  - Pass `data-source={item.id}` on each `.connection-card.source-card` so each icon well displays a distinct harmonized jewel tint (`github`->`--accent`/`--wash`, `scholar`->`--ok`/`--ok-bg`, `web`->`--info`/`--info-bg`)!
- **`src/automation-settings.jsx`**:
  - Keep all functionality intact; wrap top title + `扫描论文` button in a crisp `.preference-title` with subtitle (`自动任务只在规则允许时执行；仅需判断、确认或失败时出现提醒。`), and give `.automation-attention` calibrated `--warn-bg`/`--warn-edge`/`--warn` alert styling + `.automation-status` semantic badges (`waiting`->`--warn`, `running`/`queued`->`--accent`, `failed`->`--error`, `ended`->`--ok`) in `src/styles.css`!
  - Upgrade `.automation-mode`, `.automation-job`, `.skill-item`, and `.source-result` in `src/styles.css` with double-bezel depth (`box-shadow: var(--card-rim), var(--shadow-xs);`), smooth active accent borders, and crisp padding.

### Guardrails & Fast Verification
- ZERO `!important` additions anywhere in `src/styles.css`.
- ZERO `"Obsidian"` or `"NeoRead"` strings.
- Preserve `ahau-tokenshark` campus slot, all appearance keys (`mode`, `light`, `dark`, `accent`, `glass`, `typeface`, `fontSize`, `bold`, `openings`), and all test contracts.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
