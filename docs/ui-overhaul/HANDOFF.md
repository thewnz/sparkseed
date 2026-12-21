# Sparkseed UI/UX Deep Overhaul — Clean Context Handoff Ledger

> **Working Directory**: `c:\Users\lenovo\Desktop\移植\sparkseed`  
> **Live Preview**: `http://localhost:5173/preview-app.html` (Vite dev server)  
> **Design Constitution**: `docs/ui-overhaul/DESIGN_SYSTEM.md` & `.interface-design/system.md`

## Workflow Rule (Strict Clean-Handoff Protocol)
Each module is overhauled as one complete vertical slice (all screens, sub-panels, dialogs, states, UX interaction logic, and visual styling) by a clean-context worker briefed only on `DESIGN_SYSTEM.md`, this `HANDOFF.md`, and the module's exact files. Before marking any module `DONE`:
1. Code & CSS refactor complete (zero legacy `!important` conflicts, zero hardcoded glaring hexes, UX logic simplified & coherent).
2. `npm run build` passes cleanly.
3. `npm test` passes (all tests green).
4. Live rendered browser audit (`preview-app.html`) across Light/Paper/Graphite palettes confirms visual harmony, zero overlap/clipping, clear hierarchy, and smooth interactive flow.
5. Local git commit recorded for the module and this ledger updated for clean handoff to the next module.

---

## Module Status Board

| # | Module | Scope Files | Status | Commit | Notes |
| :---: | :--- | :--- | :---: | :---: | :--- |
| **M0** | Global Design System, Color Tokens & App Shell | `styles.css` (tokens/shell/modals), `visual-refinement.css`, `workspace-material.css`, `workspace-motion.css`, `workspace-motion.jsx`, `sidebar.jsx`, `command-palette.jsx`, `startup-splash.css`, `main.jsx` (shell/topbar) | `DONE` | `b56cecb` | Verified 238/238 tests + live browser QA (Light/Paper/Graphite/Collapse/Ctrl+K) |
| **M1** | Conversation, Launchpad, Quick Capture, Inquiry, Evidence & Research Work | `main.jsx` (composer/launchpad/chat/quick-capture), `question.jsx`, `evidence.jsx`, `evidence.css`, `research-work.jsx`, `notebook.jsx`, `idea-record-actions.jsx`, `styles.css` (chat/launchpad/composer) | `DONE` | `dff6f35` | Verified 238/238 tests + live browser QA (54px aligned split headers, keycaps 1-4/+, Light/Paper/Graphite) |
| **M2** | Idea Library, Gallery/List/Dossier & Cosmic Star Map | `idea-library.jsx`, `idea-star-map.jsx`, `star-preferences.jsx`, `space-background.jsx`, `universe.css`, `workspace-material.css` (cosmic HUD), `styles.css` (library/dossier) | `DONE` | `7f88138` | Verified 238/238 tests + live browser QA (Gallery equal-height cards, List, Dossier, Cosmic Star Map HUD + Preferences) |
| **M3** | Literature Library, 6-Source Search, Bilingual PDF Reader & Reading Desk | `paper-library.jsx`, `paper-library.css`, `paper-sidebar.jsx`, `paper-search.jsx`, `paper-search.css`, `paper-details.jsx`, `paper-detail-panel.jsx`, `paper-compare.jsx`, `paper-annotations.jsx`, `paper-note.jsx`, `paper-rating.jsx`, `bilingual-reader.jsx`, `pdf-reader.jsx`, `reader.css`, `desk.css`, `desk-triage.jsx`, `desk-understand.jsx`, `desk-quiz.jsx` | `DONE` | `7d94499` | Verified 238/238 tests + live browser QA (54px command/desk bars, 0 `!important`, 3-pane fit, Chinese parallel prose, tab isolation) |
| **M4** | Linked Markdown Notes Vault | `notes-library.jsx`, `notes-library.css`, `note-html.mjs` | `DONE` | `a3312de` | Executed by Codex (`gpt-6.3-astra`/medium) from M4 spec; verified 238/238 tests + live browser QA (3-pane 54px aligned headers, 0 `!important`, 0 forbidden brands) |
| **M5 + V3** | Studio v4 Workbench + V3.0 Luminous Atelier Aesthetic & Motion Elevation | `studio.jsx`, `studio.css`, `scientific-figure.jsx`, `figure-concept.jsx`, `styles.css`, `workspace-material.css`, `workspace-motion.css`, `workspace-motion.jsx`, `visual-refinement.css`, `main.jsx`, `idea-library.jsx` | `DONE` | pending | Verified 238/238 tests + live browser QA across Light/Paper/Graphite/Black (0 `!important` in studio.css, jewel palette + double-bezel depth + GPU spring motion + 1-frame theme guard + Launchpad/Library density + all 6 Studio fixes) |
| **M6** | Background Task Dashboard & Research Profile (Memory/Soul) | `research-dashboard.jsx`, `research-profile.jsx`, `research-task-delete.jsx`, `styles.css` (dashboard/profile), `visual-refinement.css` | `IN_PROGRESS` | — | Active clean-context handoff (Antigravity Design → Codex `gpt-6.3-astra`/medium Execute) |
| **M7** | Settings, Agent/CLI Providers, Skills, Tools, Automation & User Guide | `preferences.jsx`, `skill-settings.jsx`, `research-tools.jsx`, `automation-settings.jsx`, `user-guide.jsx`, `user-guide.css`, `guide-demo.jsx`, `guide-demo.css`, `styles.css` (preferences) | `PENDING` | — | + Full End-to-End Acceptance |

