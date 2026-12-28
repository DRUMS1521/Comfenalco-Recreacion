import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'
import { useVistaPanel } from '../contexts/VistaPanelContext'

/** Abre el detalle de la solicitud indicada en `?solicitud=` y lo limpia al cerrar. */
export default function useSolicitudDesdeUrl() {
  const { estado, navegar } = useVistaPanel()
  const solicitudId = estado.solicitud || ''
  const [solicitud, setSolicitud] = useState(null)

  useEffect(() => {
    if (!solicitudId) {
      setSolicitud(null)
      return undefined
    }
    let cancelado = false
    api.get(`/solicitudes/${solicitudId}`)
      .then(({ data }) => {
        if (!cancelado) setSolicitud(data)
      })
      .catch(() => {
        if (!cancelado) {
          setSolicitud(null)
          navegar({ solicitud: '' }, { replace: true })
        }
      })
    return () => {
      cancelado = true
    }
  }, [solicitudId, navegar])

  const cerrar = useCallback(() => {
    setSolicitud(null)
    if (solicitudId) navegar({ solicitud: '' }, { replace: true })
  }, [navegar, solicitudId])

  return { solicitud, solicitudId, cerrar }
}
