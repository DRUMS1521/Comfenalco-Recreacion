import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'
import { useVistaPanel } from '../contexts/VistaPanelContext'
import useNotificaciones from '../contexts/NotificacionesContext'
import { notify } from '../utils/notify'

function mensajeErrorSolicitud(err, solicitudId) {
  const status = err?.response?.status
  if (status === 404) return `No se encontró la solicitud #${solicitudId}.`
  if (status === 403) return `No tienes permiso para ver la solicitud #${solicitudId}.`
  return `No se pudo abrir la solicitud #${solicitudId}.`
}

/** Abre el detalle de la solicitud indicada en `?solicitud=` y lo limpia al cerrar. */
export default function useSolicitudDesdeUrl() {
  const { estado, navegar } = useVistaPanel()
  const notif = useNotificaciones()
  const apertura = notif?.aperturaDestino || 0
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
      .catch((err) => {
        if (cancelado) return
        setSolicitud(null)
        const status = err?.response?.status
        if (status === 404 || status === 403) {
          notify.error(mensajeErrorSolicitud(err, solicitudId))
        } else {
          notify.apiError(err, mensajeErrorSolicitud(err, solicitudId))
        }
        navegar({ solicitud: '' }, { replace: true })
      })
    return () => {
      cancelado = true
    }
  }, [solicitudId, navegar, apertura])

  const cerrar = useCallback(() => {
    setSolicitud(null)
    if (solicitudId) navegar({ solicitud: '' }, { replace: true })
  }, [navegar, solicitudId])

  return { solicitud, solicitudId, cerrar }
}
