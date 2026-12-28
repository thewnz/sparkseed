<p align="center">
  <img src="public/brand-mark.png" width="96" alt="Sparkseed logo" />
</p>

<h1 align="center">Sparkseed</h1>

<p align="center">
  <a href="README.md">简体中文</a> · <b>English</b> · <a href="https://thewnz.github.io/sparkseed-website/">Website</a> · <a href="https://github.com/thewnz/sparkseed/releases/latest">Download v0.10.1</a>
</p>

A local-first multi-agent research workbench across Windows, macOS, Android Phone/Tablet, and iPad PWA—combining offline capture, bilingual PDF reading, full-paper translation Q&A, live LaTeX writing, linked notes, and editable vector figures.

<p align="center">
  <img src="docs/media/v040/ss_pdf_desk.png" alt="Sparkseed bilingual PDF reading and research workbench" />
</p>

Research work is routinely split across half a dozen disconnected apps: a scratchpad for ideas, a reference manager for PDFs, a browser plugin for translation, an online editor for LaTeX, a diagram tool for figures, and a cloud chat window for questions. Every context switch drops citations and provenance.

Sparkseed keeps your PDFs, bilingual translations, annotations, notes, conversations, and figure drafts entirely on your own device (37 local SQLite tables on desktop; isolated IndexedDB on mobile and tablet). Without an internet connection or any AI account, you can still capture notes, read PDFs, write linked Markdown/LaTeX, and draw figures. When you want Socratic critique, full-paper translation, or source-grounded Q&A, connect your local CLIs, campus servers, or compatible API keys on demand.

## What's New in v0.10.1

- **Redesigned Account Page & Local Research Overview**: Rebuilt email OTP sign-in (6-box code input) and profile hero with on-device, never-uploaded research statistics (translated papers/pages/characters, annotations, ideas, notes, 30-day bar chart, reading progress, and recent translations).
- **Full-Stack Security Hardening**: Changing API base URLs clears existing keys on both desktop and mobile; unified mobile backup `BACKUP_KEYS` allowlist with a 50 MB import limit; approval cards expand to show all fields and full arguments; LAN sync enforces private-LAN hosts, disables redirects, and displays the pairing target host on deep links; prototype-pollution guards across backup/sync imports; DNS-rebinding SSRF checks on PDF downloads and agent `web_fetch`; Electron default session denies sensitive permissions.
- **PDF Segmentation & Scientific Translation Fixes**: Fixed narrow-gutter 2-column merges, leading superscript baseline shifts, split centered 2-line titles, first-page body-as-author misclassification, CJK cross-column continuations, `[[F0]]` placeholder restoration, post-bisection placeholder retries, and short untranslated prose detection.
- **Desktop & Mobile UX Polish**: Fixed sidebar filter/sort overlap in Discussion and sticky footer occlusion in Diagramming; mobile toasts now clear the bottom dock, the Notes Markdown toolbar scrolls cleanly on a single row, and desktop-only Academic Browser controls are hidden on mobile.
- **Email Accounts, Cloud Relay & Direct Updates**: Email OTP accounts, E2EE cross-device cloud relay, login-free LAN sync, and signature-verified direct updates.

## Offline Capture, Socratic Critique & Source Verification

Good hypotheses rarely arrive inside a chat box. Sparkseed connects capture, structured convergence, and verbatim paper verification into one continuous loop.

- **Global Offline Capture**: Press `Ctrl+Shift+Space` anywhere to save text, voice notes, or clipboard excerpts directly to local storage—even completely offline.
- **3-Round Socratic Critique**: Four built-in reasoning frameworks with keys `1–4` converge vague hunches into testable claims without sprawling chat threads.
- **32-Page Verbatim Check & 3D Constellation**: Reads the first 32 pages of open-access PDFs verbatim and blocks unverified citations; explore cross-project connections across Gallery, List, Dossier, and 3D Starmap views.
- **Human-Approved Research Memory**: Separates `Soul` and `Memory` layers—extracted observations only take effect after explicit approval, with 12-version snapshot rollback.

| Socratic Dialogue Workspace | 3D Idea Constellation Starmap |
| --- | --- |
| <img src="docs/media/v072/ss_v072_dialogue.png" alt="Sparkseed Socratic Dialogue Workspace" /> | <img src="docs/media/v040/ss_idea_starmap.png" alt="3D Idea Constellation Starmap" /> |

## 18-Source Search, Bilingual PDF & Full-Paper Q&A

Reading papers in a second language shouldn't mean burning tokens on repeated translations or losing track of which page a claim came from.

