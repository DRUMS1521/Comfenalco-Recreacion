const SIZES = {
  sm: { s: 7, g: 3, label: false },
  md: { s: 16, g: 6, label: true },
  lg: { s: 28, g: 10, label: true },
}

export default function ComfenalcoLoader({
  size = 'md',
  label,
  sublabel,
  tone = 'brand',
  className = '',
  fullscreen = false,
}) {
  const cfg = SIZES[size] || SIZES.md
  const mostrarTexto = Boolean(label) && (cfg.label || size === 'sm')

  const grid = (
    <div
      className={`comfenalco-loader comfenalco-loader-${size} comfenalco-loader-${tone}`}
      style={{ '--s': `${cfg.s}px`, '--g': `${cfg.g}px` }}
      aria-hidden="true"
    >
      {Array.from({ length: 9 }).map((_, i) => (
        <i key={i} style={{ '--d': Math.floor(i / 3) + (i % 3) }} />
      ))}
    </div>
  )

  if (size === 'sm' && !label) {
    return (
      <span className={`inline-flex items-center ${className}`} role="status" aria-live="polite" aria-label="Cargando">
        {grid}
      </span>
    )
  }

  return (
    <div
      className={`${fullscreen ? 'comfenalco-loader-screen' : ''} flex flex-col items-center justify-center gap-4 ${className}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      {size === 'lg' && <div className="comfenalco-loader-halo" aria-hidden="true" />}
      {grid}
      {mostrarTexto && (
        <div className="relative text-center">
          <p className="text-sm sm:text-base font-semibold text-[var(--cf-text)]">{label}</p>
          {sublabel && <p className="mt-1 text-xs sm:text-sm text-[var(--cf-muted)]">{sublabel}</p>}
        </div>
      )}
    </div>
  )
}
