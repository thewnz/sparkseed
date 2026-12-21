# Task V3-A — Luminous Jewel Color System, Satin Glass Depth & Choreographed Motion

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Upgrade Sparkseed from overly flat gray minimalism into a **luminous, refined, tactile desktop studio** ("Luminous Atelier · Satin Glass & Jewel Harmony") with rich eye-comfortable color depth, subtle double-bezel specular rims, and Apple/Linear spring motion choreography.

### Exact Files In Scope (ONLY edit these 5 files)
1. `src/styles.css` (ONLY `:root` tokens, 4 palettes, 4 dual-tone accents, base button/input/focus/press states, `.workspace-topbar`, `.app-dock`, `.session-rail`)
2. `src/workspace-material.css` (ONLY top material tokens & subtle architectural daylight/aurora studio aura — keep `.cosmic-library` / star map rules intact!)
3. `src/workspace-motion.css` (full choreographed GPU-safe motion system)
4. `src/workspace-motion.jsx` (delicate 6% specular glass pointer sheen on cards — NO click-ripple circles!)
5. `src/visual-refinement.css` (subtle card specular rims, hover elevation polish, and silk shimmer bars — NO `!important` wars, NO 7-color rainbow dock!)

### Exact Specification

#### 1. Rich Luminous Color Architecture (`src/styles.css` lines 1-210)
Replace the flat dusty gray tokens with these calibrated, luminous, WCAG AA verified tokens:
- **`:root` (`light` — Morning Porcelain & Royal Indigo-Azure)**:
  - `--ink: #141826; --ink-secondary: #3f4659; --muted: #646c82;`
  - `--line: rgba(20, 28, 56, 0.085); --edge: rgba(20, 28, 56, 0.145); --edge-strong: rgba(20, 28, 56, 0.24);`
  - `--canvas: #f2f4fa; --paper: #ffffff; --surface-subtle: #f5f7fc; --surface-elevated: #ffffff;`
  - `--sidebar: #eaeef7; --hover: #e4e9f5;`
  - `--accent: #4f46e5; --accent-2: #0ea5e9; --action: #4338ca;`
  - `--action-grad: linear-gradient(135deg, #4f46e5 0%, #6366f1 100%);`
  - `--action-shadow: 0 4px 14px -4px rgba(79, 70, 229, 0.45), 0 1px 2px rgba(79, 70, 229, 0.24);`
  - `--action-ink: #ffffff; --wash: #eef2ff; --wash-strong: #e0e7ff;`
  - `--ok: #0f766e; --ok-bg: rgba(15, 118, 110, 0.09); --ok-edge: rgba(15, 118, 110, 0.24);`
  - `--warn: #b45309; --warn-bg: rgba(180, 83, 9, 0.09); --warn-edge: rgba(180, 83, 9, 0.25);`
  - `--info: #0369a1; --info-bg: rgba(3, 105, 161, 0.09); --info-edge: rgba(3, 105, 161, 0.24);`
  - `--error: #c8323c; --error-bg: rgba(200, 50, 60, 0.08); --error-edge: rgba(200, 50, 60, 0.24);`
  - `--card-rim: inset 0 1px 0 rgba(255, 255, 255, 0.92);`
  - `--shadow-xs: 0 1px 2px rgba(18, 25, 48, 0.05);`
  - `--shadow-sm: 0 2px 10px -2px rgba(20, 28, 56, 0.07), 0 1px 3px rgba(20, 28, 56, 0.04);`
  - `--shadow-md: 0 12px 28px -10px rgba(20, 28, 56, 0.13), 0 2px 8px rgba(20, 28, 56, 0.05);`
  - `--shadow-lg: 0 24px 56px -16px rgba(16, 22, 46, 0.20), 0 4px 14px rgba(16, 22, 46, 0.07);`
- **`:root[data-palette="paper"]` (Warm Ivory Folio & Venetian Indigo-Gold)**:
  - `--ink: #241e18; --ink-secondary: #4c4136; --muted: #706253;`
  - `--line: rgba(68, 50, 30, 0.10); --edge: rgba(68, 50, 30, 0.17); --edge-strong: rgba(68, 50, 30, 0.26);`
  - `--canvas: #f3ede1; --paper: #fffdf8; --surface-subtle: #f4eee2; --surface-elevated: #fffefa;`
  - `--sidebar: #ebe2d2; --hover: #e4d9c5;`
  - `--accent: #474d96; --accent-2: #b97828; --action: #3b4082;`
  - `--action-grad: linear-gradient(135deg, #4a509c 0%, #5b62b0 100%);`
  - `--action-shadow: 0 4px 14px -4px rgba(71, 77, 150, 0.38), 0 1px 2px rgba(71, 77, 150, 0.20);`
  - `--wash: #ececf6; --wash-strong: #e1e2f2;`
  - `--card-rim: inset 0 1px 0 rgba(255, 253, 248, 0.94);`