---

## Completed Module Handoff Logs

### M0 — Global Design System, Color Tokens & App Shell (`DONE`)
- **Visual & Color Architecture**:
  - Replaced glaring neon purple (`#5548e5`) & electric royal blue (`#2563eb`) defaults with calm WCAG AA mineral palettes across all 4 themes (`light` Daylight Alabaster, `paper` Warm Archival Xuan, `graphite` Obsidian Slate, `black` Deep Midnight Ink) and 4 desaturated accents (`iris`, `blue`, `jade`, `amber`).
  - Separated `--font-ui` (Geist / Noto Sans SC for crisp chrome/buttons/tabs/badges) from `--typeface` (user-selectable serif/studio/system for reading & prose).
  - Stripped multi-color `--ambient-aura` background blobs, cursor-following neon spotlights, click-ripple rings, `-2px/-3px` card hover jumps, and the 7-color rainbow Activity Dock.
  - Eliminated conflicting `!important` wars in `visual-refinement.css` and unified `.segmented-pills`, `.filter-pill`, `.status-pill`, and `.search-input-box`.
- **Shell & UX Fixes**:
  - Widened left Activity Dock to `64px` with readable `0.72rem` labels and calm monochrome active state; fixed critical collapsed-dock CSS Grid bug (`data-nav-collapsed="true"` now expands `.workspace-stage` cleanly via `grid-column: 1 / -1`).
  - Balanced 42px Top Command Bar with Quick Capture (`快记`) and 1-click theme cycle (`清透/纸张/石墨/纯黑`).
  - Removed duplicate primary filled `新建` CTA from `SessionRail` (demoted to quiet accent button) and optically aligned session status dots to line 1 of wrapped titles.
  - Added `overscroll-behavior: contain` and concentric radii (`5/7/10/14px`) to `CommandPalette`, `SessionRail`, and dialogs.
- **Verification**: `npm run build` OK; `npm test` **238/238 passed**; live browser QA verified Light/Paper/Graphite palettes, Command Palette, dock collapse/restore, and zero console errors.
- **Contract for M1**: Reuse `--surface-subtle`, `--paper`, `--canvas`, `--ink-secondary`, `--ok/warn/info/error` + `-bg/-edge`, `--radius-sm/md/lg`, `--shadow-xs/sm/md/lg`, and `--typeface` on reading prose. Keep max 1 primary filled CTA per viewport and zero `!important` wars.

### M1 — Conversation, Launchpad, Quick Capture, Inquiry, Evidence & Research Work (`DONE`)
- **Launchpad & Composer**: Centered editorial layout (`740px` measure), quiet `.launchpad-kicker`, grounded composer (`--radius-lg`, `--shadow-sm`), non-wrapping concise toolbar tools, calm 2×2 `.starter-bento-card` grid, and unobtrusive recent strip.
- **Conversation & Socratic Inquiry**: Streamlined single-row `54px` `.research-chat-header` (stays single-row even with right split dock open via `@container chat-col`), open `--paper` agent prose with `--typeface` (`1.72` line-height), right-aligned `--surface-subtle` user bubbles, unclipped initial scroll, smart-flipping `.feed-selection-popover`, and `Question` numeric keycaps (`1–4` + `+`) matching `按 1–N 键勾选` 1-to-1.
- **Unified Right Split Dock**: Standardized `54px` `.workbench-pane-header` across `ResearchPanel`, `EvidencePanel`, and `Notebook` (aligning seamlessly with `.research-chat-header`), unified `overscroll-behavior: contain`, eliminated duplicate `研究工作` heading in docked mode, replaced all hardcoded hexes in `evidence.css` with semantic tokens, and polished Quick Capture + `DeleteIdeaDialog` (portal-safe).
- **Verification**: `npm run build` OK; `npm test` **238/238 passed**; live browser QA verified all screens, drawers, dialogs, and Light/Paper/Graphite palettes with 0 console/network errors.
- **Contract for M2**: Keep Idea Library cards/list/dossier aligned with `--canvas`/`--paper`/`--surface-subtle` calm elevation (zero hover jumps, zero nested card soup, clean `54px` headers), and ensure Cosmic Star Map (`data-surface="stars"`) HUD pills/inspector/preferences dialog feel refined, legible, and harmonized without harsh neon glows.

