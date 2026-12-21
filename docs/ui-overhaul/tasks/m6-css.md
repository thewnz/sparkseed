# Task M6-CSS — Complete Luminous Atelier Styling for Task Dashboard & Research Profile

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
`src/research-dashboard.jsx`, `src/research-profile.jsx`, and `src/visual-refinement.css` have already been updated for M6. Now update **ONLY `src/styles.css`** so every M6 class has cohesive v3.0 Luminous Atelier styling across all 4 palettes (`清透`, `纸张`, `石墨`, `纯黑`), with zero `!important` and zero hardcoded glaring hexes.

### Exact File In Scope (ONLY edit this 1 file)
1. `src/styles.css`

### Exact CSS Specification

#### 1. Background Task Dashboard (`src/styles.css`, replacing legacy `.dashboard-jobs-grid`..`.task-count` around lines 4476-4581)
- `.research-dashboard.mission-control-page`: `display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; overflow: hidden; background: var(--canvas);`
- `.dashboard-command-bar`: `flex: none; min-height: 54px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px clamp(16px, 2.4cqw, 24px); background: var(--glass-chrome); backdrop-filter: var(--glass-blur); border-bottom: 1px solid var(--line);`
  - `.dashboard-brand`: `display: flex; align-items: center; gap: 10px; min-width: 0;`
  - `.dashboard-brand-icon`: `width: 30px; height: 30px; border-radius: var(--radius-sm); display: inline-grid; place-items: center; background: var(--wash); color: var(--accent); border: 1px solid color-mix(in srgb, var(--accent) 20%, transparent); flex: none;` (`svg { width: 16px; height: 16px; }`)
  - `.dashboard-brand h1`: `font-size: 1.02rem; font-weight: 650; margin: 0; white-space: nowrap;`
  - `.dashboard-health-pill`: `display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: max(12px, 0.78rem); font-weight: 560; background: var(--ok-bg); color: var(--ok); border: 1px solid var(--ok-edge); white-space: nowrap;`
    - `[data-state="error"]`: `background: var(--error-bg); color: var(--error); border-color: var(--error-edge);`
    - `.health-dot`: `width: 6px; height: 6px; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 20%, transparent);`
  - Under `@container workspace (max-width: 960px)`: `.dashboard-command-bar { flex-wrap: wrap; }`
- `.dashboard-body`: `flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 16px clamp(16px, 2.4cqw, 24px) 28px; display: flex; flex-direction: column; gap: 14px;`
- **Sculpted 4-Column Worker Strip**:
  - `.superagent-workers-strip`: `display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px;` (`@container workspace (max-width: 860px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }`)
  - `.superagent-worker-card`: `display: flex; align-items: center; gap: 12px; padding: 12px 14px; text-align: left; border-radius: var(--radius-md); border: 1px solid var(--line); background: var(--paper); box-shadow: var(--card-rim), var(--shadow-xs); transition: transform 0.2s var(--ease-spring, ease), border-color 0.16s ease, box-shadow 0.2s ease, background-color 0.16s ease;`
  - `.superagent-worker-card > span:last-child`: `min-width: 0; flex: 1; display: grid; gap: 3px;`
  - `.worker-icon-well`: `width: 36px; height: 36px; border-radius: var(--radius-sm); display: grid; place-items: center; flex: none; background: var(--wash); color: var(--accent);` (`svg { width: 17px; height: 17px; }`)
    - `[data-tone="cobalt"] .worker-icon-well { background: var(--info-bg); color: var(--info); }`
    - `[data-tone="teal"] .worker-icon-well { background: var(--ok-bg); color: var(--ok); }`
    - `[data-tone="indigo"] .worker-icon-well { background: var(--wash); color: var(--accent); }`
    - `[data-tone="emerald"] .worker-icon-well { background: var(--warn-bg); color: var(--warn); }`
  - `.worker-card-head`: `display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: max(12px, 0.82rem); color: var(--muted);`
  - `.worker-dot`: `width: 7px; height: 7px; border-radius: 50%; background: var(--edge-strong); flex: none;`
    - `.superagent-worker-card[data-active="true"][data-tone="cobalt"] .worker-dot { background: var(--info); box-shadow: 0 0 0 3px var(--info-bg); }`
    - `.superagent-worker-card[data-active="true"][data-tone="teal"] .worker-dot { background: var(--ok); box-shadow: 0 0 0 3px var(--ok-bg); }`
    - `.superagent-worker-card[data-active="true"][data-tone="indigo"] .worker-dot { background: var(--accent); box-shadow: 0 0 0 3px var(--wash); }`
    - `.superagent-worker-card[data-active="true"][data-tone="emerald"] .worker-dot { background: var(--warn); box-shadow: 0 0 0 3px var(--warn-bg); }`
  - `.worker-card-stats`: `display: flex; align-items: baseline; gap: 7px; min-width: 0;`
    - `.worker-card-stats strong`: `font-size: 1.18rem; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; color: var(--ink);`
    - `.worker-card-stats small`: `font-size: max(12px, 0.76rem); color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`
  - Hover (`@media (hover: hover)`): `transform: translateY(-2px); border-color: color-mix(in srgb, var(--accent) 34%, var(--edge)); box-shadow: var(--card-rim), var(--shadow-md);`
  - Active (`[aria-pressed="true"]`): `background: color-mix(in srgb, var(--wash) 72%, var(--paper)); border-color: color-mix(in srgb, var(--accent) 48%, var(--edge)); box-shadow: var(--card-rim), var(--shadow-sm);`
