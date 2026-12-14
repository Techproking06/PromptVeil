import { useState } from 'react'
import type { CSSProperties } from 'react'

type DecisionId = 'allow' | 'redact' | 'block'

interface Decision {
  id: DecisionId
  index: string
  name: string
  summary: string
  copy: string
  signal: string
  result: string
  receipt: string
  enforcement: string
}

const DECISIONS: Decision[] = [
  {
    id: 'allow',
    index: '01',
    name: 'Allow',
    summary: 'No rule matches. The payload proceeds untouched.',
    copy: 'No friction without evidence. The workflow continues exactly as it would have, and the decision records why nothing changed.',
    signal: 'No match',
    result: 'Pass through',
    receipt: 'Payload unchanged',
    enforcement: 'No enforcement required',
  },
  {
    id: 'redact',
    index: '02',
    name: 'Redact',
    summary: 'A credential matches. The core substitutes it; the task continues.',
    copy: 'Used where a credential can be replaced without killing the task. The surrounding code stays useful, and the secret does not travel. A redaction is not a rejection.',
    signal: 'Credential pattern',
    result: 'Replace',
    receipt: 'Vault token or [REDACTED:rule-id]',
    enforcement: 'Transform hook — payload continues',
  },
  {
    id: 'block',
    index: '03',
    name: 'Block',
    summary: 'A hard-deny hook rejects the action. The path stops here.',
    copy: 'Reserved for paths where rejection is actually enforceable. In Agent Guard, permission.evaluate is the only hook that can hard-deny.',
    signal: 'Hard-deny policy',
    result: 'Reject',
    receipt: 'Path stopped',
    enforcement: 'permission.evaluate — hard deny',
  },
]

function Instrument({ kind }: { kind: DecisionId }) {
  if (kind === 'allow') {
    return (
      <svg viewBox="0 0 168 72" fill="none" aria-hidden="true">
        <path d="M6 36H162" stroke="currentColor" strokeOpacity="0.3" />
        <path d="M68 24V48M100 24V48" stroke="currentColor" strokeOpacity="0.55" />
        <circle cx="124" cy="36" r="3" fill="currentColor" />
        <circle cx="68" cy="36" r="2" fill="currentColor" fillOpacity="0.6" />
        <path d="M8 36H30" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    )
  }

  if (kind === 'redact') {
    return (
      <svg viewBox="0 0 168 72" fill="none" aria-hidden="true">
        <path d="M6 36H48" stroke="currentColor" strokeOpacity="0.55" />
        <path d="M48 24V48M56 24V48" stroke="currentColor" strokeOpacity="0.4" />
        <path d="M64 36H96" stroke="currentColor" strokeDasharray="3 4" strokeOpacity="0.7" />
        <rect x="100" y="25" width="62" height="22" stroke="currentColor" />
        <path d="M108 36H154" stroke="currentColor" strokeOpacity="0.5" strokeDasharray="2 3" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 168 72" fill="none" aria-hidden="true">
      <path d="M6 36H92" stroke="currentColor" strokeOpacity="0.7" />
      <path d="M96 20V52" stroke="currentColor" strokeWidth="2" />
      <path d="M108 27L124 43M124 27L108 43" stroke="currentColor" strokeOpacity="0.8" />
      <path d="M136 36H162" stroke="currentColor" strokeOpacity="0.18" strokeDasharray="2 5" />
    </svg>
  )
}

export function DecisionsSection() {
  const [open, setOpen] = useState<DecisionId | null>('redact')

  return (
    <section
      id="decisions"
      className="section decisions"
      data-veil-section="5"
      data-veil-decision={open ?? 'idle'}
      aria-labelledby="decisions-title"
    >
      <div className="shell">
        <header className="section__head decisions__head">
          <p className="eyebrow" data-reveal>
            <span>04</span>
            <span className="eyebrow__rule" aria-hidden="true" />
            <span>Three decisions</span>
          </p>
          <div className="decisions__headline">
            <h2 id="decisions-title" data-reveal>
              <em>Three possible decisions.</em>
            </h2>
            <p className="section__intro" data-reveal>
              Every inspected path ends in one of three outcomes. Open a row for the signal,
              the result, the enforcement, and the receipt.
            </p>
          </div>
        </header>

        <div className="decisions__list">
          {DECISIONS.map((decision, index) => {
            const isOpen = open === decision.id
            return (
              <article
                key={decision.id}
                className={`decision decision--${decision.id} ${isOpen ? 'is-open' : ''}`}
                data-reveal
                style={{ '--reveal-delay': `${index * 0.07}s` } as CSSProperties}
              >
                <h3 className="decision__heading">
                  <button
                    type="button"
                    className="decision__trigger"
                    aria-expanded={isOpen}
                    aria-controls={`decision-panel-${decision.id}`}
                    onClick={() => setOpen(isOpen ? null : decision.id)}
                  >
                    <span className="decision__num">{decision.index}</span>
                    <span className="decision__name">{decision.name}</span>
                    <span className="decision__summary">{decision.summary}</span>
                    <span className="decision__instrument">
                      <Instrument kind={decision.id} />
                    </span>
                    <span className="decision__toggle" aria-hidden="true">
                      {isOpen ? '−' : '+'}
                    </span>
                  </button>
                </h3>

                <div
                  id={`decision-panel-${decision.id}`}
                  className={`decision__drawer ${isOpen ? 'is-open' : ''}`}
                  aria-hidden={!isOpen}
                >
                  <div className="decision__drawer-inner">
                    <p className="decision__copy">{decision.copy}</p>
                    <dl className="decision__receipt">
                      <div>
                        <dt className="mono">Signal</dt>
                        <dd className="mono">{decision.signal}</dd>
                      </div>
                      <div>
                        <dt className="mono">Outcome</dt>
                        <dd className="mono">{decision.result}</dd>
                      </div>
                      <div>
                        <dt className="mono">Receipt</dt>
                        <dd className="mono">{decision.receipt}</dd>
                      </div>
                    </dl>
                    <p className="decision__enforcement mono">
                      <span>Enforcement</span>
                      {decision.enforcement}
                    </p>
                  </div>
                </div>
              </article>
            )
          })}
        </div>

        <p className="decisions__note" data-reveal>
          Transform-only paths are <em>not</em> hard blocks. That distinction is the design.
        </p>
      </div>
    </section>
  )
}
