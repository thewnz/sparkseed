# Task W2-C — Fix Screen 7 (`后台任务` & `研究记忆库`) Layout & Text-Box Flaws

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Fix every concrete layout, hollow-void, wrapping, width, and button-alignment defect found during hostile `1440x900` & `1280x760` inspection of Screen 7 (`src/research-dashboard.jsx`, `src/research-profile.jsx`, `src/styles.css`).

### Exact Files In Scope (ONLY edit these 3 files)
1. `src/research-dashboard.jsx`
2. `src/research-profile.jsx`
3. `src/styles.css`

### Exact Fixes Required
1. **Task Dashboard Grid Symmetry & Equal Card Heights (`src/styles.css`)**:
   - On `.dashboard-jobs-grid`:
     - Default (2+ items): `grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); align-items: stretch;` so 3 tasks sit evenly in a 3-column balanced row on `>=1280px` with zero orphan blank 4th slot, and equal height across every card in the row!
     - When `data-count="1"`: `grid-template-columns: minmax(0, 820px);` (clean wide reading card).
   - Ensure `.work-job.dashboard-job` has `height: 100%;` and `.dashboard-job-actions { margin-top: auto; }` so footers align flush along the bottom edge.
2. **Keep 4 Pipeline Step Pills on 1 Row & Balance Action Buttons (`src/styles.css`)**:
   - Tighten `.job-pipeline-mini` (`gap: 5px;`) and `.pipeline-step` (`padding: 3px 8px; font-size: max(12px, 0.72rem);`) so all 4 steps fit cleanly without stranding the 4th pill alone on line 2!
   - Give secondary `.dashboard-job-actions button.quiet:not(.record-remove)` crisp subtle outlined pill styling (`border: 1px solid var(--edge); background: var(--surface-subtle);`) so `打开对应思辨 →` and `查看查证报告 →` read as proper buttons matching `前往确认查证问题 →`.
3. **`.dashboard-findbar` Balanced Layout (`src/styles.css`)**:
   - Widen `.dashboard-search` (`flex: 1 1 280px; max-width: 480px;`) so the search bar fills its zone cleanly rather than leaving `~700px` of dead air, and style the `重置筛选` button cleanly (`border: 1px solid var(--line); background: var(--paper); border-radius: var(--radius-sm); padding: 4px 10px;`).
4. **Constrain `研究记忆库` Overview, `Soul`, `Memory` & Fix Full-Width Button (`src/styles.css`)**:
   - Constrain `.research-settings` (`max-width: 860px; width: 100%;`) so single-sentence `Soul`/`Memory` cards stop stretching across `~1000px` of empty white expanse.
   - Fix `.direction-builder > button` (`整理到 Memory 草稿`): set `align-self: flex-end; width: auto;` so it sizes cleanly to its text instead of stretching like a 960px banner!
   - Inside `Agent 建议与画像` (`.memory-entry`), arrange action buttons cleanly (`display: flex; align-items: center; flex-wrap: wrap; gap: 6px;`) and keep card padding balanced without giant right-side empty voids.

### Guardrails & Fast Verification
- ZERO `!important` additions anywhere.
- Preserve `createPortal(..., document.body)` on `EditWarning` & `DeleteTaskDialog`, and all 238 test contracts.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