- **Zero-Config 18-Source Search**: Concurrently queries OpenAlex, Crossref, Semantic Scholar, PubMed, Europe PMC, DBLP, DOAJ, OpenAIRE, arXiv, OpenReview, bioRxiv/medRxiv, HAL, DataCite, Zenodo, ERIC, PLOS, CORE, and open web with deduplication, open-access detection, and venue tiering.
- **4-View Bilingual Reader**: Switch instantaneously between Original, Bilingual, Reflow, and Translation views—preserving figures while stripping watermarks and running headers, with bidirectional hover sync and annotations.
- **One-Click Full-Paper Translation DB & Cited Q&A**: The shared `paper-qa.mjs` engine de-hyphenates wrapped prose, skips pure References pages to save tokens, and persists bilingual chunks locally (SQL-prefiltered `qaIndex` in desktop SQLite; zero-copy reads in mobile IndexedDB) for page-cited Q&A inside the reader drawer and Agent chat.
- **LAN Sync across Desktop, Phone & Tablet**: Enable the local sync service on desktop, then connect from a phone or tablet (Android discovers nearby computers automatically) and confirm the pairing code; QR pairing remains available. Ideas, notes, and translated papers (including segment translations, the Q&A index, and annotations) merge both ways without re-translation.

## LaTeX Writing, Linked Vault & Dual-Engine Figures

Move directly from reading to drafting manuscripts, linked notes, and publication-ready vector figures without leaving your local workspace.

- **Native LaTeX Academic Writing**: Switch across Simple, Split, and Pro continuous manuscript modes with visual `MathLive` equations and one-click `\cite{}` from local papers (with automatic `.bib` sync). Uses local XeLaTeX / Tectonic when available, or isolated live pagination with `\input` path-escape blocking.
- **3-Format Linked Vault**: Collapsible 3-pane workspace for `TXT`, `Markdown`, and `LaTeX` with `[[wikilinks]]`, backlinks, live outline, task parsing, and 4 academic templates.
- **Dual-Engine Vector Figures**: **4-Role Studio AI Vector Figures** drive editable SVGs live from tables/CSV with 20 journal presets; the independent **Draw.io Vector Board** syncs light/dark themes with an offline fallback canvas and exports `.drawio`, SVG, PNG, PDF, and PPTX.

| LaTeX Academic Writing | Studio Vector Scientific Figures |
| --- | --- |
| <img src="docs/media/v072/ss_v072_latex.png" alt="LaTeX Academic Writing Workbench" /> | <img src="docs/media/v040/ss_studio_v4.png" alt="Studio Vector Scientific Figures" /> |

| 3-Format Linked Vault | 7 Built-in Academic Skills |
| --- | --- |
| <img src="docs/media/v040/ss_notes_library.png" alt="3-Format Linked Vault" /> | <img src="docs/media/v040/ss_skills_panel.png" alt="7 Built-in Academic Skills" /> |

## Guarded Agent Workbench & Compute-Neutral Access

Sparkseed stays vendor-neutral while enforcing strict local boundaries on file mutations and network access.

- **3-Column Agent Workbench**: Unified Socratic, Chat, and Work modes with instant `Esc` interrupt and transactional SQLite **Branch / Rewind** (`branchSession` / `rewindSession`). Every workspace file write requires explicit human approval, backed by `realpath` confinement and SSRF guards.
- **Master-Detail Agent Access**: Organized into Local CLIs, Campus Networks, Mainstream Models, and Custom & Local Servers. Desktop auto-detects **Antigravity (`agy`), Codex CLI, Claude Code, and Kimi Code**; includes **8 one-click templates** (SiliconFlow, OpenRouter, Kimi, OneAPI, Ollama, LM Studio, DeepSeek Anthropic, Zhipu Anthropic), live Base URL endpoint preview (append `#` to override automatic `/v1` suffixing), draft model discovery, and latency diagnostics.
- **Quick AAU Token鲨 Setup**: The campus endpoint is built in; paste a key to verify the connection and select a model automatically, with plain explanations for common errors.
- **Skills & MCP Extensions**: Ships 7 built-in academic skills plus local Stdio and remote StreamableHTTP MCP support on desktop.

<p align="center">
  <img src="docs/media/v076/ss_v076_providers.png" alt="Sparkseed Agent Access center with grouped directory and live endpoint preview" />
</p>

## Multi-Device Native: Desktop, Tablet & 18:9 Phone

As of `v0.8.0`, Desktop (`src/` + `desktop/`) and Mobile/Tablet (`mobile-src/` + `mobile/`) are **physically isolated at the source-tree level** so mobile adaptations never leak into desktop ergonomics.

- **Tablet (`>= 720px`)**: Matches desktop aspect ratio and inherits the full desktop navigation rail and multi-pane workspace.
- **Phone (`<= 719px`, 18:9)**: Uses a 5-tab bottom bar (`Chat / Ideas / Papers / Notes / More`) and drill-down sheets verified across `360×720`, `390×780`, and `412×824`.
- **Standalone API-Key Mobile Engine**: Phone and tablet builds strictly keep direct API-Key connections with a native HTTP stack (no CORS restrictions)—no PC required.

