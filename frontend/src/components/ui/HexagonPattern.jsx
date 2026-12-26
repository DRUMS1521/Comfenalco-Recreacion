import { useEffect, useRef } from 'react'

const R = 28
const W = Math.sqrt(3) * R
const H = 1.5 * R
const VIEW_W = 980
const VIEW_H = 220
const TRAIL_MS = 850
const REST_STROKE_WIDTH = 1.35

function puntosHex(cx, cy) {
  const pts = []
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 180) * (60 * i - 30)
    pts.push(`${(cx + R * 0.92 * Math.cos(a)).toFixed(1)},${(cy + R * 0.92 * Math.sin(a)).toFixed(1)}`)
  }
  return pts.join(' ')
}

const CELDAS = (() => {
  const list = []
  for (let row = -1; row < 8; row += 1) {
    for (let col = -1; col < 28; col += 1) {
      const cx = col * W + (row % 2 ? W / 2 : 0) + 12
      const cy = row * H + 12
      list.push({
        key: `${row}-${col}`,
        cx,
        cy,
        points: puntosHex(cx, cy),
        bias: Math.min(1, Math.max(0, (cx - 180) / 620)),
      })
    }
  }
  return list
})()

function prefiereMenosMovimiento() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function esTactil() {
  return Boolean(window.matchMedia?.('(pointer: coarse)').matches)
}

function clienteAViewBox(svg, clientX, clientY) {
  const rect = svg.getBoundingClientRect()
  const vb = svg.viewBox?.baseVal
  const vbW = vb?.width || VIEW_W
  const vbH = vb?.height || VIEW_H
  const width = Math.max(1, rect.width)
  const height = Math.max(1, rect.height)
  const scale = Math.max(width / vbW, height / vbH)
  const renderedW = vbW * scale
  const renderedH = vbH * scale
  const offsetX = (width - renderedW) / 2
  const offsetY = (height - renderedH) / 2
  return {
    x: (clientX - rect.left - offsetX) / scale,
    y: (clientY - rect.top - offsetY) / scale,
    rect,
  }
}

function dentroDelRect(rect, clientX, clientY) {
  return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
}

export default function HexagonPattern({ className = '', interactive = true }) {
  const svgRef = useRef(null)
  const glowRef = useRef(null)
  const polyRefs = useRef([])

  useEffect(() => {
    if (!interactive) return undefined

    const svg = svgRef.current
    const glow = glowRef.current
    if (!svg) return undefined

    if (prefiereMenosMovimiento() || esTactil()) return undefined

    let raf = 0
    let trail = []
    let pointer = { x: -999, y: -999, clientX: 0, clientY: 0, activo: false }
    let disposed = false

    const pintarEstatico = () => {
      CELDAS.forEach((celda, i) => {
        const el = polyRefs.current[i]
        if (!el) return
        el.setAttribute('fill', 'none')
        el.removeAttribute('stroke')
        el.setAttribute('stroke-width', String(REST_STROKE_WIDTH))
        el.style.opacity = String(0.42 + celda.bias * 0.38)
      })
      if (glow) glow.style.opacity = '0'
    }

    const aplicar = (ahora) => {
      trail = trail.filter((p) => ahora - p.t < TRAIL_MS)

      CELDAS.forEach((celda, i) => {
        const el = polyRefs.current[i]
        if (!el) return
        let target = 0
        if (pointer.activo) {
          const d0 = Math.hypot(celda.cx - pointer.x, celda.cy - pointer.y)
          target = Math.max(target, Math.exp(-(d0 * d0) / (2 * 78 * 78)))
        }
        for (let t = trail.length - 1; t >= 0; t -= 1) {
          const p = trail[t]
          const age = (ahora - p.t) / TRAIL_MS
          const d = Math.hypot(celda.cx - p.x, celda.cy - p.y)
          const v = Math.exp(-(d * d) / (2 * 70 * 70)) * ((1 - age) ** 1.45)
          if (v > target) target = v
        }
        const restOpacity = 0.42 + celda.bias * 0.38
        if (target < 0.02) {
          el.setAttribute('fill', 'none')
          el.removeAttribute('stroke')
          el.setAttribute('stroke-width', String(REST_STROKE_WIDTH))
          el.style.opacity = String(restOpacity)
          return
        }
        el.setAttribute('fill', `rgba(34, 197, 94, ${(0.28 * target).toFixed(3)})`)
        el.setAttribute('stroke', `rgba(52, 211, 153, ${(0.42 + 0.5 * target).toFixed(3)})`)
        el.setAttribute('stroke-width', (REST_STROKE_WIDTH + 0.7 * target).toFixed(2))
        el.style.opacity = String(Math.min(1, restOpacity + 0.28 * target))
      })

      if (glow) {
        if (pointer.activo) {
          const rect = svg.getBoundingClientRect()
          glow.style.opacity = '1'
          glow.style.transform = `translate(${pointer.clientX - rect.left}px, ${pointer.clientY - rect.top}px)`
        } else {
          glow.style.opacity = '0'
        }
      }
    }

    const loop = (ahora) => {
      if (disposed) return
      aplicar(ahora)
      if (!pointer.activo && trail.length === 0) {
        raf = 0
        pintarEstatico()
        return
      }
      raf = requestAnimationFrame(loop)
    }

    const asegurarLoop = () => {
      if (!raf && !disposed) raf = requestAnimationFrame(loop)
    }

    const onMove = (e) => {
      const mapped = clienteAViewBox(svg, e.clientX, e.clientY)
      if (!dentroDelRect(mapped.rect, e.clientX, e.clientY)) {
        if (pointer.activo) {
          pointer = { ...pointer, activo: false }
          asegurarLoop()
        }
        return
      }
      pointer = {
        x: mapped.x,
        y: mapped.y,
        clientX: e.clientX,
        clientY: e.clientY,
        activo: true,
      }
      trail.push({ x: mapped.x, y: mapped.y, t: performance.now() })
      if (trail.length > 48) trail.shift()
      asegurarLoop()
    }

    const onLeave = () => {
      pointer = { ...pointer, activo: false }
      asegurarLoop()
    }

    pintarEstatico()

    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)

    return () => {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
    }
  }, [interactive])

  return (
    <>
      <svg
        ref={svgRef}
        className={`hexagon-pattern pointer-events-none absolute inset-0 h-full w-full ${interactive ? 'hexagon-pattern--interactive' : ''} ${className}`}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        data-testid="hexagon-pattern"
      >
        {CELDAS.map((celda, i) => (
          <polygon
            key={celda.key}
            ref={(el) => { polyRefs.current[i] = el }}
            points={celda.points}
            fill="none"
            strokeWidth={REST_STROKE_WIDTH}
            strokeLinejoin="round"
            style={{ opacity: 0.42 + celda.bias * 0.38 }}
          />
        ))}
      </svg>
      {interactive && (
        <div
          ref={glowRef}
          className="hexagon-pattern-glow pointer-events-none absolute left-0 top-0 z-[1]"
          aria-hidden="true"
        />
      )}
    </>
  )
}
