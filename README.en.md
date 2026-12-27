<div align="center">

<p>
  <a href="README.md">🇨🇳 简体中文</a> &nbsp;｜&nbsp; <b>🇺🇸 English</b> &nbsp;｜&nbsp; <a href="https://thewnz.github.io/sparkseed-website/">🌐 Official Website</a>
</p>

<img src="docs/media/v040/hero_banner_en.png" alt="Sparkseed — Local-First Multi-Agent Research Workbench" width="100%" />

<p>
  <a href="https://github.com/thewnz/sparkseed/releases/latest"><img src="https://img.shields.io/badge/Release-v0.7.8-C9431F?style=for-the-badge&logo=github&logoColor=white" alt="Release v0.7.8" /></a>
  <img src="https://img.shields.io/badge/Platform-Win%20%7C%20macOS%20%7C%20Android%20%7C%20PWA-1D2645?style=for-the-badge" alt="Windows, macOS, Android, PWA" />
  <img src="https://img.shields.io/badge/Workspaces-9%20Native%20Modules-3B49DF?style=for-the-badge" alt="9 Workspaces" />
  <img src="https://img.shields.io/badge/Writing%20%26%20Figures-LaTeX%20%2B%20Draw.io-176B52?style=for-the-badge" alt="LaTeX + Draw.io" />
  <img src="https://img.shields.io/badge/Open%20Compute-4%20CLIs%20%2B%20MCP-7C3AED?style=for-the-badge" alt="4 CLIs + MCP" />
  <img src="https://img.shields.io/badge/Tests-346%20Passing-10B981?style=for-the-badge" alt="346 Tests Passing" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge" alt="MIT License" /></a>
</p>

<h3>A Local-First Multi-Agent Research Workbench Across Desktop, Tablet, and Phone</h3>

