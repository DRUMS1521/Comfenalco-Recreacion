/**
 * Fallback de carga diferida (React.lazy / Suspense).
 * Paleta Executive Comfenalco: fondo #F8FAFC y acento #1A6B3A.
 */
export default function LazyFallback({
  fullScreen = false,
  label = 'Cargando…',
  className = '',
}) {
  return (
    <div
      className={`${fullScreen ? 'min-h-screen' : 'min-h-[40vh]'} flex items-center justify-center bg-[#F8FAFC] ${className}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="flex flex-col items-center gap-3">
        <div className="animate-spin rounded-full h-10 w-10 border-2 border-[#1A6B3A]/20 border-t-[#1A6B3A]" />
        <p className="text-sm font-medium text-[#1A6B3A]">{label}</p>
      </div>
    </div>
  )
}
