# Task W1-C2 — Fix Screen 4 Part 2: PDF Bilingual Reading Desk Layout & Ergonomics

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Fix all layout, overlap, toolbar overcrowding, and 5C panel height defects inside the PDF Bilingual Reading Desk (`bilingual-reader.jsx`, `desk-triage.jsx`, `desk.css`).

### Exact Files In Scope (ONLY edit these 4 files)
1. `src/bilingual-reader.jsx`
2. `src/desk-triage.jsx`
3. `src/desk.css`
4. `src/paper-details.jsx` (ONLY if needed for the left nav rail/drawer docking or `<- 收起` button!)

### Exact Fixes Required
1. **Centered Reader Loading State (`src/desk.css`)**:
   - Style `.desk-loading-state` (`display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; height: 100%; width: 100%; background: var(--canvas); color: var(--muted); font-size: 0.88rem;`) and `.desk-loading-spinner` (`width: 28px; height: 28px; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--accent) 20%, var(--line)); border-top-color: var(--accent); animation: spin 0.8s linear infinite;`).
2. **Fix Left Navigation Drawer Overlapping PDF & Slicing Floating Pill (`src/paper-details.jsx` + `src/desk.css`)**:
   - Ensure the left `目录 / 标注 / 搜索` navigation drawer docks cleanly inside the flex/grid layout next to the PDF stage (sharing horizontal width rather than floating `position: absolute` on top of 85% of the PDF sheet and slicing the bottom floating pagination pill `< 1 / 1 > | 书签` in half!).
   - Keep the bottom floating pagination pill centered cleanly inside the PDF column (`position: sticky` or `position: absolute` scoped strictly inside the PDF viewport container, never cut off by the left drawer!).
   - Fix `<- 收起` at the bottom of the narrow `52px` left icon rail so it NEVER wraps onto 2 lines (`<-` over `收起`): use a clean icon-only toggle button (`aria-label="收起导航"` / `title="收起导航"`) or crisp `white-space: nowrap; font-size: 0.72rem;`, and remove the duplicate `100%` readout from that narrow rail footer (zoom is already displayed cleanly in the top/floating controls!).
3. **Declutter `.neo-trans-head` (`src/bilingual-reader.jsx` + `src/desk.css`)**:
   - Currently `.neo-trans-head` jams 7 controls (`对齐`, `上下`, `换序`, `A-`, `A+`, `译本页`, `译全文`) inside a `384px` header!
   - Streamline `.neo-trans-head` to a crisp single `44px` row:
     - Left: concise title `双语译文` (or `全文译文`)
     - Right: primary action pills `译本页` / `译全文` (or `停止`) + a sleek compact `<details className="neo-trans-options"><summary className="quiet">排版</summary><div className="neo-trans-popover">...</div></details>` holding the secondary layout/font controls (`对齐`, `上下`, `换序`, `A-`, `A+`)! Style `.neo-trans-popover` with crisp `--paper` glass elevation (`z-index: 30; right: 0; top: calc(100% + 6px);`), zero clipping!
4. **Keep `5C 速读` CTA Above the Fold & Balance Quiz Copy (`src/desk-triage.jsx` + `src/desk.css`)**:
   - In `src/desk-triage.jsx` & `src/desk.css`: compact the 5C triage field cards (`padding: 8px 10px; gap: 5px; background: var(--surface-subtle); border: 1px solid var(--line); border-radius: var(--radius-sm);`), set each `<textarea>` to `rows={2}` with `min-height: 44px; resize: none; padding: 6px 8px; font-size: 0.82rem;`, and tighten vertical spacing so `筛查结论` (`进入深度精读` & `同步至论文笔记`) stays comfortably visible above the fold at `1440x900` without heavy nested borders or browser resize handles!
   - Add `text-wrap: balance;` on `.desk-quiz-summary` (and `.desk-empty-note` / `.desk-quiz` intro copy) so `待复习 1 张 · 共 1 张。主动检索记忆远胜重复阅读` never orphans `阅读` onto line 2.

### Guardrails & Fast Verification
- ZERO `!important` additions in `src/desk.css`.
- ZERO `"Obsidian"` or `"NeoRead"` strings.
- Preserve all `createPortal(..., document.body)` dialogs and all 238 test contracts.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
