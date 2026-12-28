import { useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { formatHora } from '../utils/timeFormat'
import { ESTADOS, ETIQUETA_CALENDARIO, TEXTO_SECUNDARIO_CALENDARIO } from './constants'
import AlertBanner from '../components/ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'
import CalendarioDetalleModal, {
  nombrePromotorEvento,
  nombresRecreadoresEvento,
} from './CalendarioDetalleModal'
import { vistaInicialCalendario } from './calendarioVista'
import CalendarDayView from '../components/CalendarDayView'
import CalendarVistaTabs from '../components/CalendarVistaTabs'
import { rangoCargaDia, ymdLocal } from '../components/calendar/calendarioDia'
import { useVistaPanelOpcional } from '../contexts/VistaPanelContext'
import CalendarioResumen from '../components/calendar/CalendarioResumen'
import { ListaConFranjas, PillSinRecreador } from '../components/calendar/CalendarioFranjas'
import {
  aparienciaTarjetaCalendario,
  clasesColumnaDia,
  esFinDeSemana,
} from '../components/calendar/calendarioSemantico'

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const DIAS_FULL = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function addDays(fecha, n) {
  const d = new Date(fecha)
  d.setDate(d.getDate() + n)
  return d
}

function lunesDe(fecha) {
  const d = new Date(fecha)
  const dia = d.getDay()
  const diff = dia === 0 ? -6 : 1 - dia
  d.setDate(d.getDate() + diff)
  d.setHours(0, 0, 0, 0)
  return d
}

function inicioMes(fecha) {
  return new Date(fecha.getFullYear(), fecha.getMonth(), 1)
}

function finMes(fecha) {
  return new Date(fecha.getFullYear(), fecha.getMonth() + 1, 0)
}

function rangoVisible(vista, cursor) {
  if (vista === 'dia') {
    return rangoCargaDia(cursor)
  }
  if (vista === 'semana') {
    const lunes = lunesDe(cursor)
    return { desde: ymd(lunes), hasta: ymd(addDays(lunes, 6)) }
  }
  const primero = inicioMes(cursor)
  const ultimo = finMes(cursor)
  const desde = lunesDe(primero)
  const hasta = addDays(lunesDe(ultimo), 6)
  return { desde: ymd(desde), hasta: ymd(hasta) }
}

function cap(texto) {
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : texto
}

function etiquetaRango(vista, cursor) {
  if (vista === 'dia') {
    const idx = (cursor.getDay() + 6) % 7
    return `${DIAS_FULL[idx]} ${cursor.getDate()} de ${MESES[cursor.getMonth()]} de ${cursor.getFullYear()}`
  }
  if (vista === 'semana') {
    const lunes = lunesDe(cursor)
    const domingo = addDays(lunes, 6)
    if (lunes.getMonth() === domingo.getMonth()) {
      return `${lunes.getDate()} – ${domingo.getDate()} de ${MESES[lunes.getMonth()]} de ${lunes.getFullYear()}`
    }
    return `${lunes.getDate()} de ${MESES[lunes.getMonth()]} – ${domingo.getDate()} de ${MESES[domingo.getMonth()]} de ${domingo.getFullYear()}`
  }
  return `${cap(MESES[cursor.getMonth()])} de ${cursor.getFullYear()}`
}

function ordenarPorHora(a, b) {
  return String(a.hora_inicio || '').localeCompare(String(b.hora_inicio || ''))
}

function claveFecha(evento) {
  return String(evento.fecha_evento || '').slice(0, 10)
}

function ChipEvento({ evento, onOpen }) {
  const apariencia = aparienciaTarjetaCalendario(evento)
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onOpen(evento) }}
      data-origen={apariencia.origen || 'normal'}
      data-cal-tipo={apariencia.tipo}
      className={`block w-full truncate text-left text-[10px] leading-tight px-1 py-0.5 rounded mt-0.5 ${apariencia.className}`}
      style={apariencia.style}
      title={`${formatHora(evento.hora_inicio)} ${evento.empresa}${evento.tipo_servicio ? ` · ${evento.tipo_servicio}` : ''}`}
    >
      <span className={apariencia.horaClassName}>{formatHora(evento.hora_inicio)}</span>
      {' '}
      {evento.empresa}
    </button>
  )
}