- **`:root:is([data-palette="graphite"], [data-palette="black"])` (Midnight Obsidian & Aurora Indigo)**:
  - `--ink: #eef0f7; --ink-secondary: #c2c7d8; --muted: #8f96ad;`
  - `--line: rgba(226, 232, 255, 0.085); --edge: rgba(226, 232, 255, 0.15); --edge-strong: rgba(226, 232, 255, 0.24);`
  - `--sidebar: #10121b; --canvas: #141722; --paper: #1b1f2e; --surface-subtle: #171b28; --surface-elevated: #22273a; --hover: #262c40;`
  - `--accent: #818cf8; --accent-2: #38bdf8; --action: #6366f1;`
  - `--action-grad: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%);`
  - `--action-shadow: 0 4px 16px -4px rgba(99, 102, 241, 0.48), 0 1px 3px rgba(0, 0, 0, 0.30);`
  - `--wash: rgba(129, 140, 248, 0.15); --wash-strong: rgba(129, 140, 248, 0.24);`
  - `--ok: #34d399; --ok-bg: rgba(52, 211, 153, 0.13); --ok-edge: rgba(52, 211, 153, 0.28);`
  - `--warn: #fbbf24; --warn-bg: rgba(251, 191, 36, 0.13); --warn-edge: rgba(251, 191, 36, 0.28);`
  - `--info: #38bdf8; --info-bg: rgba(56, 189, 248, 0.13); --info-edge: rgba(56, 189, 248, 0.28);`
  - `--error: #f87171; --error-bg: rgba(248, 113, 113, 0.13); --error-edge: rgba(248, 113, 113, 0.28);`
  - `--card-rim: inset 0 1px 0 rgba(255, 255, 255, 0.08);`
- **`:root[data-palette="black"]` (OLED Ethereal Glass)**:
  - `--sidebar: #06070b; --canvas: #090b11; --paper: #11141e; --surface-subtle: #0d1018; --surface-elevated: #171b28; --hover: #1d2232;`
- **Dual-Tone Accents (`iris`, `blue`, `jade`, `amber`)** for Light, Paper, and Dark (`graphite`/`black`), each defining `--accent`, `--accent-2`, `--action`, `--action-grad`, `--action-shadow`, `--wash`, `--wash-strong` cleanly!
- **Primary Button & Tactile Press Physics**:
  - `button.primary`: `background: var(--action-grad); border-color: color-mix(in srgb, var(--action) 85%, transparent); color: var(--action-ink); box-shadow: var(--action-shadow), inset 0 1px 0 rgba(255, 255, 255, 0.22);`
  - On `@media (hover: hover)` hover: `filter: brightness(1.06); transform: translateY(-1px); box-shadow: 0 8px 20px -6px color-mix(in srgb, var(--accent) 52%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.28);`
  - On `button:not(:disabled):active`: `transform: scale(0.96);` (exact `better-motion` press scale, `140ms ease-out` — exclude `.sidebar-resizer`, `.star-node`, `.map-stage`).
  - Trailing icon micro-nudge inside `button.primary`: `@media (hover: hover) { button.primary:hover:not(:disabled) svg:last-child { transform: translateX(2px); } }`.
- **Activity Dock & Topbar Luster**:
  - `.app-dock`: widen cleanly to `68px` (`--dock-width: 68px`), keep calm unified aesthetic where active `[aria-current="page"]` has a satin `--paper` pill, `var(--card-rim)`, subtle jewel shadow `0 4px 12px -4px color-mix(in srgb, var(--accent) 26%, transparent)`, gradient left accent bar (`linear-gradient(180deg, var(--accent), var(--accent-2))`), and crisp `--accent` icon!
  - `.dock-compose-cta`: crisp sculpted button with soft `--wash` tint and subtle jewel ring, filling smoothly to `var(--action-grad)` on hover!

#### 2. Subtle Editorial Daylight / Aurora Atmosphere (`src/workspace-material.css` + `src/visual-refinement.css`)
- In `src/workspace-material.css`, set a **refined, ultra-wide architectural top-light atmosphere** (`--ambient-aura`) that gives depth behind frosted chrome without blotchy spots:
  - Light: `radial-gradient(1100px 460px at 14% -12%, rgba(79, 70, 229, 0.085), transparent 64%), radial-gradient(880px 420px at 88% -10%, rgba(14, 165, 233, 0.065), transparent 62%)`
  - Paper: `radial-gradient(1100px 460px at 14% -12%, rgba(196, 138, 58, 0.11), transparent 64%), radial-gradient(880px 420px at 88% -10%, rgba(71, 77, 150, 0.06), transparent 62%)`
  - Graphite/Black: `radial-gradient(1100px 480px at 14% -12%, rgba(99, 102, 241, 0.16), transparent 64%), radial-gradient(880px 420px at 88% -10%, rgba(56, 189, 248, 0.09), transparent 62%)`
  - `[data-glass="off"]`: `--ambient-aura: none;`
