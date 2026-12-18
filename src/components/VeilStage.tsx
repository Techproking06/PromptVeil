import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../hooks/useReducedMotion'
import type { VeilSceneHandle } from '../lib/veil-scene'

function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    if (!context) return false
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

export function VeilStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const reduced = useReducedMotion()
  const [state, setState] = useState<'pending' | 'live' | 'fallback'>('pending')

  useEffect(() => {
    if (reduced) {
      return
    }

    const canvas = canvasRef.current
    if (!canvas || !supportsWebGL()) {
      return
    }

    let cancelled = false
    let handle: VeilSceneHandle | null = null

    import('../lib/veil-scene')
      .then(({ createVeilScene }) => {
        if (cancelled) return
        try {
          handle = createVeilScene(canvas, {
            onContextLost: () => {
              setState('fallback')
              handle?.dispose()
              handle = null
            },
          })
          setState('live')
        } catch {
          setState('fallback')
        }
      })
      .catch(() => {
        if (!cancelled) setState('fallback')
      })

    return () => {
      cancelled = true
      handle?.dispose()
      handle = null
    }
  }, [reduced])

  const className =
    !reduced && state === 'live'
      ? 'veil-stage is-live'
      : state === 'fallback' || reduced
        ? 'veil-stage is-fallback'
        : 'veil-stage'

  return (
    <div className={className} aria-hidden="true">
      <canvas ref={canvasRef} className="veil-stage__canvas" />
      <div className="veil-fallback">
        <span className="veil-fallback__mesh" />
        <span className="veil-fallback__ribbon veil-fallback__ribbon--a" />
        <span className="veil-fallback__ribbon veil-fallback__ribbon--b" />
        <span className="veil-fallback__ribbon veil-fallback__ribbon--c" />
        <span className="veil-fallback__core" />
        <span className="veil-fallback__dots" />
      </div>
    </div>
  )
}
