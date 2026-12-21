# Task W1-A — Fix Motion Dimming Bug + Screen 1 (Launchpad/Modals/Rail) & Screen 2 (Conversation/Composer/Notebook) Layout Flaws

Execute inside `c:\Users\lenovo\Desktop\移植\sparkseed`.
Fix every concrete visual, text-box, and functional-zone defect found during hostile `1440x900` & `1280x760` visual critique of global motion, Screen 1, and Screen 2.

### Exact Files In Scope (ONLY edit these 4 files)
1. `src/workspace-motion.css`
2. `src/main.jsx`
3. `src/command-palette.jsx`
4. `src/styles.css`

---

### Exact Fixes Required

#### 1. Eradicate Dimmed / Low-Opacity Cards Bug (`src/workspace-motion.css`)
- **Root Cause**: Animating `opacity: 0` on BOTH page containers (`.card-library`, `.paper-library-shell`, etc.) AND staggered child cards (`.library-grid > .bento-idea-card`, `.paper-rows > .paper-row`, etc.) compounds opacity (`parent * child < 0.2`), causing Card 2 & Card 3 in `灵感库 画廊` (especially `石墨` Dark) and `文献库` to appear stuck/dimmed!
- **Fix**:
  - Change `@keyframes atelier-view-in` to NEVER drop below crisp legibility: `from { opacity: 0.88; transform: translateY(5px); } to { opacity: 1; transform: none; }`, duration `180ms`.
  - Change child card staggered entrance (`.library-grid > .bento-idea-card`, `.paper-rows > .paper-row`, `.studio-bento-grid > .studio-start-option`, `.work-list > .work-job`, `.connection-grid > .connection-card`, `.notes-list > .note-list-item`) to a snappy transform-led micro-entrance (`@keyframes atelier-card-in { from { opacity: 0.78; transform: translateY(6px); } to { opacity: 1; transform: none; } }`, duration `200ms`, delay steps `20ms` max `100ms`) so EVERY card is immediately readable from frame 0 in Light & Dark modes while keeping fluid spring feel!
  - Same for `@keyframes atelier-launch`: `from { opacity: 0.7; transform: translateY(7px); } to { opacity: 1; transform: none; }` (remove `filter: blur(4px)` which causes momentary soft/washed-out text on view transitions).

#### 2. Screen 1 — Launchpad, Quick Capture, Ctrl+K & SessionRail (`src/main.jsx`, `src/command-palette.jsx`, `src/styles.css`)
- **Launchpad @ `1280x760` Vertical Balance & Recent Cards (`src/main.jsx` + `src/styles.css`)**:
  - Tighten Launchpad vertical padding & gap slightly (`.launchpad-stage` compact vertical rhythm especially under `@media (max-height: 820px)`) so Hero + Pulse Strip + Composer + 4 Starters + Recent Sparks ALL sit comfortably above the `760px` fold!
  - Align `.launchpad-hero` and `.launchpad-pulse-strip` on the exact same centered focal axis (`text-align: center; align-items: center;`).
  - Show the consistent active green provider status dot on the Launchpad composer's provider chip (matching Conversation's composer chip!).
  - Upgrade `.launchpad-recent-grid` to `grid-template-columns: repeat(auto-fit, minmax(min(100%, 206px), 1fr));` (so 3 recent cards span a clean balanced 3-column single row with ZERO orphan 4th slot, and 4 cards adapt cleanly!).
  - In `src/main.jsx`, inside `.recent-spark-card`: if the fallback snippet equals `title(row)` (normalized/trimmed), do NOT repeat the exact same string twice as both title and subtitle! Instead show `row.paper` (if linked) or a clean concise metadata fallback like `${row.discussion?.length ? row.discussion.length + ' 轮思辨' : '等待开启追问'}` so every card's text box carries real distinct information!
- **SessionRail (`会话列表`) No Orphan CJK Char (`src/styles.css`)**:
  - Increase `--session-rail-width` default from `242px` to `258px` (and tighten `.session-card` inline padding to `10px 11px`) so titles like `试试把这篇的采样策略用在小样本分类` wrap cleanly without stranding a single orphan `类` on line 2!