### M2 — Idea Library, Gallery/List/Dossier & Cosmic Star Map (`DONE`)
- **Command Bar & Filter Strip**: Flush `54px` `.library-command-bar` (`灵感库` + count + concentric `.segmented-pills` view switcher + single primary `新建灵感` CTA) + compact single-row `.library-findbar` with search clear, filter pills, and sort control.
- **Gallery & Master-Detail Inspector**: Equal-height calm `--paper` cards on `--canvas` (`grid-auto-rows: 1fr`), 3-axis `ScorePips`, zero hover jumps, independently scrolling `360px` `.library-inspector-pane` with `overscroll-behavior: contain` and clear `继续对话` / `完整档案` footer actions.
- **Compact List & 2-Column Dossier**: Aligned CSS Grid table (`灵感与来源 | 状态 | 可用度 | 记录时间 | 操作`) with container-query collapse when inspector opens; sticky `54px` `.dossier-topbar`, `--typeface` archival prose, hairline-divided 2-column analysis/rating/thread-replay/`ResearchPanel` layout.
- **Cosmic Star Map & Preferences**: Scoped dark-observatory glass HUD (`--star-glass`, muted slate-indigo active pills), flush `34px` single-line star locator `<select>`, zero inspector/zoom overlap, and portal-safe `.star-preferences` dark modal.
- **Verification**: `npm run build` OK; `npm test` **238/238 passed**; live browser QA verified Gallery, List, Dossier, Star Map, Star Preferences, and Light/Paper/Graphite palettes with 0 console/network errors.
- **Contract for M3**: Keep Literature Library, 6-Source Search, Bilingual PDF Reader, and Reading Desk strictly tokenized (zero glaring colors, zero "NeoRead"/"Obsidian" copy, collapsible sidebars intact, `54px` topbar rhythm, crisp reading ergonomics on PDF + parallel translation + annotation cards).

### M3 — Literature Library, 6-Source Search, Cross-Paper Compare & Bilingual PDF Reader (`DONE`)
- **Command Bar & Sidebar**: Unified `54px` `.paper-command-bar` (single desktop sidebar toggle, `文献库` + tabular stats, concentric `.segmented-pills` tabs, single primary `导入 PDF` CTA), flush `--canvas` collapsible `.paper-library-side` with `overscroll-behavior: contain` and zero blank gutters, equal-height shelf cards (`grid-auto-rows: 1fr`), and clean `.paper-detail-panel` close/reopen flow.
- **6-Source Search & Cross-Paper Compare**: Calm `.search-hero-box` with tokenized source chips and secondary per-card import buttons; crisp sticky-header comparison matrix with `--typeface` readable cells.
- **4-View Bilingual PDF Reader & Reading Desk**: Stripped all 34 `!important` overrides from `desk.css`, unified `54px` `.desk-bar` and single-row `44px` `.neo-trans-head` (`对齐 / 上下 / 换序 / A- A+ / 译本页 / 译全文`), fixed 3-pane horizontal PDF fit (`renderWidth = Math.max(200, width - 48)`), fixed `.desk-annotations[hidden]` tab isolation, portaled figure lightbox, calibrated dual-theme highlight inks, and completed preview block translation mocks (`listPaperTranslations`, `translatePaperBlock`).
- **Verification**: `npm run build` OK; `npm test` **238/238 passed**; live browser QA verified Library, Search, Compare, Bilingual Reader (3-pane split, Chinese translation, tab isolation), and Light/Paper/Graphite harmony with 0 console/network errors and 0 forbidden brand strings.
- **Contract for M4**: Make the Linked Markdown Notes Vault feel like a serene archival writing room (`54px` header rhythm, collapsible left file/tag rail and right backlinks/outline inspector, crisp `--typeface` writing & preview measure `64–72ch`, zero nested card clutter, zero mention of "Obsidian" or "NeoRead" anywhere in visible UI copy!).

