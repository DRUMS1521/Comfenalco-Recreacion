import { useState, useEffect, useRef } from 'react'
import api from '../services/api'
import { formatHora } from '../utils/timeFormat'
import { horarioRecreador, horasRecreador } from '../utils/horarioAjustado'
import { nombreVisibleSolicitud } from '../utils/tipoCliente'
import TipoClienteBadge from './TipoClienteBadge'
import DeportesBadges from './DeportesBadges'
import { acumularHorasSemana, formatHours, getMondayOfDate as getMondayOf, toYMD } from '../utils/hours'
import useSolicitudesRango from '../hooks/useSolicitudesRango'
import { SkeletonWeekGrid } from './ui/Skeleton'
import AlertBanner from './ui/AlertBanner'
import ComfenalcoLoader from './ui/ComfenalcoLoader'
import DailyHoursHeader from './DailyHoursHeader'
import WeekHeatmap from './WeekHeatmap'
import { TEXTO_SECUNDARIO_CALENDARIO } from '../comercial/constants'
import { aparienciaTarjetaCalendario, esFinDeSemana } from './calendar/calendarioSemantico'
import { ListaConFranjas, PillSinRecreador } from './calendar/CalendarioFranjas'
import { BadgeFaltanRecreadores, BadgeSinRecreadorUrgente } from './AlertaRecreadorBadges'

const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const DIAS_FULL   = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const MESES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
const MESES_FULL = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

/** Tarjeta de evento dentro de la celda */
function EventCard({ sol, onClick, user = null }) {
  const jornada = horarioRecreador(sol)
  const dur = horasRecreador(sol)
  const empresa = nombreVisibleSolicitud(sol)
  const apariencia = aparienciaTarjetaCalendario(sol)
  return (
    <button
      onClick={() => onClick(sol)}
      data-testid="cronograma-evento"
      data-origen={apariencia.origen || 'normal'}
      data-cal-tipo={apariencia.tipo}
      className={`cronograma-evento-card w-full min-w-0 max-w-full overflow-hidden whitespace-normal break-words text-left rounded-md px-2 py-1.5 text-[11px] cursor-pointer transition-colors mb-1 last:mb-0 ${apariencia.className}`}
      style={apariencia.style}
    >
      <div className="flex items-start justify-between gap-1">
        <p className="font-bold leading-tight line-clamp-2 break-words">{empresa}</p>
        {sol.alerta_sin_recreador ? <BadgeSinRecreadorUrgente sol={sol} user={user} /> : (apariencia.mostrarPillSinRecreador && <PillSinRecreador />)}
        <BadgeFaltanRecreadores sol={sol} />
      </div>
      <TipoClienteBadge tipo={sol.tipo_cliente} />
      <DeportesBadges solicitud={sol} />
      <p
        className={`truncate leading-tight text-[10px] ${apariencia.textoClaro ? '' : 'text-ink-500'}`}
        style={apariencia.textoClaro ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}
      >{sol.tipo_servicio}</p>
      <p
        className={`truncate leading-tight ${apariencia.textoClaro ? '' : apariencia.horaClassName || 'text-ink-600'}`}
        style={apariencia.textoClaro ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}
      >
        {formatHora(jornada.inicio)}–{formatHora(jornada.fin)}
        {dur > 0 && <span> ({dur % 1 === 0 ? dur : dur.toFixed(1)}h)</span>}
      </p>
    </button>
  )
}

/** Celda de un recreador sin tareas */
function EmptyCell() {
  return <div className="min-h-[52px]" />
}

