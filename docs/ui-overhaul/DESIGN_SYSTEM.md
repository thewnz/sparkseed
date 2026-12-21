# Sparkseed Design System & UX Overhaul Constitution (v3.0 — Luminous Atelier)

> Synthesized from `high-end-visual-design`, `better-motion`, `taste-design`, `interface-design`, `impeccable`, `better-interface`, `better-colors`, `better-layout`, `better-typography`, `better-ui`, and `better-accessibility`.

## 0. v3.0 Luminous Atelier Elevation (Applied App-Wide)

Building on v2.0's strict layout discipline, `54px` header architecture, zero `!important` hygiene, and WCAG AA legibility, **v3.0 ("Luminous Atelier · Satin Glass & Jewel Harmony")** addresses overly muted gray expanses and static transitions:
- **Rich, Luminous Dual-Accent Jewel Harmony**: Crisp, vibrant yet eye-comfortable jewel accents (`--accent`, `--accent-2`, `--ok`, `--warn`, `--info`, `--error` + `-bg`/`-edge`) across all 4 palettes (`清透`, `纸张`, `石墨`, `纯黑`) paired with soft studio top-light atmosphere (`workspace-material.css`).
- **Machined Double-Bezel Satin Depth**: Interactive cards, KPI ribbons, and focal composers use specular top-rim `--card-rim` + layered elevation (`--shadow-xs/sm/md/lg`) with strong figure-ground contrast (`--canvas` ground vs elevated `--paper` cards) and zero hollow blank voids.
- **Choreographed GPU-Safe Spring Motion**: Tactile `0.96` active press scale, `cubic-bezier(0.22, 1, 0.36, 1)` spring curves, staggered blur-to-sharp entrance reveals (`workspace-motion.css` / `workspace-motion.jsx`), subtle 6% satin-glass pointer sheen, and a 1-frame `data-theme-switching` transition guard (`main.jsx` + `styles.css`) eliminating dark/light switch flashes.

## 1. Foundational Ergonomic Principles (v2.0 → v3.0)

Sparkseed is a long-session desktop research workbench (idea dialogue, literature triage & bilingual reading, linked Markdown notes, scientific figure Studio, background research tasks). Researchers stare at this screen for hours at a time.

**Non-negotiable sensory principles:**
1. **Operate + Read First**: Chrome recedes; content, prose, evidence, PDFs, notes, and figures take center stage. Never compete with the user's thinking.
2. **Temperature Unity (Zero Clashing Hues)**: Every palette has a single coherent color temperature. No screaming electric violet (`#5548e5`) or royal blue (`#2563eb`) on warm parchment; no 7-color rainbow icon docks; no cyan/purple ambient background blobs.
3. **60 / 30 / 10 Restraint**:
   - **60%** calm ground (`--canvas`, `--paper`),
   - **30%** recessed structural chrome & secondary surfaces (`--sidebar`, `--surface-subtle`, `--hover`),
   - **10%** calibrated mineral accent (`--accent`, `--action`, `--wash`) reserved strictly for primary CTAs, active selection, and focus rings — **max 1 primary filled CTA per viewport**.
4. **Subtle Surface Layering (No Nested Boxes)**: Surfaces step by 2–4% luminance within the same base hue. Sidebars and panes separate via whisper `1px` hairlines (`--line`), not chunky double-bordered boxes or heavy drop shadows.
5. **Whisper Glass (`[data-glass="on"]`)**: When paper-glass mode is enabled, translucent blur (`blur(14px) saturate(112%)`) applies *only* to overlay chrome (topbar, command palette, dialogs, floating toasts/popovers) with crisp `1px` borders and soft neutral shadows — **never** over reading prose, **never** with rainbow `--ambient-aura` blobs, and **never** with cursor-following neon spotlight glows or click-ripple gimmicks.

---

## 2. Calibrated Color Token Architecture (WCAG AA Verified)

All stylesheets MUST consume these semantic tokens. **Hardcoded hex colors for backgrounds, text, status pills, or borders are forbidden** (except deep-space cosmic star canvas in `data-surface="stars"` and explicit PDF annotation highlight inks).

### 2.1 Surfaces & Text (4 Harmonious Palettes)

