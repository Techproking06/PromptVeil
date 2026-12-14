import { useRef, useState, type ReactNode } from 'react'
import { CommandBlock, GuideStep, MetaRow } from './InstallShared'
import { AGENT_GUARD, BROWSER_GUARD } from '../lib/downloads'

const LIVE = 'https://promptveil-site.vercel.app'

/* One install section, two product cards: choose your guard → download or
   install → you're ready. Full GUI/CLI guides live behind "Installation
   details" so the first view stays one glance. */

function Details({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDetailsElement>(null)
  return (
    <details
      ref={ref}
      className="idetail"
      onToggle={() => setOpen(ref.current?.open ?? false)}
    >
      <summary className="idetail__sum mono">
        <span>Installation details</span>
        <span className="idetail__chev" aria-hidden="true">
          {open ? '−' : '+'}
        </span>
      </summary>
      <div className="idetail__body">{children}</div>
    </details>
  )
}

function ProductCard({
  kind,
  tag,
  title,
  line,
  fits,
  downloadLabel,
  quick,
  details,
}: {
  kind: 'browser' | 'agent'
  tag: string
  title: string
  line: string
  fits: string
  downloadLabel: string
  quick: ReactNode
  details: ReactNode
}) {
  const meta = kind === 'browser' ? BROWSER_GUARD : AGENT_GUARD
  return (
    <article className={`icard icard--${kind}`}>
      <header className="icard__head">
        <span className="icard__tag mono">{tag}</span>
        <h3>{title}</h3>
        <p className="icard__line">{line}</p>
      </header>

      <a className="icard__action" href={meta.url} download>
        <span>
          <small className="mono">v{meta.version} · {fits}</small>
          {downloadLabel}
        </span>
        <span className="icard__action-arrow" aria-hidden="true">
          ↓
        </span>
      </a>

      <div className="icard__quick">{quick}</div>

      <Details>{details}</Details>
    </article>
  )
}

const BROWSER_QUICK = (
  <>
    <p className="icard__quick-line">
      After downloading: <code className="mono">chrome://extensions</code> →
      Developer mode → <strong>Load unpacked</strong> (one click by browser
      design — no browser installs an unpacked folder from the command line).
    </p>
    <CommandBlock
      label="powershell · verify"
      lines={[
        `(Get-FileHash "$env:USERPROFILE\\Downloads\\promptveil-browser-guard-1.0.0.zip" -Algorithm SHA256).Hash`,
      ]}
    />
  </>
)

const AGENT_QUICK = (
  <>
    <p className="icard__quick-line">
      One-line install into your project (downloads first, then installs — copy
      this line):
    </p>
    <CommandBlock
      label="powershell · install"
      lines={[
        `Invoke-WebRequest -Uri "${LIVE}/downloads/promptveil-agent-guard-1.0.0.zip" -OutFile "$env:TEMP\\pv-agent.zip"; Expand-Archive "$env:TEMP\\pv-agent.zip" -DestinationPath ".opencode\\plugins" -Force`,
      ]}
    />
  </>
)

const BROWSER_DETAILS = (
  <>
    <div className="idetail__grid">
      <div>
        <h4 className="mono">GUI</h4>
        <ol className="isteps">
          <GuideStep index="1" title="Download &amp; verify" copy="Grab the package above; compare its SHA-256 with the value on the card." />
          <GuideStep index="2" title="Load unpacked" copy="Unzip, then chrome://extensions → Developer mode → Load unpacked → select the promptveil-browser-guard folder." />
          <GuideStep index="3" title="Pin &amp; arm" copy="Pin it, open chatgpt.com, and arm the per-tab network guard from the popup." />
        </ol>
      </div>
      <div>
        <h4 className="mono">CLI</h4>
        <ol className="isteps">
          <GuideStep index="1" title="Download &amp; verify">
            <CommandBlock
              label="powershell"
              lines={[
                `$dest = "$env:USERPROFILE\\Downloads\\promptveil-browser-guard.zip"`,
                `Invoke-WebRequest -Uri "${LIVE}/downloads/promptveil-browser-guard-1.0.0.zip" -OutFile $dest`,
                `(Get-FileHash $dest -Algorithm SHA256).Hash`,
                `# expect ${BROWSER_GUARD.sha256}`,
              ]}
            />
          </GuideStep>
          <GuideStep index="2" title="Extract, then load">
            <CommandBlock
              label="powershell"
              lines={[
                `Expand-Archive $dest -DestinationPath "$env:USERPROFILE\\Downloads\\promptveil-browser-guard" -Force`,
                `Start-Process "chrome" "chrome://extensions"  # one-time unpacked load`,
              ]}
            />
          </GuideStep>
        </ol>
      </div>
    </div>
    <div className="idetail__meta">
      <MetaRow
        items={[
          { k: 'Version', v: `1.0.0 · Manifest V3` },
          { k: 'Browsers', v: 'Chrome, Edge, Brave, Arc — min. Chrome 116. Not Firefox/Safari' },
          { k: 'Permissions', v: 'storage + debugger · host: chatgpt.com only' },
          { k: 'Checksum', v: BROWSER_GUARD.sha256 },
          { k: 'Store', v: 'Chrome Web Store listing is not live — unpacked load only' },
          { k: 'Not a universal guard', v: 'tab-scoped network guard, page-observable DOM replay' },
        ]}
      />
    </div>
  </>
)

const AGENT_DETAILS = (
  <>
    <div className="idetail__grid">
      <div>
        <h4 className="mono">GUI</h4>
        <ol className="isteps">
          <GuideStep index="1" title="Download &amp; verify" copy="Download the package and compare its SHA-256 with the card value." />
          <GuideStep index="2" title="Place &amp; restart" copy="Extract into <project>/.opencode/plugins/ — OpenCode loads it automatically. Restart OpenCode." />
          <GuideStep index="3" title="Confirm" copy="After the first session, <project>/.promptveil/audit.json shows a guard-loaded event. Policy (optional) lives at <project>/.promptveil/policy.json." />
        </ol>
      </div>
      <div>
        <h4 className="mono">CLI</h4>
        <ol className="isteps">
          <GuideStep index="1" title="Install &amp; register">
            <CommandBlock
              label="powershell"
              lines={[
                `$dest = "$env:USERPROFILE\\Downloads\\promptveil-agent-guard.zip"`,
                `Invoke-WebRequest -Uri "${LIVE}/downloads/promptveil-agent-guard-1.0.0.zip" -OutFile $dest`,
                `(Get-FileHash $dest -Algorithm SHA256).Hash`,
                `Expand-Archive $dest -DestinationPath ".opencode\\plugins" -Force`,
              ]}
            />
          </GuideStep>
          <GuideStep index="2" title="Verify">
            <CommandBlock
              label="powershell"
              lines={[
                `opencode --version   # OpenCode V2.x (verified on 2.0.27)`,
                `Get-Content ".promptveil\\audit.json" -ErrorAction SilentlyContinue`,
              ]}
            />
          </GuideStep>
        </ol>
      </div>
    </div>
    <div className="idetail__meta">
      <MetaRow
        items={[
          { k: 'Version', v: `1.0.0 · OpenCode V2 plugin (2.0.27) · Node 18+` },
          { k: 'Permissions', v: 'none — no API keys, no network, zero npm dependencies' },
          { k: 'Enforcement', v: 'permission.evaluate can deny; other hooks transform only' },
          { k: 'Checksum', v: AGENT_GUARD.sha256 },
          { k: 'Not a sandbox', v: 'no OS sandbox, no egress control, no universal subagent coverage' },
          { k: 'Local only', v: 'audit and vault stay in the project; nothing is uploaded' },
        ]}
      />
    </div>
  </>
)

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
          <ProductCard
            kind="browser"
            tag="Browser Guard · chatgpt.com"
            title="Guard your browser uploads"
            line="Stops credentials inside files, pastes and outbound requests before ChatGPT Web processes them."
            fits="MV3 · Chrome 116+"
            downloadLabel="Download Extension"
            quick={BROWSER_QUICK}
            details={BROWSER_DETAILS}
          />
          <ProductCard
            kind="agent"
            tag="Agent Guard · OpenCode"
            title="Guard your coding agent"
            line="Scrubs secrets from prompts, tool payloads and shell commands inside OpenCode, and can hard-deny."
            fits="OpenCode V2 · Node 18+"
            downloadLabel="Download / Install"
            quick={AGENT_QUICK}
            details={AGENT_DETAILS}
          />
        </div>
      </div>
    </section>
  )
}
