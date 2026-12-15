import { useRef, useState, type ReactNode } from 'react'
import { CommandBlock, GuideStep, MetaRow } from './InstallShared'
import { AGENT_GUARD, BROWSER_GUARD } from '../lib/downloads'

const LIVE = 'https://promptveil-site.vercel.app'

/* Install section (04) — two product cards. Choose your guard → download or
   install → you're ready. Guides, permissions and limits are concise and open
   from the card; nothing claims automatic installation. */

function Details({ id, summary, children }: { id: string; summary: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDetailsElement>(null)
  return (
    <details
      ref={ref}
      id={id}
      className="idetail"
      onToggle={() => setOpen(ref.current?.open ?? false)}
    >
      <summary className="idetail__sum mono">
        <span>{summary}</span>
        <span className="idetail__chev" aria-hidden="true">
          {open ? '−' : '+'}
        </span>
      </summary>
      <div className="idetail__body">{children}</div>
    </details>
  )
}

/* Beginner-friendly guide with a copyable chrome://extensions shortcut. */
function BrowserGuide() {
  return (
    <>
      <h4 className="idetail__title mono">Installation steps</h4>
      <ol className="isteps">
        <GuideStep index="1" title="Download" copy="Click Add to Browser to download the extension ZIP." />
        <GuideStep index="2" title="Extract" copy="Right-click the downloaded ZIP and select Extract All." />
        <GuideStep index="3" title="Open extensions" copy="Open the extensions page in your browser:">
          <CommandBlock
            label="copy this"
            lines={['chrome://extensions']}
          />
        </GuideStep>
        <GuideStep index="4" title="Enable Developer mode" copy="Turn on Developer mode (top-right of that page)." />
        <GuideStep index="5" title="Load unpacked" copy="Click Load unpacked and select the extracted Browser Guard extension folder — the one that directly contains manifest.json." />
      </ol>
      <GuideStep index="6" title="Done" copy="Pin it and open chatgpt.com — protection starts automatically while the Master switch is on, with no manual arm step. Drag the bottom capsule to reposition it; click it to open the extension popup. The one-time unpacked load itself stays manual, as browsers require." />
    </>
  )
}

function BrowserCard() {
  return (
    <article className="icard icard--browser">
      <header className="icard__head">
        <span className="icard__tag mono">Browser Guard · Web uploads</span>
        <h3>Protect your browser uploads</h3>
        <p className="icard__line">
          Detects and blocks exposed credentials in files and data sent through
          supported browser workflows.
        </p>
      </header>

      <a className="icard__action" href={BROWSER_GUARD.url} download>
        <span>
          <small className="mono">Free ZIP · v{BROWSER_GUARD.version}</small>
          Add to Browser
        </span>
        <span className="icard__action-arrow" aria-hidden="true">
          ↓
        </span>
      </a>

      <div className="icard__quick">
        <p className="icard__quick-line">
          Clicking <strong>Add to Browser</strong> downloads the extension ZIP.
          A quick manual load follows — nothing installs by itself.
        </p>
        <Details id="bg-details" summary="Installation Guide">
          <BrowserGuide />
          <h4 className="idetail__title mono">CLI · verify the download</h4>
          <CommandBlock
            label="powershell"
            lines={[
              `(Get-FileHash "$env:USERPROFILE\\Downloads\\promptveil-browser-guard-1.0.0.zip" -Algorithm SHA256).Hash  # expect ${BROWSER_GUARD.sha256}`,
            ]}
          />
          <div className="idetail__meta">
            <MetaRow
              items={[
                { k: 'Version', v: `1.0.0 · Manifest V3 · min. Chrome 116` },
                { k: 'Browsers', v: 'Chromium-based — Chrome, Edge, Brave, Arc. Not Firefox or Safari' },
                { k: 'Host pages', v: 'ChatGPT Web (chatgpt.com) — other sites are not covered' },
                { k: 'Permissions', v: 'storage + debugger · nothing is uploaded' },
                { k: 'Checksum', v: BROWSER_GUARD.sha256 },
                { k: 'Boundaries', v: 'tab-scoped auto network guard (Master switch pauses); click capsule for popup (Chrome 127+ native, 116–126 popup window); DOM replay is page-observable; not universal protection' },
              ]}
            />
          </div>
        </Details>
      </div>
    </article>
  )
}

function AgentCard() {
  return (
    <article className="icard icard--agent">
      <header className="icard__head">
        <span className="icard__tag mono">Agent Guard · CLI workflows</span>
        <h3>Protect your AI coding workflows</h3>
        <p className="icard__line">
          Detects and redacts exposed credentials in prompts, tool inputs and
          shell commands across supported CLI coding-agent workflows.
        </p>
      </header>

      <a className="icard__action" href={AGENT_GUARD.url} download>
        <span>
          <small className="mono">Free ZIP · v{AGENT_GUARD.version}</small>
          Download Agent Guard
        </span>
        <span className="icard__action-arrow" aria-hidden="true">
          ↓
        </span>
      </a>

      <div className="icard__quick">
        <p className="icard__quick-line">
          Install into your CLI agent project with PowerShell:
        </p>
        <CommandBlock
          label="powershell · install"
          lines={[
            `Invoke-WebRequest -Uri "${LIVE}/downloads/promptveil-agent-guard-1.0.0.zip" -OutFile "$env:TEMP\\pv-agent.zip"; Expand-Archive "$env:TEMP\\pv-agent.zip" -DestinationPath ".opencode\\plugins" -Force`,
          ]}
        />
        <Details id="ag-details" summary="Installation Guide">
          <h4 className="idetail__title mono">After the command</h4>
          <ol className="isteps">
            <GuideStep index="1" title="Restart OpenCode" copy="Open the project and restart OpenCode — the plugin loads automatically from .opencode/plugins/." />
            <GuideStep index="2" title="Confirm" copy="After the first session, .promptveil/audit.json appears with a guard-loaded event." />
          </ol>
          <h4 className="idetail__title mono">CLI · register + verify</h4>
          <CommandBlock
            label="opencode.jsonc"
            lines={[`{ "$schema": "https://opencode.ai/config.json", "plugins": [ ".opencode/plugins/promptveil-agent-guard" ] }`]}
          />
          <div className="idetail__meta">
            <MetaRow
              items={[
                { k: 'Version', v: `1.0.0 · OpenCode V2 plugin (verified on 2.0.27) · Node 18+` },
                { k: 'Supported', v: 'OpenCode is the currently supported CLI integration' },
                { k: 'Permissions', v: 'none — no API keys, no network, zero npm dependencies' },
                { k: 'Enforcement', v: 'permission.evaluate can deny; other hooks transform only' },
                { k: 'Checksum', v: AGENT_GUARD.sha256 },
                { k: 'Not covered', v: 'Claude Code, Gemini CLI, Codex CLI and other CLI agents are not supported integrations' },
              ]}
            />
          </div>
        </Details>
      </div>
    </article>
  )
}

export function InstallSection() {
  return (
    <section
      id="install"
      className="section install"
      data-veil-section="4"
      aria-labelledby="install-title"
    >
      <div className="shell">
        <header className="section__head install__head">
          <p className="eyebrow" data-reveal>
            <span>04</span>
            <span className="eyebrow__rule" aria-hidden="true" />
            <span>Install</span>
          </p>
          <div className="section__headline">
            <h2 id="install-title" data-reveal>
              Choose your guard. <em>Download or install.</em>
            </h2>
            <p className="section__intro" data-reveal>
              Two products, one shared core, three decisions. Pick the guard for
              your workflow — protection runs locally.
            </p>
          </div>
        </header>

        <div className="install__grid install__grid--cards">
          <BrowserCard />
          <AgentCard />
        </div>
      </div>
    </section>
  )
}