[**🌐 Official Website**](https://thewnz.github.io/sparkseed-website/)　·　[**📦 Download v0.7.8 (All Platforms)**](https://github.com/thewnz/sparkseed/releases/latest)　·　[**🗂️ All Releases**](https://github.com/thewnz/sparkseed/releases)　·　[**🚀 Run from Source**](#-install--run-from-source)　·　[**🇨🇳 中文文档**](README.md)

</div>

---

> [!TIP]
> ### ✨ What's Inside v0.7.8 (Desktop · Tablet · Phone)
> - 🛡️ **v0.7.8 Full-Codebase Audit, Anti-Jank & Multi-Device Hardening**: Audited all 191 source modules—added 16 MB SQLite page cache, SQL-prefiltered `qaIndex` search, cached prepared statements, and set-based transactions on desktop; eliminated redundant double/triple structured cloning in mobile IndexedDB and halved PDF peak RAM; isolated hot renders via `React.memo` (`AgentMessageItem`, `BilingualReader`, search `Result` cards) and `rAF`-coalesced star-map/composer updates while pruning 600 legacy form lines + 350+ dead CSS lines; fixed desktop custom API creation, model-picker protocol preservation, Agent cross-session / Escape races, CJK IME Enter commits, and Pad rail / LaTeX template layout across all viewports; **346 automated tests passing**.
> - 📱 **Full Multi-Device Coverage**: **Windows & macOS (`arm64` / `x64`)**, standalone **Android Phone & Tablet APK (build 82)**, and **iPad / iPhone offline PWA**. Tablets (`>= 720px`) inherit full desktop multi-column ergonomics; phones (`<= 719px`) use a rebuilt `18:9` 5-tab layout with a **built-in API-Key LLM engine (no CORS limits)**—no PC required.
> - 🔌 **Redesigned in v0.7.6 · Agent Access Workbench**: Master-detail layout on desktop/tablet and drill-down directory on phone, organized into **`Local CLIs` / `Campus Networks` / `Mainstream Models` / `Custom & Local Servers`** with **8 one-click templates** (`SiliconFlow`, `OpenRouter`, `Kimi / Moonshot`, `OneAPI`, `Ollama`, `LM Studio`, `DeepSeek Anthropic`, `Zhipu Anthropic`), live Base URL preview (`#` raw override prevents `/v1/v1`), draft model discovery, pinned models, and latency diagnostics.
> - 📖 **Upgraded in v0.7.6 · 18-Source Search × Full-Paper Translation Q&A**: Zero-config search across 18 open academic sources; the 4-view bilingual PDF reader ships shared `paper-qa.mjs` indexing—**auto de-hyphenation, automatic References-page skipping to save tokens, and local chunk persistence (SQLite on desktop / IndexedDB on mobile)**—for page-cited Q&A inside the reader drawer and Agent chat.
> - 🤖 **3-Column Agent Workbench**: Unified `Socratic / Chat / Work` modes, round **Send / Stop** control (`Esc` instant interrupt), transactional SQLite **Branch / Rewind** (`branchSession` / `rewindSession`), mandatory human approval for writes, `realpath` sandboxing, and SSRF guards.
> - ✍️ **Native LaTeX Academic Writing**: **Simple / Split / Pro** manuscript sheet, visual **`MathLive`** formula editor, one-click `\cite{}` from local papers & `.bib` files, native **XeLaTeX / Tectonic** compilation (isolated fallback preview when TeX is absent), and `\input` path-escape blocking.
> - 🎨 **Dual-Engine Vector Figures & Linked Vault**: **4-Role Studio AI Vector Figures** (CSV-to-SVG, 20 journal presets, overlap reduced `17 → 0`) + independent **Draw.io Vector Board** (offline fallback); **TXT / Markdown / LaTeX** collapsible 3-pane vault with `[[wikilinks]]`, backlinks, outline, and 4 academic templates.
> - 🔐 **100% Local-First · MIT Licensed**: Electron 45, React 19, Vite 8, Capacitor, **37 SQLite tables**, **200+ isolated IPC channels**, 4 local CLIs (**Antigravity `agy` / Codex / Claude Code / Kimi Code**), **7 built-in academic skills**, **MCP** extensions, **346 passing tests**, and zero client telemetry.

---

## 📱 Native Across Desktop, Tablet & Phone

<table>
  <tr>
    <td width="52%" align="center" valign="middle">
      <img src="docs/media/v076/ss_mobile_home.png" alt="Sparkseed mobile home Socratic view" width="46%" />
      &nbsp;
      <img src="docs/media/v076/ss_mobile_agent.png" alt="Sparkseed mobile grouped Agent Access" width="46%" />
      <br />
      <sub><em>18:9 phone layout: Socratic Home (left) and drill-down grouped Agent Access (right)</em></sub>
    </td>
    <td width="48%" align="center" valign="middle">
      <img src="docs/media/v076/ss_pad_desk.png" alt="Sparkseed tablet landscape desktop layout" width="100%" />
      <br />
      <sub><em>Tablet (&gt;= 720px) landscape: full desktop navigation rail and multi-pane power</em></sub>
    </td>
  </tr>
</table>

- **Phone (`<= 719px`)**: 5-tab bottom bar (`Chat / Ideas / Papers / Notes / More`) + bottom sheet, audited for `360×720` (18:9) with floating tooltip portals skipped on mobile.
- **Tablet (`>= 720px`)**: Keeps the full desktop sidebar and multi-pane workflow—available via both Android APK and offline-cached iPadOS PWA.
- **API-Key-Only Mobile Engine**: Because mobile operating systems cannot execute local CLIs, phone and tablet builds strictly keep direct API-Key connections with zero CORS bottlenecks.

---

## 🎯 Why Sparkseed?

Replace six fragmented tools—**quick notes, reference manager, PDF translator, LaTeX editor, linked notes, figure tools, and cloud chat**—with one cohesive, local-first open-source workbench:

| Core Research Stage | 🔥 Sparkseed v0.7.8 (All Devices) | Generic Chat AI | Classic Reference Apps | Generic Linked Notes |
| :--- | :--- | :---: | :---: | :---: |
| 📱 **Multi-Device Native** | Desktop + Pad parity + 18:9 phone + PWA | ● Multi-device, no local DB | ▲ Trimmed mobile app | ▲ No research stack |
| ⚡ **Offline Quick Capture** | `Ctrl+Shift+Space` text/voice saved locally | ▲ Web & online only | × No capture hotkey | ▲ No research framing |
| 🧠 **Socratic Refinement** | `1–4` rapid choices + 4 reasoning frameworks | ▲ Unfocused essays | × Not supported | × Static text |
| 🔎 **Anti-Hallucination Check** | 2-round verbatim check across 32 PDF pages | × Fabricated citations | ▲ Manual verification | × No auto-checking |
| 📖 **18-Source + Full-Paper Q&A** | Ref-skipping + 4-view bilingual + DB Q&A | ▲ No persistent library | ▲ Plugin-dependent | × No native PDF desk |
| ✍️ **LaTeX Academic Writing** | Simple/Split/Pro + `MathLive` + live PDF | × Plain text copy-paste | × No writing studio | × No live LaTeX compile |
| 🗂️ **3-Format Linked Vault** | TXT / MD / LaTeX + `[[wikilinks]]` / backlinks | × Buried chat history | ▲ Isolated notes | ▲ Split from search |
| 🎨 **Dual-Engine Vector Figures** | 4-role AI SVG (`17 → 0`) + Draw.io vector board | × Uneditable raster | × No figure engine | × No journal presets |
| 🤖 **Guarded Agent Workbench** | Chat/Work + Send/Stop + Branch/Rewind | × No local guard/branch | × Not supported | × Not supported |
| 🔌 **Compute & Privacy** | 37 SQLite tables + 4 CLIs / Campus / 8 presets | × Cloud lock-in | ▲ Limited AI stack | ▲ Fragmented setup |

---

## 🔌 Redesigned in v0.7.6: Agent Access × Open Skills

<table>
  <tr>
    <td width="52%" align="center" valign="middle">
      <img src="docs/media/v076/ss_v076_providers.png" alt="Redesigned v0.7.6 Agent Access center" width="100%" />
      <br />
      <sub><em>v0.7.6 master-detail directory, live endpoint preview, and model manager</em></sub>
    </td>
    <td width="48%" valign="top">
      <h3>🧭 Compute-Neutral, Fast Setup &amp; Diagnostics</h3>
      <ul>
        <li><b>4 Provider Groups</b>: <code>Local CLIs</code> · <code>Campus Networks</code> · <code>Mainstream Models</code> · <code>Custom &amp; Local Servers</code>.</li>
        <li><b>4 Zero-Key Local CLIs</b>: Auto-detects <b>Antigravity (<code>agy</code>)</b>, <b>Codex CLI</b>, <b>Claude Code</b>, and <b>Kimi Code</b> on desktop.</li>
        <li><b>8 Built-in Templates</b>: <code>SiliconFlow</code>, <code>OpenRouter</code>, <code>Kimi / Moonshot</code>, <code>OneAPI</code>, <code>Ollama</code>, <code>LM Studio</code>, <code>DeepSeek Anthropic</code>, and <code>Zhipu Anthropic</code>.</li>
        <li><b>Endpoint Preview &amp; Draft Discovery</b>: Live request path preview (append <code>#</code> to prevent <code>/v1/v1</code>), unsaved model fetching, pinned models, and latency checks.</li>
      </ul>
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

## ✍️ LaTeX Academic Writing & Dual-Engine Figures

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>📄 LaTeX Academic Writing</h3>
      <ul>
        <li><b>Simple / Split / Pro</b> continuous manuscript sheet with visual <code>MathLive</code> equations.</li>
        <li>Pick local papers for one-click <code>\cite{}</code> and automatic <code>.bib</code> sync.</li>
        <li>Uses local <b>XeLaTeX / Tectonic</b> when available, or isolated live PDF pagination with <code>\input</code> isolation.</li>
      </ul>
      <img src="docs/media/v072/ss_v072_latex.png" alt="Sparkseed LaTeX Academic Writing Workbench" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h3>🎨 Studio AI Vector × Draw.io Board</h3>
      <ul>
        <li><b>4-Role Studio Pipeline</b>: Live table/CSV-to-SVG updates, <b>20 journal presets</b>, overlap reduced <code>17 → 0</code>.</li>
        <li>3-step block-by-block flowchart review with crossing-free orthogonal routing.</li>
        <li><b>Independent Draw.io Board</b>: Theme sync, offline fallback canvas, and <code>.drawio</code> / SVG / PNG / PDF / PPTX export.</li>
      </ul>
      <img src="docs/media/v040/ss_studio_v4.png" alt="Studio 4-Role Scientific Vector Figures" width="100%" />
    </td>
  </tr>
</table>

---

## 📖 18-Source Search × Bilingual PDF × Full-Paper Q&A

<table>
  <tr>
    <td width="56%" valign="top">
      <h3>🌟 Translate Once, Persist Locally, Cite Exact Pages</h3>
      <ul>
        <li>🔍 <b>Zero-Config 18-Source Search</b>: Concurrently searches OpenAlex, Crossref, Semantic Scholar, PubMed, Europe PMC, DBLP, DOAJ, OpenAIRE, arXiv, OpenReview, bioRxiv/medRxiv, HAL, DataCite, Zenodo, ERIC, PLOS, CORE, and open web with deduplication and venue tiering.</li>
        <li>📑 <b>4 Views &amp; Bidirectional Sync</b>: Instant switch across <code>Original / Bilingual / Reflow / Translation</code>, preserving figures while stripping watermarks and headers/footers.</li>
        <li>💬 <b>Shared <code>paper-qa.mjs</code> Engine</b>: De-hyphenates wrapped prose, skips pure <code>References</code> pages to save tokens, and persists chunks in desktop SQLite / mobile IndexedDB for page-cited Q&amp;A.</li>
      </ul>
    </td>
    <td width="44%" align="center" valign="middle">
      <img src="docs/media/v040/illus_reading_lantern.png" alt="Academic Reading Lantern Illustration" width="100%" />
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_pdf_desk.png" alt="Sparkseed 4-View Bilingual PDF Reader" width="96%" />
</p>

---

## ⚡ Quick Capture · Socratic Critique · 32-Page Verification · Vault

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🧠 Instant Capture &amp; 3-Round Critique</h3>
      <ul>
        <li><code>Ctrl+Shift+Space</code> offline capture for text, voice, and quotes.</li>
        <li>4 critique frameworks + keys <code>1–4</code> converge ideas in 3 rounds.</li>
        <li>Send passages straight to Evidence Verification or Agent Workbench.</li>
      </ul>
      <img src="docs/media/v072/ss_v072_dialogue.png" alt="Sparkseed Socratic Dialogue Workspace" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h3>🌌 32-Page Check &amp; 3D Constellation</h3>
      <ul>
        <li>Reads open PDFs verbatim (first 32 pages); blocks unverified citations.</li>
        <li>Gallery, List, Dossier, and 3D Starmap uncover cross-project threads.</li>
        <li>Human-approved Soul &amp; Memory profile with 12-version rollback.</li>
      </ul>
      <img src="docs/media/v040/ss_idea_starmap.png" alt="3D Idea Constellation Starmap" width="100%" />
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_notes_library.png" alt="Sparkseed 3-Pane Linked Markdown Vault" width="96%" />
</p>

---

## 🏛️ Four-Layer Local-First Architecture &amp; Security

<table>
  <tr>
    <td width="38%" align="center" valign="middle">
      <img src="docs/media/v040/illus_four_layer_pavilion.png" alt="Four-Layer Local Research Architecture" width="100%" />
    </td>
    <td width="62%" valign="top">
      <h3>🔐 Hardened for Academic Labs and Enterprise R&amp;D</h3>
      <ol>
        <li><b>L4 · Multi-Device Interface Shell</b><br />Desktop &amp; tablet (<code>&gt;= 720px</code>) share multi-pane layout · Phone (<code>&lt;= 719px</code>) 18:9 5-tab bar · 4 low-fatigue themes · <code>Ctrl+K</code> palette · <b>28-step / 27-scene</b> guide · First-launch GitHub Star prompt.</li>
        <li><b>L3 · Multi-Agent Orchestration</b><br />Socratic critique · 32-page check · Shared <code>paper-qa.mjs</code> full-paper Q&amp;A · 4-role figures · Send/Stop, Branch &amp; Rewind Workbench · 4-channel resumable daemon.</li>
        <li><b>L2 · Open Compute &amp; Protocol Bridge</b><br />4 zero-key desktop CLIs · Campus/VPN slots · 8 API templates &amp; <code>#</code> raw endpoint override · Standalone mobile API-Key engine · 7 built-in skills · stdio / HTTP MCP.</li>
        <li><b>L1 · Local Persistence &amp; Security Guards</b><br /><b>37 SQLite tables</b> (IndexedDB on mobile/tablet) · <b>200+ isolated IPC channels</b> · OS-encrypted secrets · <b>SSRF &amp; <code>will-navigate</code> guards</b> · <b>isolated LaTeX builds blocking <code>\input</code> escapes</b> · <b>zero cloud uploads / zero telemetry</b> · <b>338 passing tests</b>.</li>
      </ol>
    </td>
  </tr>
</table>

---

## 🚀 Install &amp; Run from Source

### Option 1: Download Prebuilt Packages (`v0.7.8`)
Download from the [**Releases page**](https://github.com/thewnz/sparkseed/releases/latest) or the [**official website**](https://thewnz.github.io/sparkseed-website/#download) and verify checksums (`SHA256SUMS-win.txt` / `SHA256SUMS-mac.txt` / `SHA256SUMS-mobile.txt`):

| Platform | Artifact | Notes |
| :--- | :--- | :--- |
| **Windows 10/11 (x64)** | `Sparkseed-0.7.8.exe` | NSIS installer with custom path, preserved local data, and in-app update push (`updates.json`) |
| **macOS Apple Silicon** | `Sparkseed-0.7.8-mac-arm64.dmg` / `.zip` | Native M1–M4 build; run `xattr -cr /Applications/Sparkseed.app` if Gatekeeper warns |
| **macOS Intel (x64)** | `Sparkseed-0.7.8-mac-x64.dmg` / `.zip` | Native x64 build; same first-launch command |
| **Android Phone & Pad** | `Sparkseed-Mobile-0.7.8-android-debug.apk` | Standalone (build 82), API-Key engine; desktop layout on Pad, 5-tab bar on phone |
| **iPad / iPhone / Universal PWA** | `Sparkseed-Mobile-0.7.8-PWA.zip` | Extract and run `node serve-mobile.mjs` (default `:4178`) or host statically |

### Option 2: Run from Source (Node.js 22+)

```powershell
git clone https://github.com/thewnz/sparkseed.git
cd sparkseed
npm ci
npm start
```

<details>
<summary>🛠️ Development, Mobile Build, Testing &amp; Packaging Commands</summary>

```powershell
# Run all 346 automated tests
npm test

# Build desktop / mobile & tablet bundles
npm run build
npm run build:mobile

# Package desktop installers / offline PWA zip
npm run dist:win
npm run dist:mac    # run on macOS
npm run pack:mobile
```

Built with Electron 45, React 19, Vite 8, PDF.js, Capacitor, and local SQLite. Sparkseed's original code is released under the [MIT License](LICENSE). Third-party components retain their respective licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

</details>

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
