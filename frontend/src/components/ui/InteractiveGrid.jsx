import { useEffect, useRef } from 'react'

const CELL = 42

const VARIANTES = {
  light: {
    restFill: 'rgba(22,163,74,0)',
    restStroke: 'var(--grid-stroke)',
    litRgb: '34,197,94',
    strokeRgb: '22,163,74',
    fillMax: 0.28,
    strokeBase: 0.16,
    strokeGain: 0.5,
    glow: 'radial-gradient(circle, rgba(34, 197, 94, 0.16) 0%, rgba(34, 197, 94, 0) 68%)',
  },
  dark: {
    restFill: 'rgba(52,211,153,0.07)',
    restStroke: 'rgba(52,211,153,0.16)',
    litRgb: '52,211,153',
    strokeRgb: '16,185,129',
    fillMax: 0.42,
    strokeBase: 0.22,
    strokeGain: 0.55,
    glow: 'radial-gradient(circle, rgba(52, 211, 153, 0.28) 0%, rgba(16, 185, 129, 0.08) 42%, rgba(16, 185, 129, 0) 70%)',
  },
}

function prefiereMenosMovimiento() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function esTactil() {
  return Boolean(window.matchMedia?.('(pointer: coarse)').matches) || window.innerWidth < 768
}

export default function InteractiveGrid({ variant = 'light', scope = 'viewport' }) {
  const svgRef = useRef(null)
  const glowRef = useRef(null)
  const paleta = VARIANTES[variant] || VARIANTES.light

  useEffect(() => {
    const svg = svgRef.current
    const glow = glowRef.current
    if (!svg) return undefined

    const reducido = prefiereMenosMovimiento()
    const tactil = esTactil()
    let cells = []
    let raf = 0
    let trail = []
    let pointer = { x: -999, y: -999, activo: false }
    let width = 0
    let height = 0
    let disposed = false

    const pintarEstatico = () => {
      cells.forEach((c) => {
        c.el.setAttribute('fill', paleta.restFill)
        c.el.setAttribute('stroke', paleta.restStroke)
      })
    }

    const construir = () => {
      const rect = svg.getBoundingClientRect()
      width = Math.max(1, Math.round(rect.width))
      height = Math.max(1, Math.round(rect.height))
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
      const cols = Math.ceil(width / CELL) + 1
      const rows = Math.ceil(height / CELL) + 1
      let html = ''
      cells = []
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const x = c * CELL
          const y = r * CELL
          html += `<rect class="ig-cell" x="${x + 1.5}" y="${y + 1.5}" width="${CELL - 3}" height="${CELL - 3}" rx="8" fill="${paleta.restFill}" stroke="${paleta.restStroke}" stroke-width="1.2"/>`
          cells.push({ x: x + CELL / 2, y: y + CELL / 2, el: null, seed: (c * 7 + r * 13) % 17 })
        }
      }
      svg.innerHTML = html
      svg.querySelectorAll('rect.ig-cell').forEach((el, i) => {
        cells[i].el = el
      })
    }

    const aplicar = (ahora) => {
      if (reducido) {
        pintarEstatico()
        return
      }

      const t = ahora / 1000
      trail = trail.filter((p) => ahora - p.t < 900)

      cells.forEach((c) => {
        let target = 0
        if (pointer.activo) {
          const d0 = Math.hypot(c.x - pointer.x, c.y - pointer.y)
          target = Math.max(target, Math.exp(-(d0 * d0) / (2 * 92 * 92)))
        }
        for (let i = trail.length - 1; i >= 0; i -= 1) {
          const p = trail[i]
          const age = (ahora - p.t) / 900
          const d = Math.hypot(c.x - p.x, c.y - p.y)
          const v = Math.exp(-(d * d) / (2 * 78 * 78)) * ((1 - age) ** 1.45)
          if (v > target) target = v
        }
        if (tactil || !pointer.activo) {
          const pulso = 0.045 + 0.035 * Math.sin(t * 0.9 + c.seed)
          target = Math.max(target, pulso)
        }
        const fill = (paleta.fillMax * target).toFixed(3)
        const restAlpha = variant === 'dark' ? 0.07 : 0
        const mixed = Math.max(restAlpha, Number(fill)).toFixed(3)
        c.el.setAttribute('fill', `rgba(${paleta.litRgb},${mixed})`)
        c.el.setAttribute(
          'stroke',
          target > 0.06
            ? `rgba(${paleta.strokeRgb},${(paleta.strokeBase + paleta.strokeGain * target).toFixed(3)})`
            : paleta.restStroke,
        )
      })

      if (glow) {
        if (pointer.activo && !tactil) {
          const gx = Math.min(Math.max(pointer.x, 0), width)
          const gy = Math.min(Math.max(pointer.y, 0), height)
          glow.style.opacity = '1'
          glow.style.transform = `translate(${gx}px, ${gy}px)`
        } else {
          glow.style.opacity = tactil ? '0.55' : '0'
        }
      }
    }

    const loop = (ahora) => {
      if (disposed) return
      aplicar(ahora)
      raf = requestAnimationFrame(loop)
    }

    const onMove = (e) => {
      const rect = svg.getBoundingClientRect()
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top, activo: true }
      trail.push({ x: pointer.x, y: pointer.y, t: performance.now() })
      if (trail.length > 48) trail.shift()
    }
    const onLeave = () => {
      pointer = { ...pointer, activo: false }
    }

    construir()
    if (reducido) pintarEstatico()
    else raf = requestAnimationFrame(loop)

    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)
    window.addEventListener('resize', construir)

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      window.removeEventListener('resize', construir)
    }
  }, [paleta, variant])

  return (
    <div
      className={`interactive-grid interactive-grid--${variant} interactive-grid--${scope}`}
      aria-hidden="true"
      data-testid="interactive-grid"
    >
      <svg ref={svgRef} className="interactive-grid-svg" />
      <div
        ref={glowRef}
        className="interactive-grid-glow"
        style={{ background: paleta.glow }}
      />
    </div>
  )
}
