import { useMemo, useState } from 'react'
import useSolicitudesRango from '../hooks/useSolicitudesRango'
import AlertBanner from './ui/AlertBanner'
import CalendarAdminView from './CalendarAdminView'
import CalendarDayView from './CalendarDayView'
import CalendarRecreadorView from './CalendarRecreadorView'
import CalendarView from './CalendarView'
import CalendarVistaTabs from './CalendarVistaTabs'
import {
  addDays,
  eventosVisiblesDia,
  indicePorFecha,
  lunesDe,
  parseYMD,
  rangoCargaDia,
  ymdBogota,
  ymdLocal,
} from './calendar/calendarioDia'
import ExecutivePageHeader from './ui/ExecutivePageHeader'
import CalendarioResumen from './calendar/CalendarioResumen'
import { clasificarTarjetaCalendario } from './calendar/calendarioSemantico'

function rangoResumenAgenda(vista, fecha) {
  const d = fecha ? parseYMD(fecha) : parseYMD(ymdBogota())
  if (vista === 'semana') {
    const lunes = lunesDe(d)
    return { desde: ymdLocal(lunes), hasta: ymdLocal(addDays(lunes, 6)) }
  }
  if (vista === 'mes') {
    return {
      desde: ymdLocal(new Date(d.getFullYear(), d.getMonth(), 1)),
      hasta: ymdLocal(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
    }
  }
  return { desde: ymdLocal(d), hasta: ymdLocal(d) }
}

function eventosVisiblesAgenda(solicitudes, { vista, isAdmin, isRecreador }) {
  if (vista === 'dia') return eventosVisiblesDia(solicitudes, { incluirFinalizadas: true })
  if (vista === 'semana' && isRecreador) {
    return (solicitudes || []).filter((s) => (
      s.estado === 'programado' || s.estado === 'finalizado' || s.estado === 'cancelacion por aprobar'
    ))
  }
  return (solicitudes || []).filter((s) => (
    s.estado === 'programado' || s.estado === 'cancelacion por aprobar' || s.alerta_sin_recreador
  ))
}

function CalendarDayLoader({
  isAdmin,
  isRecreador,
  onVerDetalle,
  onAsignar,
  onFinalizar,
  onCrearSolicitud,
  puedeCrearSolicitud,
  fecha: fechaProp,
  onFechaChange,
  user = null,
}) {
  const [fechaInterna, setFechaInterna] = useState(() => parseYMD(ymdBogota()))
  const fecha = fechaProp ? parseYMD(fechaProp) : fechaInterna
  const setFecha = (nueva) => {
    const valor = typeof nueva === 'function' ? nueva(fecha) : nueva
    if (onFechaChange) onFechaChange(valor)
    else setFechaInterna(valor)
  }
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
        user={user}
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
  fecha,
  onFechaChange,
  user = null,
}) {
  const { desde, hasta } = rangoResumenAgenda(vista, fecha)
  const { solicitudes } = useSolicitudesRango(desde, hasta)
  const eventosResumen = useMemo(
    () => eventosVisiblesAgenda(solicitudes, { vista, isAdmin, isRecreador }),
    [solicitudes, vista, isAdmin, isRecreador],
  )
  // La clasificación semántica se calcula en vivo sobre los eventos visibles.
  const tiposVisibles = useMemo(
    () => eventosResumen.map((evento) => clasificarTarjetaCalendario(evento)),
    [eventosResumen],
  )

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]" data-cal-tipos={tiposVisibles.join(',')}>
      <ExecutivePageHeader
        title="Calendario"
        subtitle="Consulta el cronograma de actividades por día, semana o mes."
        maxWidthClass="max-w-6xl 2xl:max-w-7xl"
      />
      <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl space-y-4 px-3 sm:px-6 -mt-8 sm:-mt-10 pb-8">
      <CalendarVistaTabs vista={vista} onChange={onVistaChange} />
      <CalendarioResumen eventos={eventosResumen} />

      {vista === 'dia' && (
        <CalendarDayLoader
          isAdmin={isAdmin}
          isRecreador={isRecreador}
          onVerDetalle={onVerDetalle}
          onAsignar={onAsignar}
          onFinalizar={onFinalizar}
          onCrearSolicitud={onCrearSolicitud}
          puedeCrearSolicitud={puedeCrearSolicitud}
          fecha={fecha}
          onFechaChange={onFechaChange}
          user={user}
        />
      )}

      {vista === 'semana' && (
        isAdmin
          ? <CalendarAdminView onVerDetalle={onVerDetalle} fecha={fecha} onFechaChange={onFechaChange} user={user} />
          : isRecreador
            ? <CalendarRecreadorView userId={userId} onVerDetalle={onVerDetalle} onFinalizar={onFinalizar} fecha={fecha} onFechaChange={onFechaChange} />
            : <CalendarView isAdmin={false} onVerDetalle={onVerDetalle} fecha={fecha} onFechaChange={onFechaChange} user={user} />
      )}

      {vista === 'mes' && (
        <CalendarView isAdmin={isAdmin} onVerDetalle={onVerDetalle} fecha={fecha} onFechaChange={onFechaChange} user={user} />
      )}
      </div>
    </div>
  )
}
