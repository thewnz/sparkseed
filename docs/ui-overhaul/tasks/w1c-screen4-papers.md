# Task W1-C — Fix Screen 4 (`文献库` 馆藏/检索/对比 & `PDF 双语精读台`) Layout & Text-Box Flaws

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Fix every concrete layout, alignment, contrast, wrapping, and reading-desk defect found during hostile `1440x900` & `1280x760` inspection of Screen 4.

### Exact Files In Scope (ONLY edit these 8 files)
1. `src/paper-library.jsx`
2. `src/paper-library.css`
3. `src/paper-detail-panel.jsx`
4. `src/paper-search.jsx`
5. `src/paper-compare.jsx`
6. `src/bilingual-reader.jsx`
7. `src/desk-triage.jsx`
8. `src/desk.css`

---

### Exact Fixes Required

#### 1. Literature Library Command Bar, Shelf, Table & Detail Panel (`src/paper-library.jsx`, `src/paper-library.css`, `src/paper-detail-panel.jsx`)
- **Lock `.paper-command-bar` Center Tablist (`src/paper-library.css`)**:
  - Change `.paper-command-bar` on desktop to a balanced 3-track CSS grid: `display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 12px;` (left brand/toggle in col 1, centered `.library-tabs` in col 2, right actions cluster aligned `justify-self: end;` in col 3) so switching between `本地文献` / `在线检索` / `跨篇对比` NEVER makes the center tablist jump horizontally!
- **Fix Dimmed/Low-Contrast Paper Cards & Sidebar Copy (`src/paper-library.jsx` + `src/paper-library.css`)**:
  - Ensure NO paper row/card (`paper-row`, `paper-folio-card`, including `read` / `unread` / `no-pdf` states) drops text contrast below WCAG AA in either `清透` Light or `石墨` Dark mode! Check if `.paper-row` or `[data-status="read"]` sets low opacity/muted title color and restore crisp `color: var(--ink)` on titles!
  - Update the sidebar button copy from `期刊分区密钥` to `easyScholar 分区密钥` (clearer, natural Chinese).
  - For papers without a local PDF (`仅题录`), label the quick open button `详情` (instead of `研读`) so users aren't misled into expecting a parsed PDF.
- **Fix Toolbar Wrap & `.paper-detail-panel` Actions + Star Sync (`src/paper-library.jsx`, `src/paper-detail-panel.jsx`, `src/paper-library.css`)**:
  - Remove the orphan `收起详情` button from the narrow middle filter toolbar when `.paper-detail-panel` is open (the detail panel header ALREADY has a close `×` / `收起` button — keep a compact `展开详情` button ONLY when `detailCollapsed && selectedPaper`!), so the middle search/filter bar NEVER wraps onto a broken 2nd row at `1280` or `1440`!
  - In `.paper-detail-actions` (`src/paper-library.css`): use a clean compact 2-row or auto-fit grid (`display: flex; flex-wrap: wrap; gap: 6px;`) with uniform compact padding (`padding: 4px 9px; font-size: 0.78rem;`) so `带入讨论` doesn't dangle awkwardly alone (or put `开始研读` full-width primary on top and the 4 secondary actions `已在对比` / `BibTeX` / `引文` / `带入讨论` on ONE crisp 4-column row right beneath it!).
  - Ensure star ratings in `.paper-detail-panel` render crisp filled stars (`color: var(--warn); fill: currentColor;`) matching the list cards whenever `rating > 0`!
- **Fix `表格视图` Wrapped Column Headers (`src/paper-library.jsx` + `src/paper-library.css`)**:
  - Add `white-space: nowrap;` to `.paper-table thead th` and explicit sensible widths (`年份`: `min-width: 66px;`, `期刊 / 会议`: `min-width: 118px;`, star col: `width: 40px;` with subtle `<span className="visually-hidden">收藏</span>`, action col: `width: 56px;` with header `操作`), so `年\n份` and `期刊 / 会\n议` NEVER wrap onto 2 lines!

