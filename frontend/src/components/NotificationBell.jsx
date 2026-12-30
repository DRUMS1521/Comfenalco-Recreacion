import { useEffect, useRef } from 'react'
import { Bell } from 'lucide-react'
import useNotificaciones from '../contexts/NotificacionesContext'
import { acentoDeTipo, tiempoRelativo } from '../utils/notificaciones'
import DeportesBadges from './DeportesBadges'

export default function NotificationBell({ variant = 'desktop' }) {
  const ctx = useNotificaciones()
  const raiz = useRef(null)
  const bandejaAbierta = ctx?.bandejaAbierta
  const setBandejaAbierta = ctx?.setBandejaAbierta

  useEffect(() => {
    if (!bandejaAbierta || !setBandejaAbierta) return undefined
    const fuera = (ev) => {
      const destino = ev.target
      // Hay dos campanas montadas (escritorio y móvil). El mousedown de una no
      // puede cerrar la bandeja de la otra antes de que dispare el click.
      if (destino instanceof Element && destino.closest('.notif-bell-wrap, .notif-inbox, .notif-toast-stack')) {
        return
      }
      setBandejaAbierta(false)
    }
    const tecla = (ev) => {
      if (ev.key === 'Escape') setBandejaAbierta(false)
    }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [bandejaAbierta, setBandejaAbierta])

  if (!ctx) return null

  const {
    items, unreadCount, pestana, setPestana, cargarBandeja, marcarTodas, abrirDestino,
  } = ctx

  const visibles = pestana === 'sin_leer' ? items.filter((n) => !n.leida) : items
  const badge = unreadCount > 99 ? '99+' : String(unreadCount)

  const alternar = async () => {
    const abrir = !bandejaAbierta
    setBandejaAbierta(abrir)
    if (abrir) {
      try {
        await cargarBandeja(false)
      } catch {
        /* la bandeja muestra el último estado conocido */
      }
    }
  }

  return (
    <div className={`notif-bell-wrap ${variant === 'mobile' ? 'is-mobile' : ''}`} ref={raiz}>
      <button
        type="button"
        className="notif-bell-btn"
        data-testid={variant === 'mobile' ? 'notif-bell-mobile' : 'notif-bell'}
        aria-label={unreadCount ? `Notificaciones, ${unreadCount} sin leer` : 'Notificaciones'}
        aria-expanded={bandejaAbierta}
        onClick={alternar}
      >
        <Bell className="w-5 h-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="notif-bell-badge" data-testid={variant === 'mobile' ? 'notif-bell-badge-mobile' : 'notif-bell-badge'}>{badge}</span>
        )}
      </button>

      {bandejaAbierta && (
        <div
          className="notif-inbox"
          data-testid={variant === 'mobile' ? 'notif-inbox-mobile' : 'notif-inbox'}
          role="dialog"
          aria-label="Bandeja de notificaciones"
        >
          <div className="notif-inbox-head">
            <p className="notif-inbox-title">Notificaciones</p>
            <button
              type="button"
              className="notif-mark-all"
              data-testid="notif-mark-all"
              onClick={() => marcarTodas().catch(() => {})}
            >
              Marcar leídas
            </button>
          </div>
          <div className="notif-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={pestana === 'sin_leer'}
              className={`notif-tab ${pestana === 'sin_leer' ? 'is-active' : ''}`}
              data-testid="notif-tab-unread"
              onClick={() => setPestana('sin_leer')}
            >
              Sin leer ({unreadCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={pestana === 'todas'}
              className={`notif-tab ${pestana === 'todas' ? 'is-active' : ''}`}
              data-testid="notif-tab-all"
              onClick={() => setPestana('todas')}
            >
              Todas
            </button>
          </div>
          <div className="notif-inbox-list">
            {visibles.length === 0 ? (
              <p className="notif-empty">No hay notificaciones en esta vista.</p>
            ) : visibles.map((n) => (
              <button
                type="button"
                key={n.id}
                className={`notif-item acento-${acentoDeTipo(n.tipo)} ${n.leida ? 'is-read' : 'is-unread'}`}
                data-testid={`notif-item-${n.id}`}
                onClick={() => abrirDestino(n)}
              >
                <span className={`notif-dot ${n.leida ? 'is-off' : ''}`} aria-hidden="true" />
                <span className="notif-item-body">
                  <span className="notif-item-top">
                    {n.solicitud_id ? <span className="notif-id">#{n.solicitud_id}</span> : null}
                    <span className="notif-item-title">{n.titulo}</span>
                    <DeportesBadges notificacion={n} />
                  </span>
                  <span className="notif-item-msg">{n.mensaje}</span>
                  <span className="notif-item-time">{tiempoRelativo(n.created_at)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
