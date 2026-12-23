<div align="center">

<p>
  <a href="README.md">🇨🇳 简体中文</a> &nbsp;｜&nbsp; <b>🇺🇸 English</b>
</p>

<img src="docs/media/v040/hero_banner_en.png" alt="Sparkseed — Local-First Research Multi-Agent Workspace" width="100%" />

<p>
  <img src="https://img.shields.io/badge/Design-Luminous%20Atelier-E85D3F?style=for-the-badge&logo=github&logoColor=white" alt="Luminous Atelier" />
  <img src="https://img.shields.io/badge/Platform-Windows%20Desktop-3B49DF?style=for-the-badge&logo=windows&logoColor=white" alt="Windows" />
  <img src="https://img.shields.io/badge/Built--in%20Skills-7%20High--Star%20Academic-176B52?style=for-the-badge&logo=sparkles&logoColor=white" alt="7 Skills" />
  <img src="https://img.shields.io/badge/CLI%20Agents-4%20Local%20CLIs%20%2B%20Custom-7C3AED?style=for-the-badge&logo=gnubash&logoColor=white" alt="4 CLIs" />
  <img src="https://img.shields.io/badge/Tests-283%20Passing-10B981?style=for-the-badge&logo=checkmarx&logoColor=white" alt="283 Tests" />
  <img src="https://img.shields.io/badge/Privacy-100%25%20Local%20SQLite-F59E0B?style=for-the-badge&logo=sqlite&logoColor=white" alt="100% Local" />
</p>