function fechaADate(fecha) {
  if (!fecha) return null
  if (fecha instanceof Date) return fecha
  const [y, m, d] = String(fecha).slice(0, 10).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export default function CalendarAdminView({ onVerDetalle, fecha, onFechaChange, user = null }) {
  const [weekInterna, setWeekInterna] = useState(() => getMondayOf(new Date()))
  const weekStart = fecha ? getMondayOf(fechaADate(fecha)) : weekInterna
  const setWeekStart = (valor) => {
    const siguiente = typeof valor === 'function' ? valor(weekStart) : valor
    if (onFechaChange) onFechaChange(siguiente)
    else setWeekInterna(siguiente)
  }
  const [recreadores, setRecreadores] = useState([])
  const [loadingRec, setLoadingRec] = useState(true)
  const [selectedDay, setSelectedDay] = useState(null)
  const tableWrapRef = useRef(null)

  // Cargar lista de recreadores
  useEffect(() => {
    api.get('/auth/recreadores')
      .then(({ data }) => setRecreadores(data))
      .catch(() => {})
      .finally(() => setLoadingRec(false))
  }, [])

  // Los 7 días de la semana actual
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart)
    d.setDate(d.getDate() + i)
    return d
  })

  const prevWeek = () => {
    const d = new Date(weekStart)
    d.setDate(d.getDate() - 7)
    setSelectedDay(null)
    setWeekStart(d)
  }
  const nextWeek = () => {
    const d = new Date(weekStart)
    d.setDate(d.getDate() + 7)
    setSelectedDay(null)
    setWeekStart(d)
  }
  const goToday = () => {
    setSelectedDay(null)
    setWeekStart(getMondayOf(new Date()))
  }

  const scrollToDay = (ymd) => {
    setSelectedDay(ymd)
    const wrap = tableWrapRef.current
    if (!wrap) return
    const col = wrap.querySelector(`[data-day-col="${ymd}"]`)
    const sticky = wrap.querySelector('[data-sticky-recreador]')
    if (!col) return
    const wrapRect = wrap.getBoundingClientRect()
    const colRect = col.getBoundingClientRect()
    const stickyWidth = sticky ? sticky.getBoundingClientRect().width : 0
    const nextLeft = wrap.scrollLeft + (colRect.left - wrapRect.left) - stickyWidth
    wrap.scrollTo({ left: Math.max(0, nextLeft), behavior: 'smooth' })
  }

  // Solicitudes programadas de esta semana (se piden al servidor por rango:
  // antes se filtraban en el navegador sobre la lista completa)
  const weekDayStrings = weekDays.map(toYMD)
  const { solicitudes, cargando, error, recargar } = useSolicitudesRango(weekDayStrings[0], weekDayStrings[6])
  const programadas = solicitudes.filter(
    (s) => (s.estado === 'programado' || s.estado === 'cancelacion por aprobar' || s.alerta_sin_recreador) && weekDayStrings.includes(s.fecha_evento)
  )

  // Índice: recreador_id → día → [solicitudes]
  // Una solicitud aparece en la fila de CADA recreador asignado.
  // Las horas diarias y semanales usan la jornada operativa del recreador.
  const { byRecreadorDay, horasPorRecreador, horasPorRecreadorDia } = acumularHorasSemana(
    programadas,
    horasRecreador,
  )

  const LIMITE_HORAS = 42

  // Solicitudes sin recreador asignado en esta semana
  const sinAsignar = programadas.filter(
    (s) => !s.recreador_id && !(s.recreadores_asignados?.length)
  )

  // Semana en texto: "24 – 30 Mar 2026" o "28 Mar – 3 Abr 2026"
  const weekLabel = (() => {
    const ini = weekDays[0]
    const fin = weekDays[6]
    if (ini.getMonth() === fin.getMonth()) {
      return `${ini.getDate()} – ${fin.getDate()} ${MESES_FULL[ini.getMonth()]} ${ini.getFullYear()}`
    }
    return `${ini.getDate()} ${MESES[ini.getMonth()]} – ${fin.getDate()} ${MESES[fin.getMonth()]} ${fin.getFullYear()}`
  })()

  const today = toYMD(new Date())

  return (
    <div className="space-y-4">
      {error && (
        <AlertBanner tone="error" title="No se pudo cargar el calendario" onRetry={recargar}>
          {error}
        </AlertBanner>
      )}
      {cargando && <SkeletonWeekGrid rows={6} />}
      {/* Navegación de semana */}
      <div className="flex items-center justify-between gap-2">
        <button onClick={prevWeek}
          aria-label="Semana anterior"
          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-md hover:bg-ink-100 transition-colors text-ink-600">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div className="text-center flex-1">
          <h3 className="font-bold text-ink-800 text-sm sm:text-base">{weekLabel}</h3>
          <p className="text-xs text-ink-400 mt-0.5">
            {programadas.length} tarea{programadas.length !== 1 ? 's' : ''} programada{programadas.length !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={goToday}
            className="hidden sm:block text-xs text-primary-800 hover:text-[#14532D] font-semibold uppercase tracking-wide px-2 py-1 rounded-md hover:bg-ink-100 transition-colors">
            Hoy
          </button>
          <button onClick={nextWeek}
            aria-label="Semana siguiente"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-md hover:bg-ink-100 transition-colors text-ink-600">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      {/* Tabla del cronograma */}
      {loadingRec ? (
        <div className="flex items-center justify-center py-12">
          <ComfenalcoLoader size="md" />
        </div>
      ) : recreadores.length === 0 ? (
        <div className="text-center py-10 text-ink-400">
          <p className="text-sm">No hay recreadores registrados</p>
        </div>
      ) : (
        <div ref={tableWrapRef} className="cronograma-semanal overflow-x-auto rounded-md" data-testid="cronograma-semanal">
          <table className="cronograma-semanal-table">
            <colgroup>
              <col className="cronograma-col-recreador" />
              {weekDays.map((day) => (
                <col key={toYMD(day)} className="cronograma-col-dia" />
              ))}
            </colgroup>
            <thead>
              <tr>
                {/* Columna de recreadores */}
                <th data-sticky-recreador className="cronograma-head-cell cronograma-recreador-cell text-left px-2 py-2.5 text-xs font-bold uppercase tracking-wider sticky left-0 z-10">
                  Recreador
                </th>
                {/* Columnas de días */}
                {weekDays.map((day, idx) => {
                  const ymd = toYMD(day)
                  const isHoy = ymd === today
                  const isSelected = selectedDay === ymd
                  const cuenta = programadas.filter((s) => s.fecha_evento === ymd).length
                  return (
                    <th key={ymd}
                      data-day-col={ymd}
                      className={`cronograma-head-cell px-2 py-2 text-center ${isHoy ? 'is-hoy' : ''} ${esFinDeSemana(day) ? 'is-finde' : ''} ${isSelected ? 'cronograma-day-selected' : ''}`}>
                      <p className="text-xs font-bold uppercase tracking-wide text-white">
                        {DIAS_SEMANA[idx]}
                      </p>
                      <p className="text-sm font-bold mt-0.5 text-white flex items-center justify-center gap-1">
                        {day.getDate()}
                        {cuenta > 0 && <span className="cal-head-count">{cuenta}</span>}
                        {isHoy && <span className="ml-1 text-[9px] uppercase tracking-wide bg-white/20 text-white px-1.5 py-0.5 rounded align-middle">Hoy</span>}
                      </p>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {recreadores.map((rec, rIdx) => {
                const tareasPorDia = byRecreadorDay[rec.id] || {}
                const tieneTareas = Object.keys(tareasPorDia).length > 0
                const horas = horasPorRecreador[rec.id] || 0
                const horasDisplay = formatHours(horas)
                const pct = Math.min((horas / LIMITE_HORAS) * 100, 100)
                const barColor = horas >= LIMITE_HORAS ? 'bg-red-500' : horas >= LIMITE_HORAS * 0.8 ? 'bg-yellow-400' : 'bg-green-500'
                const textColor = horas >= LIMITE_HORAS ? 'text-red-600' : horas >= LIMITE_HORAS * 0.8 ? 'text-yellow-600' : 'text-ink-500'
                const heatmapDays = weekDayStrings.map((ymd) => ({
                  ymd,
                  hours: horasPorRecreadorDia[rec.id]?.[ymd] || 0,
                }))
                const filaPar = rIdx % 2 === 0
                return (
                  <tr
                    key={rec.id}
                    data-testid="cronograma-recreador-row"
                    data-row-parity={filaPar ? 'even' : 'odd'}
                    data-has-tareas={tieneTareas ? 'true' : 'false'}
                    className={`cronograma-recreador-row ${filaPar ? 'is-even' : 'is-odd'} ${tieneTareas ? 'has-tareas' : 'no-tareas'}`}
                  >

                    {/* Nombre del recreador */}
                    <td data-sticky-recreador className="cronograma-recreador-cell px-2 py-2 sticky left-0 z-10">
                      <div className="flex items-center gap-1.5">
                        <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                          <span className="text-primary-700 text-xs font-bold">
                            {rec.full_name?.charAt(0) || rec.username.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-ink-800 leading-tight truncate">
                            {rec.full_name?.split(' ')[0] || rec.username}
                          </p>
                          {tieneTareas ? (
                            <>
                              <p className={`text-[10px] font-medium leading-tight ${textColor}`}>
                                {horasDisplay} / {LIMITE_HORAS}h
                              </p>
                              <div className="w-full bg-ink-100 rounded-full h-1 mt-0.5">
                                <div className={`h-1 rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                              </div>
                            </>
                          ) : (
                            <p className="text-[10px] text-ink-300 leading-tight">Sin tareas</p>
                          )}
                        </div>
                      </div>
                      <WeekHeatmap
                        days={heatmapDays}
                        selectedYmd={selectedDay}
                        onSelectDay={scrollToDay}
                      />
                    </td>

                    {/* Celda por cada día */}
                    {weekDays.map((day) => {
                      const ymd = toYMD(day)
                      const isHoy = ymd === today
                      const isSelected = selectedDay === ymd
                      const eventos = tareasPorDia[ymd] || []
                      const horasDia = horasPorRecreadorDia[rec.id]?.[ymd] || 0
                      return (
                        <td key={ymd}
                          data-day-col={ymd}
                          data-empty={eventos.length === 0 ? 'true' : 'false'}
                          className={`cronograma-day-cell px-1.5 py-1.5 align-top min-h-[52px] min-w-0 max-w-full overflow-hidden ${isHoy ? 'is-hoy' : ''} ${esFinDeSemana(day) ? 'is-finde' : ''} ${isSelected ? 'cronograma-day-selected' : ''}`}>
                          {eventos.length === 0
                            ? <EmptyCell />
                            : (
                              <>
                                <DailyHoursHeader hours={horasDia} eventCount={eventos.length} />
                                <ListaConFranjas
                                  eventos={eventos}
                                  className=""
                                  renderEvento={(ev) => (
                                    <EventCard key={ev.id} sol={ev} onClick={onVerDetalle} user={user} />
                                  )}
                                />
                              </>
                            )
                          }
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Solicitudes programadas SIN recreador asignado */}
      {sinAsignar.length > 0 && (
        <div className="border border-orange-200 bg-orange-50 rounded-md overflow-hidden">
          <div className="px-4 py-2.5 flex items-center gap-2">
            <svg className="w-4 h-4 text-orange-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <h4 className="text-sm font-bold text-orange-800">
              {sinAsignar.length} tarea{sinAsignar.length !== 1 ? 's' : ''} sin recreador asignado esta semana
            </h4>
          </div>
          <div className="divide-y divide-orange-100">
            {sinAsignar.map((s) => (
              <button
                key={s.id}
                onClick={() => onVerDetalle(s)}
                className="w-full text-left px-4 py-2.5 hover:bg-orange-100 transition flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-orange-900 flex items-center gap-1.5 flex-wrap">
                    {nombreVisibleSolicitud(s)}
                    <TipoClienteBadge tipo={s.tipo_cliente} />
                    <DeportesBadges solicitud={s} />
                  </p>
                  <p className="text-xs text-orange-600">{s.fecha_evento} · {s.hora_servicio} · {s.tipo_servicio}</p>
                </div>
                <svg className="w-4 h-4 text-orange-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Vacío total */}
      {programadas.length === 0 && !loadingRec && (
        <div className="text-center py-10 text-ink-400">
          <div className="w-11 h-11 mx-auto mb-3 rounded-md border border-ink-200 flex items-center justify-center text-ink-300">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <p className="text-sm font-medium">Sin tareas programadas esta semana</p>
          <p className="text-xs mt-1">Navega a otra semana o programa solicitudes pendientes</p>
        </div>
      )}
    </div>
  )
}