| Token | `light` (Daylight Alabaster) | `paper` (Warm Archival Xuan) | `graphite` (Calm Obsidian Slate) | `black` (Deep Midnight Ink) |
| :--- | :--- | :--- | :--- | :--- |
| `--sidebar` | `#efefec` | `#ebe4d7` | `#141518` | `#090a0d` |
| `--canvas` | `#f5f5f2` | `#f2ede3` | `#191a1e` | `#0d0e12` |
| `--paper` | `#fcfcfb` | `#faf7f0` | `#202227` | `#14151a` |
| `--surface-subtle` | `#f2f2ee` | `#eee8db` | `#1c1e23` | `#111217` |
| `--surface-elevated` | `#ffffff` | `#fdfbf6` | `#26282f` | `#191b22` |
| `--hover` | `#e9e9e4` | `#e4dccd` | `#292c34` | `#1f2129` |
| `--ink` | `#1a1b1e` | `#27221c` | `#e8e9ec` | `#ededf0` |
| `--ink-secondary` | `#44474f` | `#4a4137` | `#c1c4cc` | `#c4c6cf` |
| `--muted` | `#666a73` | `#6d6255` | `#9195a0` | `#8f929e` |
| `--line` | `rgba(26,27,30,0.08)` | `rgba(55,43,30,0.09)` | `rgba(232,233,236,0.08)` | `rgba(255,255,255,0.08)` |
| `--edge` | `rgba(26,27,30,0.14)` | `rgba(55,43,30,0.16)` | `rgba(232,233,236,0.14)` | `rgba(255,255,255,0.14)` |
| `--edge-strong` | `rgba(26,27,30,0.22)` | `rgba(55,43,30,0.25)` | `rgba(232,233,236,0.23)` | `rgba(255,255,255,0.23)` |

### 2.2 Calibrated Mineral Accents (Eye-Safe, Desaturated)

| Accent | Light / Paper `--accent` | Light / Paper `--action` | Light / Paper `--wash` | Dark `--accent` | Dark `--action` | Dark `--wash` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `iris` (Slate Indigo) | `#4a558c` (Paper: `#505784`) | `#3d4778` (Paper: `#414770`) | `#edeff7` (Paper: `#ebeaf1`) | `#9aa5e0` | `#505ca3` | `rgba(154,165,224,0.13)` |
| `blue` (Steel Cerulean) | `#2f5f91` | `#26507d` | `#ebf1f8` | `#8bb4e0` | `#326396` | `rgba(139,180,224,0.13)` |
| `jade` (Botanical Celadon) | `#236954` | `#1c5746` | `#eaf3ef` | `#7ec4ad` | `#246b56` | `rgba(126,196,173,0.13)` |
| `amber` (Burnished Ochre) | `#8c5623` | `#77471c` | `#f5eee5` | `#ddb07a` | `#945c26` | `rgba(221,176,122,0.13)` |

- `--action-ink`: `#ffffff` across all 4 accents (verified >= 6.4:1 contrast on light `--action`, >= 5.2:1 on dark `--action`).

### 2.3 Semantic Status Tokens

- Light / Paper:
  - `--ok: #256e52`, `--ok-bg: rgba(37,110,82,0.09)`, `--ok-edge: rgba(37,110,82,0.22)`
  - `--warn: #9a601b`, `--warn-bg: rgba(154,96,27,0.09)`, `--warn-edge: rgba(154,96,27,0.24)`
  - `--info: #2d648c`, `--info-bg: rgba(45,100,140,0.09)`, `--info-edge: rgba(45,100,140,0.22)`
  - `--error: #b53b3b`, `--error-bg: rgba(181,59,59,0.08)`, `--error-edge: rgba(181,59,59,0.24)`
- Graphite / Black:
  - `--ok: #6cc29f`, `--ok-bg: rgba(108,194,159,0.12)`, `--ok-edge: rgba(108,194,159,0.26)`
  - `--warn: #dfae64`, `--warn-bg: rgba(223,174,100,0.12)`, `--warn-edge: rgba(223,174,100,0.26)`
  - `--info: #7bb4de`, `--info-bg: rgba(123,180,222,0.12)`, `--info-edge: rgba(123,180,222,0.26)`
  - `--error: #e37b7b`, `--error-bg: rgba(227,123,123,0.12)`, `--error-edge: rgba(227,123,123,0.26)`

---

## 3. Typography Discipline

