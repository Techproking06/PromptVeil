import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { DownloadMeta } from '../lib/downloads'

/* Shared primitives for the install sections — GUI/CLI tabs, copyable command
   blocks, download cards, numbered guide steps. All styling lives in
   src/styles/install.css. */

/** Functional GUI / CLI tab group (accessible tablist pattern). */
export function InstallTabs({
  tabs,
}: {
  tabs: { id: string; label: string; content: ReactNode }[]
}) {
  const [active, setActive] = useState(tabs[0]?.id ?? '')
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0]
  return (
    <div className="itabs">
      <div className="itabs__bar" role="tablist" aria-label="Installation method">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`itab-${tab.id}`}
            aria-selected={current?.id === tab.id}
            aria-controls={`ipanel-${tab.id}`}
            className={`itabs__tab mono ${current?.id === tab.id ? 'is-active' : ''}`}
            onClick={() => setActive(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        key={current?.id}
        role="tabpanel"
        id={`ipanel-${current?.id}`}
        aria-labelledby={`itab-${current?.id}`}
        className="itabs__panel"
      >
        {current?.content}
      </div>
    </div>
  )
}

/** Numbered guide step with an optional caption. */
export function GuideStep({
  index,
  title,
  copy,
  children,
}: {
  index: string
  title: string
  copy?: string
  children?: ReactNode
}) {
  return (
    <li className="istep">
      <span className="istep__num mono">{index}</span>
      <div className="istep__body">
        <h4>{title}</h4>
        {copy ? <p>{copy}</p> : null}
        {children}
      </div>
    </li>
  )
}

/** Command block with a working copy-to-clipboard button (icon + feedback). */
export function CommandBlock({
  lines,
  label,
}: {
  lines: string[]
  label?: string
}) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = async () => {
    const text = lines.join('\n')
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const area = document.createElement('textarea')
      area.value = text
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="icmd">
      <div className="icmd__bar">
        <span className="icmd__hint mono">{label ?? 'terminal'}</span>
        <button
          type="button"
          className={`icmd__copy mono ${copied ? 'is-copied' : ''}`}
          onClick={copy}
          aria-live="polite"
        >
          <svg
            className="icmd__copy-icon"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="5.2" y="5.2" width="8.2" height="8.2" rx="1.6" />
            <path d="M10.8 5.2V4A1.2 1.2 0 0 0 9.6 2.8h-5.6A1.2 1.2 0 0 0 2.8 4v5.6A1.2 1.2 0 0 0 4 10.8h1.2" />
          </svg>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="icmd__pre mono">
        {lines.map((line, index) => (
          <code key={index}>{line}</code>
        ))}
      </pre>
    </div>
  )
}

/** Download card: real package, version, size, SHA-256 with copy. */
export function DownloadCard({
  meta,
  note,
}: {
  meta: DownloadMeta
  note?: string
}) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(meta.sha256)
    } catch {
      /* clipboard unavailable — checksum still visible above */
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }
  return (
    <aside className="idown">
      <span className="idown__tag mono">download · v{meta.version}</span>
      <h3>{meta.file}</h3>
      <p className="idown__meta mono">
        {Math.max(1, Math.round(meta.size / 1024))} KB · zip
      </p>
      <a className="idown__button" href={meta.url} download>
        Download package
        <span aria-hidden="true">↓</span>
      </a>
      <div className="idown__sum">
        <span className="mono">SHA-256</span>
        <code className="mono">{meta.sha256.slice(0, 24)}…</code>
        <button type="button" className="idown__copy mono" onClick={copy}>
          {copied ? 'copied ✓' : 'copy'}
        </button>
      </div>
      {note ? <p className="idown__note">{note}</p> : null}
      <ul className="idown__checks">
        <li>Checksums live in <code className="mono">SHA256SUMS.txt</code></li>
        <li>Release mirrors on GitHub</li>
      </ul>
    </aside>
  )
}

/** Small metadata chip row (prerequisites / compatibility). */
export function MetaRow({ items }: { items: { k: string; v: string }[] }) {
  return (
    <dl className="imeta">
      {items.map((item) => (
        <div key={item.k}>
          <dt className="mono">{item.k}</dt>
          <dd>{item.v}</dd>
        </div>
      ))}
    </dl>
  )
}
