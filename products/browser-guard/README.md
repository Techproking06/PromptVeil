# PromptVeil Browser Guard — v1.0.0

Chromium extension (Manifest V3) for ChatGPT Web. Intercepts file inputs,
drag & drop, clipboard paste and outbound requests; the shared core scans
locally and answers **allow / redact / block**.

Zero build step: `browser/extension/` **is** the extension — load it unpacked.

## Install

GUI: unzip → `chrome://extensions` → Developer mode → **Load unpacked** →
select `browser/extension` (or the extracted `promptveil-browser-guard` zip
folder). Pin it and open chatgpt.com — the network guard activates
automatically on supported ChatGPT tabs while the Master switch is on.

CLI (PowerShell):

```powershell
$dest = "$env:USERPROFILE\Downloads\promptveil-browser-guard.zip"
Invoke-WebRequest -Uri "https://promptveil-site.vercel.app/downloads/promptveil-browser-guard-1.0.0.zip" -OutFile $dest
(Get-FileHash $dest -Algorithm SHA256).Hash   # → 10d8e75891b2b32e1fa50c8f9ec788a092179eb80ccea151049752ac777c9713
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
- Network guard activates automatically per supported ChatGPT tab (new tabs,
  navigation, reload, browser restart) while the Master switch is on; switching
  the Master switch OFF pauses all guards and ON resumes automatic protection.
- Shows a debugger infobar; cancelling the infobar suppresses automatic
  re-attach for that tab until navigation, reload or a Master switch cycle.
  Conflicts with DevTools on the same tab and resumes automatically when
  DevTools closes; never shows active if attach failed.
- Bottom capsule is draggable (position persists locally); clicking it opens
  the real extension popup via `chrome.action.openPopup` on Chrome 127+, with
  a popup-window fallback on Chrome 116–126.
- Synthetic upload replays are `isTrusted: false`; the `change` path is racy by
  construction; files over 5 MB and images are uninspectable → blocked under
  fail-closed. Local regex only — no network, no model.
- Shared core: `browser/extension/src/core/` (same files the Agent Guard uses).
