# Sparkseed Interface Design System Memory

- **Direction**: Scholarly Atelier · Quiet Instrument (Linear / Bear / Apple Research craft).
- **Depth Strategy**: Whisper 1px hairlines (`--line`, `--edge`) for structural splits; soft neutral shadows (`--shadow-sm/md/lg`) strictly for floating popovers and modals. Zero ambient color blobs, zero cursor neon glows, zero hover jump gimmicks.
- **Palettes**: `light` (Daylight Alabaster `#f5f5f2` / `#fcfcfb`), `paper` (Warm Archival Xuan `#f2ede3` / `#faf7f0`), `graphite` (Calm Obsidian Slate `#191a1e` / `#202227`), `black` (Deep Midnight Ink `#0d0e12` / `#14151a`).
- **Accents**: Calibrated low-glare mineral tones (`iris` Slate Indigo `#4a558c`, `blue` Steel Cerulean `#2f5f91`, `jade` Botanical Celadon `#236954`, `amber` Burnished Ochre `#8c5623`). Single accent per interface — no rainbow docks!
- **Typography**: `--font-ui` (Geist / Noto Sans SC) for all UI chrome, buttons, tabs, badges, forms; `--typeface` (user choice: serif/studio/system) for editorial headlines, conversation prose, note writing, and literature reading. Floor: 12px UI, tabular-nums on all counts/dates/scores.
- **Radii**: Concentric `5px / 7px / 10px / 14px`.
- **Spacing**: 4px grid (`4, 8, 12, 16, 20, 24, 32`).
- **Invariants**: All modal `<dialog>` via `createPortal(..., document.body)`; `overscroll-behavior: contain` on scrollable panels/modals; zero mention of "Obsidian" or "NeoRead" in UI copy; `npm run build` + `npm test` green after every module.
