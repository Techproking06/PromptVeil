import { useEffect, useRef } from 'react'
import type {
  FocusEvent as ReactFocusEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'

const LINKS = [
  { label: 'GitHub', handle: '@Techproking06', href: 'https://github.com/Techproking06' },
  {
    label: 'LinkedIn',
    handle: 'aditya-singh-tomar06',
    href: 'https://www.linkedin.com/in/aditya-singh-tomar06',
  },
  { label: 'X', handle: '@Techproking06', href: 'https://x.com/Techproking06' },
] as const

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function SignatureFooter() {
  const footerRef = useRef<HTMLElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const markRef = useRef<HTMLButtonElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const rippleLayerRef = useRef<HTMLDivElement>(null)
  const highlight = useRef({ x: 50, y: 46, targetX: 50, targetY: 46 })
  const frameRef = useRef(0)
  const hideTimerRef = useRef<number | null>(null)
  const shiverTimerRef = useRef<number | null>(null)

  useEffect(() => {
    const layer = rippleLayerRef.current
    const footerElement = footerRef.current
    let offscreenObserver: IntersectionObserver | null = null

    // The two blurred signature bands and the sheen keep animating even while
    // the footer is far off-screen; pausing them outside the viewport removes
    // their per-frame compositing work without touching the finish itself.
    if (footerElement && 'IntersectionObserver' in window) {
      offscreenObserver = new IntersectionObserver(
        (entries) => {
          footerElement.classList.toggle('is-offscreen', !entries[0]?.isIntersecting)
        },
        { rootMargin: '120% 0px 120% 0px' },
      )
      offscreenObserver.observe(footerElement)
    }

    return () => {
      offscreenObserver?.disconnect()
      if (frameRef.current) cancelAnimationFrame(frameRef.current)
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current)
      if (shiverTimerRef.current) window.clearTimeout(shiverTimerRef.current)
      layer?.replaceChildren()
    }
  }, [])

  const setEngaged = (engaged: boolean) => {
    if (footerRef.current) {
      footerRef.current.dataset.veilSignature = engaged ? 'active' : 'idle'
    }
    rootRef.current?.classList.toggle('is-engaged', engaged)
  }

  const paintHighlight = () => {
    const mark = markRef.current
    if (!mark) return
    const value = highlight.current
    value.x += (value.targetX - value.x) * 0.18
    value.y += (value.targetY - value.y) * 0.18
    mark.style.setProperty('--mx', `${value.x.toFixed(2)}%`)
    mark.style.setProperty('--my', `${value.y.toFixed(2)}%`)
    if (Math.abs(value.targetX - value.x) > 0.05 || Math.abs(value.targetY - value.y) > 0.05) {
      frameRef.current = requestAnimationFrame(paintHighlight)
    } else {
      frameRef.current = 0
    }
  }

  const queueHighlight = () => {
    if (!frameRef.current) frameRef.current = requestAnimationFrame(paintHighlight)
  }

  const placeTip = (clientX: number, clientY: number) => {
    const tip = tipRef.current
    if (!tip) return
    const width = tip.offsetWidth
    const height = tip.offsetHeight
    const pad = 12
    let left = clientX + 18
    let top = clientY - height - 18
    if (left + width > window.innerWidth - pad) left = clientX - width - 18
    left = clamp(left, pad, window.innerWidth - width - pad)
    top = clamp(top, pad, window.innerHeight - height - pad)
    tip.style.transform = `translate3d(${left}px, ${top}px, 0)`
  }

  const setHighlight = (clientX: number, clientY: number) => {
    const mark = markRef.current
    if (!mark) return
    const rect = mark.getBoundingClientRect()
    highlight.current.targetX = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100)
    highlight.current.targetY = clamp(((clientY - rect.top) / rect.height) * 100, 0, 100)
    queueHighlight()
  }

  const showTip = (clientX: number, clientY: number) => {
    const tip = tipRef.current
    if (!tip) return
    tip.classList.add('is-visible')
    setEngaged(true)
    setHighlight(clientX, clientY)
    placeTip(clientX, clientY)
  }

  const hideTip = () => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
    tipRef.current?.classList.remove('is-visible')
    setEngaged(false)
  }

  const scheduleHide = () => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current)
    hideTimerRef.current = window.setTimeout(() => {
      tipRef.current?.classList.remove('is-visible')
      setEngaged(false)
      hideTimerRef.current = null
    }, 1600)
  }

  const spawnRipple = (clientX: number, clientY: number) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const layer = rippleLayerRef.current
    if (!layer) return
    const rect = layer.getBoundingClientRect()
    const ripple = document.createElement('span')
    ripple.className = 'signature__ripple'
    ripple.style.left = `${clientX - rect.left}px`
    ripple.style.top = `${clientY - rect.top}px`
    layer.appendChild(ripple)
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true })
    window.setTimeout(() => ripple.remove(), 1300)
  }

  const shiver = () => {
    const mark = markRef.current
    if (!mark || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    mark.classList.remove('is-shivering')
    // Force a reflow so the class can retrigger on rapid activation.
    void mark.offsetWidth
    mark.classList.add('is-shivering')
    if (shiverTimerRef.current) window.clearTimeout(shiverTimerRef.current)
    shiverTimerRef.current = window.setTimeout(() => {
      mark.classList.remove('is-shivering')
      shiverTimerRef.current = null
    }, 700)
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return
    showTip(event.clientX, event.clientY)
  }

  const handlePointerEnter = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return
    showTip(event.clientX, event.clientY)
  }

  const handlePointerLeave = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return
    const mark = markRef.current
    if (mark && document.activeElement === mark) return
    hideTip()
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    showTip(event.clientX, event.clientY)
    spawnRipple(event.clientX, event.clientY)
    shiver()
    if (event.pointerType === 'touch') scheduleHide()
  }

  const handleFocus = (event: ReactFocusEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    showTip(rect.left + rect.width / 2, rect.top + rect.height * 0.38)
  }

  const handleBlur = () => {
    if (rootRef.current?.matches(':hover')) return
    hideTip()
  }

  const handleClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (event.detail !== 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    showTip(x, y)
    spawnRipple(x, y)
    shiver()
    if (window.matchMedia('(pointer: coarse)').matches) scheduleHide()
  }

  return (
    <footer
      ref={footerRef}
      id="signature"
      className="footer"
      data-veil-section="10"
      data-veil-signature="idle"
      aria-label="Signature and credits"
    >
      <div className="footer__scrim" aria-hidden="true" />
      <div className="shell">
        <div className="footer__head" data-reveal>
          <p className="eyebrow">
            <span>08</span>
            <span className="eyebrow__rule" aria-hidden="true" />
            <span>End of membrane</span>
          </p>
          <p className="footer__note">
            Let AI read your code, <em>not your credentials.</em>
          </p>
        </div>

        <div
          ref={rootRef}
          className="signature"
          onPointerMove={handlePointerMove}
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          onPointerDown={handlePointerDown}
        >
          <span className="signature__aura" aria-hidden="true" />
          <span className="signature__veil signature__veil--a" aria-hidden="true" />
          <span className="signature__veil signature__veil--b" aria-hidden="true" />
          <span className="signature__hint mono" aria-hidden="true">
            Hover · focus · tap
          </span>

          <div ref={tipRef} className="signature__tip" id="signature-tip" role="tooltip">
            <span className="signature__tip-name">Aditya Singh Tomar</span>
            <span className="signature__tip-meta mono">Designer &amp; engineer · MITS Gwalior</span>
          </div>

          <div ref={rippleLayerRef} className="signature__ripples" aria-hidden="true" />

          <button
            ref={markRef}
            type="button"
            className="signature__mark"
            aria-label="ADITYA — Aditya Singh Tomar"
            aria-describedby="signature-tip"
            onFocus={handleFocus}
            onBlur={handleBlur}
            onClick={handleClick}
          >
            <span className="signature__outline" aria-hidden="true">
              ADITYA
            </span>
            <span className="signature__fill" aria-hidden="true">
              ADITYA
            </span>
            <span className="signature__shine" aria-hidden="true">
              ADITYA
            </span>
          </button>
        </div>

        <div className="footer__meta" data-reveal>
          <div className="footer__credit">
            <p className="footer__line">
              Designed and built by <strong>ADITYA</strong> — Aditya Singh Tomar
            </p>
            <p className="footer__edu">B.Tech Mathematics &amp; Computing, MITS Gwalior.</p>
          </div>

          <ul className="footer__links" aria-label="Aditya Singh Tomar elsewhere">
            {LINKS.map((link) => (
              <li key={link.label}>
                <a href={link.href} target="_blank" rel="noreferrer noopener">
                  <span className="footer__link-label">{link.label}</span>
                  <span className="footer__link-handle mono">{link.handle}</span>
                  <span className="footer__link-arrow" aria-hidden="true">
                    ↗
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="footer__base mono">
          <span>PromptVeil — local-first by design</span>
          <span>Supported paths only / synthetic demo</span>
          <a href="#top">Back to top ↑</a>
        </div>
      </div>
    </footer>
  )
}
