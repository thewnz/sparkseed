# Task W1-Styles — Complete `src/styles.css` Fixes for Screens 1–3 (W1-A + W1-B)

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
The JSX & local CSS edits for Screens 1–3 (`workspace-motion.css`, `main.jsx`, `command-palette.jsx`, `research-work.jsx`, `evidence.jsx`, `evidence.css`, `idea-library.jsx`, `workspace-material.css`) are already complete. Apply ALL corresponding **`src/styles.css`** fixes cleanly in this single file.

### Exact File In Scope (ONLY edit this 1 file)
1. `src/styles.css`

### Exact CSS Fixes Required

#### A. Screen 1 — Launchpad, Quick Capture, Ctrl+K & SessionRail
1. **Launchpad Vertical Balance & Axis Alignment**:
   - Center `.launchpad-hero` (`text-align: center; align-items: center;`) so `.launchpad-hero` and `.launchpad-pulse-strip` share the exact same vertical center axis.
   - Change `.launchpad-recent-grid` from `grid-template-columns: repeat(2, minmax(0, 1fr));` to `grid-template-columns: repeat(auto-fit, minmax(min(100%, 206px), 1fr));` so 3 recent cards span a balanced 3-column single row with zero orphan blank slot!
   - Add a `@media (max-height: 820px)` block tightening `.launchpad-stage` vertical padding (`padding-block: 16px 20px; gap: 14px;`), `.launchpad-pulse-strip` margins (`margin: 8px auto 10px;`), and `.launchpad-stage .studio-composer-box textarea` (`min-height: 54px;`) so all Launchpad sections sit cleanly above the `760px` fold!
2. **SessionRail No Orphan CJK Char**:
   - Increase `--session-rail-width` default (around `:root` or `.workspace`) from `242px` to `258px` and refine `.session-card` inline padding (`padding: 9px 10px;`) so Chinese titles wrap cleanly without single-char orphans.
3. **Quick Capture (`快记`) Modal**:
   - Change `.spotlight-capture-overlay` from `inset: max(42px, var(--caption-height)) 0 0 0; z-index: 40;` to `inset: 0; z-index: 70;` so the entire viewport including the top `42px` header dims seamlessly!
   - Style `.quick-capture-sheet button:disabled` (`border: 1px solid var(--line); background: var(--surface-subtle); color: var(--muted); opacity: 0.6;`) so disabled `仅保存` clearly reads as a subdued pill button instead of bare grey text.
   - Keep `.quick-capture-sheet .studio-composer-box` flat and crisp (`border: 1px solid var(--line); background: var(--surface-subtle); box-shadow: none;`).
4. **`Ctrl+K` Command Palette Compact Height**:
   - Update `.command-palette-dialog` height from `560px` (or `min(560px, ...)`) to `height: min(456px, 78vh);` so the right preview pane feels balanced with zero hollow 65% void.

#### B. Screen 2 — Conversation, Composer, Socratic Card, Drawers & Notebook
5. **Prevent Right Drawer Overflow @ `1280x760`**:
   - Ensure `.dialogue-layout` (when right dock is open) uses `grid-template-columns: minmax(0, 1fr) clamp(310px, 28cqw, 364px);` (and `min-width: 0; overflow: hidden;`) and `.dialogue-side-dock` uses `width: 100%; max-width: 100%; box-sizing: border-box;` so opening `研究` / `证据` / `随手记` NEVER overflows past `1280px`!
6. **Compact Reply Composer (No Clipping Socratic Card @ `760px`)**:
   - Inside active conversation (`.chat-composer` / `.dialogue-main .studio-composer-box`), keep textarea compact (`min-height: 44px; padding: 8px 12px 4px;`) and composer footer tight (`padding: 5px 10px 7px;`), and ensure `.chat-feed` has comfortable bottom breathing room (`padding-bottom: 24px;`) so `.socratic-card` options are never clipped by the composer!
7. **Flatten Nested Boxes in User Message Bubble & Right `研究` Drawer**:
   - Inside `.message.user-message .message-card`, style quoted paper excerpts (`.user-quote` / `blockquote`) with `border: 0; border-left: 2.5px solid var(--accent); background: color-mix(in srgb, var(--paper) 65%, transparent); border-radius: 0 var(--radius-xs) var(--radius-xs) 0; padding: 6px 10px;` instead of a full 4-sided nested border box.
   - Inside `.dialogue-side-dock .work-job`, keep ONE crisp outer border (`border: 1px solid var(--line); background: var(--surface-subtle); border-radius: var(--radius-md); padding: 11px 12px;`) and flatten inner prompt/option sub-containers (`background: var(--paper); border-color: color-mix(in srgb, var(--line) 80%, transparent); box-shadow: none;`). Keep `.work-job-head` actions aligned cleanly on one row without forcing `删除` onto an orphan second line!
8. **2-Column Balanced Socratic Options**:
   - In `.socratic-card fieldset` (or `.socratic-options`), use `display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px;` for options, with custom-input option (`label.choice:last-of-type`, `.custom-choice-answer`, `.socratic-custom-row`) spanning `grid-column: 1 / -1;` (collapsing to `1fr` under `@container chat-col (max-width: 560px)`).
9. **`随手记` Toolbar Controls Polish**:
   - Style `<select>` and `<input type="color">` inside `.notebook-toolbar` / `.note-toolbar` cleanly (`select { height: 28px; min-height: 28px; padding: 2px 22px 2px 8px; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--surface-subtle); font-size: 0.76rem; }`, `input[type="color"] { width: 22px; height: 22px; padding: 1px; border-radius: 50%; border: 1px solid var(--edge); background: var(--paper); cursor: pointer; }`).

#### C. Screen 3 — Idea Library (`画廊`, `清单`, `档案页`)
10. **Fix `.library-kpi-ribbon` 19px Misalignment**:
    - Change `.library-kpi-ribbon` padding/margin from `padding: 14px clamp(16px, 2.4cqw, 24px) 2px; margin: -16px calc(-1 * clamp(16px, 2.4cqw, 24px)) 12px;` to **`padding: 0; margin: 0 0 14px;`** so left & right edges match `.library-grid` pixel-for-pixel at every width!
11. **Fix `画廊` 3-Card Symmetry & Natural Card Heights**:
    - Change `.library-grid` from `grid-template-columns: repeat(auto-fill, minmax(min(100%, 304px), 1fr)); grid-auto-rows: 1fr;` to **`grid-template-columns: repeat(auto-fit, minmax(min(100%, 316px), 1fr)); grid-auto-rows: auto; align-items: stretch;`** and give `.bento-idea-card { min-height: 158px; }` so 3 cards fill `1440px` evenly with zero empty 4th column and zero hollow 65px gaps inside shorter cards!
12. **Fix `清单` Invisible `操作` Column**:
    - Ensure `.compact-idea-actions` has resting `opacity: 0.72;` (ramping to `1` on row `:hover` or `:focus-within`, NEVER `opacity: 0` invisible!) and tighten `.compact-score` pip-to-value gap (`gap: 6px;`).
13. **Fix `档案页` Right Column Alignment & Inline Score Label**:
    - Ensure `.dossier-grid` / `.dossier-columns` aligns both columns cleanly at top (`align-items: start;`) with zero extra top offset on the right `研究工作` column, and style `.score-axis-value` (inline descriptive score label next to `1–5` pills) cleanly in `font-size: max(12px, 0.78rem); color: var(--muted); white-space: nowrap;`.

### Guardrails & Fast Verification
- ZERO `!important` additions anywhere in `src/styles.css`.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
