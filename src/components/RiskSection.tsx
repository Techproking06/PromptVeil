import type { CSSProperties } from 'react'

const MOMENTS = [
  {
    index: '01',
    title: 'The paste',
    copy: 'A test key, a session cookie, a connection string. It arrives inside the code you need help with.',
    tag: 'source → prompt',
  },
  {
    index: '02',
    title: 'The echo',
    copy: 'The surface repeats the line back: in an autocomplete, a preview, a log you never asked for.',
    tag: 'prompt → interface',
  },
  {
    index: '03',
    title: 'The hop',
    copy: 'A background request can carry the same value somewhere you never intended it to go.',
    tag: 'interface → network',
  },
] as const

export function RiskSection() {
  return (
    <section id="risk" className="section risk" data-veil-section="1" aria-labelledby="risk-title">
      <div className="shell">
        <header className="section__head risk__head">
          <p className="eyebrow" data-reveal>
            <span>01</span>
            <span className="eyebrow__rule" aria-hidden="true" />
            <span>Everyday risk</span>
          </p>

          <div className="risk__headline">
            <h2 id="risk-title" data-reveal>
              Credentials can leave <em>through an ordinary paste.</em>
            </h2>
            <p className="section__intro" data-reveal style={{ '--reveal-delay': '0.1s' } as CSSProperties}>
              A credential does not need an attacker to leave your machine. It needs an
              ordinary moment: a snippet pasted into a chat, a preview that echoes a line, a
              request that carries more than the form asked for.
            </p>
          </div>
        </header>

        <div className="risk__body">
          <figure className="specimen" data-reveal>
            <div className="specimen__bar">
              <span className="mono">Synthetic example / 01</span>
              <span className="chip chip--warn">
                <span className="dot" />
                Synthetic
              </span>
            </div>

            <div className="specimen__thread">
              <div className="specimen__role mono">
                <span>You · asking about a failing checkout</span>
                <span>14:02</span>
              </div>

              <p className="specimen__message">
                Why does <code>confirm</code> fail? Here is the file:
              </p>

              <pre className="specimen__code" aria-label="Synthetic code example containing a fake credential">
                <code>
                  <span className="specimen__line">
                    <span className="specimen__ln">1</span>
                    <span>
                      <span className="tok-keyword">const</span> stripe ={' '}
                      <span className="tok-keyword">new</span> Stripe(
                    </span>
                  </span>
                  <span className="specimen__line">
                    <span className="specimen__ln">2</span>
                    <span>
                      {'  '}
                      <mark className="specimen__secret" data-veil-focus>
                        "sk_test_pv_demo_7f4a9c2e"
                      </mark>
                      ,
                    </span>
                  </span>
                  <span className="specimen__line">
                    <span className="specimen__ln">3</span>
                    <span>);</span>
                  </span>
                  <span className="specimen__line">
                    <span className="specimen__ln">4</span>
                    <span />{' '}
                  </span>
                  <span className="specimen__line">
                    <span className="specimen__ln">5</span>
                    <span>
                      <span className="tok-keyword">await</span> stripe.paymentIntents.confirm(id);
                    </span>
                  </span>
                </code>
              </pre>

              <p className="specimen__aside">
                <span className="specimen__aside-mark" aria-hidden="true">
                  ↳
                </span>
                A synthetic test key, shaped like the real pattern. A detector sees the shape,
                not the intent.
              </p>
            </div>

            <figcaption className="specimen__foot mono">
              <span>Paste ready</span>
              <span>3 possible destinations</span>
              <span className="specimen__warn">No warning shown</span>
            </figcaption>
          </figure>

          <ol className="risk__ledger">
            {MOMENTS.map((moment, index) => (
              <li
                key={moment.index}
                className="risk-row"
                data-reveal
                style={{ '--reveal-delay': `${index * 0.08}s` } as CSSProperties}
              >
                <span className="risk-row__num mono">{moment.index}</span>
                <div className="risk-row__text">
                  <h3>{moment.title}</h3>
                  <p>{moment.copy}</p>
                </div>
                <span className="risk-row__tag mono">{moment.tag}</span>
              </li>
            ))}
          </ol>
        </div>

        <p className="risk__coda" data-reveal>
          These are three points where sensitive data <em>can leave a supported
          workflow.</em>
        </p>
      </div>
    </section>
  )
}
