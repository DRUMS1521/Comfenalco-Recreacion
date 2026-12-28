import { useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { formatHora } from '../utils/timeFormat'
import { ESTADOS, ETIQUETA_CALENDARIO, GRADIENTE_CALENDARIO_MUNICIPIO, GRADIENTE_CALENDARIO_PERMISO, GRADIENTE_CALENDARIO_TURISMO, TEXTO_SECUNDARIO_CALENDARIO, estiloCalendario, origenCalendario } from './constants'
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

function leyendaEstados(rol) {
  const vistos = new Set()
  const items = []
  Object.entries(ESTADOS).forEach(([k, v]) => {
    if (rol === 'promotor' && k === 'interno') return
    const label = k === 'interno' ? 'Interno (no mercadeo)' : v.label
    if (vistos.has(label)) return
    vistos.add(label)
    items.push({ key: k, label, color: v.color })
  })
  return items
}

function ordenarPorHora(a, b) {
  return String(a.hora_inicio || '').localeCompare(String(b.hora_inicio || ''))
}

function claveFecha(evento) {
  return String(evento.fecha_evento || '').slice(0, 10)
}

function ChipEvento({ evento, onOpen }) {
  const origen = origenCalendario(evento)
  const estilo = estiloCalendario(evento)
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onOpen(evento) }}
      data-origen={origen || 'normal'}
      className={`block w-full truncate text-left text-[10px] leading-tight px-1 py-0.5 rounded border mt-0.5 ${estilo ? 'text-white' : 'border-[#E2E8F0] bg-white text-[#0F172A]'}`}
      style={estilo || undefined}
      title={`${formatHora(evento.hora_inicio)} ${evento.empresa}${evento.tipo_servicio ? ` · ${evento.tipo_servicio}` : ''}`}
    >
      {formatHora(evento.hora_inicio)} {evento.empresa}
    </button>
  )
}

