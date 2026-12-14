import type { CSSProperties } from 'react'

const STATS = [
  {
    index: '01',
    value: '43/44',
    label: 'Browser checks passed',
    note: '1 documented partial · 0 failures',
  },
  {
    index: '02',
    value: '29',
    label: 'Agent Guard checks passed',
    note: 'Frozen v6 agent suite',
  },
  {
    index: '03',
    value: '12/12',
    label: 'Demo checks passed',
    note: 'End-to-end demo path',
  },
] as const

export function EvidenceSection() {
  return (
    <section
      id="evidence"
      className="section evidence"
      data-veil-section="7"
      aria-labelledby="evidence-title"
    >
      <div className="shell">
        <header className="section__head evidence__head">
          <p className="eyebrow" data-reveal>
            <span>06</span>
            <span className="eyebrow__rule" aria-hidden="true" />
            <span>Evidence</span>
          </p>
          <div className="evidence__headline">
            <h2 id="evidence-title" data-reveal>
              What the <em>tests show.</em>
            </h2>
            <p className="section__intro" data-reveal>
              Frozen v6 artifacts, reproduced without rounding up. 43 of 44 browser checks
              passed; the last is a documented partial, not a pass. These are not V3 build
              results and not production tests.
            </p>
          </div>
        </header>

        <div className="evidence__grid">
          {STATS.map((stat, index) => (
            <article
              key={stat.index}
              className="stat"
              data-reveal
              style={{ '--reveal-delay': `${index * 0.07}s` } as CSSProperties}
            >
              <span className="stat__index mono">{stat.index}</span>
              <span className="stat__value">{stat.value}</span>
              <span className="stat__label">{stat.label}</span>
              <span className="stat__note mono">{stat.note}</span>
            </article>
          ))}

          <article
            className="stat stat--wide"
            data-reveal
            style={{ '--reveal-delay': '0.21s' } as CSSProperties}
          >
            <div className="stat__benchmark-head">
              <span className="stat__index mono">04</span>
              <span className="chip">Detection benchmark / synthetic</span>
            </div>
            <div className="stat__benchmark-values">
              <div>
                <span className="stat__value">0.985</span>
                <span className="stat__label">Precision</span>
              </div>
              <div>
                <span className="stat__value">1.000</span>
                <span className="stat__label">Recall</span>
              </div>
              <dl className="stat__confusion mono">
                <div>
                  <dt>TP</dt>
                  <dd>64</dd>
                </div>
                <div>
                  <dt>FP</dt>
                  <dd>1</dd>
                </div>
                <div>
                  <dt>FN</dt>
                  <dd>0</dd>
                </div>
              </dl>
            </div>
            <p className="stat__note mono">
              Detection only. One false positive on a password-like string. 1/48 clean-negative
              FP rate.
            </p>
          </article>
        </div>

        <div className="method" data-reveal>
          <details className="method__item">
            <summary>
              <span className="method__index mono">01</span>
              <span>Browser suite methodology</span>
              <span className="method__plus" aria-hidden="true">
                +
              </span>
            </summary>
            <p>
              The frozen v6 run generated 44 browser checks on
              2026-12-12T14:35:04.153Z: 43 pass, 1 partial, 0 fail. The partial is D14 —
              PDF is inspected as raw bytes only; text inside compressed PDF streams is not
              extracted or detected. It is recorded as a partial, not counted as a pass.
            </p>
          </details>

          <details className="method__item">
            <summary>
              <span className="method__index mono">02</span>
              <span>Agent and demo methodology</span>
              <span className="method__plus" aria-hidden="true">
                +
              </span>
            </summary>
            <p>
              29 Agent Guard checks and 12 of 12 demo checks passed in the same frozen v6
              artifact set. Transform hooks can redact a payload but cannot reject it; only
              permission.evaluate can hard-deny. Detokenization is intentionally disabled.
            </p>
          </details>

          <details className="method__item">
            <summary>
              <span className="method__index mono">03</span>
              <span>Benchmark methodology</span>
              <span className="method__plus" aria-hidden="true">
                +
              </span>
            </summary>
            <p>
              A synthetic fixture set, not a field measurement. TP 64, FP 1, FN 0; precision
              0.985, recall 1.000. The single false positive is
              <code>password = correcthorsebatterystaple</code>, deliberately not excluded.
              Clean-negative false-positive rate: 1/48. The benchmark scores detection only.
            </p>
          </details>
        </div>

        <p className="evidence__caveat mono" data-reveal>
          What this does not prove: coverage outside frozen paths, prevention of every leak, or
          production throughput.
        </p>
      </div>
    </section>
  )
}
