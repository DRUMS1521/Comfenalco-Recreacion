import SolicitudDetailModal from './SolicitudDetailModal'
import useAuth from '../hooks/useAuth'
import { useVistaPanel } from '../contexts/VistaPanelContext'
import useSolicitudDesdeUrl from '../hooks/useSolicitudDesdeUrl'

/** Abre el detalle al llegar desde una notificación (`?solicitud=`). */
export default function SolicitudDesdeUrlModal() {
  const { user } = useAuth()
  const { estado } = useVistaPanel()
  const { solicitud, cerrar } = useSolicitudDesdeUrl()

  // El historial ya abre su propio modal de auditoría con el mismo parámetro.
  if (estado.vista === 'historial') return null
  if (!solicitud) return null

  return (
    <SolicitudDetailModal
      solicitud={solicitud}
      user={user}
      mostrarJornadaRecreador={Boolean(user?.is_admin || user?.is_recreador)}
      onClose={cerrar}
    />
  )
}
