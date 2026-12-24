const R = 28
const W = Math.sqrt(3) * R
const H = 1.5 * R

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
        points: puntosHex(cx, cy),
        bias: Math.min(1, Math.max(0, (cx - 180) / 620)),
      })
    }
  }
  return list
})()

export default function HexagonPattern({ className = '' }) {
  return (
    <svg
      className={`hexagon-pattern pointer-events-none absolute inset-0 h-full w-full ${className}`}
      viewBox="0 0 980 220"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {CELDAS.map((celda) => (
        <polygon
          key={celda.key}
          points={celda.points}
          fill="none"
          strokeWidth="1.35"
          strokeLinejoin="round"
          style={{ opacity: 0.42 + celda.bias * 0.38 }}
        />
      ))}
    </svg>
  )
}
