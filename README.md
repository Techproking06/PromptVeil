# PromptVeil

**Let AI Read Your Code, Not Your Credentials.**

PromptVeil is a local-first, secret-focused protection layer for supported AI workflows. It helps reduce accidental exposure of credentials when developers paste prompts, share code, or send content to AI tools.

🌐 **Live Website:** https://promptveil-site.vercel.app/  
💻 **Source Code:** https://github.com/Techproking06/PromptVeil

## What It Does

PromptVeil uses a shared protection core across two integrations:

- **Browser Guard** — protects supported browser workflows by inspecting supported page and network paths.
- **Agent Guard** — integrates with OpenCode to inspect and transform supported agent inputs, with enforcement limited to verified permission-denial paths.

The core makes explainable, sink-aware decisions:

| Decision | Meaning |
|---|---|
| **ALLOW** | Let the content continue unchanged. |
| **REDACT** | Replace a detected secret with a safe placeholder. |
| **BLOCK** | Stop a supported operation when the applicable enforcement path allows it. |

## Design Principles

- **Local-first:** Protection runs locally; no mandatory cloud backend.
- **No mandatory ML:** Detection does not require a machine-learning service.
- **Secret-focused:** Prioritizes credentials and other sensitive developer secrets.
- **Explainable:** Decisions are associated with detection rules and audit events.

## Scope and Limitations

PromptVeil is not an operating-system sandbox, network firewall, or universal data-loss-prevention system. Coverage depends on the supported browser and OpenCode integration paths. It cannot guarantee detection of every secret, including encoded, split, or otherwise transformed values.

OpenCode enforcement is limited to the hooks and events the integration can reliably control; transformation-only hooks do not provide hard blocking.

## Project Status

This repository contains the PromptVeil website and its supporting source and QA scripts. Product verification and benchmark figures presented on the website are identified as frozen v6 evaluation artifacts; they should not be interpreted as universal or production guarantees.

## Links

- **Website:** https://promptveil-site.vercel.app/
- **GitHub:** https://github.com/Techproking06/PromptVeil
- **Creator:** [Techproking06](https://github.com/Techproking06)
- **LinkedIn:** https://www.linkedin.com/in/aditya-singh-tomar06
- **X:** https://x.com/Techproking06