### M4 — Linked Markdown Notes Vault (`DONE` — Antigravity Design + Codex `gpt-6.3-astra`/medium Execution)
- **3-Pane Collapsible Writing Room**: Collapsed redundant 4-column layout into 3 clean aligned columns (`.notes-rail` 288px + `.ob-editor-pane` + `.ob-inspector` 264px), reclaiming +212px writing space; unified `54px` top rail across all 3 columns (`notes-rail-head`, `ob-tabbar`, `ob-inspector-head`).
- **Template Popover & Writing Ergonomics**: Added non-clipping `<details className="notes-template-menu">` academic template picker, inline search clear, source filter pills, wrapping `#tag` bar, icon-only title actions, quiet format toolbar, `--typeface` title & `68ch` preview prose, compact split-mode table styling, clean callout-stripped card excerpts, and `.save-dot` statusbar.
- **Hygiene & Visual Calm**: Removed all 22 `!important` overrides, replaced hardcoded glaring callout hexes with calibrated dual-theme semantic tokens (`--accent`/`--ok`/`--warn`/`--info` + `-bg`), removed all forbidden `"Obsidian"`/`"NeoRead"` strings, replaced raw `📌` emoji with `<Icon name="pin" />`.
- **Verification**: `npm run build` OK; `npm test` **238/238 passed**; live browser QA verified all 3 panes, template creation, edit/split/preview modes, collapsible rails, focus mode, inspector tabs, and all 4 themes with 0 console/network errors.
- **Contract for M5**: Bring Studio v4 (`studio.jsx`, `studio.css`, `scientific-figure.jsx`, `flow-assembly.jsx`, `figure-concept.jsx`, `figure-intake.jsx`) into the same calm `54px` architectural rhythm — zero cramped stacked control bars, clean canvas-first hierarchy, calibrated tokens (no glaring hexes or `!important`), `overscroll-behavior: contain`, and `createPortal(..., document.body)` preserved on every `<dialog>.showModal()`.

### M5 + V3.0 — Studio v4 Workbench & Luminous Atelier Aesthetic/Motion Elevation (`DONE` — Antigravity Design + Codex `gpt-6.3-astra`/medium Execution)
- **V3.0 Luminous Atelier Palette, Satin Glass & Choreographed Motion**:
  - Elevated all 4 palettes (`清透`, `纸张`, `石墨`, `纯黑`) with rich, eye-comfortable jewel-tone dual accents (`--accent`, `--accent-2`, `--card-rim`), subtle ambient studio top-light in `workspace-material.css`, silk-gradient primary CTAs, tactile `0.96` spring press physics, staggered blur-to-sharp entrance reveals (`workspace-motion.css` / `workspace-motion.jsx`), subtle 6% satin-glass pointer sheen, and a 1-frame `data-theme-switching` guard in `main.jsx` + `styles.css` eliminating dark/light flash.
  - Replaced hollow Launchpad voids with a clickable 4-metric `.launchpad-pulse-strip`, double-bezel composer focus ring, 4 jewel-toned `.starter-bento-card` items (`iris`/`sky`/`jade`/`amber`), and 2-column `.launchpad-recent-grid` resume cards; added Sparkseed `.agent-crest` + tinted user bubbles in Conversation and a clickable 4-metric `.library-kpi-ribbon` in Idea Library.
- **Studio v4 Polish**:
  - Stripped all 65 `!important` declarations from `src/studio.css` (now `0`), unified `54px` `.studio-command-bar`, scoped dot-grid strictly to `[data-mat="grid"]` (pure solid `白底`/`深色` mats), fixed 125%+ zoom flex scrollability without edge clipping, separated aligned `期刊 / 配色 / 幅宽 / 图面` rows, deduplicated table data summary, fixed `发送给 <provider>` spacing, widened empty-state wrap & project selector, and raised Graphite disabled flowchart step contrast.
- **Verification**: `npm run build` OK; `npm test` **238/238 passed**; live browser QA (`http://localhost:5173/preview-app.html`) passed all 5 suites & 4 themes with 0 console/runtime errors.
- **Contract for M6**: Bring Background Task Dashboard (`research-dashboard.jsx`) & Research Profile (`research-profile.jsx`) into v3.0 Luminous Atelier harmony — aligned `54px` top header, dense sculpted KPI summary strip + jewel-accented SuperAgent worker filters, crisp scannable task cards with clear progress/stage badges, rich Memory & Soul editorial hub (zero hollow emptiness), smooth staggered reveals, and portal-safe `DeleteTaskDialog`.