- **UI Chrome Font (`--font-ui`)**: `"Geist Variable", "Noto Sans SC Variable", "Segoe UI Variable", "Segoe UI", sans-serif` — ALWAYS used on topbar, dock, buttons, tabs, badges, form controls, tables, metadata, and dialogs for crisp optical legibility at 12–14px.
- **Reading & Editorial Font (`--typeface`)**: Respects user preference (`serif` = `"Noto Serif SC Variable", Georgia, serif`, `studio` = Geist/Noto Sans SC, `system` = Segoe UI). Applied selectively to editorial headings (`.launchpad-hero h1`, `.guide-hero`), conversation prose, note editor/preview prose, and literature reading/abstract panes!
- **Monospace (`--font-mono`)**: `ui-monospace, "Cascadia Code", Consolas, monospace` for paths, code, DOIs, keyboard hints, and structured spec values.
- **Scale & Floors**:
  - Root base `--type-size`: `14px` (selectable `13–18px`).
  - Minimum readable UI text: `12px` (`0.78–0.82rem`); never cram `8–10px` micro-text on primary nav!
  - Unitless line-heights: display `1.2`, headings `1.3`, UI rows `1.4`, reading prose `1.68–1.78`.
  - `font-variant-numeric: tabular-nums` on all counters, dates, scores, page numbers, and percentages.
  - `text-wrap: balance` on headings; `text-wrap: pretty` on long prose paragraphs; cap reading measure at `62–72ch` (`680–760px`).
  - Root font smoothing (`-webkit-font-smoothing: antialiased`) applied once on `:root`.

---

## 4. Spacing, Radii & Elevation Geometry

- **4px Base Grid**: `4 / 8 / 12 / 16 / 20 / 24 / 32px`.
- **Concentric Radii**:
  - `--radius-xs: 5px` (kbd, tiny tag)
  - `--radius-sm: 7px` (buttons, inputs, compact chips, list items)
  - `--radius-md: 10px` (cards, segmented pill container = `7px + 3px padding`, popovers)
  - `--radius-lg: 14px` (composer box, modals, inspector sheets, command palette)
- **Elevation Hierarchy (Shadows only for floating layers, borders for layout structure)**:
  - Flat panes / split columns: `1px solid var(--line)`, zero shadow.
  - Cards on canvas: `1px solid var(--line)`, `background: var(--paper)`, subtle `--shadow-sm` only when needed; hover shifts border to `--edge-strong` and subtle tint (NO jarring `-3px` jump!).
  - Floating popovers / dropdowns: `var(--shadow-md)` + `1px solid var(--edge)` + `overscroll-behavior: contain`.
  - Modals / Command Palette / Quick Capture: `var(--shadow-lg)` + `1px solid var(--edge)` + restrained backdrop scrim (`rgba(15, 17, 24, 0.36)` + `blur(4px)`).

---

## 5. Unified Component Primitives (Zero Conflicting Overrides)

1. **Buttons (3 clear tiers, NO `!important` war)**:
   - `.primary`: Filled `--action` / `--action-ink`, hover deepens 6% (`color-mix(in srgb, var(--action) 88%, #000)`), max 1 per view.
   - Default (secondary): `--paper` fill + `1px solid var(--edge)`, hover `--hover` + `--edge-strong`.
   - `.quiet` (tertiary/ghost): Transparent fill/border, `--muted` ink, hover `--hover` + `--ink`.
   - `.danger` / `.delete-confirm`: `--error` fill or `--error-bg` subtle destructive action.
2. **Tabs & Segmented Switchers**:
   - `.segmented-pills`: Clean recessed pill track (`--surface-subtle`, `padding: 3px`, `border-radius: 10px`, `border: 1px solid var(--line)`), active tab raises to `--paper` with `--ink` text and `1px` crisp shadow. **Never mix underline tabs with boxed tabs in the same class!**
   - `.underline-tabs` (explicit class if underline tabs are desired): Bottom `2px` hairline indicator in `--accent`.
3. **Filter Chips (`.filter-pill`)**: Compact `26px` height, `--radius-sm`, quiet hairline border, selected state uses `--wash` + `--accent` text + `color-mix(in srgb, var(--accent) 28%, var(--line))` border.
4. **Status Badges (`.status-pill`)**: Soft semantic tint (`--ok-bg`, `--warn-bg`, `--error-bg`, `--wash`) with matching readable text and hairline edge — consistent across every screen.
5. **Dialogs & Overlays**:
   - Every `<dialog>` calling `.showModal()` MUST mount via `createPortal(..., document.body)` and close cleanly on unmount.
   - All scrollable panes/modals include `overscroll-behavior: contain`.
6. **Interaction Hygiene**:
   - Wrap pointer-hover visual changes in `@media (hover: hover)` where appropriate.
   - Keyboard-accessible focus rings (`:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }`).
   - Respect `@media (prefers-reduced-motion: reduce)` and `@media (prefers-reduced-transparency: reduce)`.

---

## 6. Terminology & Brand Hygiene

- **NEVER** mention "Obsidian" or "NeoRead" in any visible UI copy, placeholders, tooltips, or documentation.
- Keep labels concise, natural Chinese research terminology ("原译对照", "双向链接", "灵感脉络", "证据核查", "科研制图").
- Every module must maintain full compatibility with existing IPC (`window.recorder`), `normalizeAppearance`, and all `test/*.test.mjs` unit tests.
