import { useState } from 'react'
import type { KeyboardEvent } from 'react'

type Guard = 'browser' | 'agent'

const PANELS: Record<
  Guard,
  { title: string; sees: string; stops: string; cannot: string; note: string }
> = {
  browser: {
    title: 'Browser Guard',
    sees: 'Supported DOM events in the capture phase. An optional CDP backstop can also read network responses.',
    stops: 'Returns allow, redact, or block on supported intercepted paths. The decision dialog lives in a closed shadow root.',
    cannot: 'Protect a surface it is not loaded into, or guarantee coverage outside supported Chromium paths.',
    note: 'Supported Chromium paths only.',
  },
  agent: {
    title: 'Agent Guard',
    sees: 'Seven hooks inside supported OpenCode paths, from tool intent through permission evaluation.',
    stops: 'permission.evaluate is the only hard deny. Transform hooks can redact a payload, but they cannot reject it.',
    cannot: 'Cover agents or hooks outside supported OpenCode paths. Detokenization is intentionally disabled.',
    note: 'Supported OpenCode paths only.',
  },
}

export function ArchitectureSection() {
  const [active, setActive] = useState<Guard>('browser')

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const next: Guard = active === 'browser' ? 'agent' : 'browser'
    setActive(next)
    document.getElementById(`arch-tab-${next}`)?.focus()
  }

  return (
    <section
      id="architecture"
      className="section architecture"
      data-veil-section="3"
      aria-labelledby="architecture-title"
    >
      <div className="shell">
        <header className="section__head architecture__head">
          <p className="eyebrow" data-reveal>
            <span>03</span>
            <span className="eyebrow__rule" aria-hidden="true" />
            <span>Architecture</span>
          </p>
          <div className="architecture__headline">
            <h2 id="architecture-title" data-reveal>
              One core. <em>Two integrations.</em>
            </h2>
            <p className="section__intro" data-reveal>
              The same authored detection core ships inside the browser extension and the
              OpenCode plugin. The guards differ only at their integration points: what they
              can see, and what they are allowed to stop.
            </p>
          </div>
        </header>

        <div className="arch-compare" data-reveal>
          <div className="arch-compare__cell">
            <span className="arch-compare__label mono">Shared core</span>
            <span className="arch-compare__value">13 rules</span>
            <p>Authored once and synced to both guards. The same decision grammar at each integration.</p>
          </div>
          <div className="arch-compare__cell">
            <span className="arch-compare__label mono">Two integrations</span>
            <span className="arch-compare__value">DOM + hooks</span>
            <p>Browser Guard reads supported DOM events. Agent Guard reads seven lifecycle hooks.</p>
          </div>
          <div className="arch-compare__cell">
            <span className="arch-compare__label mono">Hard stop</span>
            <span className="arch-compare__value">One hook</span>
            <p>Only permission.evaluate can deny. Transform hooks may redact, but cannot reject.</p>
          </div>
        </div>

        <div className="arch" data-reveal>
          <article className={`arch-node ${active === 'browser' ? 'is-active' : ''}`}>
            <span className="arch-node__tag mono">Edge A / extension</span>
            <h3>Browser Guard</h3>
            <p>Capture-phase interception, with an optional network backstop.</p>
            <ul className="arch-node__list mono">
              <li>DOM · capture phase</li>
              <li>Network · optional CDP</li>
              <li>Dialog · closed shadow root</li>
            </ul>
            <button
              type="button"
              className="arch-node__focus mono"
              onClick={() => setActive('browser')}
            >
              Open panel <span aria-hidden="true">↗</span>
            </button>
          </article>

          <div className="arch-core">
            <span className="arch-core__ring" aria-hidden="true" />
            <span className="arch-core__mark" aria-hidden="true">
              ◈
            </span>
            <span className="arch-core__tag mono">Shared core</span>
            <h3>Inspect once.</h3>
            <p className="arch-core__flow mono">normalize → detect → decide</p>
            <p className="arch-core__meta mono">
              13 local rules · no network · no mandatory ML
            </p>
          </div>

          <article className={`arch-node arch-node--agent ${active === 'agent' ? 'is-active' : ''}`}>
            <span className="arch-node__tag mono">Edge B / plugin</span>
            <h3>Agent Guard</h3>
            <p>Seven hooks inside supported OpenCode paths.</p>
            <ul className="arch-node__list mono">
              <li>7 hooks · tool lifecycle</li>
              <li>permission.evaluate · hard deny</li>
              <li>Transform hooks · redact only</li>
            </ul>
            <button
              type="button"
              className="arch-node__focus mono"
              onClick={() => setActive('agent')}
            >
              Open panel <span aria-hidden="true">↗</span>
            </button>
          </article>

          <svg className="arch__wires" viewBox="0 0 1200 440" fill="none" aria-hidden="true">
            <path
              className="arch__wire"
              d="M318 220C380 220 400 184 470 184H520"
              stroke="url(#wire-a)"
              strokeWidth="1"
            />
            <path
              className="arch__wire arch__wire--delay"
              d="M318 220C380 220 400 256 470 256H520"
              stroke="url(#wire-a)"
              strokeWidth="1"
              opacity="0.55"
            />
            <path
              className="arch__wire"
              d="M680 184H730C800 184 820 220 882 220"
              stroke="url(#wire-b)"
              strokeWidth="1"
            />
            <path
              className="arch__wire arch__wire--delay"
              d="M680 256H730C800 256 820 220 882 220"
              stroke="url(#wire-b)"
              strokeWidth="1"
              opacity="0.55"
            />
            <circle cx="520" cy="184" r="2.5" fill="#8065e8" />
            <circle cx="520" cy="256" r="2.5" fill="#8065e8" />
            <circle cx="680" cy="184" r="2.5" fill="#68dceb" />
            <circle cx="680" cy="256" r="2.5" fill="#68dceb" />
            <defs>
              <linearGradient id="wire-a" x1="318" y1="220" x2="600" y2="220">
                <stop stopColor="#8065e8" stopOpacity="0.15" />
                <stop offset="1" stopColor="#8065e8" stopOpacity="0.75" />
              </linearGradient>
              <linearGradient id="wire-b" x1="680" y1="220" x2="950" y2="220">
                <stop stopColor="#68dceb" stopOpacity="0.75" />
                <stop offset="1" stopColor="#68dceb" stopOpacity="0.12" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        <div className="arch-console" data-reveal>
          <div className="arch-console__tabs" role="tablist" aria-label="Guard readout">
            <button
              type="button"
              role="tab"
              id="arch-tab-browser"
              className={`arch-console__tab ${active === 'browser' ? 'is-active' : ''}`}
              aria-selected={active === 'browser'}
              aria-controls="arch-panel-browser"
              tabIndex={active === 'browser' ? 0 : -1}
              onClick={() => setActive('browser')}
              onKeyDown={onTabKeyDown}
            >
              <span className="mono">Edge A</span>
              Browser Guard
            </button>
            <button
              type="button"
              role="tab"
              id="arch-tab-agent"
              className={`arch-console__tab ${active === 'agent' ? 'is-active' : ''}`}
              aria-selected={active === 'agent'}
              aria-controls="arch-panel-agent"
              tabIndex={active === 'agent' ? 0 : -1}
              onClick={() => setActive('agent')}
              onKeyDown={onTabKeyDown}
            >
              <span className="mono">Edge B</span>
              Agent Guard
            </button>
          </div>

          {(['browser', 'agent'] as const).map((guard) => {
            const panel = PANELS[guard]
            return (
              <div
                key={guard}
                id={`arch-panel-${guard}`}
                role="tabpanel"
                aria-labelledby={`arch-tab-${guard}`}
                hidden={active !== guard}
                className="arch-console__panel"
              >
                <dl className="arch-console__readout">
                  <div>
                    <dt className="mono">Sees</dt>
                    <dd>{panel.sees}</dd>
                  </div>
                  <div>
                    <dt className="mono">Can stop</dt>
                    <dd>{panel.stops}</dd>
                  </div>
                  <div>
                    <dt className="mono">Cannot</dt>
                    <dd>{panel.cannot}</dd>
                  </div>
                </dl>
                <p className="arch-console__note mono">{panel.note}</p>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