| 18:9 Phone Socratic Home | Phone Agent Access | Tablet Desktop-Parity Layout |
| --- | --- | --- |
| <img src="docs/media/v076/ss_mobile_home.png" alt="18:9 Phone Socratic Home" /> | <img src="docs/media/v076/ss_mobile_agent.png" alt="Phone Agent Access" /> | <img src="docs/media/v076/ss_pad_desk.png" alt="Tablet Desktop-Parity Layout" /> |

## Downloads & Local Data

Download `v0.10.1` packages from the [official website](https://thewnz.github.io/sparkseed-website/#download) or [GitHub Releases](https://github.com/thewnz/sparkseed/releases/latest) and verify integrity against the published `SHA256SUMS` files:

| Platform | Artifact | Notes |
| --- | --- | --- |
| **Windows 10 / 11 (x64)** | `Sparkseed-0.10.1.exe` | NSIS installer with custom path, preserved local data, and in-app update push |
| **macOS Apple Silicon** | `Sparkseed-0.10.1-mac-arm64.dmg` / `.zip` | Native M1–M4 build; run `xattr -cr /Applications/Sparkseed.app` on first launch |
| **macOS Intel (x64)** | `Sparkseed-0.10.1-mac-x64.dmg` / `.zip` | Native x64 build; same first-launch command |
| **Android Phone & Pad** | `Sparkseed-Mobile-0.10.1-android-debug.apk` | Standalone (build 88), real-time update push, full-ratio reader & LAN sync |
| **iPhone / iPad (sideload)** | `Sparkseed-Mobile-0.10.1-ios-unsigned.ipa` | Unsigned IPA; sign and install with AltStore, Sideloadly, or a similar tool |
| **iPad / iPhone / Universal PWA** | `Sparkseed-Mobile-0.10.1-PWA.zip` | Extract and run `node serve-mobile.mjs` (default `:4178`) or host statically |

Desktop stores all data in a local SQLite database (37 tables, 16 MB page cache) alongside original PDF files; mobile and tablet store data in isolated local IndexedDB with one-click JSON backup/restore. The client uploads no research data. Anonymous usage statistics, on by default, send only feature counts, the platform and the app version. They contain no content, are not linked to an account, and can be turned off in Preferences → General & Data.

## Run from Source

Local development requires **Node.js 22+**.

```powershell
git clone https://github.com/thewnz/sparkseed.git
cd sparkseed
npm ci
npm start
```

Common scripts:

```powershell
npm test              # Run all 457 automated unit, security & regression tests
npm run build         # Build desktop renderer (src/ -> dist/)
npm run build:mobile  # Build mobile & tablet bundle (mobile-src/ -> dist-mobile/)
npm run dist:win      # Package Windows NSIS installer
npm run dist:mac      # Package macOS DMG / ZIP (run on macOS)
npm run pack:mobile   # Package offline mobile PWA ZIP
```

Repository layout (physically isolated desktop and mobile trees):

```text
sparkseed/
├── desktop/      # Electron main process, 200+ isolated IPC channels, 37-table SQLite & guards
├── src/          # Pure desktop React UI & styles (zero mobile branches)
├── mobile-src/   # Isolated phone & tablet React UI, API-Key engine & IndexedDB store
├── mobile/       # Capacitor Android / iOS native shell
├── scripts/      # Build, verification, update publishing & local preview scripts
├── test/         # 457 automated unit, security & cross-platform regression tests
└── docs/         # Real screenshots and documentation
```

**Current Scope & Notes**:
- Due to mobile OS sandboxing, phone and tablet builds intentionally omit local CLIs, local disk directory mounting, and desktop computer control, keeping direct API-Key and remote HTTP MCP connections only.
- macOS builds are currently unsigned; if Gatekeeper blocks first launch, run `xattr -cr /Applications/Sparkseed.app`.
- Account and cloud relay deployment is described in [Cloud sync](docs/cloud-sync.md). The server only forwards encrypted content and does not store research data.
- Maintainers can find update publishing instructions in [docs/update-push.md](docs/update-push.md) (Chinese).

## License (Open Core) & Contributing

Sparkseed uses an **Open Core** dual-licensing model: the public core in this repository is licensed under [AGPL-3.0](LICENSE) for free personal research, academic use, and open-source auditing. Closed-source redistribution, commercial SaaS hosting without AGPL disclosure, and commercial add-ons or Lab/Team deployments require a Commercial License—see [LICENSE-COMMERCIAL.md](LICENSE-COMMERCIAL.md). Third-party components retain their original licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Contributions are welcome—see [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
