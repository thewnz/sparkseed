# Task W1-C1 — Fix Screen 4 Part 1: Literature Library, Online Search & Cross-Paper Compare

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Fix all layout, contrast, wrapping, alignment, and copy defects in Literature Library, Online Search, and Cross-Paper Compare.

### Exact Files In Scope (ONLY edit these 5 files)
1. `src/paper-library.jsx`
2. `src/paper-library.css`
3. `src/paper-detail-panel.jsx`
4. `src/paper-search.jsx`
5. `src/paper-compare.jsx`

### Exact Fixes Required
1. **Lock `.paper-command-bar` Center Tablist (`src/paper-library.css`)**:
   - On desktop, change `.paper-command-bar` to a 3-track grid: `display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 12px;` (col 1 left brand/toggle, col 2 centered `.library-tabs`, col 3 right actions `justify-self: end;`) so switching between `本地文献` / `在线检索` / `跨篇对比` NEVER shifts the tablist horizontally!
2. **Fix Dimmed/Low-Contrast Paper Cards & Labels (`src/paper-library.jsx`, `src/paper-library.css`)**:
   - Check why Card 3 (`read` status or `.paper-row` styling) appears washed-out / low-contrast in Light and `石墨` Dark mode — ensure every paper row/card title retains full crisp `color: var(--ink)` and readable metadata `color: var(--ink-secondary)` / `var(--muted)` with zero faded card-level opacity!
   - Change the sidebar button label `期刊分区密钥` to `easyScholar 分区密钥`.
   - For papers without a local PDF (`!paper.pdfPath && !paper.hasPdf` / `仅题录`), label the card's quick-action button `详情` (instead of `研读`).
3. **Eliminate Broken Middle Toolbar Wrap & Polish `.paper-detail-panel` (`src/paper-library.jsx`, `src/paper-detail-panel.jsx`, `src/paper-library.css`)**:
   - In `src/paper-library.jsx` around line 498: only render the `展开详情` toggle button in the middle filter toolbar when `detailCollapsed` is true (when the detail panel is open, its own header close button already handles collapsing, so removing `收起详情` from the middle toolbar stops it from wrapping onto an orphan 2nd row at `1280` & `1440`!).
   - In `.paper-detail-actions` (`src/paper-detail-panel.jsx` + `src/paper-library.css`): organize actions cleanly so `带入讨论` never dangles alone on row 2 — e.g. place the primary `开始研读` button full-width on row 1 (`flex: 1 0 100%; justify-content: center;`) and the 4 secondary actions (`已在对比` / `BibTeX` / `引文` / `带入讨论`) evenly on ONE clean 4-column row right beneath (`display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));` or compact flex row)!
   - Sync filled star rendering in `.paper-detail-panel` (`PaperRating` / `.rating-star[aria-pressed="true"]` or `[data-filled="true"]`) so filled stars render with crisp golden `color: var(--warn); fill: currentColor;` matching the list cards!
4. **Fix `表格视图` Wrapped Column Headers (`src/paper-library.jsx` + `src/paper-library.css`)**:
   - Add `white-space: nowrap;` to `.paper-table thead th` and proper column widths (`年份`: `min-width: 68px;`, `期刊 / 会议`: `min-width: 118px;`, favorite star column `width: 40px;` with `<span className="visually-hidden">收藏</span>`, action column `width: 56px;` with header `操作`) so `年\n份` and `期刊 / 会\n议` never wrap!
5. **Fix `在线检索` Copy & `跨篇对比` Duplication + Star Color (`src/paper-search.jsx`, `src/paper-compare.jsx`, `src/paper-library.css`)**:
   - In `src/paper-search.jsx`, ensure the subtitle under `跨六大学术源一键检索` lists all 6 sources (`Crossref、arXiv、OpenAlex、Semantic Scholar、Europe PMC 与公开网页`).
   - In `src/paper-compare.jsx`, remove the redundant `年份` row (or remove the trailing year from column headers so year isn't repeated immediately twice), remove the duplicate numbered selected-papers pill strip directly above the matrix (already shown in the left selection checklist), and color filled rating stars in the compare matrix with `color: var(--warn);`!
6. **Clean Centered Reader Loading Fallback (`src/paper-library.jsx`)**:
   - Replace `<p className="paper-page muted" role="status">正在打开沉浸研读台…</p>` (line 360) with `<div className="desk-loading-state" role="status"><span className="desk-loading-spinner" aria-hidden="true" /><p>正在打开沉浸研读台…</p></div>`.

### Guardrails & Fast Verification
- ZERO `!important` additions in `src/paper-library.css`.
- ZERO `"Obsidian"` or `"NeoRead"` strings.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
