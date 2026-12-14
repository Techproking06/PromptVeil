import { CommandBlock, DownloadCard, GuideStep, InstallTabs, MetaRow } from './InstallShared'
import { BROWSER_GUARD } from '../lib/downloads'

const LIVE = 'https://promptveil-site.vercel.app'

const GUI_STEPS = [
  {
    index: '01',
    title: 'Download the package',
    copy: 'Grab the signed-for zip below — the same artifact served by the CLI instructions and mirrored on GitHub.',
  },
  {
    index: '02',
    title: 'Verify the checksum',
    copy: 'Compare the SHA-256 above with your copy before loading. The canonical list lives in SHA256SUMS.txt.',
  },
  {
    index: '03',
    title: 'Extract, then load unpacked',
    copy: 'Unzip anywhere. In Chrome-based browsers open chrome://extensions, enable “Developer mode”, choose “Load unpacked” and select the promptveil-browser-guard folder.',
  },
  {
    index: '04',
    title: 'Pin and arm it',
    copy: 'Pin PromptVeil from the extensions menu, open chatgpt.com and open the popup: status shows “Protecting” with live Allow / Redact / Block counters. The network guard is armed per tab from the popup.',
  },
  {
    index: '05',
    title: 'Chrome Web Store',
    copy: 'The extension is not published on the Chrome Web Store yet. The listing link appears here the moment an official listing goes live.',
  },
]

const CLI_STEPS = [
  {
    index: '01',
    title: 'Download',
    command: [
      `$dest = "$env:USERPROFILE\\Downloads\\promptveil-browser-guard.zip"`,
      `Invoke-WebRequest -Uri "${LIVE}/downloads/promptveil-browser-guard-1.0.0.zip" -OutFile $dest`,
    ],
  },
  {
    index: '02',
    title: 'Verify SHA-256 against the published checksum',
    command: [
      `(Get-FileHash $dest -Algorithm SHA256).Hash`,
      `# expects ${BROWSER_GUARD.sha256}`,
    ],
  },
  {
    index: '03',
    title: 'Extract',
    command: [
      `Expand-Archive $dest -DestinationPath "$env:USERPROFILE\\Downloads\\promptveil-browser-guard" -Force`,
    ],
  },
  {
    index: '04',
    title: 'Load in your browser',
    command: [
      `Start-Process "chrome" "chrome://extensions"`,
      `# then: Developer mode → Load unpacked → select the extracted folder`,
    ],
  },
]

export function InstallBrowserSection() {
  return (
    <section
      id="install-browser"
      className="section install install--browser"
      data-veil-section="7"
      aria-labelledby="install-browser-title"
    >
      <div className="shell">
        <header className="section__head install__head">
          <p className="eyebrow" data-reveal>
            <span>07</span>
            <span className="eyebrow__rule" aria-hidden="true" />
            <span>Install · Browser Guard</span>
          </p>
          <div className="section__headline">
            <h2 id="install-browser-title" data-reveal>
              The membrane, <em>on chatgpt.com.</em>
            </h2>
            <p className="section__intro" data-reveal>
              A real Chromium extension that inspects files, pastes and outbound
              requests locally, then answers allow, redact or block.
            </p>
          </div>
        </header>

        <div className="install__grid">
          <div className="install__main" data-reveal>
            <InstallTabs
              tabs={[
                {
                  id: 'gui',
                  label: 'GUI',
                  content: (
                    <ol className="isteps">
                      {GUI_STEPS.map((step) => (
                        <GuideStep key={step.index} index={step.index} title={step.title} copy={step.copy} />
                      ))}
                      <li key="store" className="istep istep--muted">
                        <span className="istep__num mono">·</span>
                        <div className="istep__body">
                          <h4>Store listing — pending</h4>
                          <p>
                            Browser Guard is distributed from this site and GitHub. An official
                            Chrome Web Store listing is not live, so there is no store link to
                            install from yet.
                          </p>
                        </div>
                      </li>
                    </ol>
                  ),
                },
                {
                  id: 'cli',
                  label: 'CLI',
                  content: (
                    <ol className="isteps">
                      {CLI_STEPS.map((step) => (
                        <GuideStep key={step.index} index={step.index} title={step.title} copy={undefined}>
                          <CommandBlock lines={step.command} label="powershell" />
                        </GuideStep>
                      ))}
                      <li key="lim" className="istep istep--note">
                        <span className="istep__num mono">!</span>
                        <div className="istep__body">
                          <h4>Browser limitation, by design</h4>
                          <p>
                            No browser accepts a command-line install of an unpacked folder —
                            that would be a self-signed permanent install. The CLI covers
                            download, verification and extraction; the final “Load unpacked”
                            step is a one-time click in chrome://extensions.
                          </p>
                        </div>
                      </li>
                    </ol>
                  ),
                },
              ]}
            />
          </div>

          <DownloadCard meta={BROWSER_GUARD} note="Manifest V3 · min. Chrome 116 · scans stay in-browser." />
        </div>

        <div className="install__foot" data-reveal>
          <MetaRow
            items={[
              { k: 'Version', v: `1.0.0 · MV3` },
              { k: 'Browsers', v: 'Chromium based — Chrome, Edge, Brave, Arc (min. 116)' },
              { k: 'Permissions', v: 'storage + debugger (network guard) · host: chatgpt.com only' },
              { k: 'Network guard', v: 'per-tab, armed from the popup; uses the CDP debugger, shows an infobar' },
              { k: 'Not supported', v: 'Firefox, Safari, and non-ChatGPT AI surfaces are not covered' },
              { k: 'Not a universal guard', v: 'DOM interception can be detected by a page; see Boundaries' },
            ]}
          />
        </div>
      </div>
    </section>
  )
}
