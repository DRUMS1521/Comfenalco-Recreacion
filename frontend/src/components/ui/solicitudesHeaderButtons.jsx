import { Link2, RefreshCw } from 'lucide-react'

/** Altura compartida de las acciones del encabezado de Solicitudes. */
export const CLASE_ALTURA_HEADER_SOLICITUDES = 'h-9'

export const CLASE_BTN_ACTUALIZAR_HEADER =
  `${CLASE_ALTURA_HEADER_SOLICITUDES} w-9 shrink-0 inline-flex items-center justify-center rounded-md bg-[#D97706] text-white hover:bg-[#B45309] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D97706]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1220] disabled:opacity-70`

export const CLASE_BTN_ENLACES_HEADER =
  `${CLASE_ALTURA_HEADER_SOLICITUDES} inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#1D4ED8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1220]`

export const CLASE_BTN_NUEVA_SOLICITUD_HEADER =
  `${CLASE_ALTURA_HEADER_SOLICITUDES} inline-flex items-center gap-1.5 rounded-md bg-[#16A34A] px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#15803D] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1220]`

export function BotonActualizarSolicitudes({ onClick, loading = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Actualizar"
      aria-label="Actualizar"
      aria-busy={loading || undefined}
      data-testid="btn-actualizar-solicitudes"
      className={CLASE_BTN_ACTUALIZAR_HEADER}
    >
      <RefreshCw
        className={`h-4 w-4 text-white ${loading ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
    </button>
  )
}

export function IconoEnlacesTemporales() {
  return <Link2 className="h-3.5 w-3.5 shrink-0 text-white" aria-hidden="true" />
}
