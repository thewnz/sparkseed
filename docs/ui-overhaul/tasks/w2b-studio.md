# Task W2-B — Fix Screen 6 (`科研制图工作台` Studio v4) Layout & Text-Box Flaws

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Fix every concrete layout, clipping, state-bleed, contrast, and text-box defect found during hostile `1440x900` & `1280x760` inspection of Screen 6 (`src/studio.jsx`, `src/studio.css`, `src/scientific-figure.jsx`, `src/figure-concept.jsx`, `src/flow-assembly.jsx`).

### Exact Files In Scope (ONLY edit these 5 files)
1. `src/studio.jsx`
2. `src/studio.css`
3. `src/scientific-figure.jsx`
4. `src/figure-concept.jsx`
5. `src/flow-assembly.jsx`

### Exact Fixes Required
1. **Non-Destructive `版本 · 0` Drawer / Tab (`src/studio.jsx` + `src/studio.css`)**:
   - Clicking `版本 · 0` in the top bar currently hides the entire left composer column AND hides the 5-mode switcher (`数据图 / 流程图 / 概念示意 / 自由配图 / 演示文稿`), stranding an empty canvas that says `"配置左侧材料并生成后..."` with no left panel!
   - Fix: Keep the `.studio-command-bar` (including the 5-mode switcher) AND keep the left composer visible when opening `版本`; display an explicit clean empty state (`暂无已保存版本。生成并保存后可在此对比与回溯。`) inside the versions view when `versions.length === 0`.
2. **Fix Mode Switcher Active-State Bleed (`src/studio.css` + `src/studio.jsx`)**:
   - Ensure unselected buttons in `.studio-command-bar` `作品类型` (`segmented-pills`) share identical transparent neutral resting background (no lingering dark-grey fill bleeding onto `概念示意` when `流程图` or `自由配图` is selected).
3. **`数据图` Table Editor Column Header Width (`src/studio.css`)**:
   - Increase `.figure-grid-editor th, .figure-grid-editor td` `min-width` from `66px` to **`92px`** (keeping `.grid-action-col` at `28px`) so 4-character CJK headers like `分层抽样` and `随机抽样` NEVER clip to `分层抽` / `随机抽` alongside the inline `×` delete button! Keep smooth horizontal scrolling inside `.figure-grid-scroll`.
4. **Sticky Primary Action Footer in Left Composer (`src/studio.css`)**:
   - Make `.figure-proof` and `.studio-composer-footer` stay reachable via `position: sticky; bottom: 0; background: var(--paper); border-top: 1px solid var(--line); padding-top: 10px; padding-bottom: 6px; z-index: 2;` inside the scrollable left editor column so primary CTAs (`保存数据图版本` / `生成图稿` / `生成流程框架`) never vanish below the fold!
5. **Disabled CTA & `石墨` Dark Mode Button Contrast (`src/studio.css`)**:
   - Style disabled primary buttons inside `.studio-page` (`button.primary:disabled`) with a calm muted fill (`background: var(--surface-subtle); border-color: var(--edge); color: var(--muted); opacity: 0.85;`) instead of pale unreadable lavender + white text!
   - Give quiet secondary action buttons inside Studio (`需求问答`, `填入示例模板`) crisp subtle bordered pill styling (`border: 1px solid var(--line); background: var(--surface-subtle); color: var(--ink-secondary);`) so they remain clearly clickable in `石墨` dark mode.
6. **`概念示意` Templates Chip Affordance (`src/figure-concept.jsx` + `src/studio.css`)**:
   - Style `.concept-scaffolds .filter-pill` with crisp resting `border: 1px solid var(--edge); background: var(--paper); color: var(--ink-secondary);` so `方法总览 + 详图`, `双路线对比`, `系统数据流` clearly read as interactive template chips rather than bare grey text.
7. **`流程图` Accordion Chevrons & Conditional Progress Track (`src/flow-assembly.jsx` + `src/studio.css`)**:
   - Add a crisp chevron indicator (`::before` or `▸` rotating on `[open]`) to `.flow-assembly-style > summary`, `.flow-advanced > summary`, and `.flow-framework-details > summary` so all 3 accordions clearly read as expandable!
   - Hide `.flow-assembly-progress` when `progress === 0` (idle state) so an empty `0%` bar doesn't look like a stray horizontal divider line!
8. **Balanced Canvas Footer & SuperAgent Subtitle Consistency (`src/studio.css`, `src/studio.jsx`)**:
   - Give the canvas footer bar (`justify-content: space-between; gap: 12px; width: 100%;`) clean separation between left metadata and right export buttons (`复制 SVG` / `下载 SVG` / `保存为正式版本`) so it doesn't clump awkwardly on the left.
   - Standardize the 4 SuperAgent role cards so all 4 display `Role · 职责` consistently on line 1 and compact model/status on line 2.

### Guardrails & Fast Verification
- ZERO `!important` additions in `src/studio.css`.
- Preserve all `createPortal(..., document.body)` dialogs and all 238 test contracts.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
