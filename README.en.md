<div align="center">

<p>
  <a href="README.md">🇨🇳 简体中文</a> &nbsp;｜&nbsp; <b>🇺🇸 English</b> &nbsp;｜&nbsp; <a href="使用说明.md">📘 User Guide (ZH)</a>
</p>

<img src="docs/media/v040/hero_banner_en.png" alt="Sparkseed — Local-First Multi-Agent Research Desktop Workbench" width="100%" />

<p>
  <img src="https://img.shields.io/badge/Release-v0.7.4-E85D3F?style=for-the-badge&logo=github&logoColor=white" alt="Release v0.7.4" />
  <img src="https://img.shields.io/badge/Platform-Windows%20%26%20macOS-1D2645?style=for-the-badge" alt="Windows & macOS" />
  <img src="https://img.shields.io/badge/Workspaces-9%20Native%20Modules-3B49DF?style=for-the-badge" alt="9 Workspaces" />
  <img src="https://img.shields.io/badge/Writing%20%26%20Figures-LaTeX%20%2B%20Draw.io-176B52?style=for-the-badge" alt="LaTeX + Draw.io" />
  <img src="https://img.shields.io/badge/Open%20Compute-4%20CLIs%20%2B%20MCP-7C3AED?style=for-the-badge" alt="4 CLIs + MCP" />
  <img src="https://img.shields.io/badge/Tests-319%20Passing-10B981?style=for-the-badge" alt="319 Tests Passing" />
  <img src="https://img.shields.io/badge/Privacy-100%25%20Local%20SQLite-F59E0B?style=for-the-badge" alt="100% Local SQLite" />
</p>

<h3>A Local-First Multi-Agent Research Desktop Workbench for Scholars, Labs, and R&amp;D Teams</h3>

