import { useEffect, useRef, useState } from 'react'

const R = 28
const W = Math.sqrt(3) * R
const H = 1.5 * R
const VIEW_W = 980
const VIEW_H = 220
const TRAIL_MS = 850
const REST_STROKE_WIDTH = 1.35
const FILL_VIEW_W = 272
const FILL_VIEW_H = 800

function puntosHex(cx, cy, radio = R) {
  const pts = []
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 180) * (60 * i - 30)
    pts.push(`${(cx + radio * 0.92 * Math.cos(a)).toFixed(1)},${(cy + radio * 0.92 * Math.sin(a)).toFixed(1)}`)
  }
  return pts.join(' ')
}

function generarCeldasHeader() {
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
}

const CELDAS = generarCeldasHeader()

function generarCeldasFill(viewW, viewH, scale) {
  const radio = R * scale
  const ancho = Math.sqrt(3) * radio
  const alto = 1.5 * radio
  const cols = Math.ceil(viewW / ancho) + 3
  const rows = Math.ceil(viewH / alto) + 3
  const list = []
  for (let row = -1; row < rows; row += 1) {
    for (let col = -1; col < cols; col += 1) {
      const cx = col * ancho + (row % 2 ? ancho / 2 : 0) + 10
      const cy = row * alto + 10
      list.push({
        key: `${row}-${col}`,
        cx,
        cy,
        points: puntosHex(cx, cy, radio),
        bias: 0.42 + 0.18 * Math.min(1, Math.max(0, cy / Math.max(1, viewH))),
      })
    }
  }
  return list
}

function mallaFillInicial(scale) {
  return {
    viewW: FILL_VIEW_W,
    viewH: FILL_VIEW_H,
    celdas: generarCeldasFill(FILL_VIEW_W, FILL_VIEW_H, scale),
  }
}

function prefiereMenosMovimiento() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function esTactil() {
  return Boolean(window.matchMedia?.('(pointer: coarse)').matches)
}

function parseInset(clip, rect) {
  const match = String(clip || '').match(/inset\((.+)\)/)
  if (!match) return null
  const raw = match[1].split(/\s+round\s+/)[0].trim().split(/\s+/)
  const valores = raw.map((parte) => {
    if (parte.endsWith('%')) return (parseFloat(parte) / 100)
    return parseFloat(parte)
  })
  if (valores.some((n) => Number.isNaN(n))) return null
  let top
  let right
  let bottom
  let left
  if (valores.length === 1) {
    top = right = bottom = left = valores[0]
  } else if (valores.length === 2) {
    top = bottom = valores[0]
    right = left = valores[1]
  } else if (valores.length === 3) {
    top = valores[0]
    right = left = valores[1]
    bottom = valores[2]
  } else {
    top = valores[0]
    right = valores[1]
    bottom = valores[2]
    left = valores[3]
  }
  const px = (valor, total) => (valor > 0 && valor <= 1 && String(clip).includes('%') ? valor * total : valor)
  return {
    left: rect.left + px(left, rect.width),
    top: rect.top + px(top, rect.height),
    right: rect.right - px(right, rect.width),
    bottom: rect.bottom - px(bottom, rect.height),
  }
}

function rectVisible(svg) {
  const base = svg.getBoundingClientRect()
  let left = base.left
  let top = base.top
  let right = base.right
  let bottom = base.bottom
  let node = svg.parentElement
  while (node && node !== document.documentElement) {
    const style = window.getComputedStyle(node)
    const recorte = parseInset(style.clipPath || style.webkitClipPath, node.getBoundingClientRect())
    if (recorte) {
      left = Math.max(left, recorte.left)
      top = Math.max(top, recorte.top)
      right = Math.min(right, recorte.right)
      bottom = Math.min(bottom, recorte.bottom)
    }
    const overflow = `${style.overflow} ${style.overflowX} ${style.overflowY}`
    if (/(hidden|clip|scroll|auto)/.test(overflow)) {
      const caja = node.getBoundingClientRect()
      left = Math.max(left, caja.left)
      top = Math.max(top, caja.top)
      right = Math.min(right, caja.right)
      bottom = Math.min(bottom, caja.bottom)
    }
    node = node.parentElement
  }
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  }
}

