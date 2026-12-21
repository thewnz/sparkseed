# Task M4B — `src/notes-library.css` Complete Quiet-Instrument Rewrite + Verification

Rewrite `src/notes-library.css` cleanly in `c:\Users\lenovo\Desktop\移植\sparkseed` to match `docs/ui-overhaul/DESIGN_SYSTEM.md` and the updated `src/notes-library.jsx`.

Requirements:
1. **ZERO `!important`** anywhere in `src/notes-library.css`.
2. **ZERO hardcoded glaring hexes** (replace old `#d97706`, `#fef3c7`, `#059669`, `#d1fae5`, `#7c3aed`, `#ede9fe` callout colors with semantic tokens: default/note `--accent` + `--wash`; `tip` `--ok` + `--ok-bg`; `warning` `--warn` + `--warn-bg`; `important` `--info` + `--info-bg`).
3. **ZERO occurrences of `Obsidian` or `NeoRead`** in comments or selectors' text.
4. **Aligned 54px Top Architectural Rail across all 3 columns**:
   - `.notes-rail` (`width: 288px; flex: 0 0 288px; background: var(--canvas); border-right: 1px solid var(--line); display: flex; flex-direction: column; min-height: 0; overflow: hidden;`):
     - `.notes-rail-head`: `height: 54px; min-height: 54px; padding: 0 12px 0 14px; border-bottom: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; gap: 8px; background: var(--glass-chrome);`
     - `.notes-rail-controls`: compact stacked search+sort row, `.notes-source-bar` filter pills, and wrapping `.notes-tags-bar` with subtle `border-bottom: 1px solid var(--line)`.
     - `.notes-list`: `flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 8px; display: flex; flex-direction: column; gap: 4px;`
     - `.note-list-item`: calm transparent/subtle row on `--canvas`; `@media (hover: hover)` hover `--hover`; `[data-selected="true"]` elevated `--paper` with `border-color: var(--edge)`, `box-shadow: var(--shadow-xs), inset 2.5px 0 0 var(--accent)`. Pin `<svg>` tinted `var(--accent)`, `tabular-nums` on `.note-list-meta`.
   - `.ob-tabbar`: `height: 54px; min-height: 54px; padding: 0 12px; border-bottom: 1px solid var(--line); background: var(--glass-chrome); backdrop-filter: var(--glass-blur); display: flex; align-items: center; gap: 8px;`
     - `.ob-tab`: clean tab pill with `--radius-sm`, `.ob-tab-open` borderless button, `[data-active="true"]` `--paper` surface + `1px solid var(--line)` + `var(--shadow-xs)`.
     - `.ob-tabbar-right`: concentric `.segmented-pills` (`编辑 / 分屏 / 阅读`), focus toggle, inspector toggle.
   - `.ob-inspector` (`width: 264px; flex: 0 0 264px; background: var(--canvas); border-left: 1px solid var(--line); display: flex; flex-direction: column; min-height: 0; overflow: hidden;`):
     - `.ob-inspector-head`: `height: 54px; min-height: 54px; padding: 0 10px; border-bottom: 1px solid var(--line); background: var(--glass-chrome); display: flex; align-items: center; justify-content: center;`
     - `.ob-inspector-tabs.segmented-pills`: fills header cleanly with equal buttons (`大纲`, `双链`, `属性`).
     - `.ob-inspector-body`: `flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 12px;`
5. **Compact Drawer Behavior (`data-compact="true"`)**:
   - When `.ob-vault-shell[data-compact="true"]`, `.notes-rail` overlays smoothly on the left (`position: absolute; inset: 0 auto 0 0; z-index: 25; box-shadow: var(--shadow-lg);`) and `.ob-inspector` overlays smoothly on the right (`position: absolute; inset: 0 0 0 auto; z-index: 25; box-shadow: var(--shadow-lg);`).
6. **Quiet Archival Editor & Preview**:
   - `.ob-note-header`: clean `padding: 14px 24px 10px; border-bottom: 1px solid var(--line); background: var(--paper); display: flex; flex-direction: column; gap: 8px;`
   - `.ob-title-input`: `border: 0; background: transparent; padding: 2px 0; font-family: var(--typeface); font-size: 1.42rem; font-weight: calc(640 + var(--type-emphasis)); letter-spacing: -0.02em; color: var(--ink);` (and `:focus` keeps `background: transparent; box-shadow: none;`).
   - `.ob-tags-inline input`: borderless transparent focus with clean `--font-ui`.
   - `.ob-delete-confirm`: semantic `--error-bg`, `1px solid var(--error-edge)`, `--radius-md`, clean flex layout.
   - `.ob-format-bar`: minimal ghost buttons (`min-height: 26px; padding: 2px 7px; font-size: 0.76rem; color: var(--muted);`), hover `--hover` + `--ink`.
   - `.ob-markdown-input`: `border: 0; border-radius: 0; background: transparent; resize: none; padding: 20px 28px 56px; font-family: var(--font-ui); font-size: 0.93rem; line-height: 1.78; overscroll-behavior: contain;` (on `:focus`, `background: transparent; box-shadow: none;`); centered `max-width: 72ch` in `edit` mode.
   - `.ob-preview-pane`: `overflow-y: auto; overscroll-behavior: contain; padding: 20px 28px 56px; background: var(--paper);` (with `border-left: 1px solid var(--line)` in `split` mode via `.ob-workspace-body[data-mode="split"] .ob-source-pane { border-right: 1px solid var(--line); }`).
   - `.ob-markdown-preview`: `font-family: var(--typeface); max-width: 68ch; margin: 0 auto; font-size: 0.95rem; line-height: 1.78; text-wrap: pretty; color: var(--ink);`
   - `.ob-float-suggest`: `background: var(--glass-modal); backdrop-filter: var(--glass-blur-heavy); border: 1px solid var(--edge); border-radius: var(--radius-md); box-shadow: var(--shadow-md); overscroll-behavior: contain;`
   - `.ob-statusbar`: `height: 30px; padding: 0 18px; border-top: 1px solid var(--line); background: var(--canvas); font-size: 0.73rem; color: var(--muted); font-variant-numeric: tabular-nums;` with `.save-dot` (`6px` circle: `--ok`, `--warn` pulsing when saving, `--error` on failure).
   - Guard all hover styles with `@media (hover: hover)`.
   - Check `src/visual-refinement.css`: if any `.notes-template-menu` / `.notes-template-popover` rules clash (e.g., `right: 0` positioning or glass styles), ensure `.notes-rail-head .notes-template-popover` aligns cleanly (`left: 0` or `right: 0` without clipping off the left rail edge!).

### Verification (PowerShell 5.1 syntax: use `;` not `&&`)
Run:
- `npm run build` (must exit 0)
- `npm test` (all 238 tests must pass)
- Confirm 0 `!important` in `src/notes-library.css` and 0 visible `Obsidian`/`NeoRead` mentions in `src/notes-library.jsx` & `src/notes-library.css`.
Return concise summary of edits and build/test status.