[**📦 Download v0.7.4 (Windows / macOS)**](https://github.com/thewnz/sparkseed/releases/latest)　·　[**🗂️ All Releases**](https://github.com/thewnz/sparkseed/releases)　·　[**🚀 Run from Source**](#-install--run-from-source)　·　[**🇨🇳 中文文档**](README.md)

</div>

---

> [!TIP]
> ### ✨ What's Inside v0.7.4
> - 🤖 **Upgraded in v0.7.4 · 3-Column Agent Workbench**: Unified `Socratic / Chat / Work` modes, draft handoff, slash commands and code highlighting with a unified round **Send / Stop** button (`Esc` instant interrupt), minimalist message action bar (**Copy / Branch / Rewind / Thumbs Up & Down / More / relative time**), transactional SQLite `branchSession` / `rewindSession`, right-side Overview / Trace / Plugins / Env inspector, mandatory human approval for writes, `realpath` sandboxing, and SSRF guards.
> - ✍️ **Upgraded in v0.7.3 · Native LaTeX Academic Writing**: Continuous manuscript sheet with **Simple / Split / Pro** modes, visual **`MathLive` formula editor**, one-click `\cite{}` from local papers & `.bib` files, priority native **XeLaTeX / Tectonic** compilation (isolated non-persistent PDF fallback with `128 KB` log cap), and **source-level file-read isolation**.
> - 📖 **18-Source Search × 4-View Bilingual PDF Reader**: Zero-config concurrent search across OpenAlex, Crossref, Semantic Scholar, PubMed, Europe PMC, DBLP, DOAJ, OpenAIRE, arXiv, OpenReview, bioRxiv/medRxiv, HAL, DataCite, Zenodo, ERIC, PLOS, CORE, and open web (with discipline presets and AI sorting); layout-aware parsing with **Original / Bilingual / Reflow / Translation**, bidirectional hover sync, shared annotations, 5C reading, and **2–4 paper comparison matrices**.
> - 🗂️ **TXT / Markdown / LaTeX 3-Format Notes Vault**: Collapsible 3-pane workspace with `TXT / Markdown / LaTeX` split & reading sheet, `[[wikilinks]]`, backlinks, live outline, and 4 academic templates.
> - 🎨 **Dual-Engine Scientific Figures**: **4-Role Studio AI Vector Figures** (Plan / Verify / Draw / Polish, live table/CSV-to-SVG, 3-step flowchart review, real spectroscopy overlap reduced `17 → 0`) paired with an independent **Draw.io Vector Board** (templates, theme sync, offline fallback, `.drawio` / SVG / PNG / PDF / PPTX export).
> - ⚡ **Offline Capture × Socratic Critique × Interactive Guide**: Global `Ctrl+Shift+Space` capture, `1–4` Socratic refinement, 32-page verbatim PDF verification, 3D Idea Starmap, 12-version Soul &amp; Memory profile, plus a refreshed **28-step / 27-scene interactive User Guide** featuring live Agent Workbench &amp; LaTeX demos, progress bar tracking, theme-aware cursor, and `prefers-reduced-motion` support.
> - 🔐 **100% Local Encrypted Storage × Open Compute**: Electron 45, React 19, Vite 8, 33 SQLite tables, **191+ IPC channels**, **97 monoline `lucide-react` icons**, `backdrop-filter` kept at **9**, entry bundle **`145.7 KB`**, 4 local CLIs (**Antigravity `agy` / Codex / Claude Code / Kimi Code**), Ollama/vLLM endpoints, **7 built-in academic skills**, and **319 passing tests**.

---

## 🎯 Why Sparkseed?

Replace six disconnected apps—**quick notes, reference manager, PDF translator, LaTeX editor, linked notes, figure tools, and cloud chat**—with one cohesive, local-first desktop workbench:

| Core Research Stage | 🔥 Sparkseed v0.7.4 (Native) | Generic Chat AI | Classic Reference Apps | Generic Linked Notes |
| :--- | :--- | :---: | :---: | :---: |
| ⚡ **Offline Quick Capture** | `Ctrl+Shift+Space` text/voice saved locally | ▲ Web & online only | × No capture hotkey | ▲ No research framing |
| 🧠 **Socratic Refinement** | `1–4` rapid choices + 4 reasoning frameworks | ▲ Unfocused essays | × Not supported | × Static text |
| 🔎 **Anti-Hallucination Check** | 2-round verbatim check across 32 PDF pages | × Fabricated citations | ▲ Manual verification | × No auto-checking |
| 📖 **18-Source + Bilingual PDF** | Zero-login 18-source + 4-view sync + compare matrix | ▲ No persistent library | ▲ Plugin-dependent | × No native PDF desk |
| ✍️ **LaTeX Academic Writing** | Simple/Split/Pro + `MathLive` + live PDF | × Plain text copy-paste | × No writing studio | × No live LaTeX compile |
| 🗂️ **3-Format Linked Vault** | TXT / MD / LaTeX + `[[wikilinks]]` / backlinks | × Buried chat history | ▲ Isolated notes | ▲ Split from search |
| 🎨 **Dual-Engine Vector Figures** | 4-role AI SVG (`17 → 0`) + Draw.io vector board | × Uneditable raster | × No figure engine | × No journal presets |
| 🤖 **Guarded Agent Workbench** | Chat/Work + Send/Stop + Branch/Rewind | × No local guard/branch | × Not supported | × Not supported |
| 🔐 **Local Privacy & Compute** | 100% local SQLite + 4 CLIs / private + MCP | × Cloud lock-in | ▲ Limited AI stack | ▲ Fragmented setup |

---

## ✍️ New in v0.7: Native LaTeX Academic Writing

<table>
  <tr>
    <td width="44%" valign="top">
      <h3>📄 Write &amp; Compile Directly Inside Your Paper Library</h3>
      <ul>
        <li>🔀 <b>Simple &amp; Professional Dual Modes</b>: Draft titles, abstracts, sections, and equations effortlessly in Simple mode, or switch to full LaTeX source with command completion and snippet insertion.</li>
        <li>📚 <b>Native Library &amp; <code>.bib</code> Citations</b>: Pick papers from your local library to insert <code>\cite{}</code> and auto-maintain references, with drag-and-drop <code>.bib</code> / <code>.tex</code> import and export.</li>
        <li>📑 <b>Live Paginated PDF Preview</b>: Uses local <b>XeLaTeX / Tectonic</b> automatically when installed, and seamlessly falls back to live system PDF pagination when no TeX distribution is present.</li>
        <li>🛡️ <b>Hardened Compilation Guard</b>: Prevents <code>\input</code> / <code>\include</code> from reading files outside the manuscript directory; optional AI guidance only applies changes upon explicit author confirmation.</li>
      </ul>
    </td>
    <td width="56%" align="center" valign="middle">
      <img src="docs/media/v072/ss_v072_latex.png" alt="Sparkseed v0.7.2 LaTeX Academic Writing Workbench" width="100%" />
      <br />
      <sub><em>v0.7.2 live screenshot: collapsible manuscript rail, LaTeX editor, and side-by-side live PDF preview</em></sub>
    </td>
  </tr>
</table>

---

## ⚡ Quick Capture · Socratic Critique · 32-Page Verification · 3D Starmap

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🧠 Instant Capture, 3-Round Convergence</h3>
      <ul>
        <li><b>Global Offline Capture</b>: Press <code>Ctrl+Shift+Space</code> anywhere for text, voice, or clipboard capture directly into local SQLite.</li>
        <li><b>Rapid 1–4 Key Critique</b>: Four built-in reasoning frameworks focus each round on a single critical divergence.</li>
        <li><b>v0.7.2 Aligned Record Cards</b>: Send highlighted passages directly to Evidence Verification, link PDF pages, or hand off to the Agent Workbench.</li>
      </ul>
      <img src="docs/media/v072/ss_v072_dialogue.png" alt="Sparkseed v0.7.2 Socratic Dialogue Workspace" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h3>🌌 Verbatim Verification &amp; 3D Constellation</h3>
      <ul>
        <li><b>2-Round 32-Page Source Check</b>: Automatically retrieves open PDFs and verifies claims verbatim against real page numbers—blocking hallucinations.</li>
        <li><b>3D Idea Starmap</b>: Gallery, List, Full Dossier, and Constellation views uncover complementary threads across past projects.</li>
        <li><b>Soul &amp; Memory Dual Profile</b>: Human-approved profile updates with 12-version one-click rollback.</li>
      </ul>
      <img src="docs/media/v040/ss_idea_starmap.png" alt="3D Idea Constellation Starmap" width="100%" />
    </td>
  </tr>
</table>

<details>
<summary>🎬 Watch Interactive Walkthrough GIFs (Quick Capture & PDF Evidence Linking)</summary>
<br />
<p align="center">
  <img src="docs/media/guide-journey.gif" alt="Quick Capture and Socratic Discussion Demo" width="48%" />
  <img src="docs/media/guide-evidence.gif" alt="PDF Evidence Verification Demo" width="48%" />
</p>
</details>

---

## 📖 18-Source Search × 4-View Bilingual PDF Reader

<table>
  <tr>
    <td width="56%" valign="top">
      <h3>🌟 Read Dense Academic PDFs with Native Clarity</h3>
      <ul>
        <li>🔍 <b>Zero-Config 18-Source Search</b>: Concurrently searches OpenAlex, Crossref, Semantic Scholar, PubMed, Europe PMC, DBLP, DOAJ, OpenAIRE, arXiv, OpenReview, bioRxiv/medRxiv, HAL, DataCite, Zenodo, ERIC, PLOS, CORE, and open web with 6 discipline presets, deduplication, venue tiering, and AI sorting.</li>
        <li>📑 <b>4 Seamless Views &amp; Layout-Aware Reflow</b>: Switch across <code>Original</code>, <code>Bilingual</code>, <code>Reflow</code>, and <code>Translation</code>; preserves cropped figures in reading order while filtering watermarks and headers/footers.</li>
        <li>🎯 <b>Bidirectional Hover Sync &amp; Dual Annotations</b>: Hover translated blocks to box-highlight matching source paragraphs, with shared multi-color highlights and inline notes across both panes.</li>
        <li>📊 <b>5C Triage &amp; Multi-Paper Matrix</b>: 5-minute 5C summaries, paired excerpts, glossaries, quizzes, and <b>2–4 paper comparison matrices</b> saved straight to your vault.</li>
      </ul>
    </td>
    <td width="44%" align="center" valign="middle">
      <img src="docs/media/v040/illus_reading_lantern.png" alt="Six-Source Reading Lantern Illustration" width="100%" />
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_pdf_desk.png" alt="Sparkseed 4-View Bilingual PDF Reader" width="96%" />
</p>

---

## 🗂️ 3-Pane Collapsible Linked Markdown Vault

<table>
  <tr>
    <td width="44%" align="center" valign="middle">
      <img src="docs/media/v040/illus_writing_journal.png" alt="Academic Writing Journal Illustration" width="100%" />
    </td>
    <td width="56%" valign="top">
      <h3>🧩 Auto-Archived Insights &amp; Focused Linked Writing</h3>
      <ul>
        <li>📐 <b>Collapsible 3-Pane Focus</b>: Multi-tab editing with instant <code>Edit / Split / Reading</code> (<code>Ctrl+E</code>) switching and distraction-free zen mode.</li>
        <li>🔗 <b>True Bidirectional Links</b>: Type <code>[[</code> for instant note autocomplete and creation, paired with live <b>Outline</b>, <b>Backlinks</b>, and <code>#tag</code> aggregation.</li>
        <li>⚡ <b>Structured Ergonomics</b>: Built-in <code>/</code> slash commands, Callouts, interactive checklists, and live Markdown tables.</li>
        <li>📄 <b>4 Academic Templates</b>: Prebuilt templates for literature notes, experiment logs, lab meetings, and rebuttals with one-click <code>.md</code> export.</li>
      </ul>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_notes_library.png" alt="Sparkseed 3-Pane Linked Markdown Vault" width="96%" />
</p>

---

## 🎨 v0.7 Dual-Engine Figures: Studio AI Vector × Draw.io Board

<table>
  <tr>
    <td width="46%" valign="top">
      <h3>🔬 Automated AI Vector Figures + Precision Manual Refinement</h3>
      <ul>
        <li><b>4-Role Studio AI Pipeline</b>: Plan, Verify, Draw, and Polish roles collaborate with live table/CSV-to-SVG updates, <b>20 journal presets</b>, and automated overlap checks (spectroscopy test reduced <code>17 → 0</code>).</li>
        <li><b>3-Step Block-by-Block Flowchart Audit</b>: Lock structural flow first, review or revise individual blocks, then run crossing-free orthogonal layout.</li>
        <li><b>New in v0.7 · Independent Draw.io Board</b>: Dedicated vector canvas with research flow templates, automatic dark/light theme sync, offline fallback board, and native <code>.drawio</code> / SVG / PNG / PDF / PPTX export.</li>
      </ul>
    </td>
    <td width="54%" align="center" valign="middle">
      <img src="docs/media/v040/ss_studio_v4.png" alt="Studio 4-Role Scientific Vector Figures" width="100%" />
    </td>
  </tr>
</table>

---

## 🤖 Autonomous Agent Workbench × Open Compute &amp; MCP

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🛡️ Guarded Agent &amp; 4-Channel Background Runner</h3>
      <ul>
        <li><b>Human-in-the-Loop Safety</b>: Workspace I/O, web retrieval, and MCP tools run with explicit approval gates on write actions, <code>realpath</code> sandboxing, and SSRF protection.</li>
        <li><b>Resumable 4-Channel Daemon</b>: Planning, screening, deep verification, and cross-round synthesis run asynchronously with breakpoint resume and fingerprint deduplication.</li>
      </ul>
      <img src="docs/media/v072/ss_v072_agent.png" alt="Sparkseed v0.7.2 Autonomous Agent Workbench" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h3>🔌 Compute-Neutral × 7 Built-in Academic Skills</h3>
      <ul>
        <li><b>4 Zero-Key Local CLIs</b>: Auto-detects <b>Antigravity CLI (<code>agy</code>)</b>, <b>Codex CLI</b>, <b>Claude Code</b>, and <b>Kimi Code CLI</b>—reusing existing local quotas.</li>
        <li><b>Cloud + Private + MCP</b>: 6 mainstream providers + campus/enterprise private slots (Ollama, vLLM) + <b>7 built-in academic skills</b> + custom <code>SKILL.md</code> &amp; stdio/HTTP MCP tools.</li>
      </ul>
      <img src="docs/media/v040/ss_agent_providers.png" alt="Open Compute and 4 Local CLIs" width="100%" />
    </td>
  </tr>
</table>

<details>
<summary>🧩 View 7 Built-in High-Star Academic Skills Panel</summary>
<br />
<p align="center">
  <img src="docs/media/v040/ss_skills_panel.png" alt="7 Built-in High-Star Academic Skills" width="90%" />
</p>
</details>

---

## 🏛️ Four-Layer Local-First Architecture &amp; Security Hardening

<table>
  <tr>
    <td width="38%" align="center" valign="middle">
      <img src="docs/media/v040/illus_four_layer_pavilion.png" alt="Four-Layer Local Research Architecture" width="100%" />
    </td>
    <td width="62%" valign="top">
      <h3>🔐 Hardened for Academic Labs and Enterprise R&amp;D</h3>
      <ol>
        <li><b>L4 · Restrained Desktop Shell</b><br />9 native workspaces · 4 low-fatigue themes · <b>97</b> monoline <code>lucide-react</code> icons · <code>Ctrl+K</code> palette · <b>28-step / 27-scene</b> interactive guide · <code>backdrop-filter ≤ 12</code> (currently 9) · <code>145.7 KB</code> entry JS.</li>
        <li><b>L3 · Multi-Agent Orchestration</b><br />Socratic refinement · 32-page verbatim check · 4-role vector figures · <b>Send/Stop, Branch &amp; Rewind</b> Agent Workbench · 4-channel resumable background daemon.</li>
        <li><b>L2 · Open Compute &amp; Protocol Bridge</b><br />4 local CLIs (with path TTL caching) · 6 mainstream + private Ollama/vLLM endpoints · 7 built-in skills · stdio / HTTP MCP tools.</li>
        <li><b>L1 · Local Encrypted SQLite &amp; Security Guards</b><br />33 structured SQLite tables · <b>191+ IPC channels</b> · <code>nodeIntegration: false</code> &amp; academic browser <code>will-navigate</code> guard · <b>OS-encrypted API secrets</b> · <b>SSRF guard</b> · <b>isolated LaTeX PDF partition (128 KB log cap) &amp; out-of-manuscript read guard</b> · <b>zero cloud uploads</b> · <b>319 passing tests</b>.</li>
      </ol>
    </td>
  </tr>
</table>

---

## 🚀 Install &amp; Run from Source

### Option 1: Install the Desktop App (Windows & macOS)
1. Download the installer for your platform from the [**Releases page**](https://github.com/thewnz/sparkseed/releases/latest) and verify its SHA-256 checksum:
   - **Windows 10/11 (x64)**: `Sparkseed-0.7.4.exe`
   - **macOS Apple Silicon (arm64)**: `Sparkseed-0.7.4-mac-arm64.dmg` (or `.zip`)
   - **macOS Intel (x64)**: `Sparkseed-0.7.4-mac-x64.dmg` (or `.zip`)
2. On macOS, drag `Sparkseed.app` into `/Applications`. Because builds are currently unsigned, run `xattr -cr /Applications/Sparkseed.app` once in Terminal if Gatekeeper warns on first launch.
3. Quick capture, PDF reading, linked Markdown notes, and the offline diagram board work **100% offline**. Connect a local CLI or any API endpoint under **Preferences → Agent Access** for AI features.

### Option 2: Run from Source (Developers)
Install **Node.js 22+** (Node.js 24 recommended) on Windows and open PowerShell in the repository root:

```powershell
npm.cmd ci
npm.cmd start
```

<details>
<summary>🛠️ Development, Testing &amp; Packaging Commands</summary>

```powershell
# Run all 319 automated tests
npm.cmd test

# Build frontend bundle
npm.cmd run build

# Build Windows NSIS installer
npm.cmd run dist:win

# Build macOS arm64 + x64 installers (.dmg / .zip) on macOS
npm run dist:mac
```

Built with Electron 45, React 19, Vite 8, PDF.js, and local SQLite. Sparkseed's original project code is available under the [MIT License](LICENSE). Third-party components and assets retain their respective licenses and attributions; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

</details>


Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
