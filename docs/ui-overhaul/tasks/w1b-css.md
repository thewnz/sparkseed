# Task W1-B-CSS — Finish Remaining Screen 2–3 CSS Rules (`src/styles.css` + `src/workspace-material.css`)

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Apply ONLY the remaining CSS polish rules in `src/styles.css` and `src/workspace-material.css` (do NOT touch any `.jsx` files).

### Exact Files In Scope (ONLY edit these 2 files)
1. `src/styles.css`
2. `src/workspace-material.css`

### Exact Fixes Required

#### 1. `src/styles.css`
- **Ctrl+K Command Palette height**: set `.command-palette-dialog` height to `height: min(456px, 78vh);` (eliminating hollow vertical void in the right preview pane).
- **Right Drawer Overflow Guard (`1280x760`)**: verify `.dialogue-layout` (when side dock is open) uses `grid-template-columns: minmax(0, 1fr) clamp(310px, 28cqw, 364px);` with `min-width: 0; overflow: hidden;` so the right drawer NEVER exceeds `1280px`.
- **Idea Library `.library-kpi-ribbon` Exact Alignment**: replace negative margin on `.library-kpi-ribbon` (`padding: 14px clamp(16px, 2.4cqw, 24px) 2px; margin: -16px calc(-1 * clamp(16px, 2.4cqw, 24px)) 12px;`) with **`padding: 0; margin: 0 0 14px;`** so left & right edges match `.library-grid` pixel-for-pixel at all widths!
- **Idea Library `画廊` Grid Symmetry & Natural Card Height**: update `.library-grid` to `grid-template-columns: repeat(auto-fit, minmax(min(100%, 316px), 1fr)); grid-auto-rows: auto; align-items: stretch;` and `.bento-idea-card { min-height: 158px; }` so 3 cards span `1440px` evenly without a blank 4th column or hollow 65px middle void.
- **Idea Library `清单` Visible `操作` Column**: ensure `.compact-idea-actions` has resting `opacity: 0.72; transition: opacity 0.14s ease;` (full `1` on row `:hover` or `:focus-within`, NEVER `opacity: 0`!). Tighten pip-to-value gap (`gap: 6px;`).
- **Idea Library `档案页` Top Alignment & Inline Score Label**: ensure the 2-column dossier grid aligns both columns at top (`align-items: start;`) with zero excess top gap on the right `研究工作` column, and style `.score-axis-value` (`font-size: max(12px, 0.78rem); color: var(--muted); white-space: nowrap;`).
- **Right `研究` Drawer Clean Nesting**: inside `.dialogue-side-dock .work-job`, keep ONE crisp outer border (`border: 1px solid var(--line); background: var(--surface-subtle);`), flatten inner nested borders, and ensure `.work-job-head` keeps actions inline without forcing `删除` onto an orphan second line.

#### 2. `src/workspace-material.css`
- **Fix `.map-star-locator` Clipped `定位节点…` `<select>`**:
  - Give `.map-star-locator` `min-width: 142px; height: 34px; display: inline-flex; align-items: center; gap: 6px; padding: 0 10px;`
  - Give `.map-star-locator select` `min-width: 112px; width: auto; height: 28px; min-height: 28px; line-height: 28px; padding: 0 22px 0 2px; vertical-align: middle;` so `定位节点…` is vertically centered and NEVER clipped!
- **Visible Rest Star Labels & Inspector Layering**:
  - Ensure `.star-label` (or `.star-node-label` — check exact class name in `workspace-material.css`) displays subtly at rest (`opacity: 0.78;` rising to `1` on hover/selected) with clean truncation (`max-width: 160px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`) instead of `opacity: 0` hidden labels!
  - Raise `.star-library .map-inspector` `z-index` from `9` to `25` so selected star floating labels never bleed visibly through/behind the inspector card!

### Guardrails & Fast Verification
- ZERO `!important` additions.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
