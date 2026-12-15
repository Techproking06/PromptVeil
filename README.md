# 🛡️ PromptVeil

### Let AI Read Your Code, Not Your Credentials.

**A local-first, secret-focused protection layer for AI-assisted development.**

<p align="left">
  <a href="https://promptveil-site.vercel.app/">
    <img src="https://img.shields.io/badge/🌐_Live_Website-PromptVeil-8065E8?style=for-the-badge" alt="Live Website" />
  </a>
  <a href="https://github.com/Techproking06/PromptVeil">
    <img src="https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github" alt="GitHub Repository" />
  </a>
</p>

---

## ⚠️ The Problem

AI tools have become part of everyday software development. Developers routinely paste code, prompts, terminal commands and project context into AI-powered tools.

But there's a hidden risk: sensitive credentials can accidentally travel along with the content being shared.

API keys, access tokens and other secrets may end up in prompts or tool inputs without the developer noticing.

**PromptVeil is built to help prevent accidental secret exposure before sensitive content reaches supported AI workflow destinations.**

## 🔐 What is PromptVeil?

PromptVeil is a local-first protection layer designed to identify and handle sensitive developer secrets across supported browser and OpenCode workflows.

It uses a shared protection core to inspect content, evaluate its destination and apply an explainable decision.

| Decision | Action |
|:---:|---|
| 🟢 **ALLOW** | Content continues unchanged. |
| 🟣 **REDACT** | Detected sensitive content is replaced with a safe placeholder. |
| 🔴 **BLOCK** | A supported operation is denied when an enforcement hook permits it. |

The objective is simple: help developers use AI tools without unnecessarily exposing the credentials their projects depend on.

## ⚙️ Architecture

PromptVeil follows a shared-core architecture with two integration layers.

```text
              SUPPORTED AI WORKFLOWS
                        |
              +---------+---------+
              |                   |
         Browser Guard        Agent Guard
              |                   |
              +---------+---------+
                        |
                  SHARED CORE
                        |
               Detection & Analysis
                        |
                 Sink-aware Rules
                        |
                 Decision Engine
                        |
           +------------+------------+
           |            |            |
          ALLOW        REDACT       BLOCK
           |            |            |
           +------------+------------+
                        |
                   Audit Events
```

### 🌐 Browser Guard

Protects supported browser-based AI workflows by inspecting relevant page and network paths.

- Detects configured secret patterns in supported content paths.
- Applies redaction or blocking where the integration can enforce it.
- Uses browser debugging capabilities for supported network interception.
- Provides visibility into protection decisions.

### 🤖 Agent Guard

Integrates with OpenCode to bring secret protection into supported AI-agent workflows.

- Inspects supported agent prompts and tool-related inputs.
- Transforms detected secrets before they reach supported downstream operations.
- Uses permission evaluation for supported hard-denial decisions.
- Records explainable protection events.

Both integrations use the same underlying protection logic rather than maintaining separate detection systems.

## 📦 Downloads & Checksums

Versioned distributable packages live in [`releases/`](releases/) and are served at
`https://promptveil-site.vercel.app/downloads/` (same artifacts, same hashes).
Canonical sums: [`releases/SHA256SUMS.txt`](releases/SHA256SUMS.txt).

| Package | Version | SHA-256 |
| --- | --- | --- |
| `promptveil-browser-guard-1.0.0.zip` | 1.0.0 (MV3) | `10d8e75891b2b32e1fa50c8f9ec788a092179eb80ccea151049752ac777c9713` |
| `promptveil-agent-guard-1.0.0.zip` | 1.0.0 | `cf95b2d1248191d2ad4310d2a7f7997a160196926565e2a829410299fd6130ba` |

## 🛠️ Installation

Both products are installed from the website's install sections (GUI / CLI tabs)
or with the commands below.

### Browser Guard — GUI

1. **Download** — click **Add to Browser** in the Install section (`promptveil-browser-guard-1.0.0.zip`).
2. **Verify** the SHA-256 above.
3. **Extract** — keep the inner `promptveil-browser-guard/` folder.
4. Open `chrome://extensions` → **Developer mode** → **Load unpacked** → select that folder.
5. **Pin** PromptVeil and open chatgpt.com: status shows *Protecting* with live
   Allow / Redact / Block counters; the network guard activates automatically
   while the Master switch is on (no manual arm step). Drag the bottom capsule
   to reposition it; click it to open the extension popup.

> Chrome Web Store: not published yet. No store listing link exists until an official listing goes live.

