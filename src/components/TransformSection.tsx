import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

const STEPS = [
  {
    key: 'carry',
    index: '01',
    label: 'Carry',
    title: 'The prompt leaves as written.',
    copy: 'A synthetic credential travels inside an ordinary request. Nothing has inspected it yet.',
    meta: [
      ['Route', 'editor → prompt'],
      ['Secret', 'present'],
    ],
  },
  {
    key: 'inspect',
    index: '02',
    label: 'Inspect',
    title: 'Thirteen rules read the text.',
    copy: 'Local regular expressions run against the payload. No network call. No model in the loop. The surrounding prompt stays intact.',
    meta: [
      ['Rules', '13 local'],
      ['Network', 'none'],
    ],
  },
  {
    key: 'transform',
    index: '03',
    label: 'Transform',
    title: 'The secret is replaced.',
    copy: 'The credential becomes a reference token. The code still makes sense. The secret does not survive the trip.',
    meta: [
      ['Result', 'replaced'],
      ['Prompt', 'preserved'],
    ],
  },
] as const

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const smoothstep = (min: number, max: number, value: number) => {
  const t = clamp((value - min) / (max - min), 0, 1)
  return t * t * (3 - 2 * t)
}

export function TransformSection() {
  const sectionRef = useRef<HTMLElement>(null)
  const keyRef = useRef<HTMLSpanElement>(null)
  const tokenRef = useRef<HTMLSpanElement>(null)
  const scanRef = useRef<HTMLSpanElement>(null)
  const railRef = useRef<HTMLSpanElement>(null)
  const stepRef = useRef(0)
  const [step, setStep] = useState(0)

  useEffect(() => {
    const section = sectionRef.current
    if (!section) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const key = keyRef.current
    const token = tokenRef.current
    const scan = scanRef.current
    const rail = railRef.current
    if (!key || !token || !scan || !rail) return

    const apply = (progress: number) => {
      const lift = smoothstep(0.48, 0.72, progress)
      key.style.transform = `translate3d(${lift * 26}px, ${-lift * 26}px, 0) scale(${1 - lift * 0.08}) rotate(${lift * 3}deg)`
      key.style.opacity = String(1 - lift)
      key.style.filter = lift > 0.04 ? `blur(${lift * 2.4}px)` : 'none'

      const reveal = smoothstep(0.62, 0.82, progress)
      token.style.opacity = String(reveal)
      token.style.transform = `translate3d(0, ${(1 - reveal) * 12}px, 0)`

      const scanIn = smoothstep(0.16, 0.28, progress) * (1 - smoothstep(0.62, 0.74, progress))
      scan.style.opacity = String(scanIn)
      scan.style.top = `${smoothstep(0.16, 0.72, progress) * 100}%`

      rail.style.transform = `scaleX(${progress})`

      const nextStep = progress < 0.32 ? 0 : progress < 0.64 ? 1 : 2
      if (nextStep !== stepRef.current) {
        stepRef.current = nextStep
        setStep(nextStep)
      }
    }

    const trigger = ScrollTrigger.create({
      trigger: section,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => apply(self.progress),
      onRefresh: (self) => apply(self.progress),
    })

    apply(trigger.progress)

    return () => {
      trigger.kill()
    }
  }, [])

  const goToStep = (index: number) => {
    const section = sectionRef.current
    if (!section) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const top = section.getBoundingClientRect().top + window.scrollY
    const travel = Math.max(0, section.offsetHeight - window.innerHeight)
    const targets = [0.035, 0.44, 0.9]
    window.scrollTo({
      top: top + travel * targets[index],
      behavior: reduce ? 'auto' : 'smooth',
    })
  }

  return (
    <section
      id="transform"
      ref={sectionRef}
      className="transform"
      data-veil-section="2"
      aria-labelledby="transform-title"
      data-active-step={step}
    >
      <div className="transform__sticky">
        <div className="shell transform__inner">
          <header className="transform__head">
            <div className="transform__head-top">
              <p className="eyebrow">
                <span>02</span>
                <span className="eyebrow__rule" aria-hidden="true" />
                <span>The transformation</span>
              </p>
              <p className="transform__hint mono" aria-hidden="true">
                Scroll to scrub
              </p>
            </div>
            <h2 id="transform-title">
              Carry. Inspect. <em>Transform.</em>
            </h2>
            <p className="transform__sub">
              A synthetic credential inside a real-looking prompt. Scroll to move it through
              the membrane.
            </p>
          </header>

          <div className="transform__stage">
            <figure className="code-card">
              <div className="code-card__bar">
                <span className="mono">checkout.ts</span>
                <span className="chip chip--warn">Synthetic specimen</span>
              </div>

              <div className="code-card__body">
                <span className="code-card__dots" aria-hidden="true" />
                <span ref={scanRef} className="code-card__scan" aria-hidden="true" />

                <div className="code-card__prompt">
                  <span className="mono">Prompt / 001</span>
                  <p>
                    Review this checkout flow. It fails on <code>confirm</code>.
                  </p>
                </div>

                <pre className="code-card__pre" aria-hidden="true">
                  <code>
                    <span className="code-card__line">
                      <span className="code-card__ln">1</span>
                      <span>
                        <span className="tok-comment">// checkout.ts — synthetic specimen</span>
                      </span>
                    </span>
                    <span className="code-card__line">
                      <span className="code-card__ln">2</span>
                      <span>
                        <span className="tok-keyword">const</span> stripe ={' '}
                        <span className="tok-keyword">new</span> Stripe(
                      </span>
                    </span>
                    <span className="code-card__line code-card__line--target">
                      <span className="code-card__ln">3</span>
                      <span>
                        {'  '}
                        <span className="code-card__slot">
                          <span ref={keyRef} className="code-card__key">
                            "sk_test_pv_demo_7f4a9c2e"
                          </span>
                          <span ref={tokenRef} className="code-card__token">
                            "[[PV:stripe_test_key_01]]"
                          </span>
                        </span>
                        ,
                      </span>
                    </span>
                    <span className="code-card__line">
                      <span className="code-card__ln">4</span>
                      <span>);</span>
                    </span>
                    <span className="code-card__line">
                      <span className="code-card__ln">5</span>
                      <span> </span>
                    </span>
                    <span className="code-card__line">
                      <span className="code-card__ln">6</span>
                      <span>
                        <span className="tok-keyword">export async function</span> confirm(order) {'{'}
                      </span>
                    </span>
                    <span className="code-card__line">
                      <span className="code-card__ln">7</span>
                      <span>
                        {'  '}
                        <span className="tok-keyword">return</span>{' '}
                        stripe.paymentIntents.confirm(order.id);
                      </span>
                    </span>
                    <span className="code-card__line">
                      <span className="code-card__ln">8</span>
                      <span>{'}'}</span>
                    </span>
                  </code>
                </pre>
              </div>

              <figcaption className="code-card__foot mono">
                <span>
                  <span className="code-card__status" aria-hidden="true" />
                  Prompt preserved
                </span>
                <span>1 credential found</span>
              </figcaption>
            </figure>

            <aside className="readout" aria-label="Transformation readout">
              <div className="readout__panels">
                {STEPS.map((item, index) => (
                  <div
                    key={item.key}
                    className={`readout__panel ${step === index ? 'is-active' : ''}`}
                    aria-hidden={step !== index}
                  >
                    <span className="readout__step mono">
                      Step {item.index} / {item.label}
                    </span>
                    <h3>{item.title}</h3>
                    <p>{item.copy}</p>

                    {item.key === 'transform' && (
                      <div className="readout__token">
                        <span className="mono">Illustrative token</span>
                        <code>[[PV:stripe_test_key_01]]</code>
                      </div>
                    )}

                    <dl className="readout__meta">
                      {item.meta.map(([label, value]) => (
                        <div key={label}>
                          <dt className="mono">{label}</dt>
                          <dd className="mono">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>

              <div className="readout__seal" aria-hidden="true">
                <span className="mono">Membrane</span>
                <span className="readout__seal-mark">◈</span>
                <span className="mono">{STEPS[step].label}</span>
              </div>
            </aside>
          </div>

          <div className="transform__controls">
            <ol className="transform__steps" aria-label="Transformation steps">
              {STEPS.map((item, index) => (
                <li key={item.key}>
                  <button
                    type="button"
                    className={`transform__step-button ${step === index ? 'is-active' : ''}`}
                    onClick={() => goToStep(index)}
                    aria-current={step === index ? 'step' : undefined}
                  >
                    <span className="mono">{item.index}</span>
                    <span>{item.label}</span>
                  </button>
                </li>
              ))}
            </ol>

            <div className="transform__progress" aria-hidden="true">
              <span ref={railRef} className="transform__progress-fill" />
            </div>

            <p className="transform__disclaimer mono">
              Synthetic front-end concept simulation. Not live interception. Runtime
              replacement uses vault tokens or [REDACTED:rule-id].
            </p>
          </div>

          <p className="sr-only" aria-live="polite">
            Step {STEPS[step].index}: {STEPS[step].title}
          </p>
        </div>
      </div>
    </section>
  )
}
