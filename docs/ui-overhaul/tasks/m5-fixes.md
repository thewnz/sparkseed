# Task M5-Fixes — Studio Live QA Polish (6 Concrete Fixes)

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Fix all 6 defects discovered during live browser visual QA of M5 Studio (`src/studio.css`, `src/scientific-figure.jsx`, `src/figure-concept.jsx`, `src/visual-refinement.css`).

### Exact Files In Scope (ONLY edit these 4 files)
1. `src/studio.css`
2. `src/scientific-figure.jsx`
3. `src/figure-concept.jsx`
4. `src/visual-refinement.css`

### Exact Fixes Required
1. **Solid White (`白底`) & Dark (`深色`) Canvas Mats — Never Leak Dot Grid (`src/studio.css` + `src/visual-refinement.css`)**:
   - In `src/studio.css` around lines 483-509: remove `background-image: radial-gradient(...)` from base `.studio-stage` and scope the dot grid strictly to `.studio-stage[data-mat="grid"]`!
     ```css
     .studio-stage {
       /* ...keep layout props... */
       background-color: var(--canvas);
       background-image: none;
     }
     .studio-stage[data-mat="grid"] {
       background-color: var(--canvas);
       background-image: radial-gradient(circle, var(--edge) 1px, transparent 1px);
       background-size: 16px 16px;
     }
     .studio-stage[data-mat="paper"] {
       background-color: #ffffff;
       background-image: none;
     }
     .studio-stage[data-mat="dark"] {
       background-color: #161822;
       background-image: none;
     }
     ```
   - In `src/visual-refinement.css` around lines 891-899: remove the redundant `.studio-stage[data-mat="paper"]` and `.studio-stage[data-mat="dark"]` `!important` override blocks (now cleanly handled in `src/studio.css` with zero `!important`).
2. **125%+ Zoom Overflow & Scrollability (`src/studio.css`)**:
   - Update `.studio-stage` from `display: grid; grid-template-columns: minmax(0, 1fr);` to `display: flex; align-items: safe center; justify-content: safe center; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--edge-strong) transparent;` so zoomed artifacts smoothly overflow and scroll both horizontally and vertically with clear scrollbar affordance and zero clipped left/top edges.
   - Update `.studio-stage-zoom` to `flex: 0 0 auto; width: calc(100% * var(--studio-zoom, 1)); min-width: min(100%, 280px); display: flex; flex-direction: column; align-items: center; justify-content: center; transition: width 0.16s var(--ease-out, ease);`.
   - Ensure `.studio-start-option.starter-bento-card:hover:not(:disabled)` around line 1568 allows the subtle sculpted lift (`transform: translateY(-2px); border-color: color-mix(in srgb, var(--accent) 36%, var(--edge)); box-shadow: var(--card-rim), var(--shadow-md);`) instead of forcing `transform: none;`.
3. **Separate `配色` & `幅宽` Controls Cleanly (`src/scientific-figure.jsx` + `src/studio.css`)**:
   - In `src/scientific-figure.jsx` lines 321-328, split the crowded combined `<div className="figure-style-group" role="group" aria-label="配色与幅宽">` into two clean rows:
     - Row 2: `<div className="figure-style-group" role="group" aria-label="图面配色"><span className="muted">配色</span>...</div>`
     - Row 3: `<div className="figure-style-group" role="group" aria-label="图面幅宽"><span className="muted">幅宽</span>...</div>`
   - In `src/studio.css`, add subtle row rhythm to `.figure-workflow .figure-quick-style-bar` (`gap: 7px; padding: 9px 11px;`) and give `.figure-style-group > .muted` a consistent min-width (`min-width: 2.6em; flex: none; font-weight: 560;`) so every label column (`期刊` / `配色` / `幅宽` / `图面`) aligns vertically!
4. **Remove Duplicate Data Summary Text (`src/scientific-figure.jsx`)**:
   - Currently `plan.summary` (e.g. `3 行 · 2 个数据列 · 0 个缺失值`) appears TWICE when in table view: once in `.figure-grid-actions` (line 303) and again immediately below inside `<FigureReview result={plan} />` (line 347 / line 82)!
   - Fix: In `FigureReview` (`src/scientific-figure.jsx` line 80), accept optional prop `hideSummary = false` (`export function FigureReview({ result, hideSummary = false })`) and render `{!hideSummary && result.summary && <p>{result.summary}</p>}`. At line 347 inside `FigureEditor`, pass `<FigureReview result={plan} hideSummary={Boolean(plan.summary)} />` whenever the inline summary is already rendered right above in table or CSV view (still showing `recommendation` and `warnings`, and skipping the empty `.figure-review` wrapper if `hideSummary` leaves nothing to display!).
5. **Fix `发送给Codex CLI` Missing Space (`src/figure-concept.jsx`)**:
   - Line 41: change `发送给{providerLabel || '所选绘图模型'}` to `发送给 {providerLabel || '所选绘图模型'}` (proper CJK-Latin spacing).
6. **Prevent Orphan Character Wrap & Raise Disabled Flowchart Step Tab Contrast (`src/studio.css`)**:
   - Line 570: update `.studio-stage-empty small` to `max-width: 34em; text-wrap: balance; line-height: 1.55;` so the empty-canvas description never strands a single `图。` on its own line.
   - Around line 926: add `.flow-assembly-steps.segmented-pills > button:disabled { opacity: 0.72; color: var(--muted); }` so locked flowchart steps (`2. 审查模块` / `3. 组装总图`) remain clearly legible in Graphite and Black dark themes.

### Guardrails & Fast Verification
- Zero `!important` in `src/studio.css`.
- Preserve all tests and interactive props.
- Run ONLY `npm run build` to verify compilation.
- Return a concise summary of changes and build exit code.