- **Findbar (`.dashboard-findbar`)**:
  - `display: flex; align-items: center; flex-wrap: wrap; gap: 10px;`
  - `.dashboard-search`: `flex: 1 1 240px; max-width: 380px;`
  - `.dashboard-search > button`: `min-height: 24px; width: 24px; padding: 0; border-radius: 50%; border: 0; font-size: 0.92rem;`
  - `.dashboard-findbar .library-result-count`: `margin-left: auto; font-size: max(12px, 0.8rem); color: var(--muted); font-variant-numeric: tabular-nums;`
- **Task Cards Grid & Cards**:
  - `.dashboard-jobs-grid`: `display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); gap: 14px; align-items: stretch;`
  - `.dashboard-jobs-grid[data-count="1"]`: `grid-template-columns: minmax(0, 760px);`
  - `.work-job.dashboard-job`: `display: flex; flex-direction: column; gap: 11px; padding: 16px 18px; border-radius: var(--radius-lg); border: 1px solid var(--line); background: var(--paper); box-shadow: var(--card-rim), var(--shadow-xs);`
  - `.work-job.dashboard-job[data-stage-group="attention"]`: `border-top: 2.5px solid var(--warn);`
  - `.work-job.dashboard-job[data-stage-group="active"]`: `border-top: 2.5px solid var(--accent);`
  - `.work-job.dashboard-job[data-stage-group="ready"]`: `border-top: 2.5px solid var(--ok);`
  - `.job-pipeline-mini`: `display: flex; flex-wrap: wrap; gap: 6px;`
  - `.pipeline-step`: `display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface-subtle); color: var(--muted); font-size: max(12px, 0.76rem); white-space: nowrap;`
    - `.pipeline-step::before`: `content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--edge-strong); flex: none;`
    - `.pipeline-step[data-state="done"]`: `border-color: var(--ok-edge); background: var(--ok-bg); color: var(--ok);` (`::before { background: var(--ok); }`)
    - `.pipeline-step[data-state="active"]`: `border-color: color-mix(in srgb, var(--accent) 44%, var(--line)); background: var(--wash); color: var(--accent); font-weight: 600;` (`::before { background: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); }`)
  - `.job-attention-callout`: replace ALL hardcoded `#fef5e7`/`#eed4a8`/`#9a5b13`/`#332718`/`#574124`/`#f3c683` rules with pure semantic tokens:
    `display: flex; align-items: flex-start; gap: 8px; padding: 9px 12px; border-radius: var(--radius-sm); background: var(--warn-bg); border: 1px solid var(--warn-edge); color: var(--warn); font-size: max(12px, 0.82rem); line-height: 1.5;` (and `.job-attention-callout svg { width: 15px; height: 15px; flex: none; margin-top: 2px; }`).
  - `.job-question-line`: `font-size: max(12px, 0.84rem); color: var(--ink-secondary); line-height: 1.55;`
  - `.job-inline-preview`: `padding: 9px 12px; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--surface-subtle); font-size: max(12px, 0.82rem);`
    - `summary { cursor: pointer; font-weight: 560; color: var(--ink); }`
    - `ul { margin: 6px 0 0; padding-left: 18px; display: grid; gap: 4px; color: var(--ink-secondary); }`

#### 2. Research Profile: Soul & Memory Hub (`src/styles.css`, updating lines ~5154-5256)
- `.research-settings`: `display: flex; flex-direction: column; gap: 16px;`
- `.research-profile-pulse`: `display: flex; flex-wrap: wrap; gap: 8px;`
  - `.research-profile-pulse > span`: `display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; background: var(--paper); border: 1px solid var(--line); box-shadow: var(--card-rim), var(--shadow-xs); font-size: max(12px, 0.8rem); color: var(--muted); font-variant-numeric: tabular-nums;`
  - `.research-profile-pulse strong`: `color: var(--ink); font-weight: 650;`
  - `.research-profile-pulse > span[data-pending="true"]`: `border-color: var(--warn-edge); background: var(--warn-bg); color: var(--warn);` (`strong { color: var(--warn); }`)
