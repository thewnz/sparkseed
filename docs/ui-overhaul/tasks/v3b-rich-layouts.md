# Task V3-B — Rich Sculpted Layouts, Visual Density & Theme-Switch Guard

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Eliminate the "too empty / hollow" feeling on Launchpad, Active Conversation, and Idea Library by adding high-value research context anchors, sculpted double-bezel cards, harmonized jewel accents, and a 1-frame theme-switch transition guard.

### Exact Files In Scope (ONLY edit these 3 files)
1. `src/main.jsx`
2. `src/idea-library.jsx`
3. `src/styles.css`

### Exact Specification

#### 1. Instant Crisp Theme-Switch Guard (`src/main.jsx` + `src/styles.css`)
- In `src/main.jsx` inside `App()`'s `apply(next)` function (around line 1492):
  - Before writing `document.documentElement.dataset.palette = next.palette`, check `const prevPalette = document.documentElement.dataset.palette;`.
  - If `prevPalette && prevPalette !== next.palette`, set `document.documentElement.dataset.themeSwitching = 'true';`, apply all dataset updates, force layout flush with `void document.documentElement.offsetHeight;`, and remove on next animation frame: `requestAnimationFrame(() => { delete document.documentElement.dataset.themeSwitching; });`.
- In `src/styles.css` (near the top right after base `:root` palette declarations):
  - Add the single system-level theme-switching guard:
    ```css
    :root[data-theme-switching="true"] *,
    :root[data-theme-switching="true"] *::before,
    :root[data-theme-switching="true"] *::after {
      transition: none !important;
    }
    ```
  - Do NOT add `!important` anywhere else in `src/styles.css`.

#### 2. Launchpad — Rich Luminous Focal Stage (`src/main.jsx` + `src/styles.css`)
- Directly beneath `.launchpad-hero` (before `<IdeaComposer ... />`), add a **Research Pulse Bar (`.launchpad-pulse-strip`)** displaying 4 sleek, live, clickable workspace telemetry pills (`tabular-nums`):
  - Pill 1 (`data-tone="iris"`): `<Icon name="library" />` + `灵感` + `<strong>{ideas.length}</strong>` -> `onClick={() => openWorkspacePage('library')}`
  - Pill 2 (`data-tone="sky"`): `<Icon name="papers" />` + `文献` + `<strong>{counts.papers || 0}</strong>` -> `onClick={() => openWorkspacePage('papers')}`
  - Pill 3 (`data-tone="jade"`): `<Icon name="notes" />` + `笔记` + `<strong>{counts.notes || 0}</strong>` -> `onClick={() => openWorkspacePage('notes')}`
  - Pill 4 (`data-tone={counts.attention > 0 ? 'amber' : 'iris'}`): `<Icon name="tasks" />` + `{counts.attention > 0 ? '待确认任务' : '后台任务'}` + `<strong>{counts.attention > 0 ? counts.attention : (counts.tasks || 0)}</strong>` -> `onClick={() => openWorkspacePage('tasks')}`
- In `.launchpad-starters-grid` (`src/main.jsx`), pass `data-tone={['iris', 'sky', 'jade', 'amber'][idx % 4]}` on each `.starter-bento-card` button so the 4 starter icon wells display harmonized jewel tones (`--accent`/`--wash`, `--info`/`--info-bg`, `--ok`/`--ok-bg`, `--warn`/`--warn-bg`) instead of monochrome gray.
- Upgrade `.launchpad-recent-pills` (`src/main.jsx`) into a sculpted **2-column `.launchpad-recent-grid`** of rich resume cards (`.recent-spark-card`, showing up to 4 recent ideas):
  - Top row (`.recent-spark-head`): `<Icon name={row.pinned_at ? 'pin' : 'discussion'} />`, `<strong>{title(row)}</strong>`, and status pill `<span className="recent-spark-status" data-status={ideaDisplayStatus(row)}>{labels[ideaDisplayStatus(row)] || '思辨中'}</span>`
  - Bottom meta row (`.recent-spark-meta`): 1-line snippet or linked paper source (`row.paper || (row.summary || row.body || '').replace(/\s+/g, ' ').slice(0, 56)`), plus date badge (`dates(row)?.updated || dates(row)?.created || ''`) in `tabular-nums`.
- In `src/styles.css`, style these Launchpad upgrades cleanly:
  - `.launchpad-stage` gets `position: relative;` and a subtle studio ambient top halo (`::before` soft radial gradient using `var(--accent)` 7% and `var(--accent-2)` 5%, `pointer-events: none; z-index: 0;`), with children `position: relative; z-index: 1;`.
  - `.launchpad-pulse-strip`: centered horizontal flex row (`display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 14px auto 18px; max-width: 720px;`). Each `.launchpad-pulse-pill` is a tactile sculpted satin-glass chip (`border-radius: 999px; padding: 5px 12px; min-height: 32px; background: var(--paper); border: 1px solid var(--line); box-shadow: var(--card-rim), var(--shadow-xs); font-size: max(12px, 0.82rem); display: inline-flex; align-items: center; gap: 6px; color: var(--muted);`) with colored icon via `[data-tone]` and crisp `strong { color: var(--ink); font-variant-numeric: tabular-nums; font-weight: 650; }`.
  - `.launchpad-stage .studio-composer-box`: machined Double-Bezel sculpted ring (`box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 5%, var(--surface-subtle)), var(--card-rim), var(--shadow-md);`), deepening smoothly on `:focus-within` to `box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 15%, transparent), var(--card-rim), var(--shadow-lg); border-color: color-mix(in srgb, var(--accent) 52%, var(--edge));`.
  - `.starter-bento-card[data-tone="iris"|"sky"|"jade"|"amber"] .starter-card-icon` uses harmonized jewel icon well tint + crisp icon color.
  - `.launchpad-recent-grid`: `display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;` (collapsing to 1 column under `@container workspace (max-width: 680px)`). Each `.recent-spark-card` is a crisp double-bezel interactive card (`padding: 12px 14px; border-radius: var(--radius-md); background: var(--paper); border: 1px solid var(--line); box-shadow: var(--card-rim), var(--shadow-xs); display: grid; gap: 6px; text-align: left;`) with hover elevation (`transform: translateY(-2px); border-color: color-mix(in srgb, var(--accent) 34%, var(--edge)); box-shadow: var(--card-rim), var(--shadow-md);`).