function TarjetaEvento({ evento, onOpen, compact = false }) {
  const st = evento.interno ? 'interno' : evento.estado
  const cfg = ESTADOS[st] || ESTADOS.pendiente
  const recreador = nombresRecreadoresEvento(evento)
  const apariencia = aparienciaTarjetaCalendario(evento)
  const secundario = apariencia.textoClaro ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined
  if (compact) {
    return (
      <button
        type="button"
        onClick={() => onOpen(evento)}
        data-testid="tarjeta-evento-comercial"
        data-origen={apariencia.origen || 'normal'}
        data-cal-tipo={apariencia.tipo}
        className={`w-full text-left rounded-md p-2 transition-colors ${apariencia.className}`}
        style={apariencia.style}
      >
        <div className="flex items-start justify-between gap-1">
          <p
            className={`text-[11px] font-semibold ${apariencia.textoClaro ? '' : apariencia.horaClassName || 'text-[#1A6B3A]'}`}
            style={secundario}
          >{formatHora(evento.hora_inicio)}</p>
          {apariencia.mostrarPillSinRecreador && <PillSinRecreador />}
        </div>
        <p className={`text-xs font-semibold truncate ${apariencia.textoClaro ? 'text-white' : 'text-[#1E293B]'}`} title={evento.empresa}>{evento.empresa}</p>
        <p className={`text-[11px] truncate ${apariencia.textoClaro ? '' : 'text-ink-500'}`} style={secundario}>{evento.tipo_servicio}</p>
        <p className={`text-[11px] truncate ${apariencia.textoClaro ? '' : 'text-ink-500'}`} style={secundario}>{recreador || 'Sin recreador'}</p>
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(evento)}
      data-testid="tarjeta-evento-comercial"
      data-origen={apariencia.origen || 'normal'}
      data-cal-tipo={apariencia.tipo}
      className={`w-full text-left rounded-md p-3 transition-colors ${apariencia.className}`}
      style={apariencia.style}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className={`text-sm font-semibold break-words ${apariencia.textoClaro ? 'text-white' : 'text-[#1E293B]'}`}>{evento.empresa}</p>
            {apariencia.origen && ETIQUETA_CALENDARIO[apariencia.origen] && (
              <span className="cal-badge-origen rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wide">{ETIQUETA_CALENDARIO[apariencia.origen]}</span>
            )}
            {apariencia.mostrarPillSinRecreador && <PillSinRecreador />}
          </div>
          <p className={`text-xs mt-0.5 ${apariencia.textoClaro ? '' : 'text-ink-500'}`} style={secundario}>
            <span className={apariencia.horaClassName}>{formatHora(evento.hora_inicio)}</span>
            {evento.hora_fin ? ` – ${formatHora(evento.hora_fin)}` : ''}
            {evento.tipo_servicio ? ` · ${evento.tipo_servicio}` : ''}
          </p>
        </div>
        <span
          className={`badge-corp shrink-0 ${apariencia.textoClaro ? 'cal-caja-clara' : (cfg.cls || '')}`}
          style={apariencia.textoClaro ? { backgroundColor: '#FFFFFF', color: cfg.color || '#166534' } : undefined}
        >
          {evento.interno ? 'Interno' : (cfg.label || evento.estado)}
        </span>
      </div>
      <div className={`mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs ${apariencia.textoClaro ? '' : 'text-ink-600'}`} style={secundario}>
        <p className="break-words"><span className="font-semibold">Recreador: </span>{recreador || 'Sin asignar'}</p>
        <p className="break-words"><span className="font-semibold">Promotor: </span>{nombrePromotorEvento(evento) || '—'}</p>
        <p className="break-words sm:col-span-2"><span className="font-semibold">Dirección: </span>{evento.direccion || '—'}</p>
      </div>
    </button>
  )
}

