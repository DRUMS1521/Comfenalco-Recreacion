import { useEffect, useRef } from 'react'
import InteractiveGrid from '../ui/InteractiveGrid'

const PARTICULAS = [
  { top: '12%', left: '18%', delay: '0s', size: 3 },
  { top: '22%', left: '74%', delay: '0.8s', size: 2 },
  { top: '38%', left: '12%', delay: '1.4s', size: 2.5 },
  { top: '48%', left: '82%', delay: '0.3s', size: 3 },
  { top: '62%', left: '24%', delay: '1.8s', size: 2 },
  { top: '71%', left: '68%', delay: '1.1s', size: 2.5 },
  { top: '84%', left: '40%', delay: '0.5s', size: 2 },
  { top: '18%', left: '48%', delay: '2.1s', size: 2 },
  { top: '56%', left: '54%', delay: '1.6s', size: 3 },
  { top: '30%', left: '32%', delay: '2.4s', size: 2 },
]

function prefiereMenosMovimiento() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

export default function LoginAtmosphere({ compact = false }) {
  const rootRef = useRef(null)
  const ringsRef = useRef(null)

  useEffect(() => {
    const root = rootRef.current
    const rings = ringsRef.current
    if (!root || !rings) return undefined

    const reducido = prefiereMenosMovimiento()
    const tactil = Boolean(window.matchMedia?.('(pointer: coarse)').matches)
    if (reducido || tactil) return undefined

    let raf = 0
    let disposed = false
    let objetivo = { x: 0, y: 0 }
    let actual = { x: 0, y: 0 }

    const aplicar = () => {
      if (disposed) return
      actual = {
        x: actual.x + (objetivo.x - actual.x) * 0.08,
        y: actual.y + (objetivo.y - actual.y) * 0.08,
      }
      rings.style.transform = `translate3d(${actual.x.toFixed(2)}px, ${actual.y.toFixed(2)}px, 0)`
      raf = requestAnimationFrame(aplicar)
    }

    const onMove = (e) => {
      const rect = root.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      const nx = rect.width ? (e.clientX - cx) / rect.width : 0
      const ny = rect.height ? (e.clientY - cy) / rect.height : 0
      const max = compact ? 6 : 10
      objetivo = {
        x: Math.max(-max, Math.min(max, nx * max * 2)),
        y: Math.max(-max, Math.min(max, ny * max * 2)),
      }
    }

    const onLeave = () => {
      objetivo = { x: 0, y: 0 }
    }

    raf = requestAnimationFrame(aplicar)
    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
    }
  }, [compact])

  return (
    <div ref={rootRef} className={`login-atmosphere ${compact ? 'login-atmosphere--compact' : ''}`} aria-hidden="true">
      <InteractiveGrid variant="dark" scope="panel" />
      <div ref={ringsRef} className="login-orbit">
        <span className="login-orbit-ring login-orbit-ring--lg" />
        <span className="login-orbit-ring login-orbit-ring--md" />
        <span className="login-orbit-ring login-orbit-ring--sm" />
      </div>
      <div className="login-particles">
        {PARTICULAS.map((p, i) => (
          <span
            key={i}
            className="login-particle"
            style={{
              top: p.top,
              left: p.left,
              width: p.size,
              height: p.size,
              animationDelay: p.delay,
            }}
          />
        ))}
      </div>
    </div>
  )
}
