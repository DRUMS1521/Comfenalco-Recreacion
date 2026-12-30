import { useEffect, useRef, useState } from 'react'
import useNotificaciones from '../contexts/NotificacionesContext'
import { acentoDeTipo, recortarResumen, TOAST_MS } from '../utils/notificaciones'
import DeportesBadges from './DeportesBadges'

function ToastCard({ toast, onClose, onVer }) {
  const [pausado, setPausado] = useState(false)
  const restante = useRef(TOAST_MS)
  const inicio = useRef(Date.now())

  useEffect(() => {
    if (pausado) return undefined
    inicio.current = Date.now()
    const id = setTimeout(() => onClose(toast.id), Math.max(0, restante.current))
    return () => {
      clearTimeout(id)
      restante.current -= Date.now() - inicio.current
    }
  }, [pausado, toast.id, onClose])

  const acento = acentoDeTipo(toast.tipo)

  return (
    <article
      className={`notif-toast acento-${acento}`}
      data-testid="notif-toast"
      data-notif-id={toast.id}
      role="status"
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)}
      onBlur={() => setPausado(false)}
    >
      <div className="notif-toast-body">
        <div className="notif-toast-top">
          {toast.solicitud_id ? (
            <span className="notif-id">#{toast.solicitud_id}</span>
          ) : null}
          <p className="notif-toast-title">{toast.titulo}</p>
          <DeportesBadges notificacion={toast} />
        </div>
        <p className="notif-toast-msg">{recortarResumen(toast.mensaje, 120)}</p>
        <div className="notif-toast-actions">
          <button
            type="button"
            className="notif-toast-ver"
            data-testid="notif-toast-ver"
            onClick={() => onVer(toast)}
          >
            Ver
          </button>
        </div>
      </div>
      <button
        type="button"
        className="notif-toast-close"
        data-testid="notif-toast-close"
        aria-label="Cerrar notificación"
        onClick={() => onClose(toast.id)}
      >
        ×
      </button>
    </article>
  )
}

export default function NotificationToastContainer() {
  const ctx = useNotificaciones()
  if (!ctx) return null
  const { toasts, cerrarToast, abrirDestino } = ctx
  if (!toasts.length) return null

  return (
    <div
      className="notif-toast-stack"
      data-testid="notif-toast-stack"
      aria-live="polite"
      aria-relevant="additions"
    >
      {toasts.map((toast) => (
        <ToastCard
          key={toast.id}
          toast={toast}
          onClose={cerrarToast}
          onVer={abrirDestino}
        />
      ))}
    </div>
  )
}