- Apply `background-image: var(--ambient-aura);` on `.workspace:not([data-surface="stars"])` in `src/visual-refinement.css`, and give satin glass cards (`.bento-idea-card`, `.starter-bento-card`, `.paper-row`, `.studio-start-option`, `.work-job`, `.connection-card`, `.research-module-rich`) subtle `box-shadow: var(--card-rim), var(--shadow-sm);` with refined `@media (hover: hover)` spring hover (`transform: translateY(-2px); border-color: color-mix(in srgb, var(--accent) 32%, var(--edge)); box-shadow: var(--card-rim), var(--shadow-md);`).

#### 3. Choreographed GPU-Safe Motion System (`src/workspace-motion.css` + `src/workspace-motion.jsx`)
- **In `src/workspace-motion.css`**:
  - Curves: `--motion-orbit: cubic-bezier(0.22, 1, 0.36, 1); --motion-swift: cubic-bezier(0.2, 0, 0, 1);`
  - **Module View Entrances**: `.preferences, .paper-library-shell, .notes-library-shell, .research-dashboard, .studio-page:not([data-expanded="true"]), .card-library, .dossier-shell` animate with `@keyframes atelier-view-in` (`opacity: 0; transform: translateY(8px) scale(0.995);` -> `none`, `280ms var(--motion-orbit) both`).
  - **Staged Blur-to-Sharp Launchpad Choreography**:
    - `.launchpad-hero` (`360ms`, `0ms` delay), `.launchpad-pulse-strip` (`340ms`, `50ms`), `.launchpad-stage .capture` (`380ms`, `90ms`), `.launchpad-starters-grid > .starter-bento-card` (`340ms`, staggered `130ms + idx*40ms`), `.launchpad-recent-strip` (`360ms`, `240ms`). Keyframe: `from { opacity: 0; filter: blur(4px); transform: translateY(10px); } to { opacity: 1; filter: blur(0); transform: none; }`.
  - **Staggered Card Entrances** (`320ms var(--motion-orbit) backwards`, `36ms` stagger for first 6 items): `.library-grid > .bento-idea-card`, `.paper-rows > .paper-row`, `.studio-bento-grid > .studio-start-option`, `.work-list > .work-job`, `.connection-grid > .connection-card`, `.notes-list > .note-list-item`.
  - **Side Drawer Slide-In**: `.dialogue-side-dock, .library-inspector-pane, .paper-detail-panel, .ob-inspector` (`@keyframes atelier-drawer-in`: `from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; }`, `260ms var(--motion-orbit) both`).
  - **Modal & Popover Spring Reveal**: `:is(.command-palette-dialog, .studio-dialog, .star-preferences, .research-warning)[open], .quick-capture-sheet` (`from { opacity: 0; transform: translateY(10px) scale(0.975); } to { opacity: 1; transform: none; }`, `260ms var(--motion-orbit) both`).
  - **Silk Shimmer Sweep** on `.active-thinking-bar, .neo-progress-bar` (`linear-gradient(90deg, transparent, color-mix(in srgb, var(--accent) 14%, transparent), transparent)` gliding smoothly across!).
  - **Delicate Specular Pointer Sheen (`::before`)** on `.bento-idea-card, .starter-bento-card, .studio-start-option, .work-job, .connection-card, .research-module-rich, .library-kpi-tile` at **delicate 6% opacity** (`color-mix(in srgb, var(--accent) 7%, transparent)`), `transition: opacity 220ms ease`.
  - **Dock & Button Micro-Interactions**: `.dock-item .dock-icon-frame svg { transition: transform 180ms var(--motion-orbit); }` with hover `translateY(-1.5px)`.
  - **Reduced-Motion Guard**: Everything gated inside `@media (prefers-reduced-motion: no-preference)`; under `reduce`, clean opacity cross-fade only.
- **In `src/workspace-motion.jsx`**:
  - Restore ONLY the lightweight rAF pointer-coordinate tracker (`--pointer-x`, `--pointer-y`, `data-pointer-lit`) gated on `(prefers-reduced-motion: reduce)` and `(hover: hover) and (pointer: fine)` for cards (`.bento-idea-card, .starter-bento-card, .studio-start-option, .work-job, .connection-card, .research-module-rich, .library-kpi-tile`). Do NOT add click-ripple rings!

### Execution & Fast Verification Rules
- Stay strictly inside the 5 listed files; do NOT create temporary scripts.
- Run ONLY `npm run build` (PowerShell 5.1 syntax) to confirm clean compile.
- Return a concise summary of changes and `npm run build` status.
