import { useMemo, useState } from 'react'
import useSolicitudesRango from '../hooks/useSolicitudesRango'
import AlertBanner from './ui/AlertBanner'
import CalendarAdminView from './CalendarAdminView'
import CalendarDayView from './CalendarDayView'
import CalendarRecreadorView from './CalendarRecreadorView'
import CalendarView from './CalendarView'
import CalendarVistaTabs from './CalendarVistaTabs'
import {
  eventosVisiblesDia,
  indicePorFecha,
  parseYMD,
  rangoCargaDia,
  ymdBogota,
  ymdLocal,
} from './calendar/calendarioDia'

function CalendarDayLoader({
  isAdmin,
  isRecreador,
  onVerDetalle,
  onAsignar,
  onFinalizar,
  onCrearSolicitud,
  puedeCrearSolicitud,
}) {
  const [fecha, setFecha] = useState(() => parseYMD(ymdBogota()))
  const { desde, hasta } = rangoCargaDia(fecha)
  const { solicitudes, cargando, error, recargar } = useSolicitudesRango(desde, hasta)

  const visibles = useMemo(
    () => eventosVisiblesDia(solicitudes, { incluirFinalizadas: true }),
    [solicitudes],
  )
  const porFecha = useMemo(() => indicePorFecha(visibles), [visibles])
  const eventosDia = porFecha[ymdLocal(fecha)] || []

  return (
    <>
      {error && (
        <AlertBanner tone="error" title="No se pudo cargar el calendario" onRetry={recargar}>
          {error}
        </AlertBanner>
      )}
      <CalendarDayView
        fecha={fecha}
        onFechaChange={setFecha}
        eventosRango={visibles}
        eventosDia={eventosDia}
        cargando={cargando}
        puedeAsignar={isAdmin}
        puedeCrearSolicitud={puedeCrearSolicitud}
        onVerDetalle={onVerDetalle}
        onAsignar={onAsignar}
        onFinalizar={isRecreador ? onFinalizar : undefined}
        onCrearSolicitud={onCrearSolicitud}
        mostrarJornadaRecreador={isAdmin || isRecreador}
      />
    </>
  )
}

export default function CalendarAgenda({
  vista = 'dia',
  onVistaChange,
  isAdmin = false,
  isRecreador = false,
  userId,
  onVerDetalle,
  onAsignar,
  onFinalizar,
  onCrearSolicitud,
  puedeCrearSolicitud = false,
}) {
  return (
    <div className="space-y-4">
      <CalendarVistaTabs vista={vista} onChange={onVistaChange} />

      {vista === 'dia' && (
        <CalendarDayLoader
          isAdmin={isAdmin}
          isRecreador={isRecreador}
          onVerDetalle={onVerDetalle}
          onAsignar={onAsignar}
          onFinalizar={onFinalizar}
          onCrearSolicitud={onCrearSolicitud}
          puedeCrearSolicitud={puedeCrearSolicitud}
        />
      )}

      {vista === 'semana' && (
        isAdmin
          ? <CalendarAdminView onVerDetalle={onVerDetalle} />
          : isRecreador
            ? <CalendarRecreadorView userId={userId} onVerDetalle={onVerDetalle} onFinalizar={onFinalizar} />
            : <CalendarView isAdmin={false} onVerDetalle={onVerDetalle} />
      )}

      {vista === 'mes' && (
        <CalendarView isAdmin={isAdmin} onVerDetalle={onVerDetalle} />
      )}
    </div>
  )
}
