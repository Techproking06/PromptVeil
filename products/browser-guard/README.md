# PromptVeil Browser Guard — v1.0.0

Chromium extension (Manifest V3) for ChatGPT Web. Intercepts file inputs,
drag & drop, clipboard paste and outbound requests; the shared core scans
locally and answers **allow / redact / block**.

Zero build step: `browser/extension/` **is** the extension — load it unpacked.

## Install

GUI: unzip → `chrome://extensions` → Developer mode → **Load unpacked** →
select `browser/extension` (or the extracted `promptveil-browser-guard` zip
folder). Pin it, open chatgpt.com, arm the network guard from the popup.

CLI (PowerShell):

```powershell
$dest = "$env:USERPROFILE\Downloads\promptveil-browser-guard.zip"
Invoke-WebRequest -Uri "https://promptveil-site.vercel.app/downloads/promptveil-browser-guard-1.0.0.zip" -OutFile $dest
(Get-FileHash $dest -Algorithm SHA256).Hash   # → 3b30d9cc69c30cb63b3c64519560893c2ff0802d2355c8c51db226f6b225dce0
Expand-Archive $dest -DestinationPath "$env:USERPROFILE\Downloads\promptveil-browser-guard" -Force
Start-Process "chrome" "chrome://extensions"  # one-time unpacked load (browser UI by design)
```

## Test

```bash
node browser/tests/detector-smoke.mjs   # core detector against the corpus
node browser/tests/run-tests.mjs        # full e2e: DOM + network + bypass matrix
```

## Facts and limits

- Min **Chrome 116**; Chrome / Edge / Brave / Arc. **Not** Firefox or Safari.
- Permissions: `storage` + `debugger`; host: `chatgpt.com` only.
- Network guard is per-tab, armed from the popup; shows a debugger infobar;
  conflicts with DevTools on the same tab; detach is reported, never hidden.
- Synthetic upload replays are `isTrusted: false`; the `change` path is racy by
  construction; files over 5 MB and images are uninspectable → blocked under
  fail-closed. Local regex only — no network, no model.
- Shared core: `browser/extension/src/core/` (same files the Agent Guard uses).