- **Quick Capture (`快记`) Modal (`src/styles.css`)**:
  - Fix `.spotlight-capture-overlay` from `inset: max(42px, var(--caption-height)) 0 0 0; z-index: 40;` to **`inset: 0; z-index: 70;`** so the entire viewport including the `42px` global topbar dims seamlessly (matching `Ctrl+K`)!
  - Give disabled buttons inside `.quick-capture-sheet` (like `仅保存`) a crisp subdued pill background + border (`border: 1px solid var(--line); background: var(--surface-subtle);`) so they never look like bare floating grey text!
  - Flatten `.quick-capture-sheet .studio-composer-box` border/radius cleanly into the modal surface (subtle hairline fill, zero heavy nested double rounded card).
- **`Ctrl+K` Command Palette (`src/command-palette.jsx` + `src/styles.css`)**:
  - Compact `.command-palette-dialog` height (`height: min(460px, 78vh);` instead of `560px`) to eliminate the 65% hollow whitespace in the right preview pane!
  - Enrich the right preview pane in `src/command-palette.jsx` with structured metadata pills (category/type badge, date or paper/status if present, keyboard hint `<kbd>Enter</kbd> 打开 · <kbd>Tab</kbd> 切分类`) so the preview pane feels purposeful and balanced!

#### 3. Screen 2 — Conversation, Socratic Card, Composer & Right Drawer Fit (`src/main.jsx` + `src/styles.css`)
- **Prevent Right Drawer Viewport Overflow @ `1280x760` (`src/styles.css`)**:
  - Inspect `.dialogue-layout` grid columns (`grid-template-columns: minmax(0, 1fr) ...`): ensure the right `.dialogue-side-dock` uses `clamp(312px, 28cqw, 368px)` with `box-sizing: border-box` and the grid container has `min-width: 0; overflow: hidden;` so the right drawer NEVER extends even 1px past `1280px` and the chat column always stays legible!
- **Compact Bottom Reply Composer & Distinct Voice Controls (`src/main.jsx` + `src/styles.css`)**:
  - Make the active-chat reply composer sleek and compact (textarea `rows={2}`, `min-height: 44px`, compact padding `8px 12px 6px`, bottom margin cleanly inside the viewport) and give `.chat-feed` generous `padding-bottom: 24px` so the composer NEVER clips the bottom of `.socratic-card` or overflows past `760px`!
  - Fix the confusing duplicate microphone icons inside the composer footer: keep `听写` (icon `mic` + label) on the left, and give the instant voice-send button (`说完即发送`) a clear distinct label or `waveform`/`send` combined pill (`title="说完即发送"`, concise text `语音发送` or distinct `audio` styling instead of an unlabeled duplicate bare mic icon!).
- **Clean User Message Bubble & Balanced Socratic Options (`src/styles.css`)**:
  - Flatten nested borders inside `.message.user-message .message-card` (style any quoted paper excerpt inside user messages as a clean left-accented subtle tint `border: 0; border-left: 2.5px solid var(--accent); background: color-mix(in srgb, var(--paper) 60%, transparent);` rather than a bordered box inside a bordered box!).
  - Give `.socratic-card fieldset` a responsive 2-column grid (`display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px;`) for option buttons (`> label.choice, > button.followup-option`), with the custom `"用自己的话补充观点…"` row spanning `grid-column: 1 / -1;` (collapsing cleanly to 1 column below `560px` container width) — eliminating the 85% blank horizontal void on short Chinese choices!
- **`随手记` Right Drawer Controls (`src/styles.css`)**:
  - Style the `<select>` dropdowns (`字体`, `字号`) and `<input type="color">` inside `.notebook-toolbar` / `.note-toolbar` so they match the crisp `28px` flat pill toolbar aesthetic (`height: 28px; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--surface-subtle); font-size: 0.76rem;`, and circular `22px` color swatch wrapper for `input[type="color"]`)!

### Guardrails & Fast Verification
- ZERO `!important` additions anywhere.
- Preserve all `createPortal(..., document.body)` dialogs, keycaps `1–4` / `+`, and all 238 test contracts.
- Run ONLY `npm.cmd run build` to verify compilation.
- Return a concise summary of changes and build exit code.
