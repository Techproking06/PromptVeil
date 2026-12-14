# PromptVeil Agent Guard — v1.0.0

OpenCode V2 server plugin. Registers seven hooks on
`session.prompt`, `session.context`, `session.compaction`, `tool.execute.before`,
`tool.execute.after`, `shell.create.before` and `permission.evaluate`. Prompts,
context, tool payloads and shell commands are scrubbed (vault token or
`[REDACTED:rule-id]`); `permission.evaluate` can hard-deny. Zero npm
dependencies; no API keys; no network.

Verified against **@opencode/plugin 2.0.27** hook shapes and the installed
OpenCode **2.0.27** build. Requires OpenCode V2, Node 18+.

## Install

GUI: extract into `<project>/.opencode/plugins/` (auto-loaded), restart
OpenCode. Optional policy at `<project>/.promptveil/policy.json`.

CLI:

```powershell
$dest = "$env:USERPROFILE\Downloads\promptveil-agent-guard.zip"
Invoke-WebRequest -Uri "https://promptveil-site.vercel.app/downloads/promptveil-agent-guard-1.0.0.zip" -OutFile $dest
(Get-FileHash $dest -Algorithm SHA256).Hash   # → cf95b2d1248191d2ad4310d2a7f7997a160196926565e2a829410299fd6130ba
Expand-Archive $dest -DestinationPath "$env:USERPROFILE\Downloads\promptveil-agent-guard" -Force
# register in the project: .opencode/plugins/promptveil-agent-guard (auto-load)
# or opencode.jsonc: "plugins": [ "./opencode/plugins/promptveil-agent-guard" ]
```

## Verify

```bash
node agent/tests/agent.test.mjs   # 29 mock-host tests: transforms, deny, vault, audit, plugin setup
node core/tests/core.test.mjs     # 40 shared-core tests
```

First session writes `.promptveil/audit.json` at the project root with a
`guard-loaded` lifecycle event, then redacted events (300-entry ring).

## Limits (read these)

- Only `permission.evaluate` can deny; transform hooks cannot reject — a
  payload that cannot be scrubbed keeps flowing (fail-closed transforms replace
  it with a marker, but do not stop the operation).
- No OS sandbox, no egress control, no universal subagent/MCP/tool coverage.
- The agent can still read files it has permission to open; results are
  scrubbed on the way back into context — mitigation, not containment.
- Vault tokens are dead handles without the in-process vault; detokenization
  inside the guard is deliberately disabled.
- Project-local policy can disable the guard — same trust caveat as any
  project-local plugin. Malformed policy never fails open.