[**📦 Download Windows Release**](https://github.com/thewnz/sparkseed/releases/latest)　·　[**🗂️ All Releases**](https://github.com/thewnz/sparkseed/releases)　·　[**🚀 Run from Source**](#-install--run-from-source)　·　[**🇨🇳 中文文档**](README.md)

</div>

---

> [!TIP]
> ### ✨ Key Highlights & Design Philosophy
> - 🎨 **Luminous Atelier Desktop Craft**: Eight unified workspaces framed by `54px` frosted command bars and thin custom scrollbars, offering **Light / Paper / Graphite / Black** eye-friendly themes, four jewel-tone dual accents, choreographed spring micro-motion, and flash-free 1-frame theme switching.
> - 📖 **4-View Layout-Aware Bilingual PDF Reader**: Semantic block extraction (1-column & 2-column layouts, cropped figures re-embedded in reading order, watermark/header/footer filtering), instant switching across **Original / Side-by-Side Bilingual / Paragraph Reflow / Translation-Only**, smooth continuous multi-page scrolling, **bidirectional hover bounding-box sync** on the original PDF, shared multi-color annotations & inline note cards on both source and translation, plus inline citation preview.
> - 🗂️ **3-Pane Collapsible Bidirectional Markdown Vault**: Multi-tab editing, instant **Edit / Split / Reading** (`Ctrl+E`) switching, `[[wikilink]]` autocomplete & click-to-jump/create, live right-hand **Outline** & **Backlinks** panels, `/` slash commands, Callout blocks, interactive checklists, and `#tag` aggregation.
> - 🤖 **4 Local CLIs + Streamlined/Custom APIs + 7 Built-in Academic Skills**: Auto-detected **Antigravity CLI (`agy`)** alongside Codex, Claude Code, and Kimi Code; streamlined 6 mainstream cloud providers + campus compute slot + unlimited custom OpenAI/Anthropic-compatible endpoints; preloaded **7 high-star open-source academic skills** to guarantee strong output quality even on lightweight models.
> - 🛡️ **Reliability & Privacy Hardening**: Global portaled modals eliminating dialog freeze edge cases; 33 local structured SQLite tables + OS-encrypted API keys + zero cloud upload, 158 strictly matched IPC channels, backed by **283 passing automated tests**.

---

## 🎯 Why Sparkseed?

Unify five fragmented research steps—**AI chat, reference manager, translation plugin, linked notes, and figure drafting**—inside one calm, local-first desktop studio:

| Core Research Stage | 🔥 Sparkseed Native Loop | Generic Chat AI | Classic Reference Apps | Generic Linked Notes |
| :--- | :--- | :---: | :---: | :---: |
| ⚡ **Offline Quick Capture** | `Ctrl+Shift+Space` text/voice saved locally | ▲ Requires web & network | × No capture hotkey | ▲ No research framing |
| 🧠 **Socratic Refinement** | `1–4` rapid choices + 4 reasoning frameworks | ▲ Long unfocused essays | × Not supported | × Static text |
| 🔎 **Anti-Hallucination Check** | 2-round check reading 32 PDF pages verbatim | × Fabricated citations | ▲ Manual verification | × No auto-checking |
| 📖 **6-Source + 4-View Reader** | Zero-login 6-source search + bilingual sync | ▲ No persistent library | ▲ Plugin-dependent | × No native PDF desk |
| 🌌 **Idea Starmap × Memory** | Scored constellation + 12-version profile | ▲ Opaque memory | × Static tags only | ▲ Manual linking |
| 🎨 **4-Role Vector Figures** | Plan / Verify / Draw / Polish + live SVG | × Uneditable raster text | × No figure studio | × No journal rules |
| 🔐 **Local Privacy × Open AI** | 100% local SQLite + 4 CLIs / Custom + 7 Skills | × Cloud lock-in | ▲ Limited AI stack | ▲ Fragmented sync |

---

## 📖 4-View Layout-Aware Bilingual PDF Reader

<table>
  <tr>
    <td width="56%" valign="top">
      <h3>🌟 Read Dense Academic PDFs with Effortless Clarity</h3>
      <ul>
        <li>🔍 <b>Zero-Config 6-Source Search</b>: Query Crossref, arXiv, OpenAlex, Semantic Scholar, Europe PMC, and open web simultaneously with smart deduplication and one-click PDF import.</li>
        <li>📑 <b>4 Seamless Reading Views</b>: Switch instantly between <code>Original</code>, <code>Bilingual</code>, <code>Reflow</code>, and <code>Translation</code> with a draggable split resizer and collapsible sidebars.</li>
        <li>🎯 <b>Bidirectional Paragraph Sync</b>: Hover any translated block to highlight its exact bounding box on the source PDF; toggle Steady Alignment or Free Scroll and retranslate individual paragraphs on hover.</li>
        <li>🖍️ <b>Dual-Pane Annotations & 5C Triage</b>: Highlight and annotate directly on both source and translation panes with cropped figures in reading order, then save 5-minute 5C summaries straight into your vault.</li>
      </ul>
    </td>
    <td width="44%" align="center" valign="middle">
      <img src="docs/media/v040/illus_reading_lantern.png" alt="Six-Source Reading Lantern Illustration" width="100%" />
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_pdf_desk.png" alt="Sparkseed 4-View Bilingual PDF Reader" width="96%" />
  <br />
  <sub><em>Live screenshot: 36-page Mamba paper in side-by-side bilingual view with continuous PDF scrolling and bidirectional bounding-box sync</em></sub>
</p>

---

## 🗂️ 3-Pane Collapsible Bidirectional Markdown Vault

<table>
  <tr>
    <td width="44%" align="center" valign="middle">
      <img src="docs/media/v040/illus_writing_journal.png" alt="Academic Writing Journal Illustration" width="100%" />
    </td>
    <td width="56%" valign="top">
      <h3>✍️ Auto-Archived Discussion Insights & Focused Writing</h3>
      <ul>
        <li>🧩 <b>Collapsible 3-Pane Studio</b>: Multi-tab workspace with real-time <code>Edit / Split / Reading</code> (<code>Ctrl+E</code>) modes and one-click zen focus.</li>
        <li>🔗 <b>True Bidirectional Links</b>: Type <code>[[</code> for instant note autocomplete and click-to-jump/create, paired with live right-hand <b>Outline</b>, <b>Backlinks</b>, and <code>#tag</code> indexing.</li>
        <li>⚡ <b>Rich Authoring Ergonomics</b>: Built-in <code>/</code> slash command menu, Callouts, interactive task checkboxes, and live Markdown table rendering.</li>
        <li>📄 <b>4 Academic Templates + Auto-Sync</b>: Prebuilt templates for literature notes, experiment logs, lab meetings, and peer-review rebuttals, with one-click <code>.md</code> export.</li>
      </ul>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/v040/ss_notes_library.png" alt="Sparkseed 3-Pane Markdown Vault" width="96%" />
  <br />
  <sub><em>Live screenshot: 3-pane collapsible Markdown vault with multi-tab bar, live split preview (callouts, wikilinks, tables, checkboxes), and right-hand outline</em></sub>
</p>

---

## 🤖 Open Multi-Model Access × 7 Built-in Academic Skills

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🔌 4 Local CLIs + Streamlined & Custom APIs</h3>
      <ul>
        <li><b>4 Zero-Key Local CLI Agents</b>: Reuse your signed-in <b>Codex CLI</b>, <b>Claude Code</b>, <b>Kimi Code CLI</b>, and the newly added <b>Antigravity CLI (<code>agy</code>)</b> without pasting keys.</li>
        <li><b>Clean & Extensible</b>: 6 mainstream providers (OpenAI, Claude, Gemini, DeepSeek, Qwen, GLM) + campus gateway slot + <b>unlimited custom OpenAI/Anthropic-compatible endpoints</b> (Ollama, vLLM, OpenRouter, etc.).</li>
      </ul>
      <img src="docs/media/v040/ss_agent_providers.png" alt="Multi-Model and CLI Access Center" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h3>🧩 7 Built-in High-Star Academic Skills</h3>
      <ul>
        <li><b>End-to-End Quality Floor</b>: Curated open-source research skills enabled out of the box covering <b>Socratic critique, PRISMA verification, 5C reading/translation, experimental rigor, IMRaD writing, rebuttals, and FigGenie scientific figures</b>.</li>
        <li><b>Strong Results Even on Smaller Models</b>: Task-matched skill injection keeps reasoning sharp; easily import custom <code>SKILL.md</code> packs or connect <b>MCP tools</b>.</li>
      </ul>
      <img src="docs/media/v040/ss_skills_panel.png" alt="7 Built-in High-Star Academic Skills" width="100%" />
    </td>
  </tr>
</table>

---

## 🔎 Socratic Critique · Evidence Verification · Idea Starmap · Vector Studio

<table>
  <tr>
    <td width="56%" valign="top">
      <h3>🔥 From a Half-Formed Spark to Verified Claims & Publication Figures</h3>
      <ul>
        <li>⚡ <b>Global Quick Capture + 3-Round Socratic Follow-ups</b>: Hit <code>Ctrl+Shift+Space</code> anytime to save ideas offline, then press keys <code>1–4</code> to sharpen vague thoughts into testable hypotheses.</li>
        <li>🛡️ <b>2-Round Verbatim Source Verification</b>: Automatically fetches open arXiv PDFs and reads up to 32 pages verbatim—blocking fabricated citations before they reach your notes.</li>
        <li>🌌 <b>Idea Constellation & Evolving Memory</b>: Visualize cross-topic links on an interactive starmap with a 12-version rollbackable research profile.</li>
        <li>🎨 <b>4-Role Studio v4 Vector Figures</b>: Plan, verify, draw, and visually polish editable SVG charts and diagrams with automated overlap checks.</li>
      </ul>
    </td>
    <td width="44%" align="center" valign="middle">
      <img src="docs/media/v040/illus_evidence_lens.png" alt="Verbatim Evidence Verification Lens" width="100%" />
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/v040/ss_idea_starmap.png" alt="Idea Constellation Starmap" width="100%" />
      <br />
      <sub><em>Idea Constellation Starmap: discover complementary research threads automatically</em></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/v040/ss_studio_v4.png" alt="Studio v4 Scientific Figure Engine" width="100%" />
      <br />
      <sub><em>Studio v4: 4-role collaborative vector figure studio with live SVG preview</em></sub>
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

## 🏛️ Four-Layer Local-First Architecture

<table>
  <tr>
    <td width="38%" align="center" valign="middle">
      <img src="docs/media/v040/illus_four_layer_pavilion.png" alt="Four-Layer Glass Research Pavilion Architecture" width="100%" />
    </td>
    <td width="62%" valign="top">
      <h3>✨ Built Like a Four-Story Transparent Research Workshop</h3>
      <ol>
        <li><b>🎨 Top Layer · Paper-Craft Research Desk</b><br />8 desktop workspaces · 4-view bilingual PDF reader · 3-pane linked Markdown vault · <code>Ctrl+K</code> command palette · 76 custom hand-drawn icons & 4 low-fatigue themes.</li>
        <li><b>🧠 Layer 3 · Multi-Agent Orchestration Hub</b><br />3-round Socratic refinement · 2-round verbatim verification · 4-channel background task runner · 4-role vector figure pipeline.</li>
        <li><b>🌉 Layer 2 · Open Ecosystem Bridge</b><br />4 local CLIs + mainstream/custom APIs + 7 built-in academic skills + MCP external tools + 6-source academic search.</li>
        <li><b>🔐 Foundation · 100% Local Encrypted Knowledge Base</b><br />33 structured SQLite tables · resumable offline storage · zero cloud upload of unpublished ideas · OS-encrypted credentials · <b>283 automated tests passing</b>.</li>
      </ol>
    </td>
  </tr>
</table>

---

## 🚀 Install & Run from Source

### Option 1: Install the Windows Desktop App
1. Download the latest Windows x64 installer from the [**Releases page**](https://github.com/thewnz/sparkseed/releases).
2. Capture, PDF reading, and linked note-taking work **100% offline**. To enable AI discussions, verification, or bilingual translation, connect a local CLI or any API provider under **Preferences → Agent Access**.

### Option 2: Run from Source (Developers)
Install **Node.js 22+** (Node.js 24 recommended) on Windows and open PowerShell in the repository root:

```powershell
npm.cmd ci
npm.cmd start
```

<details>
<summary>🛠️ Development, Testing & Packaging Commands</summary>

```powershell
# Run all 283 automated tests
npm.cmd test

# Build frontend bundle
npm.cmd run build

# Build Windows NSIS installer
npm.cmd run dist:win
```

Built with Electron, React 19, Vite 8, PDF.js, and local SQLite. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for licenses and attributions.

</details>
