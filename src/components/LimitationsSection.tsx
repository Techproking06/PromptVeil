import type { CSSProperties } from 'react'

const CLUSTERS = [
  {
    index: '01',
    tag: 'Coverage',
    title: 'Supported paths, not a perimeter.',
    rows: [
      <>
        Browser Guard covers supported Chromium paths. Agent Guard covers supported OpenCode
        hooks. Neither is a universal extension of your security perimeter.
      </>,
      <>
        PromptVeil is not an operating-system sandbox, a firewall, or a universal DLP. It
        does not contain processes, police every application, or watch the whole machine.
      </>,
      <>
        The credential sequence on this page is a synthetic front-end simulation, not live
        interception.
      </>,
    ],
  },
  {
    index: '02',
    tag: 'Enforcement',
    title: 'Redaction is not rejection.',
    rows: [
      <>
        Transform-only paths are not hard blocks. A redacted payload is allowed to continue
        with the substituted value.
      </>,
      <>
        Only <code>permission.evaluate</code> can hard-deny in Agent Guard. No other hook
        carries that authority.
      </>,
      <>
        Detokenization is intentionally disabled. A token is not a promise that the original
        value can be restored.
      </>,
    ],
  },
  {
    index: '03',
    tag: 'Reading',
    title: 'Local rules, bounded reading.',
    rows: [
      <>13 built-in regex rules, run locally. No network call and no mandatory model sit in the inspection loop.</>,
      <>
        DOCX text is extracted. PDF is inspected as raw bytes only; text inside compressed PDF
        streams is not extracted or detected.
      </>,
      <>Default inspect cap: 5 MB per payload.</>,
      <>Evidence comes from frozen v6 artifacts, not V3 tests and not field claims.</>,
    ],
  },
] as const

export function LimitationsSection() {
  return (
    <section
      id="limitations"
      className="section limits"
      data-veil-section="7"
      aria-labelledby="limitations-title"
    >
      <div className="shell limits__grid">
        <header className="limits__head">
          <p className="eyebrow" data-reveal>
            <span>07</span>
            <span className="eyebrow__rule" aria-hidden="true" />
            <span>Boundaries</span>
          </p>
          <h2 id="limitations-title" data-reveal>
            Where <em>protection stops.</em>
          </h2>
          <p className="limits__intro" data-reveal>
            These boundaries describe exactly what PromptVeil can and cannot protect.
          </p>
          <p className="limits__mark mono" data-reveal>
            Supported paths / frozen v6 evidence
          </p>
        </header>

        <div className="limits__clusters">
          {CLUSTERS.map((cluster, index) => (
            <article
              key={cluster.index}
              className="limit-cluster"
              data-reveal
              style={{ '--reveal-delay': `${index * 0.07}s` } as CSSProperties}
            >
              <header className="limit-cluster__head">
                <span className="limit-cluster__index mono">{cluster.index}</span>
                <span className="limit-cluster__tag mono">{cluster.tag}</span>
                <h3>{cluster.title}</h3>
              </header>
              <ul className="limit-cluster__rows">
                {cluster.rows.map((row, rowIndex) => (
                  <li key={rowIndex}>{row}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>

      <div className="shell">
        <p className="limits__coda" data-reveal>
          If a path cannot be inspected, <em>PromptVeil should not pretend it was.</em>
        </p>
      </div>
    </section>
  )
}
