import { CommandBlock, DownloadCard, GuideStep, InstallTabs, MetaRow } from './InstallShared'
import { AGENT_GUARD } from '../lib/downloads'

const LIVE = 'https://promptveil-site.vercel.app'

const POLICY_TEMPLATE = `{
  "enabled": true,
  "interceptFiles": true,
  "interceptDrop": true,
  "interceptPaste": true,
  "failClosed": true,
  "policy": {
    "sensitiveAction": "block",
    "minSeverity": "low"
  },
  "vault": {
    "enabled": true,
    "maxEntries": 200
  },
  "agent": {
    "denyOnSecret": true,
    "redactToolInput": true,
    "redactToolOutput": true,
    "redactShell": true,
    "alwaysDenyActions": []
  }
}`

function PolicyEditor() {
  return (
    <div className="ieditor">
      <div className="ieditor__bar">
        <span className="mono">.promptveil/policy.json</span>
        <span className="mono ieditor__hint">optional — safe defaults apply without it</span>
      </div>
      <textarea
        className="ieditor__area mono"
        aria-label="PromptVeil policy configuration"
        readOnly
        defaultValue={POLICY_TEMPLATE}
        spellCheck={false}
      />
      <p className="ieditor__note">
        Select the text and copy it into <code className="mono">.promptveil/policy.json</code> at
        your project root. Every field is validated by the shared core — a malformed file falls
        back to safe defaults and is recorded in the audit log; it never fails open.
      </p>
    </div>
  )
}

export function InstallAgentSection() {
  return (
    <section
      id="install-agent"
      className="section install install--agent"
      data-veil-section="8"
      aria-labelledby="install-agent-title"
    >
      <div className="shell">
        <header className="section__head install__head">
          <p className="eyebrow" data-reveal>
            <span>08</span>
            <span className="eyebrow__rule" aria-hidden="true" />
            <span>Install · Agent Guard</span>
          </p>
          <div className="section__headline">
            <h2 id="install-agent-title" data-reveal>
              The same core, <em>inside OpenCode.</em>
            </h2>
            <p className="section__intro" data-reveal>
              A zero-dependency OpenCode V2 plugin. Hooks redact prompts, context, tool
              payloads and shell commands; permission.evaluate can deny.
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
                      <GuideStep
                        index="01"
                        title="Download and verify"
                        copy="Download the package on the right and confirm its SHA-256 against the shown checksum."
                      />
                      <GuideStep
                        index="02"
                        title="Place it in your project"
                        copy="Extract into <project>/.opencode/plugins/ — OpenCode loads plugins from that folder automatically on the next start. Restart OpenCode in that project."
                      />
                      <GuideStep
                        index="03"
                        title="Configure (optional) with the editor below"
                        copy="The shared core ships safe defaults as-is. To tune behaviour, create .promptveil/policy.json from the template — validated field-by-field, never trusted blindly."
                      >
                        <PolicyEditor />
                      </GuideStep>
                      <GuideStep
                        index="04"
                        title="Confirm it loaded"
                        copy="After the first session, the file .promptveil/audit.json appears in the project with a guard-loaded lifecycle event. Redacted events land there too — 300-event ring, secret-free."
                      />
                    </ol>
                  ),
                },
                {
                  id: 'cli',
                  label: 'CLI',
                  content: (
                    <ol className="isteps">
                      <GuideStep index="01" title="Download and verify">
                        <CommandBlock
                          label="powershell"
                          lines={[
                            `$dest = "$env:USERPROFILE\\Downloads\\promptveil-agent-guard.zip"`,
                            `Invoke-WebRequest -Uri "${LIVE}/downloads/promptveil-agent-guard-1.0.0.zip" -OutFile $dest`,
                            `(Get-FileHash $dest -Algorithm SHA256).Hash`,
                            `# expects ${AGENT_GUARD.sha256}`,
                          ]}
                        />
                      </GuideStep>
                      <GuideStep
                        index="02"
                        title="Install into your project"
                        copy="Extract the package and register the plugin in the project's opencode.jsonc."
                      >
                        <CommandBlock
                          label="powershell"
                          lines={[
                            `Expand-Archive $dest -DestinationPath "$env:USERPROFILE\\Downloads\\promptveil-agent-guard" -Force`,
                            `# project config: add to <project>/opencode.jsonc`,
                          ]}
                        />
                        <CommandBlock
                          label="opencode.jsonc"
                          lines={[
                            `{`,
                            `  "$schema": "https://opencode.ai/config.json",`,
                            `  "plugins": [ "./opencode/plugins/promptveil-agent-guard" ]`,
                            `}`,
                          ]}
                        />
                      </GuideStep>
                      <GuideStep
                        index="03"
                        title="Verify"
                        copy="Confirm the installed version and run the packaged test suite — no OpenCode process or network needed."
                      >
                        <CommandBlock
                          label="powershell"
                          lines={[
                            `opencode --version   # OpenCode V2.x (plugin verified on 2.0.27)`,
                            `Set-Location "$env:USERPROFILE\\Downloads\\promptveil-agent-guard"`,
                            `node agent/tests/agent.test.mjs`,
                            `Get-Content "<project>\\.promptveil\\audit.json" -ErrorAction SilentlyContinue`,
                          ]}
                        />
                      </GuideStep>
                    </ol>
                  ),
                },
              ]}
            />
          </div>

          <DownloadCard meta={AGENT_GUARD} note="OpenCode V2 plugin · Node 18+ · zero npm dependencies." />
        </div>

        <div className="install__foot" data-reveal>
          <MetaRow
            items={[
              { k: 'Version', v: `1.0.0 · plugin (verified on OpenCode 2.0.27, V2 hook API)` },
              { k: 'Surfaces', v: 'prompt · context · compaction · tool input/output · shell · permission.evaluate' },
              { k: 'Permissions', v: 'none — the plugin requests no API keys and no network access' },
              { k: 'Hard deny', v: 'permission.evaluate only; all other hooks are transforms, not boundaries' },
              { k: 'Not a sandbox', v: 'no OS sandbox, no egress control, no universal subagent coverage' },
              { k: 'Local only', v: 'audit and vault stay in the project; nothing is uploaded' },
            ]}
          />
        </div>
      </div>
    </section>
  )
}