export default function CalendarioComercial({ rol, titulo = 'Calendario', compacto = false }) {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const panel = useVistaPanelOpcional()
  const enVistaCalendario = panel?.estado.vista === 'calendario'
  const [vistaInterna, setVistaInterna] = useState(() => vistaInicialCalendario())
  const [cursorInterno, setCursorInterno] = useState(() => {
    const [y, m, d] = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }).split('-').map(Number)
    return new Date(y, m - 1, d)
  })
  const vista = enVistaCalendario && panel.estado.modo
    ? panel.estado.modo
    : vistaInterna
  const cursor = enVistaCalendario && panel.estado.fecha
    ? (() => {
      const [y, m, d] = panel.estado.fecha.split('-').map(Number)
      return new Date(y, m - 1, d)
    })()
    : cursorInterno
  const setVista = (siguiente) => {
    if (enVistaCalendario) panel.navegar({ vista: 'calendario', modo: siguiente, fecha: ymd(cursor) })
    else setVistaInterna(siguiente)
  }
  const setCursor = (valor) => {
    const siguiente = typeof valor === 'function' ? valor(cursor) : valor
    if (enVistaCalendario) panel.navegar({ vista: 'calendario', modo: vista, fecha: ymd(siguiente) }, { replace: true })
    else setCursorInterno(siguiente)
  }
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [tick, setTick] = useState(0)
  const [detalle, setDetalle] = useState(null)
  const [soloProgramadas, setSoloProgramadas] = useState(rol === 'jefe')

  const { desde, hasta } = rangoVisible(vista, cursor)

  useEffect(() => {
    let cancel = false
    setLoading(true)
    setError(null)
    api.get('/comercial/calendario', { params: { fecha_desde: desde, fecha_hasta: hasta } })
      .then(({ data }) => { if (!cancel) setItems(Array.isArray(data) ? data : []) })
      .catch((e) => { if (!cancel) { setItems([]); setError(getErrorMessage(e, 'No se pudo cargar el calendario')) } })
      .finally(() => { if (!cancel) setLoading(false) })
    return () => { cancel = true }
  }, [desde, hasta, tick])

  const visibles = useMemo(() => {
    const lista = soloProgramadas ? items.filter((e) => e.estado === 'programado') : items
    return lista.slice().sort((a, b) => {
      const f = claveFecha(a).localeCompare(claveFecha(b))
      return f !== 0 ? f : ordenarPorHora(a, b)
    })
  }, [items, soloProgramadas])

  const porFecha = useMemo(() => {
    const m = {}
    visibles.forEach((e) => {
      const key = claveFecha(e)
      ;(m[key] = m[key] || []).push(e)
    })
    return m
  }, [visibles])

  const eventosPeriodo = useMemo(() => {
    if (vista === 'dia') return porFecha[ymd(cursor)] || []
    if (vista === 'semana') {
      const keys = new Set(Array.from({ length: 7 }, (_, i) => ymd(addDays(lunesDe(cursor), i))))
      return visibles.filter((e) => keys.has(claveFecha(e)))
    }
    const mes = cursor.getMonth()
    const anio = cursor.getFullYear()
    return visibles.filter((e) => {
      const [y, m] = claveFecha(e).split('-').map(Number)
      return y === anio && m === mes + 1
    })
  }, [vista, cursor, visibles, porFecha])

  const abrirDetalle = async (evento) => {
    setDetalle(evento)
    try {
      const { data } = await api.get(`/solicitudes/${evento.id}`)
      setDetalle((actual) => (actual && actual.id === evento.id ? { ...evento, ...data } : actual))
    } catch {
      // El listado del calendario ya trae recreador, dirección, promotor y empresa.
    }
  }

  const irHoy = () => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    setCursor(d)
  }

  const mover = (delta) => {
    if (vista === 'dia') setCursor((c) => addDays(c, delta))
    else if (vista === 'semana') setCursor((c) => addDays(c, delta * 7))
    else setCursor((c) => new Date(c.getFullYear(), c.getMonth() + delta, 1))
  }

  const irADia = (fecha) => {
    setCursor(fecha)
    setVista('dia')
  }

  const alcance = rol === 'promotor'
    ? 'Solo tus asignaciones'
    : 'Calendario completo · incluye actividades que no son de mercadeo'

  const semanaDias = Array.from({ length: 7 }, (_, i) => addDays(lunesDe(cursor), i))
  const primerMes = inicioMes(cursor)
  const celdasMes = []
  const offset = (primerMes.getDay() + 6) % 7
  const gridStart = addDays(primerMes, -offset)
  for (let i = 0; i < 42; i += 1) celdasMes.push(addDays(gridStart, i))

  return (
    <div className="card-corp overflow-hidden">
      <div className="px-4 py-3 border-b border-[#E5E7EB] flex flex-col gap-2">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-ink-700">{titulo}</h3>
          {!compacto && (
            <span className="text-[10px] uppercase tracking-wider text-ink-400 font-semibold break-words">{alcance} · solo lectura</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CalendarVistaTabs vista={vista} onChange={setVista} />
          {rol !== 'promotor' && (
            <label className="inline-flex items-center gap-2 text-xs text-ink-600">
              <input
                type="checkbox"
                checked={soloProgramadas}
                onChange={(e) => setSoloProgramadas(e.target.checked)}
                className="rounded border-ink-300 text-[#1A6B3A] focus:ring-[#1A6B3A]"
              />
              Solo programadas
            </label>
          )}
        </div>
      </div>

      <div className="p-3 sm:p-4">
        {error && (
          <AlertBanner tone="error" title="No se pudo cargar el calendario" onRetry={() => setTick((n) => n + 1)} className="mb-3">
            {error}
          </AlertBanner>
        )}

        {vista !== 'dia' && (
        <div className="flex items-center justify-between gap-2 mb-3">
          <button type="button" className="btn-secondary btn-sm" onClick={() => mover(-1)}>Anterior</button>
          <div className="text-center min-w-0">
            <p className="text-sm font-bold text-[#0F172A] break-words">{etiquetaRango(vista, cursor)}</p>
            <button type="button" className="text-[11px] font-semibold text-[#1A6B3A] hover:underline" onClick={irHoy}>Hoy</button>
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={() => mover(1)}>Siguiente</button>
        </div>
        )}

        {loading ? (
          <div className="py-10 text-center text-ink-400 text-sm">Cargando calendario…</div>
        ) : (
          <>
            <CalendarioResumen eventos={eventosPeriodo} />

            {vista === 'mes' && (
              <div className="cal-mes" data-testid="calendario-mes">
                <div className="cal-mes-head text-[10px] font-semibold uppercase">
                  {DIAS.map((d, idx) => {
                    const mesActual = cursor.getMonth() === hoy.getMonth() && cursor.getFullYear() === hoy.getFullYear()
                    const idxHoy = (hoy.getDay() + 6) % 7
                    const cuenta = celdasMes.reduce((n, fecha) => {
                      if (fecha.getMonth() !== cursor.getMonth()) return n
                      if (((fecha.getDay() + 6) % 7) !== idx) return n
                      return n + (porFecha[ymd(fecha)] || []).length
                    }, 0)
                    return (
                      <div
                        key={d}
                        className={`cal-mes-head-cell ${clasesColumnaDia({ esHoy: mesActual && idx === idxHoy, esFinde: idx >= 5 })}`}
                      >
                        <span className="inline-flex items-center justify-center gap-1">
                          {d}
                          {cuenta > 0 && <span className="cal-head-count">{cuenta}</span>}
                        </span>
                      </div>
                    )
                  })}
                </div>
                <div className="cal-mes-grid">
                  {celdasMes.map((fecha) => {
                    const key = ymd(fecha)
                    const list = porFecha[key] || []
                    const fuera = fecha.getMonth() !== cursor.getMonth()
                    const esHoy = key === ymd(hoy)
                    const vis = list.slice(0, 3)
                    return (
                      <div
                        key={key}
                        className={`cal-mes-celda cal-mes-celda--comercial ${
                          esHoy ? 'is-hoy' : ''
                        } ${fuera ? 'is-fuera' : ''} ${esFinDeSemana(fecha) ? 'is-finde' : ''} ${list.length > 0 && !esHoy ? 'has-events' : ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => irADia(fecha)}
                          className="w-full text-left text-[11px] font-semibold text-ink-600"
                        >
                          {fecha.getDate()}
                          {list.length > 0 && (
                            <span className="cal-mes-celda-count">{list.length}</span>
                          )}
                        </button>
                        <div className="hidden sm:block">
                          {vis.map((e) => <ChipEvento key={e.id} evento={e} onOpen={abrirDetalle} />)}
                          {list.length > 3 && (
                            <button
                              type="button"
                              onClick={() => irADia(fecha)}
                              className="text-[10px] text-[#1A6B3A] font-semibold mt-0.5"
                            >
                              +{list.length - 3} más
                            </button>
                          )}
                        </div>
                        {list.length > 0 && (
                          <button
                            type="button"
                            onClick={() => irADia(fecha)}
                            className="sm:hidden mt-1 w-full text-[10px] text-[#1A6B3A] font-semibold"
                          >
                            Ver día
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {vista === 'semana' && (
              <div className="cal-semana" data-testid="calendario-semana">
                {semanaDias.map((fecha, idx) => {
                  const key = ymd(fecha)
                  const list = porFecha[key] || []
                  const esHoy = key === ymd(hoy)
                  return (
                    <div key={key} className={`cal-semana-col ${clasesColumnaDia({ esHoy, esFinde: esFinDeSemana(fecha) })}`}>
                      <button type="button" onClick={() => irADia(fecha)} className="cal-semana-head">
                        <span>
                          <p className="cal-semana-head-dia">{DIAS[idx]}</p>
                          <p className="cal-semana-head-fecha">{fecha.getDate()} {MESES[fecha.getMonth()].slice(0, 3)}</p>
                        </span>
                        {list.length > 0 && <span className="cal-head-count">{list.length}</span>}
                      </button>
                      <div className="cal-semana-body">
                        {list.length === 0 && <p className="text-[11px] text-ink-400">Sin eventos</p>}
                        <ListaConFranjas
                          eventos={list}
                          renderEvento={(e) => <TarjetaEvento key={e.id} evento={e} onOpen={abrirDetalle} compact />}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {vista === 'dia' && (
              <CalendarDayView
                fecha={cursor}
                onFechaChange={setCursor}
                eventosRango={visibles}
                eventosDia={porFecha[ymdLocal(cursor)] || porFecha[ymd(cursor)] || []}
                cargando={false}
                puedeAsignar={false}
                onVerDetalle={abrirDetalle}
              />
            )}
          </>
        )}
      </div>

      {detalle && (
        <CalendarioDetalleModal evento={detalle} onClose={() => setDetalle(null)} />
      )}
    </div>
  )
}
