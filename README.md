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
- 👨‍💻 **GitHub Profile:** [Techproking06](https://github.com/Techproking06)
- 💼 **LinkedIn:** [Aditya Singh Tomar](https://www.linkedin.com/in/aditya-singh-tomar06)
- 𝕏 **X:** [@Techproking06](https://x.com/Techproking06)

## 👨‍💻 Author

**Aditya Singh Tomar**

B.Tech — Mathematics & Computing  
Madhav Institute of Technology & Science (MITS), Gwalior

---

<p align="center">
  <strong>🛡️ PromptVeil</strong><br/>
  <em>Protect what should never leave your development environment.</em>
  <br/><br/>
  Built with a focus on practical developer security.
</p>
