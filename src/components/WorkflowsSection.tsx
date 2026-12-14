import type { CSSProperties } from 'react'

const LANES = [
  {
    id: 'browser',
    label: 'Path A / Browser',
    title: 'Browser Guard',
    tag: 'Capture → inspect → decide',
    caveat: 'Supported Chromium paths only. Not a universal browser guarantee.',
    steps: [
      {
        title: 'A paste lands in a supported AI surface.',
        copy: 'A chat box, a form, an editor: a surface where PromptVeil is actually loaded.',
      },
      {
        title: 'Capture-phase interception reads the event.',
        copy: 'Before the page’s own handler sees the payload.',
      },
      {
        title: 'The shared core normalizes and inspects.',
        copy: 'Thirteen local rules. No network call, and no model in the inspection loop.',
      },
      {
        title: 'The decision returns.',
        copy: 'Allow, redact, or block. The workflow resumes or stops on the same answer.',
      },
    ],
  },
  {
    id: 'agent',
    label: 'Path B / OpenCode',
    title: 'Agent Guard',
    tag: 'Hook → inspect → enforce',
    caveat: 'Supported OpenCode paths only. Transform hooks cannot reject.',
    steps: [
      {
        title: 'A supported OpenCode tool call fires a hook.',
        copy: 'One of seven lifecycle hooks on an agent path PromptVeil supports.',
      },
      {
        title: 'The shared core inspects the payload.',
        copy: 'The same authored rules as the browser guard, applied at the agent edge.',
      },
      {
        title: 'A transform hook may redact.',
        copy: 'The payload changes. The action continues with the substituted value.',
      },
      {
        title: 'permission.evaluate may deny.',
        copy: 'The only hook that can hard-stop the path.',
      },
    ],
  },
] as const

export function WorkflowsSection() {
  return (
    <section
      id="workflows"
      className="section workflows"
      data-veil-section="6"
      aria-labelledby="workflows-title"
    >
      <div className="shell">
        <header className="section__head workflows__head">
          <p className="eyebrow" data-reveal>
            <span>05</span>
            <span className="eyebrow__rule" aria-hidden="true" />
            <span>In practice</span>
          </p>
          <div className="workflows__headline">
            <h2 id="workflows-title" data-reveal>
              Two integrations. <em>The same protection logic.</em>
            </h2>
            <p className="section__intro" data-reveal>
              Both guards end in the same three outcomes. Only what they watch differs.
            </p>
          </div>
        </header>

        <div className="lanes">
          {LANES.map((lane, laneIndex) => (
            <article
              key={lane.id}
              className={`lane lane--${lane.id}`}
              data-reveal
              style={{ '--reveal-delay': `${laneIndex * 0.1}s` } as CSSProperties}
            >
              <header className="lane__head">
                <span className="lane__label mono">{lane.label}</span>
                <h3>{lane.title}</h3>
                <span className="lane__tag mono">{lane.tag}</span>
              </header>

              <ol className="lane__steps">
                {lane.steps.map((step, index) => (
                  <li key={step.title} className="lane-step">
                    <span className="lane-step__num mono">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div>
                      <h4>{step.title}</h4>
                      <p>{step.copy}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <footer className="lane__foot mono">
                <span className="lane__spark" aria-hidden="true" />
                {lane.caveat}
              </footer>
            </article>
          ))}
        </div>

        <div className="lanes__converge" data-reveal>
          <div className="lanes__converge-head">
            <span className="lanes__converge-rule" aria-hidden="true" />
            <span className="lanes__converge-label mono">Both paths resolve here</span>
          </div>
          <ul className="lanes__verdicts">
            <li>Allow</li>
            <li>Redact</li>
            <li>Block</li>
          </ul>
          <p className="lanes__converge-note">
            Different integration points. The same three outcomes.
          </p>
        </div>
      </div>
    </section>
  )
}