#### 3. Active Conversation Stage Warmth & Anchor (`src/main.jsx` + `src/styles.css`)
- In `src/main.jsx` inside `Message` (around line 304), render a subtle 20px circular Sparkseed accent crest `<span className="agent-crest" aria-hidden="true"><Icon name="stars" /></span>` inside `.message-role-badge[data-agent="true"]` right before the role text so assistant replies feel anchored and editorial.
- In `src/styles.css`:
  - `.chat-feed`: subtle top dimensional wash (`background: linear-gradient(180deg, color-mix(in srgb, var(--canvas) 45%, var(--paper)) 0%, var(--paper) 140px);`).
  - `.message.user-message .message-card`: jewel-tinted luminous surface (`background: color-mix(in srgb, var(--wash) 76%, var(--paper)); border-color: color-mix(in srgb, var(--accent) 22%, var(--line)); box-shadow: var(--card-rim), var(--shadow-xs);`).
  - `.agent-crest`: `width: 20px; height: 20px; border-radius: 50%; display: inline-grid; place-items: center; background: var(--wash); color: var(--accent); border: 1px solid color-mix(in srgb, var(--accent) 20%, transparent);` with `svg { width: 11px; height: 11px; }`.
  - `.socratic-card`: crisp double-bezel elevation (`background: linear-gradient(180deg, color-mix(in srgb, var(--wash) 34%, var(--paper)), var(--surface-subtle)); border-color: color-mix(in srgb, var(--accent) 20%, var(--line)); box-shadow: var(--card-rim), var(--shadow-sm);`).

#### 4. Idea Library — Clickable 4-Metric KPI Ribbon (`src/idea-library.jsx` + `src/styles.css`)
- Inside `.library-main-stage` (directly above `.library-grid` / `.library-compact-table`, whenever `ideas.length > 0`), render `<div className="library-kpi-ribbon" role="group" aria-label="灵感库概览指标">` with 4 horizontal clickable KPI tiles using the existing `stats` memo (`stats.highPotential`, `stats.waiting`, `stats.synthesized`) and `quickFilter`/`setQuickFilter`:
  - Tile 1 (`data-tone="accent"`): `<Icon name="library" />`, label `全部灵感`, value `{ideas.length}`, `aria-pressed={quickFilter === 'all'}`, `onClick={() => setQuickFilter('all')}`
  - Tile 2 (`data-tone="ok"`): `<Icon name="stars" />`, label `高潜突破 (≥4分)`, value `{stats.highPotential}`, `aria-pressed={quickFilter === 'high'}`, `onClick={() => setQuickFilter(quickFilter === 'high' ? 'all' : 'high')}`
  - Tile 3 (`data-tone="warn"`): `<Icon name="discussion" />`, label `待推进追问`, value `{stats.waiting}`, `aria-pressed={quickFilter === 'waiting'}`, `onClick={() => setQuickFilter(quickFilter === 'waiting' ? 'all' : 'waiting')}`
  - Tile 4 (`data-tone="info"`): `<Icon name="check" />`, label `已沉淀综述`, value `{stats.synthesized}`, `aria-pressed={quickFilter === 'synthesized'}`, `onClick={() => setQuickFilter(quickFilter === 'synthesized' ? 'all' : 'synthesized')}`
- In `src/styles.css`, style `.library-kpi-ribbon` as a 4-column responsive grid (`display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; padding: 14px clamp(16px, 2.4cqw, 24px) 2px;`, wrapping to 2 columns below `760px`). Style `.library-kpi-tile` as a sleek horizontal double-bezel button (`display: flex; align-items: center; gap: 11px; padding: 10px 13px; border-radius: var(--radius-md); background: var(--paper); border: 1px solid var(--line); box-shadow: var(--card-rim), var(--shadow-xs); text-align: left;`) with a 34px tinted `.library-kpi-icon` well, crisp `strong` value (`font-size: 1.15rem; font-variant-numeric: tabular-nums; line-height: 1.1;`), and `small` label (`color: var(--muted); font-size: max(12px, 0.78rem);`). Highlight `[aria-pressed="true"]` cleanly with `--wash` surface + `--accent` rim!

### Guardrails & Fast Verification
- Preserve ALL existing tests, accessibility attributes, `createPortal(..., document.body)` dialogs, and zero `"Obsidian"` / `"NeoRead"` strings.
- Run ONLY `npm run build` to verify compilation.
- Return a concise summary of changes and build exit code.
