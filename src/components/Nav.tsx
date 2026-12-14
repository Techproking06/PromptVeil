import { useEffect, useRef, useState } from 'react'
import { useActiveSection } from '../hooks/useActiveSection'
const THEME_STORAGE_KEY = 'pv-theme'

const LINKS = [
  { id: 'risk', index: '01', label: 'Risk' },
  { id: 'transform', index: '02', label: 'Transform' },
  { id: 'architecture', index: '03', label: 'System' },
  { id: 'install-browser', index: '07', label: 'Install' },
  { id: 'evidence', index: '06', label: 'Evidence' },
] as const

const SECTION_IDS = [
  'risk',
  'transform',
  'architecture',
  'decisions',
  'workflows',
  'evidence',
  'install-browser',
  'install-agent',
  'limitations',
]

export function Nav() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
  )
  const active = useActiveSection(SECTION_IDS)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        toggleRef.current?.focus()
        return
      }
      if (event.key !== 'Tab') return

      const panel = panelRef.current
      if (!panel) return
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
      ).filter((element) => element.offsetParent !== null)
      if (!focusable.length) return

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const close = () => {
    setOpen(false)
    window.setTimeout(() => toggleRef.current?.focus(), 0)
  }

  const toggleTheme = () => {
    const next: 'dark' | 'light' = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    document.documentElement.setAttribute('data-theme', next)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'light' ? '#f4f3ef' : '#08090d')
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      /* storage unavailable — theme still applies for this session */
    }
  }

  return (
    <header className={`nav ${scrolled ? 'is-scrolled' : ''} ${open ? 'is-open' : ''}`}>
      <div className="nav__inner shell">
        <a className="nav__brand" href="#top" aria-label="PromptVeil — back to top">
          <span className="nav__mark">
            <img src="/pv-logo.png" alt="" width="28" height="28" />
          </span>
          <span className="nav__word">PromptVeil</span>
        </a>

        <nav className="nav__links" aria-label="Primary">
          {LINKS.map((link) => (
            <a
              key={link.id}
              className={`nav__link ${active === link.id ? 'is-active' : ''}`}
              href={`#${link.id}`}
              aria-current={active === link.id ? 'true' : undefined}
            >
              <span className="nav__index mono">{link.index}</span>
              <span>{link.label}</span>
            </a>
          ))}
        </nav>

        <div className="nav__meta">
          <span className="nav__status mono">
            <span className="dot" />
            Local-first
          </span>
          <span className="nav__ledger mono">PV—04</span>
        </div>

        <button
          ref={toggleRef}
          type="button"
          className="nav__theme"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={toggleTheme}
        >
          <svg
            className="nav__theme-icon nav__theme-icon--sun"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="10" cy="10" r="3.2" />
            <path d="M10 3.7v2.2M10 14.1v2.2M3.7 10h2.2M14.1 10h2.2M5.55 5.55L7.1 7.1M14.45 5.55L12.9 7.1M14.45 14.45L12.9 12.9M5.55 14.45L7.1 12.9" />
          </svg>
          <svg
            className="nav__theme-icon nav__theme-icon--moon"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M10 3.6a4.5 4.5 0 0 0 6.75 6.75A6.75 6.75 0 1 1 10 3.6Z" />
          </svg>
        </button>

        <button
          ref={toggleRef}
          type="button"
          className="nav__toggle"
          aria-expanded={open}
          aria-controls="section-index"
          aria-label={open ? 'Close section index' : 'Open section index'}
          onClick={() => setOpen((value) => !value)}
        >
          <span />
          <span />
        </button>
      </div>

      <div
        id="section-index"
        ref={panelRef}
        className={`nav-panel ${open ? 'is-open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Section index"
        aria-hidden={!open}
      >
        <div className="nav-panel__inner shell">
          <div className="nav-panel__top">
            <span className="mono">Index / 10 sections</span>
            <button ref={closeRef} type="button" className="nav-panel__close mono" onClick={close}>
              Close
              <span aria-hidden="true">×</span>
            </button>
          </div>

          <nav className="nav-panel__links" aria-label="Section index">
            {[
              ['risk', '01', 'Everyday risk'],
              ['transform', '02', 'The transformation'],
              ['architecture', '03', 'Architecture'],
              ['decisions', '04', 'Three decisions'],
              ['workflows', '05', 'In practice'],
              ['evidence', '06', 'Evidence'],
              ['install-browser', '07', 'Install · Browser Guard'],
              ['install-agent', '08', 'Install · Agent Guard'],
              ['limitations', '09', 'Boundaries'],
              ['signature', '10', 'Signature'],
            ].map(([id, index, label]) => (
              <a key={id} href={`#${id}`} onClick={close}>
                <span className="mono">{index}</span>
                <span className="nav-panel__label">{label}</span>
                <span className="nav-panel__arrow" aria-hidden="true">
                  ↗
                </span>
              </a>
            ))}
          </nav>

          <div className="nav-panel__foot mono">
            <span>PromptVeil — protective membrane</span>
            <span>Local-first / supported paths only</span>
          </div>
        </div>
      </div>
    </header>
  )
}
