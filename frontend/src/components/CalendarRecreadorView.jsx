import { useState } from 'react'
import { formatHora } from '../utils/timeFormat'
import { getMondayOfDate as getMondayOf, horasDelDia, toYMD, LIMITE_HORAS } from '../utils/hours'
import { horarioRecreador, horasRecreador } from '../utils/horarioAjustado'
import { nombreVisibleSolicitud } from '../utils/tipoCliente'
import TipoClienteBadge from './TipoClienteBadge'
import DeportesBadges from './DeportesBadges'
import useSolicitudesRango from '../hooks/useSolicitudesRango'
import { SkeletonWeekGrid } from './ui/Skeleton'
import AlertBanner from './ui/AlertBanner'
import DailyHoursHeader from './DailyHoursHeader'
import { TEXTO_SECUNDARIO_CALENDARIO } from '../comercial/constants'
import { aparienciaTarjetaCalendario, esFinDeSemana } from './calendar/calendarioSemantico'
import { ListaConFranjas, PillSinRecreador } from './calendar/CalendarioFranjas'

const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const MESES      = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
const MESES_FULL = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

function fmt(h) {
  return h % 1 === 0 ? String(h) : h.toFixed(1)
}

function EventCard({ sol, today, onClick, onFinalizar }) {
  const jornada = horarioRecreador(sol)
  const dur = horasRecreador(sol)
  const empresa = nombreVisibleSolicitud(sol)
  const companeros = sol.recreadores_asignados?.length > 1 ? sol.recreadores_asignados : []
  const esFinalizada = sol.estado === 'finalizado'
  const puedeFinalizarse = sol.estado === 'programado' && (() => {
    const ahora = new Date()
    const finEvento = new Date(`${sol.fecha_evento}T${horarioRecreador(sol).fin}:00`)
    return ahora > finEvento
  })()

  const apariencia = aparienciaTarjetaCalendario(sol)
  return (
    <div
      data-testid="cronograma-evento"
      data-origen={apariencia.origen || 'normal'}
      data-cal-tipo={apariencia.tipo}
      className={`cronograma-evento-card w-full min-w-0 max-w-full overflow-hidden whitespace-normal break-words text-left rounded-md px-3 py-2.5 text-[12px] ${apariencia.className}`}
      style={apariencia.style}
    >
      <button onClick={() => onClick(sol)} className="w-full min-w-0 max-w-full overflow-hidden text-left">
        <div className="flex items-start justify-between gap-1">
          <p className="font-bold leading-tight text-sm line-clamp-2 break-words">{empresa}</p>
          {apariencia.mostrarPillSinRecreador && <PillSinRecreador />}
        </div>
        <TipoClienteBadge tipo={sol.tipo_cliente} />
        <DeportesBadges solicitud={sol} />
        <p
          className={`truncate leading-tight text-[11px] ${apariencia.textoClaro ? '' : 'text-ink-500'}`}
          style={apariencia.textoClaro ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}
        >
          {sol.tipo_servicio}
        </p>
        <p
          className={`truncate leading-tight mt-0.5 ${apariencia.textoClaro ? '' : apariencia.horaClassName || 'text-ink-600'}`}
          style={apariencia.textoClaro ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}
        >
          {formatHora(jornada.inicio)}–{formatHora(jornada.fin)}
          {dur > 0 && <span> ({fmt(dur)}h)</span>}
        </p>
        {companeros.length > 0 && !esFinalizada && (
          <div className={`mt-1.5 flex items-center gap-1 rounded-md px-2 py-1 ${apariencia.textoClaro ? 'bg-white/20' : 'bg-[#F8FAFC]'}`}>
            <svg className={`w-3 h-3 shrink-0 ${apariencia.textoClaro ? 'text-white' : 'text-ink-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <p
              className={`text-[10px] truncate ${apariencia.textoClaro ? '' : 'text-ink-600'}`}
              style={apariencia.textoClaro ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}
            >
              Con: {companeros.map((r) => r.full_name?.split(' ')[0] || r.username).join(', ')}
            </p>
          </div>
        )}
      </button>

      {esFinalizada && (
        <div className={`mt-1.5 flex items-center gap-1 rounded-md px-2 py-1 ${apariencia.textoClaro ? 'bg-white/20' : 'bg-[#ECFDF5]'}`}>
          <svg className={`w-3 h-3 shrink-0 ${apariencia.textoClaro ? 'text-white' : 'text-[#166534]'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <p className={`text-[10px] ${apariencia.textoClaro ? 'text-white' : 'text-[#166534]'}`}>Finalizada</p>
        </div>
      )}

      {puedeFinalizarse && (
        <button
          onClick={(e) => { e.stopPropagation(); onFinalizar(sol) }}
          className="mt-1.5 w-full flex items-center justify-center gap-1 bg-emerald-500 hover:bg-emerald-400
            rounded-md px-2 py-1.5 text-[11px] font-bold text-white transition"
        >
          <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          Finalizar
        </button>
      )}
    </div>
  )
}

function fechaADate(fecha) {
  if (!fecha) return null
  if (fecha instanceof Date) return fecha
  const [y, m, d] = String(fecha).slice(0, 10).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export default function CalendarRecreadorView({ userId, onVerDetalle, onFinalizar, fecha, onFechaChange }) {
  const [weekInterna, setWeekInterna] = useState(() => getMondayOf(new Date()))
  const weekStart = fecha ? getMondayOf(fechaADate(fecha)) : weekInterna
  const setWeekStart = (valor) => {
    const siguiente = typeof valor === 'function' ? valor(weekStart) : valor
    if (onFechaChange) onFechaChange(siguiente)
    else setWeekInterna(siguiente)
  }

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart)
    d.setDate(d.getDate() + i)
    return d
  })

  const prevWeek = () => {
    const d = new Date(weekStart); d.setDate(d.getDate() - 7); setWeekStart(d)
  }
  const nextWeek = () => {
    const d = new Date(weekStart); d.setDate(d.getDate() + 7); setWeekStart(d)
  }
  const goToday = () => setWeekStart(getMondayOf(new Date()))

  const weekDayStrings = weekDays.map(toYMD)
  // Las asignaciones de la semana se piden al servidor (antes llegaban todas)
  const { solicitudes, cargando, error, recargar } = useSolicitudesRango(weekDayStrings[0], weekDayStrings[6])
  const today = toYMD(new Date())

  // Mostrar programadas y finalizadas de la semana
  const misTareas = solicitudes.filter(
    (s) => (s.estado === 'programado' || s.estado === 'finalizado' || s.estado === 'cancelacion por aprobar') && weekDayStrings.includes(s.fecha_evento)
  )

  // Horas de programadas (para el límite semanal). La cancelación pendiente
  // sigue ocupando cupo hasta que Recreación apruebe.
  const tareasProgramadas = misTareas.filter((s) => s.estado === 'programado' || s.estado === 'cancelacion por aprobar')
  const totalHoras = tareasProgramadas.reduce((sum, s) => sum + horasRecreador(s), 0)
  const pct       = Math.min((totalHoras / LIMITE_HORAS) * 100, 100)
  const barColor  = totalHoras >= LIMITE_HORAS ? 'bg-red-500' : totalHoras >= LIMITE_HORAS * 0.8 ? 'bg-yellow-400' : 'bg-green-500'
  const textColor = totalHoras >= LIMITE_HORAS ? 'text-red-600' : totalHoras >= LIMITE_HORAS * 0.8 ? 'text-yellow-600' : 'text-primary-700'

  // Índice por día
  const byDay = {}
  misTareas.forEach((s) => {
    if (!byDay[s.fecha_evento]) byDay[s.fecha_evento] = []
    byDay[s.fecha_evento].push(s)
  })

  const ini = weekDays[0]
  const fin = weekDays[6]
  const weekLabel = ini.getMonth() === fin.getMonth()
    ? `${ini.getDate()} – ${fin.getDate()} ${MESES_FULL[ini.getMonth()]} ${ini.getFullYear()}`
    : `${ini.getDate()} ${MESES[ini.getMonth()]} – ${fin.getDate()} ${MESES[fin.getMonth()]} ${fin.getFullYear()}`

  const finalizadasSemana = misTareas.filter((s) => s.estado === 'finalizado').length
  const pendientesFinalizacion = solicitudes.filter(
    (s) => s.estado === 'programado' && s.fecha_evento <= today
  ).length

  return (
    <div className="cronograma-recreador-vista space-y-4">
      {error && (
        <AlertBanner tone="error" title="No se pudo cargar el calendario" onRetry={recargar}>
          {error}
        </AlertBanner>
      )}
      {cargando && <SkeletonWeekGrid rows={6} />}
      {/* Alerta si hay tareas pendientes de finalizar */}
      {pendientesFinalizacion > 0 && (
        <div className="flex items-center gap-3 bg-amber-50 border-l-2 border-amber-600 rounded-md px-4 py-3">
          <svg className="w-5 h-5 text-amber-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <p className="text-sm text-amber-800 font-medium">
            Tienes <strong>{pendientesFinalizacion}</strong> actividad{pendientesFinalizacion !== 1 ? 'es' : ''} pendiente{pendientesFinalizacion !== 1 ? 's' : ''} de finalizar
          </p>
        </div>
      )}

      {/* Navegación + resumen horas */}
      <div className="flex items-center justify-between gap-2">
        <button onClick={prevWeek}
          className="p-2 rounded-md hover:bg-ink-100 transition-colors text-ink-600">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <div className="text-center flex-1">
          <h3 className="font-bold text-ink-800 text-sm sm:text-base">{weekLabel}</h3>
          <p className="text-xs text-ink-400 mt-0.5">
            {tareasProgramadas.length} programada{tareasProgramadas.length !== 1 ? 's' : ''}
            {finalizadasSemana > 0 && (
              <span className="ml-2 text-primary-700 font-semibold">· {finalizadasSemana} finalizada{finalizadasSemana !== 1 ? 's' : ''}</span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1">
          <button onClick={goToday}
            className="hidden sm:block text-xs text-primary-800 hover:text-[#14532D] font-semibold uppercase tracking-wide px-2 py-1 rounded-md hover:bg-ink-100 transition-colors">
            Hoy
          </button>
          <button onClick={nextWeek}
            className="p-2 rounded-md hover:bg-ink-100 transition-colors text-ink-600">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      {/* Barra de horas semanales */}
      <div className="card-corp px-4 py-3">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-ink-500 uppercase tracking-wide">Horas programadas esta semana</p>
          <p className={`text-sm font-bold ${textColor}`}>
            {fmt(totalHoras)} <span className="text-ink-400 font-normal">/ {LIMITE_HORAS} h</span>
          </p>
        </div>
        <div className="w-full bg-ink-100 rounded-full h-2.5">
          <div className={`h-2.5 rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
        </div>
        {totalHoras >= LIMITE_HORAS && (
          <p className="text-xs text-red-700 font-medium mt-1.5">
            Has completado las {LIMITE_HORAS}h semanales obligatorias
            {totalHoras > LIMITE_HORAS && ` · ${fmt(totalHoras - LIMITE_HORAS)}h extra`}
          </p>
        )}
      </div>

      {/* Grilla de 7 días: en pantallas estrechas se desplaza en horizontal para
          que las tarjetas sigan siendo legibles (7 columnas en 390 px = 55 px) */}
      <div className="overflow-x-auto scroll-area -mx-1 px-1" data-testid="cronograma-recreador">
      <div className="cronograma-recreador-grid">
        {/* Cabeceras */}
        {weekDays.map((day, idx) => {
          const ymd   = toYMD(day)
          const isHoy = ymd === today
          const cuenta = (byDay[ymd] || []).length
          return (
            <div key={`head-${ymd}`} className={`cronograma-recreador-col text-center min-w-0 rounded-t-md px-1 py-1.5 ${isHoy ? 'bg-[#1A6B3A]' : 'bg-[#0F172A]'} ${esFinDeSemana(day) && !isHoy ? 'bg-[#1E293B]' : ''}`}>
              <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">
                {DIAS_SEMANA[idx]}
              </p>
              <div className="text-sm font-bold mt-0.5 text-white flex items-center justify-center gap-1">
                {day.getDate()}
                {cuenta > 0 && <span className="cal-head-count">{cuenta}</span>}
              </div>
            </div>
          )
        })}

        {/* Celdas por día */}
        {weekDays.map((day) => {
          const ymd    = toYMD(day)
          const isHoy  = ymd === today
          const isPast = ymd < today
          const tareas = byDay[ymd] || []
          const programadasDia = tareas.filter(s => s.estado === 'programado' || s.estado === 'cancelacion por aprobar')
          const hDay   = horasDelDia(programadasDia, horasRecreador)

          return (
            <div key={ymd}
              data-day-col={ymd}
              className={`cronograma-recreador-col min-h-[100px] min-w-0 max-w-full overflow-hidden rounded-md p-1.5 flex flex-col gap-1.5 border
                ${isHoy ? 'border-[#1A6B3A] bg-[#F0FDF4]'
                  : esFinDeSemana(day) ? 'border-[#CBD5E1] bg-[#F8FAFC]'
                  : isPast ? 'border-[#CBD5E1] bg-ink-50'
                  : 'border-[#CBD5E1] bg-white'}`}>
              <DailyHoursHeader hours={hDay} eventCount={programadasDia.length} />
              <ListaConFranjas
                eventos={tareas}
                className="flex flex-col gap-1.5"
                renderEvento={(t) => (
                  <EventCard
                    key={t.id}
                    sol={t}
                    today={today}
                    onClick={onVerDetalle}
                    onFinalizar={onFinalizar}
                  />
                )}
              />
              {tareas.length === 0 && (
                <div className="flex-1 flex items-center justify-center">
                  <span className="text-ink-200 text-[10px]">—</span>
                </div>
              )}
            </div>
          )
        })}
      </div>
      </div>

      {misTareas.length === 0 && (
        <div className="text-center py-10 text-ink-400">
          <div className="w-11 h-11 mx-auto mb-3 rounded-md border border-ink-200 flex items-center justify-center text-ink-300">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <p className="text-sm font-medium">Sin tareas esta semana</p>
          <p className="text-xs mt-1">Navega a otra semana para ver tus asignaciones</p>
        </div>
      )}
    </div>
  )
}