- `.research-modules`: `display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr)); gap: 14px;`
- `.research-module.research-module-rich`: `display: flex; flex-direction: column; align-items: stretch; gap: 12px; padding: 18px 20px; border-radius: var(--radius-lg); border: 1px solid var(--line); background: var(--paper); box-shadow: var(--card-rim), var(--shadow-xs); text-align: left; transition: transform 0.2s var(--ease-spring, ease), border-color 0.16s ease, box-shadow 0.2s ease;`
  - `.research-module-rich[data-module="memory"] .research-symbol`, `.research-editor-title[data-module="memory"] .research-symbol`: `background: var(--ok-bg); color: var(--ok);`
  - `.research-module-top`: `display: flex; align-items: center; gap: 12px; width: 100%;`
  - `.research-module-title`: `display: flex; flex-direction: column; gap: 2px; min-width: 0; margin-right: auto;` (`strong { font-size: 1rem; color: var(--ink); }`, `span { font-size: max(12px, 0.8rem); color: var(--muted); }`)
  - `.research-module-badge`: `padding: 3px 9px; border-radius: 999px; font-size: max(12px, 0.76rem); font-weight: 560; background: var(--surface-subtle); border: 1px solid var(--line); color: var(--ink-secondary); white-space: nowrap;`
  - `.research-module-desc`: `font-family: var(--typeface); font-size: 0.88rem; color: var(--ink-secondary); line-height: 1.65; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;`
  - `.research-module-foot`: `display: flex; align-items: center; justify-content: space-between; margin-top: auto; padding-top: 10px; border-top: 1px solid var(--line); font-size: max(12px, 0.78rem); color: var(--muted);` (`> span:last-child { color: var(--accent); font-weight: 600; }`)
- `.research-profile-note`: `display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-radius: var(--radius-md); background: var(--surface-subtle); border: 1px solid var(--line); color: var(--muted); font-size: max(12px, 0.8rem);` (`svg { width: 15px; height: 15px; color: var(--accent); flex: none; }`)
- `.research-editor-title`: `display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-radius: var(--radius-lg); background: var(--paper); border: 1px solid var(--line); box-shadow: var(--card-rim), var(--shadow-xs);` (`h2 { margin: 0; font-size: 1.04rem; line-height: 1.25; }`, `.muted { font-size: max(12px, 0.8rem); }`, `.quiet { margin-left: auto; }`)
- `.memory-subtabs.segmented-pills`: `align-self: flex-start;`
- `.research-document`: `padding: 18px 20px; border-radius: var(--radius-lg); border: 1px solid var(--line); background: var(--paper); box-shadow: var(--card-rim), var(--shadow-xs); display: flex; flex-direction: column; gap: 14px;`
- `.research-preview`: `padding: 14px 16px; border-radius: var(--radius-md); background: var(--surface-subtle); border: 1px solid var(--line); font-family: var(--typeface); white-space: pre-wrap; line-height: 1.78; color: var(--ink);`
- `.memory-entries`: `display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: var(--radius-lg); border: 1px solid var(--line); background: var(--paper); box-shadow: var(--card-rim), var(--shadow-xs);`
- `.memory-entry`: `padding: 12px 14px; border-radius: var(--radius-md); border: 1px solid var(--line); background: var(--surface-subtle); display: flex; flex-direction: column; gap: 7px;`
- `.memory-suggestion-kind`: `align-self: flex-start; padding: 2px 8px; border-radius: 999px; font-size: max(12px, 0.74rem); font-weight: 600; background: var(--wash); color: var(--accent);`
- `.memory-strength i`: `display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--accent), var(--accent-2));`
- `.direction-builder`: `display: flex; flex-direction: column; gap: 14px; padding: 18px 20px; border-radius: var(--radius-lg); border: 1px solid color-mix(in srgb, var(--accent) 26%, var(--line)); background: var(--paper); box-shadow: var(--card-rim), var(--shadow-sm);`
  - `.direction-builder header`: `display: flex; align-items: center; justify-content: space-between; gap: 10px;`
  - `.direction-builder fieldset`: `display: flex; flex-wrap: wrap; gap: 8px; border: 0; margin: 0; padding: 0;`
  - `.direction-builder legend`: `width: 100%; font-size: max(12px, 0.84rem); font-weight: 600; color: var(--ink); margin-bottom: 6px;`
  - `.direction-builder .choice`: `display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface-subtle); font-size: max(12px, 0.82rem); cursor: pointer;`
  - `.direction-builder .choice:has(input:checked)`: `border-color: var(--accent); background: var(--wash); color: var(--accent);`
- `.research-history`: `padding: 12px 16px; border-radius: var(--radius-md); border: 1px solid var(--line); background: var(--paper);` (`summary { display: flex; align-items: center; gap: 7px; cursor: pointer; font-weight: 600; font-size: max(12px, 0.84rem); }`)
- `.research-version`: `display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--line); font-size: max(12px, 0.82rem);`

### Guardrails & Fast Verification
- ZERO `!important` additions anywhere.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