#### 2. Online Search & Cross-Paper Compare (`src/paper-search.jsx`, `src/paper-compare.jsx`, `src/paper-library.css`)
- **`src/paper-search.jsx`**: Update the subtitle under `跨六大学术源一键检索` so it explicitly names all 6 sources (`Crossref、arXiv、OpenAlex、Semantic Scholar、Europe PMC 与公开网页`), matching the heading 1-to-1!
- **`src/paper-compare.jsx` + `src/paper-library.css`**:
  - Remove the redundant `年份` row in the comparison table if the column header already displays the publication year (OR show only title in column header and keep `年份` as Row 1 — zero duplication!).
  - Remove the duplicate numbered selected-papers pill strip directly above the comparison table when the left checklist already clearly shows the selected papers.
  - Color filled rating stars in the comparison table with `var(--warn)` instead of monochrome dark grey!

#### 3. PDF Bilingual Reading Desk (`src/paper-library.jsx`, `src/bilingual-reader.jsx`, `src/desk-triage.jsx`, `src/desk.css`)
- **Clean Centered Reader Loading State (`src/paper-library.jsx` + `src/desk.css`)**:
  - Replace the plain left-aligned fallback `<p className="paper-page muted">正在打开沉浸研读台…</p>` with a centered, styled `<div className="desk-loading-state" role="status"><span className="desk-loading-spinner" aria-hidden="true" /><p>正在打开沉浸研读台…</p></div>`!
- **Fix Left Navigation Drawer Overlapping PDF & Slicing Floating Pill (`src/desk.css`)**:
  - Instead of floating the unpinned `~270px` left nav drawer (`目录 / 标注 / 搜索`) ON TOP of the PDF canvas and slicing the bottom floating page pill (`< 1 / 1 > | 书签`) in half, dock it cleanly in flex/grid flow alongside the PDF stage (so opening `目录`/`标注`/`搜索` smoothly shares width with the PDF stage and keeps the floating pagination pill centered inside the PDF pane with zero overlap!).
  - Prevent `<- 收起` at the bottom of the `52px` left icon rail from wrapping onto 2 lines (`white-space: nowrap; font-size: 0.72rem; padding: 4px 2px;` or crisp compact icon-only button with `title="收起左侧导航"`).
- **Declutter `.neo-trans-head` & Eliminate Redundant `100%` / `P.1/1` Readouts (`src/bilingual-reader.jsx` + `src/desk.css`)**:
  - Keep `.neo-trans-head` clean, uncrowded, and single-row (`height: 44px`): show concise title `双语译文` on the left, primary `译本页` / `译全文` action pills + a compact `<details className="neo-trans-options">` (`排版`) popover holding `对齐 / 上下 / 换序 / A- A+` so 7 controls never jam inside a `384px` header!
  - Remove redundant `100%` readout from the narrow left icon rail footer if zoom is already shown in the bottom floating pill / top bar.
- **Keep `5C 速读` CTA Visible Above the Fold (`src/desk-triage.jsx` + `src/desk.css`)**:
  - Compact the 5C triage cards: remove heavy nested borders (`background: var(--surface-subtle); border: 1px solid var(--line); padding: 9px 11px; gap: 5px;`), set textarea `rows={2}` with `min-height: 44px; resize: none;` (eliminating browser resize handles and excess vertical bloat), so `筛查结论` (`进入深度精读` + `同步至论文笔记`) stays comfortably visible above the fold!
  - Give `.desk-quiz-summary` `text-wrap: balance;` so `主动检索记忆远胜重复阅读` never strands an orphan `阅读` on line 2.

### Guardrails & Fast Verification
- ZERO `!important` additions in `src/paper-library.css` and `src/desk.css`.
- ZERO `"Obsidian"` or `"NeoRead"` strings.
- Preserve all `createPortal(..., document.body)` dialogs and all 238 test contracts.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
