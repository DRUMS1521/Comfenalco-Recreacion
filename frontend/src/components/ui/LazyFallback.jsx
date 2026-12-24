import ComfenalcoLoader from './ComfenalcoLoader'

/**
 * Fallback de carga diferida (React.lazy / Suspense).
 * Usa el loader 3×3 Executive Comfenalco.
 */
export default function LazyFallback({
  fullScreen = false,
  label = 'Cargando…',
  className = '',
}) {
  return (
    <div
      className={`${fullScreen ? 'min-h-screen' : 'min-h-[40vh]'} flex items-center justify-center bg-[var(--cf-bg)] ${className}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <ComfenalcoLoader
        size={fullScreen ? 'lg' : 'md'}
        label={label}
        sublabel={fullScreen ? 'Preparando tus solicitudes' : undefined}
        fullscreen={fullScreen}
      />
    </div>
  )
}