function clienteAViewBox(svg, clientX, clientY, viewW, viewH, fill) {
  const rect = svg.getBoundingClientRect()
  const vb = svg.viewBox?.baseVal
  const vbW = vb?.width || viewW
  const vbH = vb?.height || viewH
  const width = Math.max(1, rect.width)
  const height = Math.max(1, rect.height)
  if (fill) {
    return {
      x: ((clientX - rect.left) / width) * vbW,
      y: ((clientY - rect.top) / height) * vbH,
      rect,
    }
  }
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

function acotarOpacidad(valor, fallback = 1) {
  const n = Number(valor)
  if (!Number.isFinite(n)) return fallback
  return Math.min(1, Math.max(0, n))
}

export const HEX_FILL_RGB_DEFAULT = [34, 197, 94]
const HEX_STROKE_RGB_DEFAULT = [52, 211, 153]
const COLOR_LERP = 0.16

export function normalizarRgb(valor, fallback = HEX_FILL_RGB_DEFAULT) {
  if (!Array.isArray(valor) || valor.length < 3) return [...fallback]
  return [0, 1, 2].map((i) => {
    const n = Number(valor[i])
    if (!Number.isFinite(n)) return fallback[i]
    return Math.min(255, Math.max(0, n))
  })
}

export function interpolarRgb(actual, objetivo, t = COLOR_LERP) {
  const origen = normalizarRgb(actual)
  const destino = normalizarRgb(objetivo)
  const k = Math.min(1, Math.max(0, Number(t) || 0))
  return origen.map((canal, i) => canal + (destino[i] - canal) * k)
}

export function rgbCasiIgual(a, b, tolerancia = 0.8) {
  const izquierda = normalizarRgb(a)
  const derecha = normalizarRgb(b)
  return izquierda.every((canal, i) => Math.abs(canal - derecha[i]) <= tolerancia)
}

function rgbCss(rgb) {
  return normalizarRgb(rgb).map((canal) => Math.round(canal)).join(', ')
}

function strokeDesdeFill(fillRgb) {
  const fill = normalizarRgb(fillRgb)
  if (rgbCasiIgual(fill, HEX_FILL_RGB_DEFAULT, 0.51)) return [...HEX_STROKE_RGB_DEFAULT]
  return fill.map((canal) => canal + (255 - canal) * 0.34)
}

function pintarGlow(glow, fillRgb, strokeRgb) {
  if (!glow) return
  const fill = rgbCss(fillRgb)
  const stroke = rgbCss(strokeRgb)
  glow.style.background = `radial-gradient(circle, rgba(${stroke}, 0.28) 0%, rgba(${fill}, 0.1) 42%, rgba(${fill}, 0) 70%)`
  glow.setAttribute('data-hex-glow-rgb', fill)
}

function opacidadReposo(celda, intensity, baseOpacity) {
  return (0.42 + celda.bias * 0.38) * intensity * baseOpacity
}

function pintarCeldaReposo(el, restOpacity) {
  if (!el) return
  el.setAttribute('fill', 'none')
  el.removeAttribute('stroke')
  el.setAttribute('stroke-width', String(REST_STROKE_WIDTH))
  el.style.opacity = String(restOpacity)
  // El CSS pinta el trazo siempre; se anula cuando la reja de reposo está apagada.
  el.style.stroke = restOpacity <= 0 ? 'none' : ''
}

export default function HexagonPattern({
  className = '',
  interactive = true,
  layout = 'header',
  scale = 1,
  intensity = 1,
  baseOpacity = 1,
  glowOpacity = 1,
  showBaseGrid = true,
  accentRgb = HEX_FILL_RGB_DEFAULT,
}) {
  const svgRef = useRef(null)
  const glowRef = useRef(null)
  const polyRefs = useRef([])
  const celdasRef = useRef(CELDAS)
  const viewRef = useRef({ w: VIEW_W, h: VIEW_H })
  const intensityRef = useRef(intensity)
  const baseOpacityRef = useRef(showBaseGrid ? acotarOpacidad(baseOpacity) : 0)
  const glowOpacityRef = useRef(acotarOpacidad(glowOpacity))
  const accentRgbRef = useRef(normalizarRgb(accentRgb))
  const asegurarLoopRef = useRef(() => {})
  const fill = layout === 'fill'
  const [mallaFill, setMallaFill] = useState(() => (fill ? mallaFillInicial(scale) : null))

  const celdas = fill ? mallaFill.celdas : CELDAS
  const viewW = fill ? mallaFill.viewW : VIEW_W
  const viewH = fill ? mallaFill.viewH : VIEW_H
  const base = showBaseGrid ? acotarOpacidad(baseOpacity) : 0
  const glowFuerza = acotarOpacidad(glowOpacity)
  celdasRef.current = celdas
  viewRef.current = { w: viewW, h: viewH }
  intensityRef.current = intensity
  baseOpacityRef.current = base
  glowOpacityRef.current = glowFuerza
  accentRgbRef.current = normalizarRgb(accentRgb)

  useEffect(() => {
    asegurarLoopRef.current()
  }, [accentRgb])

  useEffect(() => {
    if (!fill) return undefined
    const svg = svgRef.current
    if (!svg) return undefined

    const sincronizar = () => {
      const rect = svg.getBoundingClientRect()
      const nextW = Math.max(1, Math.round(rect.width) || FILL_VIEW_W)
      const nextH = Math.max(1, Math.round(rect.height) || FILL_VIEW_H)
      setMallaFill((prev) => {
        if (prev && prev.viewW === nextW && prev.viewH === nextH) return prev
        return {
          viewW: nextW,
          viewH: nextH,
          celdas: generarCeldasFill(nextW, nextH, scale),
        }
      })
    }

    sincronizar()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', sincronizar)
      return () => window.removeEventListener('resize', sincronizar)
    }
    const observer = new ResizeObserver(sincronizar)
    observer.observe(svg)
    const sidebar = svg.closest('[data-sidebar]')
    if (sidebar) observer.observe(sidebar)
    return () => observer.disconnect()
  }, [fill, scale])

  useEffect(() => {
    if (!interactive) return undefined

    const svg = svgRef.current
    const glow = glowRef.current
    if (!svg) return undefined

    if (prefiereMenosMovimiento() || esTactil()) return undefined

    let raf = 0
    let trail = []
    let pointer = { x: -999, y: -999, clientX: 0, clientY: 0, activo: false }
    let fillActual = [...HEX_FILL_RGB_DEFAULT]
    let strokeActual = [...HEX_STROKE_RGB_DEFAULT]
    let disposed = false

    const pintarEstatico = () => {
      const fuerza = intensityRef.current
      const reposo = baseOpacityRef.current
      celdasRef.current.forEach((celda, i) => {
        pintarCeldaReposo(polyRefs.current[i], opacidadReposo(celda, fuerza, reposo))
      })
      if (glow) glow.style.opacity = '0'
      pintarGlow(glow, fillActual, strokeActual)
    }

    const aplicar = (ahora) => {
      trail = trail.filter((p) => ahora - p.t < TRAIL_MS)
      const fuerza = intensityRef.current
      const reposo = baseOpacityRef.current
      const halo = glowOpacityRef.current
      const radio = 78 * (fill ? Math.max(0.7, scale) : 1)
      const radioEstela = 70 * (fill ? Math.max(0.7, scale) : 1)
      const rellenoHover = 0.28 * fuerza * halo
      const realceBorde = 0.28 * (0.42 + 0.58 * halo)
      const fillObjetivo = accentRgbRef.current
      const strokeObjetivo = strokeDesdeFill(fillObjetivo)
      fillActual = interpolarRgb(fillActual, fillObjetivo)
      strokeActual = interpolarRgb(strokeActual, strokeObjetivo)
      const fillCss = rgbCss(fillActual)
      const strokeCss = rgbCss(strokeActual)

      celdasRef.current.forEach((celda, i) => {
        const el = polyRefs.current[i]
        if (!el) return
        let target = 0
        if (pointer.activo) {
          const d0 = Math.hypot(celda.cx - pointer.x, celda.cy - pointer.y)
          target = Math.max(target, Math.exp(-(d0 * d0) / (2 * radio * radio)))
        }
        for (let t = trail.length - 1; t >= 0; t -= 1) {
          const p = trail[t]
          const age = (ahora - p.t) / TRAIL_MS
          const d = Math.hypot(celda.cx - p.x, celda.cy - p.y)
          const v = Math.exp(-(d * d) / (2 * radioEstela * radioEstela)) * ((1 - age) ** 1.45)
          if (v > target) target = v
        }
        const restOpacity = opacidadReposo(celda, fuerza, reposo)
        if (target < 0.02) {
          pintarCeldaReposo(el, restOpacity)
          return
        }
        el.style.stroke = ''
        el.setAttribute('fill', `rgba(${fillCss}, ${(rellenoHover * target).toFixed(3)})`)
        el.setAttribute('stroke', `rgba(${strokeCss}, ${(0.42 + 0.5 * target).toFixed(3)})`)
        el.setAttribute('stroke-width', (REST_STROKE_WIDTH + 0.7 * target).toFixed(2))
        el.style.opacity = String(Math.min(1, restOpacity + realceBorde * target))
      })

      if (glow) {
        pintarGlow(glow, fillActual, strokeActual)
        if (pointer.activo) {
          const rect = svg.getBoundingClientRect()
          glow.style.opacity = String(halo)
          glow.style.transform = `translate(${pointer.clientX - rect.left}px, ${pointer.clientY - rect.top}px)`
        } else {
          glow.style.opacity = '0'
        }
      }
    }

    const colorPendiente = () => (
      !rgbCasiIgual(fillActual, accentRgbRef.current)
      || !rgbCasiIgual(strokeActual, strokeDesdeFill(accentRgbRef.current))
    )

    const loop = (ahora) => {
      if (disposed) return
      aplicar(ahora)
      if (!pointer.activo && trail.length === 0 && !colorPendiente()) {
        raf = 0
        pintarEstatico()
        return
      }
      raf = requestAnimationFrame(loop)
    }

    const asegurarLoop = () => {
      if (!raf && !disposed) raf = requestAnimationFrame(loop)
    }
    asegurarLoopRef.current = asegurarLoop

    const onMove = (e) => {
      const visible = rectVisible(svg)
      const mapped = clienteAViewBox(svg, e.clientX, e.clientY, viewRef.current.w, viewRef.current.h, fill)
      if (!dentroDelRect(visible, e.clientX, e.clientY)) {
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
      asegurarLoopRef.current = () => {}
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
    }
  }, [interactive, fill, scale])

  const glowSize = fill ? Math.round(132 * Math.max(0.75, scale)) : 180

  return (
    <>
      <svg
        ref={svgRef}
        className={`hexagon-pattern pointer-events-none absolute inset-0 h-full w-full ${interactive ? 'hexagon-pattern--interactive' : ''} ${className}`}
        viewBox={`0 0 ${viewW} ${viewH}`}
        preserveAspectRatio={fill ? 'none' : 'xMidYMid slice'}
        aria-hidden="true"
        data-testid="hexagon-pattern"
        data-hex-layout={layout}
        data-hex-base-opacity={base}
        data-hex-show-base-grid={base > 0 ? 'true' : 'false'}
        data-hex-accent-rgb={rgbCss(accentRgb)}
      >
        {celdas.map((celda, i) => {
          const restOpacity = opacidadReposo(celda, intensity, base)
          return (
            <polygon
              key={celda.key}
              ref={(el) => { polyRefs.current[i] = el }}
              points={celda.points}
              fill="none"
              strokeWidth={REST_STROKE_WIDTH}
              strokeLinejoin="round"
              style={{
                opacity: restOpacity,
                stroke: restOpacity <= 0 ? 'none' : undefined,
              }}
            />
          )
        })}
      </svg>
      {interactive && (
        <div
          ref={glowRef}
          className="hexagon-pattern-glow pointer-events-none absolute left-0 top-0 z-[1]"
          aria-hidden="true"
          data-hex-glow-opacity={glowFuerza}
          data-hex-glow-rgb={rgbCss(HEX_FILL_RGB_DEFAULT)}
          style={fill ? {
            width: glowSize,
            height: glowSize,
            marginLeft: -glowSize / 2,
            marginTop: -glowSize / 2,
          } : undefined}
        />
      )}
    </>
  )
}
