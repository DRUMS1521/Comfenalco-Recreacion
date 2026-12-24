import { useEffect, useRef } from 'react'

const CELL = 42

function prefiereMenosMovimiento() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function esTactil() {
  return window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 768
}

export default function InteractiveGrid() {
  const svgRef = useRef(null)
  const glowRef = useRef(null)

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

    const pintarEstatico = () => {
      cells.forEach((c) => {
        c.el.setAttribute('fill', 'rgba(22,163,74,0)')
        c.el.setAttribute('stroke', 'var(--grid-stroke)')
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
          html += `<rect class="ig-cell" x="${x + 1.5}" y="${y + 1.5}" width="${CELL - 3}" height="${CELL - 3}" rx="8" fill="rgba(22,163,74,0)" stroke="var(--grid-stroke)" stroke-width="1.2"/>`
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
        const fill = (0.28 * target).toFixed(3)
        c.el.setAttribute('fill', `rgba(34,197,94,${fill})`)
        c.el.setAttribute(
          'stroke',
          target > 0.06
            ? `rgba(22,163,74,${(0.16 + 0.5 * target).toFixed(3)})`
            : 'var(--grid-stroke)',
        )
      })

      if (glow) {
        if (pointer.activo && !tactil) {
          glow.style.opacity = '1'
          glow.style.transform = `translate(${pointer.x}px, ${pointer.y}px)`
        } else {
          glow.style.opacity = tactil ? '0.55' : '0'
        }
      }
    }

    const loop = (ahora) => {
      aplicar(ahora)
      raf = requestAnimationFrame(loop)
    }

    const onMove = (e) => {
      const rect = svg.getBoundingClientRect()
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top, activo: true }
      trail.push({ x: pointer.x, y: pointer.y, t: performance.now() })
    }
    const onLeave = () => {
      pointer = { ...pointer, activo: false }
    }

    construir()
    if (reducido) pintarEstatico()
    else raf = requestAnimationFrame(loop)

    const parent = svg.parentElement
    parent?.addEventListener('pointermove', onMove)
    parent?.addEventListener('pointerleave', onLeave)
    window.addEventListener('resize', construir)

    return () => {
      cancelAnimationFrame(raf)
      parent?.removeEventListener('pointermove', onMove)
      parent?.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('resize', construir)
    }
  }, [])

  return (
    <div className="interactive-grid" aria-hidden="true">
      <svg ref={svgRef} className="interactive-grid-svg" />
      <div ref={glowRef} className="interactive-grid-glow" />
    </div>
  )
}
