# Task W1-B — Fix Screen 2 Drawers (`研究`/`证据`) & Screen 3 (`灵感库` 画廊/清单/档案页 & `关联星图`) Layout Flaws

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Fix every concrete text-box, nested-card, alignment, contrast, and functional-zone defect found during hostile `1440x900` & `1280x760` inspection of Screen 2 right drawers and Screen 3 Idea Library & Star Map.

### Exact Files In Scope (ONLY edit these 5 files — `src/styles.css` is handled separately in `w1-styles.md`)
1. `src/research-work.jsx`
2. `src/evidence.jsx`
3. `src/evidence.css`
4. `src/idea-library.jsx`
5. `src/workspace-material.css`

---

### Exact Fixes Required

#### 1. Screen 2 Right Drawers — Flatten 4-Level Nested Boxes & Clean Headers (`src/research-work.jsx`, `src/evidence.jsx`, `src/evidence.css`, `src/styles.css`)
- **`研究` Drawer (`src/research-work.jsx` + `src/styles.css`)**:
  - Flatten the 4 concentric bordered boxes inside `.dialogue-side-dock .work-job` (drawer -> job card -> inner prompt box -> nested option/input boxes): keep ONE clean outer surface (`background: var(--surface-subtle); border: 1px solid var(--line); border-radius: var(--radius-md); padding: 12px 13px;`), and remove heavy nested `1px` borders on inner prompt/choice sub-blocks (use clean surface contrast `var(--paper)` or subtle left-border callout instead!).
  - Fix the wrapping `删除` button in `.work-job-head`: ensure header metadata badges (`文献深查 | 进行中 | Codex`) sit on the left/top while compact icon actions (`暂停` / `删除`) stay cleanly grouped on a single row without forcing `删除` onto an awkward lone orphan second line!
- **`证据` Drawer (`src/evidence.jsx` + `src/evidence.css`)**:
  - Collapse the bulky `登记待核对结论` form (`~135px` with visible native textarea resize handle) behind a compact `+ 登记待核对结论` trigger button when `claims.length > 0` (opening smoothly on click and closing on cancel/submit; keep expanded automatically when `claims.length === 0` so empty state stays inviting!). Always set `resize: none;` on the claim textarea.
  - Flatten nested box borders inside `.evidence-claim-card` and disambiguate the duplicate `编辑` labels (e.g., `编辑结论` vs `编辑摘录` or compact icon-only edit button on bound quotes) so two identical `编辑` buttons never stack right next to each other.

#### 2. Screen 3 — Idea Library (`画廊`, `清单`, `档案页`) (`src/idea-library.jsx` + `src/styles.css`)
- **Fix `.library-kpi-ribbon` 19px Misalignment (`src/styles.css`)**:
  - Remove the negative horizontal margin (`margin: -16px calc(-1 * clamp(16px, 2.4cqw, 24px)) 12px; padding: 14px clamp(16px, 2.4cqw, 24px) 2px;`) on `.library-kpi-ribbon` and replace with **`padding: 0; margin: 0 0 14px;`** so `.library-kpi-ribbon` inherits the exact left & right alignment of `.library-grid` / `.library-compact-table` at EVERY viewport width (including when `.library-inspector-pane` opens at `1280x760`)!
- **Fix `画廊` Bento Cards Balance, Hollow Gaps & Footer Crowding (`src/idea-library.jsx` + `src/styles.css`)**:
  - Change `.library-grid` from `grid-template-columns: repeat(auto-fill, minmax(min(100%, 304px), 1fr));` to **`grid-template-columns: repeat(auto-fit, minmax(min(100%, 316px), 1fr));`** and `grid-auto-rows: auto;` (with `.bento-idea-card { min-height: 164px; }`) so 3 cards span evenly across `1440px` with ZERO empty 4th column, and cards without a summary/paper don't display a giant `65px` hollow blank gap in the middle!
  - Declutter `.bento-idea-card` footer: remove the redundant `可用度` `<select>` dropdown in `.library-card-footer` (since `ScorePips` already displays usability right inside the card and full 3-axis scoring lives in the Inspector & Dossier!), leaving a clean, spacious footer with `档案`, `对话`, pin, and delete actions cleanly aligned!
  - Polish `.library-inspector-pane`: ensure the inspector content flows naturally without an awkward `210px` dead gap above the footer buttons (use `gap: 14px`, compact padding, and anchor the primary `继续对话` / `完整档案` actions cleanly).
- **Fix `清单` (List View) Invisible `操作` Column (`src/styles.css`)**:
  - Make `.compact-idea-actions` visible at rest with subtle calm opacity (`opacity: 0.72; transition: opacity 0.14s ease;`) ramping to `1` on row `:hover` or `:focus-within` (never `opacity: 0` invisible!), and tighten `可用度` pip-to-value spacing (`gap: 6px`).
- **Fix `档案页` (Idea Dossier) Redundant Controls & Alignment (`src/idea-library.jsx` + `src/styles.css`)**:
  - Inside `三维价值评估` (`ScoreAxis` / rating rows in Dossier & Inspector), remove the duplicate native `<select>` dropdown alongside the `1–5` pill buttons! Instead show the selected score's descriptive label inline beside the `1–5` pills (`e.g. "4 分 · 值得推进"` or `"未评分"`) — keeping `1–5` clickability 100% intact while cutting UI clutter in half!
  - Inside `原始记录与引文`, omit repeating the idea title if `idea.body` already equals the hero `<h1>` title (show body/excerpt/paper citation only when it adds distinct content, or show concise metadata without triple-repeating the title).
  - Align the top of the right `研究工作` column with the left main column (`align-items: start;`) with zero `130px` wasted top offset!

#### 3. Screen 3 — Cosmic Star Map (`关联星图`) (`src/idea-library.jsx` / `src/idea-star-map.jsx`? Keep edits in `src/idea-library.jsx` + `src/workspace-material.css` + `src/styles.css`)
- **Fix `定位节点…` `<select>` Vertical Clipping & Narrow Width (`src/workspace-material.css`)**:
  - Give `.map-star-locator` `display: inline-flex; align-items: center; gap: 6px; min-width: 138px;` and `.map-star-locator select { min-width: 112px; height: 28px; line-height: 28px; padding: 0 22px 0 4px; display: flex; align-items: center; }` so `定位节点…` is centered vertically and never clipped!
- **Always-Visible Subtle Star Labels & Zero Inspector Collision (`src/workspace-material.css`)**:
  - Make `.star-label` subtly legible at rest (`opacity: 0.78; font-size: 0.74rem; max-width: 160px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`) brightening to `opacity: 1` on hover/selection, AND ensure `.map-inspector` sits above labels (`z-index: 25`) with a clean left-aligned or bottom-safe margin so labels never awkwardly bleed behind transparent glass!

### Guardrails & Fast Verification
- ZERO `!important` additions anywhere.
- Preserve all `createPortal(..., document.body)` dialogs, zero `"Obsidian"`/`"NeoRead"` strings, and all 238 test contracts.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
