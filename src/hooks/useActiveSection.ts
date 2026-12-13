import { useEffect, useState } from 'react'

/** Tracks which anchored section currently owns the reading position. */
export function useActiveSection(sectionIds: readonly string[]) {
  const [active, setActive] = useState<string | null>(null)

  useEffect(() => {
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => Boolean(element))

    if (!elements.length) return

    let current: string | null = null
    let frame = 0

    const compute = () => {
      frame = 0
      const marker = window.scrollY + window.innerHeight * 0.38
      let next: string | null = null

      for (const element of elements) {
        if (element.getBoundingClientRect().top + window.scrollY <= marker) {
          next = element.id
        }
      }

      if (next !== current) {
        current = next
        setActive(next)
      }
    }

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(compute)
    }

    compute()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)

    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [sectionIds])

  return active
}