### Browser Guard — CLI (Windows PowerShell)

```powershell
# 1. Download
$dest = "$env:USERPROFILE\Downloads\promptveil-browser-guard.zip"
Invoke-WebRequest -Uri "https://promptveil-site.vercel.app/downloads/promptveil-browser-guard-1.0.0.zip" -OutFile $dest

# 2. Verify — compare with 10d8e75891b2b32e1fa50c8f9ec788a092179eb80ccea151049752ac777c9713
(Get-FileHash $dest -Algorithm SHA256).Hash

# 3. Extract
Expand-Archive $dest -DestinationPath "$env:USERPROFILE\Downloads\promptveil-browser-guard" -Force

# 4. Open chrome://extensions to complete the one-time unpacked load
Start-Process "chrome" "chrome://extensions"
```

**Limitations (accurate):** unpacked-extension loading is a browser UI action by
design — no browser installs a random folder from the command line; the CLI
covers download, verification and extraction. Minimum **Chrome 116** (MV3);
Chrome, Edge, Brave and Arc supported; **Firefox and Safari are not**. DOM
interception can be detected by pages (`isTrusted` on synthetic replays) and
the `change` path is racy by construction; the network guard is tab-scoped,
activates automatically while the Master switch is on (OFF pauses all guards;
ON resumes), shows a debugger infobar (cancelling suppresses re-attach for that
tab until navigation/reload or a Master switch cycle), and conflicts with
DevTools on the same tab (resumes automatically when DevTools closes). The
bottom capsule is draggable and clicking it opens the real extension popup
(`chrome.action.openPopup` on Chrome 127+; popup-window fallback on Chrome
116–126). Scans are local regex only (13 built-in rules); nothing is uploaded.

### Agent Guard — GUI

1. **Download** `promptveil-agent-guard-1.0.0.zip` and verify its SHA-256.
2. **Extract** into `<project>/.opencode/plugins/` — OpenCode loads plugin
   folders from `.opencode/plugins/` automatically on the next start.
3. **Restart OpenCode** in that project.
4. **Configure (optional):** create `<project>/.promptveil/policy.json` from the
   template in the web install section. Fields are validated field-by-field by
   the shared core; a malformed file falls back to safe defaults and is audited
   — it never fails open.
5. **Confirm:** after the first session, `<project>/.promptveil/audit.json`
   contains a `guard-loaded` lifecycle event, then redacted events (300-entry
   ring, secret-free).

### Agent Guard — CLI and verify

```powershell
# 1. Download
$dest = "$env:USERPROFILE\Downloads\promptveil-agent-guard.zip"
Invoke-WebRequest -Uri "https://promptveil-site.vercel.app/downloads/promptveil-agent-guard-1.0.0.zip" -OutFile $dest

# 2. Verify — compare with cf95b2d1248191d2ad4310d2a7f7997a160196926565e2a829410299fd6130ba
(Get-FileHash $dest -Algorithm SHA256).Hash

# 3. Install into your project and register the plugin
Expand-Archive $dest -DestinationPath "$env:USERPROFILE\Downloads\promptveil-agent-guard" -Force
# add to <project>/opencode.jsonc:
#   { "$schema": "https://opencode.ai/config.json",
#     "plugins": [ ".opencode/plugins/promptveil-agent-guard" ] }

# 4. Verify
opencode --version                 # OpenCode V2 (verified against 2.0.27)
Set-Location "$env:USERPROFILE\Downloads\promptveil-agent-guard"
node agent/tests/agent.test.mjs     # packaged test suite — no OpenCode process needed
Get-Content "<project>\.promptveil\audit.json"
```

**Compatibility:** OpenCode **V2** (hooks verified against `@opencode/plugin`
2.0.27 type shapes); Node 18+. The plugin requests **no permissions** and has
**zero npm dependencies**. **Limit:** only `permission.evaluate` can hard-deny;
every other hook is a transform hook — the guard cannot reject operations it
only rewrites. No OS sandboxing, no network egress control, no universal
subagent/tool coverage, no reversibility for vault tokens inside sessions.
Reading files the agent may read is not prevented (results are scrubbed on the
way back into context). Project-local policy can disable the guard — same trust
caveat as any project-local plugin.

## 🎯 Core Principles

