# Task M7-B — Interactive User Guide & Demo Stage Luminous Atelier Overhaul

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Bring **Interactive User Guide (`src/user-guide.jsx`, `src/user-guide.css`, `src/guide-demo.css`)** into full v3.0 **Luminous Atelier** harmony — unified flush `54px` header, zero `!important` declarations, updated keycap/CLI copy, rich double-bezel editorial layout, harmonized jewel accents, and tokenized demo highlights across all 4 palettes (`清透`, `纸张`, `石墨`, `纯黑`).

### Exact Files In Scope (ONLY edit these 3 files)
1. `src/user-guide.jsx`
2. `src/user-guide.css`
3. `src/guide-demo.css`

### Exact Specification

1. **Unified Flush `54px` Command Bar (`src/user-guide.jsx` + `src/user-guide.css`)**:
   - Replace `<header className="guide-page-head academic-command-bar">` (lines 288-299 of `src/user-guide.jsx`) with a flush `54px` `<header className="guide-command-bar">`:
     - Left (`.guide-brand`): `<span className="guide-brand-icon"><Icon name="guide" /></span>`, `<h1>使用指南</h1>`, and sleek progress/subtitle pill `<span className="guide-subtitle-pill">{view === 'guide' ? \`第 \${page} / \${pages} 节 · \${topic.title}\` : '工作流全景与快捷键'}</span>`.
     - Right: `<nav className="guide-sections library-views segmented-pills" aria-label="指南视图">` (`分步演示` | `功能与快捷键`).
   - Style `.guide-command-bar`: `flex: none; min-height: 54px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px clamp(16px, 2.4cqw, 24px); background: var(--glass-chrome); backdrop-filter: var(--glass-blur); border-bottom: 1px solid var(--line);`.

2. **Accurate Up-to-Date Copy (`src/user-guide.jsx`)**:
   - Update `数字键 1–5` to `数字键 1–4` in lines 29, 132, and 138 (matching the M1 Socratic keycap range `1–4`).
   - Update line 96 to include Antigravity CLI: `支持复用本机已登录的 Antigravity CLI / Codex / Claude Code / Kimi Code，也可在兼容 API 预设中填入 Key 一键接入并测试连接。`
   - Pass `data-tone={['iris', 'sky', 'jade', 'amber'][idx % 4]}` on `.guide-feature-card` and `.guide-product-journey > li` so the 6 feature cards and 5 journey steps display harmonized jewel icon tints instead of monochrome repetition!
   - Keep zero mentions of `"Obsidian"` or `"NeoRead"`.

3. **Zero `!important` & Luminous Atelier Visual Craft (`src/user-guide.css`)**:
   - **Remove all 4 `!important` overrides** (lines 179, 180, 450, 451 -> `0` `!important` in `src/user-guide.css`! Use clean selector specificity like `.guide-product-lead .guide-product-eyebrow` and `.guide-topics .guide-topic-group + .guide-topic-group`).
   - Add `overscroll-behavior: contain;` on `.guide-layout` and `.guide-product`.
   - Elevate `.guide-topics` (sticky `top: 0` on desktop), `.guide-lessons`, `.guide-stage`, `.guide-feature-card`, `.guide-product-journey`, and `.guide-product-drawing` with double-bezel depth (`box-shadow: var(--card-rim), var(--shadow-xs); border-radius: var(--radius-lg);`).
   - Elevate `.guide-product-lead` into a signature Luminous Atelier editorial hero (`background: linear-gradient(135deg, color-mix(in srgb, var(--wash) 54%, var(--paper)) 0%, var(--paper) 60%, color-mix(in srgb, var(--info-bg) 36%, var(--paper)) 100%); border: 1px solid color-mix(in srgb, var(--accent) 20%, var(--line)); border-radius: var(--radius-lg); box-shadow: var(--card-rim), var(--shadow-md);`), with `.guide-product-emblem` featuring a subtle dual-ring studio halo (`box-shadow: 0 0 0 6px color-mix(in srgb, var(--accent) 6%, transparent), var(--card-rim), var(--shadow-sm);`).
   - Harmonized jewel icon wells via `[data-tone="iris"|"sky"|"jade"|"amber"]` on `.guide-feature-card > header > span` and `.guide-journey-icon` (`iris`->`--wash`/`--accent`, `sky`->`--info-bg`/`--info`, `jade`->`--ok-bg`/`--ok`, `amber`->`--warn-bg`/`--warn`).
   - Tactile sculpted hover lift (`transform: translateY(-2px); box-shadow: var(--card-rim), var(--shadow-md); border-color: color-mix(in srgb, var(--accent) 34%, var(--edge));`) on `.guide-feature-card` (`@media (hover: hover)`).
   - Style `.guide-copy h2` with crisp editorial contrast and `.guide-copy > p:last-child` with `font-family: var(--typeface); color: var(--ink-secondary);`.
   - Polish `.guide-shortcuts-grid` (3-col responsive grid of double-bezel `.guide-shortcut-item` cards with crisp sculpted `<kbd>` keycaps).

4. **Demo Stage Polish (`src/guide-demo.css`)**:
   - Upgrade `.guide-demo-window` with `box-shadow: var(--card-rim), var(--shadow-md); border-color: var(--line);`.
   - Replace hardcoded `#f2c94c` on line 67 (`.demo-paper-selection[data-highlighted="true"]`) with `background-color: color-mix(in srgb, var(--warn) 26%, transparent);`.
   - Ensure `.guide-demo-screen` and `.demo-control` have crisp contrast across all 4 themes (`清透`, `纸张`, `石墨`, `纯黑`).

### Guardrails & Fast Verification
- ZERO `!important` in `src/user-guide.css` and `src/guide-demo.css`.
- ZERO `"Obsidian"` or `"NeoRead"` strings.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
