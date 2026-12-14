const STATES = [
  { id: 'allow', label: 'Allow', note: 'No match' },
  { id: 'redact', label: 'Redact', note: 'Substitute' },
  { id: 'block', label: 'Block', note: 'Hard deny' },
] as const

export function Hero() {
  return (
    <section id="top" className="hero" data-veil-section="0" aria-labelledby="hero-title">
      <div className="hero__scrim" aria-hidden="true" />

      <div className="shell hero__grid">
        <div className="hero__main">
          <div className="hero__eyebrow" data-hero="1">
            <span className="mono">
              PROMPTVEIL / <span style={{ textTransform: 'none' }}>v6</span>
            </span>
            <span className="eyebrow__rule" aria-hidden="true" />
            <span className="mono">Local inspection layer</span>
          </div>

          <h1
            id="hero-title"
            className="hero__title"
            aria-label="Let AI Read Your Code, Not Your Credentials."
          >
            <span className="hero__line" data-hero="2">
              Let AI Read <span className="hero__nowrap">Your Code,</span>{' '}
            </span>
            <span className="hero__line hero__line--serif" data-hero="3">
              <em>Not Your Credentials.</em>
            </span>
          </h1>

          <p className="hero__lede" data-hero="4">
            PromptVeil is a local layer between your code and the AI tool. It reads the
            payload before it leaves your machine, then answers allow, redact, or block.
          </p>

          <div className="hero__actions" data-hero="5">
            <a className="button button--install" href="#install">
              Get PromptVeil
              <span className="button__arrow" aria-hidden="true">
                ↓
              </span>
            </a>
            <a className="button button--solid" href="#transform">
              See a credential disappear
              <span className="button__arrow" aria-hidden="true">
                ↓
              </span>
            </a>
            <a className="button button--quiet" href="#limitations">
              Read the boundaries
              <span className="button__arrow" aria-hidden="true">
                ↗
              </span>
            </a>
          </div>

          <dl className="hero__rail" data-hero="6">
            <div>
              <dt className="mono">Local</dt>
              <dd>No mandatory cloud</dd>
            </div>
            <div>
              <dt className="mono">Explainable</dt>
              <dd>Allow · redact · block</dd>
            </div>
            <div>
              <dt className="mono">Bounded</dt>
              <dd>Supported paths only</dd>
            </div>
          </dl>
        </div>

        <aside className="hero__aside" data-hero="6" aria-label="What the membrane does">
          <span className="hero__aside-rule" aria-hidden="true" />
          <p className="hero__aside-kicker mono">The membrane</p>
          <p className="hero__aside-copy">
            A thin local layer between a payload and its destination. It reads first, then
            answers with one of three states.
          </p>
          <ol className="hero__aside-states">
            {STATES.map((state) => (
              <li key={state.id}>
                <span className={`hero__state-dot hero__state-dot--${state.id}`} aria-hidden="true" />
                <span className="hero__state-name">{state.label}</span>
                <span className="hero__state-note mono">{state.note}</span>
              </li>
            ))}
          </ol>
        </aside>
      </div>

      <div className="hero__scroll mono" aria-hidden="true">
        <span>Scroll to carry</span>
        <span className="hero__scroll-line" />
      </div>
    </section>
  )
}