| Principle | What it means |
|---|---|
| 🏠 **Local-first** | Designed to operate locally without requiring a mandatory cloud backend. |
| 🧠 **No mandatory ML** | Core protection does not depend on an external machine-learning service. |
| 🔑 **Secret-focused** | Prioritizes developer credentials and sensitive secrets. |
| 🎯 **Sink-aware** | Considers supported destinations when evaluating content. |
| 🔍 **Explainable** | Makes protection decisions understandable through rules and audit events. |
| 🧩 **Shared architecture** | One protection core serves multiple supported integrations. |

## 🧪 Verification & Evaluation

PromptVeil includes automated tests, integration checks and a deterministic evaluation corpus.

The website presents selected results from the **frozen v6 evaluation artifacts**, including:

- Detection precision and recall.
- True positives, false positives and false negatives.
- Browser Guard and Agent Guard verification checks.
- Deterministic demonstration scenarios.

These results describe the evaluated version and test conditions. They are not universal detection guarantees or claims of production-wide security coverage.

For evaluation figures and methodology, visit the [live website](https://promptveil-site.vercel.app/).

### Current release test results (v1.0.0 packages)

| Suite | Result |
| --- | --- |
| Shared core (`core/tests/core.test.mjs`) | 40 passed / 0 failed |
| Agent Guard mock-host (`agent/tests/agent.test.mjs`) | 29 passed / 0 failed |
| Browser Guard e2e (DOM + network, headless Chromium) | 52 pass / 0 fail / 1 partial |
| Website QA (`npm run qa`) | 82/82 |
| Install-section checks (`npm run qa:install`) | 27/27 |

## 🔍 Scope & Limitations

PromptVeil is a focused protection layer, not a replacement for a complete security platform.

- It is **not** an operating-system sandbox or network firewall.
- It does not provide universal protection across every browser, AI tool or application.
- Browser coverage depends on supported browser interception paths.
- Agent Guard enforcement depends on the hooks and events the host application exposes. Some hooks transform content but cannot independently deny an operation.
- Encoded, split or otherwise transformed secrets may evade detection.
- File inspection is subject to supported formats and parsing limitations.
- Local-first operation does not eliminate the need for secure credential storage and good development practices.

These boundaries are important to understanding what PromptVeil does—and what it does not claim to do.

## 📌 Project Information

| Detail | Information |
|---|---|
| **Project** | PromptVeil |
| **Category** | Developer Security / AI Security |
| **Architecture** | Shared Core + Browser and Agent Integrations |
| **Operating Approach** | Local-first |
| **Machine Learning** | Not mandatory |
| **Primary Integrations** | Supported Browser Workflows, OpenCode |
| **Academic Context** | SIP Final Project |
| **Institution** | MITS Gwalior |

## 🔗 Connect & Explore

- 🌐 **Live Website:** [promptveil-site.vercel.app](https://promptveil-site.vercel.app/)
- 💻 **Source Code:** [github.com/Techproking06/PromptVeil](https://github.com/Techproking06/PromptVeil)
- 📦 **Releases:** [`releases/`](releases/) · **Install:** the website → *Install* (two product cards, GUI / CLI details)
- 👨‍💻 **GitHub Profile:** [Techproking06](https://github.com/Techproking06)
- 💼 **LinkedIn:** [Aditya Singh Tomar](https://www.linkedin.com/in/aditya-singh-tomar06)
- 𝕏 **X:** [@Techproking06](https://x.com/Techproking06)

## 🧩 Development

```
products/browser-guard/   packaged Browser Guard (extension source = browser/extension)
products/agent-guard/     packaged Agent Guard (plugin = agent/plugin)
tools/package.mjs         packs releases/ zips, SHA-256 sums, public/downloads/, src/lib/downloads.ts
src/                      the website (Vite + React + TypeScript)
qa/                       website QA suites (functional + install checks)
```

```bash
npm install
npm run build          # type-check + production build
npm run qa              # 82 functional checks (needs `npm run preview`)
npm run qa:install      # 18 install-section checks
node tools/package.mjs  # rebuild release zips + checksums
node products/agent-guard/core/tests/core.test.mjs      # shared core
node products/agent-guard/agent/tests/agent.test.mjs    # agent guard
node products/browser-guard/browser/tests/run-tests.mjs # browser guard e2e
```

The frozen original sources live outside this repository (`Actual PromptVeil Files/`,
V1–V6); `products/` carries the packaged working copies — rewritten originals never.

---

<p align="center">
  <strong>🛡️ PromptVeil</strong><br/>
  <em>Protect what should never leave your development environment.</em>
  <br/><br/>
  Built with a focus on practical developer security.
</p>
