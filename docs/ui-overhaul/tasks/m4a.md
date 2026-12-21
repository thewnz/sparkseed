# Task M4A — `src/notes-library.jsx` Structural Refactor

Edit ONLY `src/notes-library.jsx` in `c:\Users\lenovo\Desktop\移植\sparkseed`.
Preserve all existing state/logic (`loading`, `error` retry, `compact` ResizeObserver, `keepClosed`, `Escape` handling, `usePendingSave`, wiki-links, slash commands, inline tags, checkbox toggle, heading jump, copy/export `.md`, `Ctrl+\` & `Ctrl+E` shortcuts, `openIdea`).

Make these exact changes:
1. **Merge Column 1 (`ob-vault-rail`) + Column 2 (`ob-list-pane`) into ONE unified collapsible left rail** (`<aside className="notes-rail" aria-label="笔记索引">`):
   - Remove `sideCollapsed`, `showSide`, `toggleSideCollapsed` (keep `listCollapsed`, `showList`, `toggleListCollapsed` for the single left rail, and `inspectorCollapsed`, `showInspector`, `toggleInspectorCollapsed` for the right inspector; in compact mode `panel` toggles `'list'` or `'inspector'`).
   - Add `templateMenuRef = useRef(null)` (and close it when clicking outside or picking a template).
   - Inside `<aside className="notes-rail">`:
     - `<header className="notes-rail-head">` (54px height, aligned with `.ob-tabbar`):
       - Left: `<div className="notes-rail-title"><h2>笔记库</h2><span className="pill-counter">{notes.length}</span></div>`
       - Right: `<div className="inline-actions">` with:
         - `<details ref={templateMenuRef} className="notes-template-menu">` whose `<summary className="notes-template-trigger" title="从学术模板新建">模板</summary>` opens `<div className="notes-template-popover">` listing `noteTemplates` (each item shows `<strong>{tpl.label}</strong><small>{tpl.title}</small>` and on click closes `templateMenuRef.current.open = false` and calls `void createNote(tpl)`).
         - `<button type="button" className={selected ? 'primary icon-label notes-new-btn' : 'quiet icon-label notes-new-btn'} onClick={() => void createNote()}><Icon name="plus" />新建</button>`
     - `<div className="notes-rail-controls">`:
       - Row 1 (`.notes-list-head-row`): `<label className="search-input-box">` with `<Icon name="search" />`, `<input type="search" value={query} maxLength={100} placeholder="搜索笔记或 #标签…" aria-label="搜索笔记" ... />`, and when `query` is non-empty a clear button `<button type="button" className="quiet icon-only-btn notes-search-clear" aria-label="清空搜索" onClick={() => setQuery('')}><Icon name="close" /></button>`, followed by `<select className="session-sort-select" aria-label="笔记排序" value={sortBy} ...>`.
       - Row 2 (`.chip-filter-bar notes-source-bar`, `role="group" aria-label="笔记来源"`): 3 `button.filter-pill` buttons with `aria-pressed` for `全部` (`<small>{notes.length}</small>`), `独立` (`<small>{manualCount}</small>`), `归档` (`<small>{ideaCount}</small>`).
       - Row 3 (only if `allTags.length > 0`, `<div className="notes-tags-bar">`): wrapping `#name` `.note-tag-pill` buttons (`aria-pressed={tag === name}`) + when `tag` is set a quiet `清除` button (`onClick={() => setTag('')}`).
     - `.notes-list` (existing list items with `<Icon name="pin" />`) or `.notes-empty`.
   - In `.ob-tabbar-controls`: keep ONE crisp left-rail toggle button (`<Icon name="sidebar" />`, `aria-pressed={showList}`, `title={showList ? '收起笔记栏 (Ctrl+\\)' : '展开笔记栏 (Ctrl+\\)'}`, `aria-label={showList ? '收起笔记栏' : '展开笔记栏'}`, `onClick={toggleListCollapsed}`).
2. **Streamline `.ob-title-row` utility buttons**:
   - Replace the 4 right-side text+icon buttons (`复制`, `导出 .md`, `置顶`, `删除`) with crisp compact `className="quiet icon-only-btn"` buttons with clear `title` and `aria-label` (keep `aria-pressed={Boolean(selected.pinned)}` on pin, and add `ob-delete-btn` class on delete).
3. **Unify `.ob-inspector` header & `.ob-statusbar`**:
   - Wrap `.ob-inspector-tabs` inside `<header className="ob-inspector-head">` with `className="segmented-pills ob-inspector-tabs"` (`大纲`, `双链`, `属性`, showing `<small>` counts when > 0).
   - In `.ob-statusbar`, add `<span className="save-dot" data-state={status === '保存失败' ? 'error' : status === '正在保存…' ? 'saving' : 'saved'} aria-hidden="true" />` next to `.note-save-status`.
4. **Zero forbidden strings**: Ensure zero occurrences of `Obsidian` or `NeoRead` in any JSX string or comment (keep `from './obsidian-markdown.mjs'` import untouched).

Do NOT edit `src/notes-library.css` or any other file in this step. Do NOT run `npm test` yet. Confirm completion briefly.