function TarjetaEvento({ evento, onOpen, compact = false }) {
  const st = evento.interno ? 'interno' : evento.estado
  const cfg = ESTADOS[st] || ESTADOS.pendiente
  const recreador = nombresRecreadoresEvento(evento)
  const origen = origenCalendario(evento)
  const estilo = estiloCalendario(evento)
  if (compact) {
    return (
      <button
        type="button"
        onClick={() => onOpen(evento)}
        data-testid="tarjeta-evento-comercial"
        data-origen={origen || 'normal'}
        className={`w-full text-left rounded-md border p-2 transition-colors ${
          estilo ? 'text-white' : 'border-[#E2E8F0] bg-white hover:border-[#1A6B3A]'
        }`}
        style={estilo || undefined}
      >
        <p
          className={`text-[11px] font-semibold ${estilo ? '' : 'text-[#1A6B3A]'}`}
          style={estilo ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}
        >{formatHora(evento.hora_inicio)}</p>
        <p className={`text-xs font-semibold truncate ${estilo ? 'text-white' : 'text-[#0F172A]'}`} title={evento.empresa}>{evento.empresa}</p>
        <p className={`text-[11px] truncate ${estilo ? '' : 'text-ink-500'}`} style={estilo ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}>{evento.tipo_servicio}</p>
        <p className={`text-[11px] truncate ${estilo ? '' : 'text-ink-500'}`} style={estilo ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}>{recreador || 'Sin recreador'}</p>
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(evento)}
      data-testid="tarjeta-evento-comercial"
      data-origen={origen || 'normal'}
      className={`w-full text-left rounded-md border p-3 transition-colors ${
        estilo ? 'text-white' : 'border-[#E2E8F0] bg-white hover:border-[#1A6B3A]'
      }`}
      style={estilo || undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className={`text-sm font-semibold break-words ${estilo ? 'text-white' : 'text-[#0F172A]'}`}>{evento.empresa}</p>
            {origen && ETIQUETA_CALENDARIO[origen] && (
              <span className="cal-badge-origen rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wide">{ETIQUETA_CALENDARIO[origen]}</span>
            )}
          </div>
          <p className={`text-xs mt-0.5 ${estilo ? '' : 'text-ink-500'}`} style={estilo ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}>
            {formatHora(evento.hora_inicio)}
            {evento.hora_fin ? ` – ${formatHora(evento.hora_fin)}` : ''}
            {evento.tipo_servicio ? ` · ${evento.tipo_servicio}` : ''}
          </p>
        </div>
        <span
          className={`badge-corp shrink-0 ${estilo ? 'cal-caja-clara' : (cfg.cls || '')}`}
          style={estilo ? { backgroundColor: '#FFFFFF', color: cfg.color || '#166534' } : undefined}
        >
          {evento.interno ? 'Interno' : (cfg.label || evento.estado)}
        </span>
      </div>
      <div className={`mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs ${estilo ? '' : 'text-ink-600'}`} style={estilo ? { color: TEXTO_SECUNDARIO_CALENDARIO } : undefined}>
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
            {vista === 'mes' && (
              <div>
                <div className="grid grid-cols-7 gap-1 text-[10px] font-semibold uppercase text-ink-400 mb-1">
                  {DIAS.map((d) => <div key={d} className="text-center py-1">{d}</div>)}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {celdasMes.map((fecha) => {
                    const key = ymd(fecha)
                    const list = porFecha[key] || []
                    const fuera = fecha.getMonth() !== cursor.getMonth()
                    const esHoy = key === ymd(hoy)
                    const vis = list.slice(0, 3)
                    return (
                      <div
                        key={key}
                        className={`min-h-[72px] sm:min-h-[92px] rounded-md border p-1 ${
                          esHoy ? 'border-[#1A6B3A] bg-[#F0FDF4]' : 'border-[#E5E7EB] bg-white'
                        } ${fuera ? 'opacity-50' : ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => irADia(fecha)}
                          className="w-full text-left text-[11px] font-semibold text-ink-600"
                        >
                          {fecha.getDate()}
                          {list.length > 0 && (
                            <span className="sm:hidden ml-1 text-[10px] text-[#1A6B3A]">{list.length}</span>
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
              <div className="grid grid-cols-1 md:grid-cols-7 gap-2">
                {semanaDias.map((fecha, idx) => {
                  const key = ymd(fecha)
                  const list = porFecha[key] || []
                  const esHoy = key === ymd(hoy)
                  return (
                    <div key={key} className={`rounded-md border p-2 min-h-[120px] ${esHoy ? 'border-[#1A6B3A] bg-[#F0FDF4]' : 'border-[#E5E7EB] bg-white'}`}>
                      <button type="button" onClick={() => irADia(fecha)} className="w-full text-left mb-2">
                        <p className="text-[10px] uppercase tracking-wider text-ink-400 font-semibold">{DIAS[idx]}</p>
                        <p className="text-sm font-bold text-[#0F172A]">{fecha.getDate()} {MESES[fecha.getMonth()].slice(0, 3)}</p>
                      </button>
                      <div className="space-y-1.5">
                        {list.length === 0 && <p className="text-[11px] text-ink-400">Sin eventos</p>}
                        {list.map((e) => <TarjetaEvento key={e.id} evento={e} onOpen={abrirDetalle} compact />)}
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

            <div className="flex flex-wrap gap-2 mt-3 text-[10px] text-ink-500">
              <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-sm" style={{ background: GRADIENTE_CALENDARIO_PERMISO }} />Permiso</span>
              <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-sm" style={{ background: GRADIENTE_CALENDARIO_TURISMO }} />Turismo</span>
              <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-sm" style={{ background: GRADIENTE_CALENDARIO_MUNICIPIO }} />Municipio</span>
              {leyendaEstados(rol).map((item) => (
                <span key={item.key} className="flex items-center gap-1"><i className="w-2 h-2 rounded-sm" style={{ background: item.color }} />{item.label}</span>
              ))}
            </div>
          </>
        )}
      </div>

      {detalle && (
        <CalendarioDetalleModal evento={detalle} onClose={() => setDetalle(null)} />
      )}
    </div>
  )
}
