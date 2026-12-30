import {
  esSolicitudDeportes,
  esSolicitudEntreAreas,
  notificacionMencionaDeportes,
  notificacionMencionaEntreAreas,
} from '../utils/entreAreas'

const BASE = 'inline-flex shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide'

export function BadgeDeportes({ className = '' }) {
  return (
    <span
      data-testid="badge-deportes"
      className={`${BASE} border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3] dark:border-indigo-400/50 dark:bg-indigo-950 dark:text-indigo-100 ${className}`}
    >
      Deportes
    </span>
  )
}

export function BadgeEntreAreas({ className = '' }) {
  return (
    <span
      data-testid="badge-entre-areas"
      className={`${BASE} border-[#A5B4FC] bg-[#E0E7FF] text-[#312E81] dark:border-indigo-300/40 dark:bg-indigo-900 dark:text-indigo-50 ${className}`}
    >
      Entre áreas
    </span>
  )
}

export default function DeportesBadges({ solicitud, notificacion, className = '' }) {
  const deportes = solicitud ? esSolicitudDeportes(solicitud) : notificacionMencionaDeportes(notificacion)
  const entreAreas = solicitud ? esSolicitudEntreAreas(solicitud) : notificacionMencionaEntreAreas(notificacion)
  if (!deportes && !entreAreas) return null
  return (
    <span className={`inline-flex items-center gap-1 flex-wrap ${className}`}>
      {deportes && <BadgeDeportes />}
      {entreAreas && <BadgeEntreAreas />}
    </span>
  )
}
