# Task W2-A — Fix Screen 5 (`笔记库` Notes Vault) Layout & Text-Box Flaws

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Fix every concrete layout, clipping, wrapping, and text-box defect found during hostile `1440x900` & `1280x760` inspection of Screen 5 (`src/notes-library.jsx`, `src/notes-library.css`).

### Exact Files In Scope (ONLY edit these 2 files)
1. `src/notes-library.jsx`
2. `src/notes-library.css`

### Exact Fixes Required
1. **Tab Bar Overflow Clipping & Pinned `+ 新建笔记` Button (`src/notes-library.jsx` + `src/notes-library.css`)**:
   - In `.ob-tabbar`, keep the tabs strip inside a flex container with `min-width: 0; flex: 1 1 auto; overflow-x: auto; scrollbar-width: none;` (hide ugly native horizontal scrollbar via `scrollbar-width: none;` and `::-webkit-scrollbar { display: none; }`).
   - Allow individual `.ob-tab` items to shrink gracefully (`min-width: 88px; max-width: 180px; flex: 0 1 auto;`) with title `overflow: hidden; text-overflow: ellipsis; white-space: nowrap;` and close `×` `flex: 0 0 auto;`.
   - Pin the `+ 新建笔记` button **outside** the scrollable `.ob-tabs` strip as a direct `flex: none;` sibling in `.ob-tabbar` so opening 3+ tabs NEVER clips `+ 新建笔记` offscreen!
2. **Left Rail Search Row + Clean Card Excerpts (`src/notes-library.jsx` + `src/notes-library.css`)**:
   - In `.notes-rail`, put the search input on its own **full-width row** above the filter/sort row so the search placeholder never truncates inside `127px`!
   - Strip raw Markdown tokens (`^#{1,6}\s+`, `^\d+\.\s+`, `^[-*]\s+\[[ xX]\]\s+`, `\[\[([^\]|]+)(?:\|([^\]]+))?\]\]` -> label, `[!...]`) when generating the 2-line note card snippet so cards read cleanly without raw `1. ` or broken `[[` fragments.
3. **Hanging Indent on Task Checkboxes in Preview (`src/notes-library.css`)**:
   - Style task list items (`.ob-preview li:has(> input[type="checkbox"]), .ob-task-item`) with `display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 8px; align-items: start; list-style: none; padding-left: 0;` so wrapped 2nd lines align neatly beneath the text column rather than under the checkbox.
4. **Split-Mode Table Scrolling & Fenced Code Language Badge (`src/notes-library.css`)**:
   - Wrap preview tables cleanly (`overflow-x: auto; display: block; max-width: 100%;` on `.ob-preview table` or its wrapper) with `th, td { min-width: 72px; white-space: normal; }` so 4-column tables in narrow Split mode never crush the last column to `46px`!
   - Give `.ob-preview pre` subtle clean padding (`padding: 12px 14px; overflow-x: auto; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--surface-subtle);`) and if a code language badge/class exists, style it cleanly rather than blending into code text.
5. **Editor Metadata Row Balance (`src/notes-library.css`)**:
   - Give the linked-conversation pill button (`flex: 1 1 auto; min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`) breathing room while shrinking the empty tag input (`flex: 0 1 170px; min-width: 110px;`) so the conversation title stops truncating prematurely at 50% width!
6. **Inspector Per-Note Pin & Soft Backlinks Empty State (`src/notes-library.jsx` + `src/notes-library.css`)**:
   - In the right `.ob-inspector` `属性` tab, replace the vault-wide `"知识库置顶: X 篇置顶中"` row with a per-note status/action (`置顶状态`: `已置顶` / `未置顶` with a compact toggle button if handler exists in `notes-library.jsx`).
   - Soften the `双链` empty state (`反向链接 · 0`) with a subtle dashed container (`border: 1px dashed var(--edge); border-radius: var(--radius-sm); padding: 14px 12px; background: var(--surface-subtle);`) explaining `在笔记中输入 [[笔记名]] 即可建立双向链接。`.
7. **Template Popover Separation (`src/notes-library.css`)**:
   - Anchor `.notes-template-popover` cleanly below its trigger (`margin-top: 6px;` or `top: calc(100% + 6px);`) with crisp elevation (`box-shadow: var(--shadow-lg); border: 1px solid var(--edge);`).

### Guardrails & Fast Verification
- ZERO `!important` additions.
- ZERO `"Obsidian"` or `"NeoRead"` strings.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
