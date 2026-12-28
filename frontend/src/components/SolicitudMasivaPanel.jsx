import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import TimePicker from './TimePicker'
import { nombreFestivo } from '../utils/festivosColombia'
import {
  DIAS_SEMANA,
  FRECUENCIAS,
  MAX_FECHAS_LOTE,
  describirPatron,
  generarFechasRecurrencia,
} from '../utils/recurrenciaMasiva'

const DIAS_CABECERA = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

function hoyBogota() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
}

function celdasMes(year, month) {
  const primero = new Date(year, month, 1)
  const offset = (primero.getDay() + 6) % 7
  const total = new Date(year, month + 1, 0).getDate()
  const celdas = []
  for (let i = 0; i < offset; i += 1) celdas.push(null)
  for (let d = 1; d <= total; d += 1) {
    const fecha = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    celdas.push(fecha)
  }
  return celdas
}

export default function SolicitudMasivaPanel({
  horaInicio,
  horaFin,
  fechas,
  onChangeFechas,
  patron,
  onChangePatron,
}) {
  const hoy = hoyBogota()
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [frecuencia, setFrecuencia] = useState('semanal')
  const [diasSemana, setDiasSemana] = useState([3])
  const [omitirFestivos, setOmitirFestivos] = useState(true)
  const [festivosOmitidos, setFestivosOmitidos] = useState([])
  const [expandido, setExpandido] = useState(true)
  const [mesVisible, setMesVisible] = useState(() => {
    const base = new Date()
    return { year: base.getFullYear(), month: base.getMonth() }
  })

  const seleccion = useMemo(() => {
    const mapa = new Map()
    ;(fechas || []).forEach((item) => mapa.set(item.fecha, item))
    return mapa
  }, [fechas])

  const toggleDia = (id) => {
    setDiasSemana((prev) => (prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]))
  }

  const generar = () => {
    const resultado = generarFechasRecurrencia({
      desde,
      hasta,
      frecuencia,
      diasSemana,
      omitirFestivos,
      hoy,
    })
    const siguientes = resultado.fechas.map((fecha) => ({
      fecha,
      hora_inicio: seleccion.get(fecha)?.hora_inicio || horaInicio,
      hora_fin: seleccion.get(fecha)?.hora_fin || horaFin,
    }))
    onChangeFechas(siguientes)
    setFestivosOmitidos(resultado.festivosOmitidos)
    onChangePatron(describirPatron({ frecuencia, diasSemana, total: siguientes.length }))
    if (desde) {
      const d = new Date(`${desde}T00:00:00`)
      setMesVisible({ year: d.getFullYear(), month: d.getMonth() })
    }
  }

  const toggleFecha = (fecha) => {
    if (fecha < hoy) return
    if (seleccion.has(fecha)) {
      onChangeFechas((fechas || []).filter((item) => item.fecha !== fecha))
      return
    }
    if ((fechas || []).length >= MAX_FECHAS_LOTE) return
    const siguientes = [...(fechas || []), { fecha, hora_inicio: horaInicio, hora_fin: horaFin }]
      .sort((a, b) => a.fecha.localeCompare(b.fecha))
    onChangeFechas(siguientes)
  }

  const actualizarHora = (fecha, campo, valor) => {
    onChangeFechas((fechas || []).map((item) => (item.fecha === fecha ? { ...item, [campo]: valor } : item)))
  }

  const celdas = celdasMes(mesVisible.year, mesVisible.month)
  const tituloMes = new Date(mesVisible.year, mesVisible.month, 1)
    .toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })

  return (
    <div className="sm:col-span-2 space-y-3" data-testid="panel-varias-fechas">
      <div className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] p-3 sm:p-4 space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Asistente de recurrencia</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="min-w-0">
            <span className="field-label">Desde</span>
            <input type="date" min={hoy} value={desde} onChange={(e) => setDesde(e.target.value)} className="field-input" data-testid="masiva-desde" />
          </label>
          <label className="min-w-0">
            <span className="field-label">Hasta</span>
            <input type="date" min={desde || hoy} value={hasta} onChange={(e) => setHasta(e.target.value)} className="field-input" data-testid="masiva-hasta" />
          </label>
        </div>
        <label>
          <span className="field-label">Frecuencia</span>
          <select value={frecuencia} onChange={(e) => setFrecuencia(e.target.value)} className="field-input" data-testid="masiva-frecuencia">
            {FRECUENCIAS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </label>
        {frecuencia !== 'mensual' && (
          <div>
            <p className="field-label">Días de la semana</p>
            <div className="flex flex-wrap gap-1.5" data-testid="masiva-dias">
              {DIAS_SEMANA.map((dia) => {
                const activo = diasSemana.includes(dia.id)
                return (
                  <button
                    key={dia.id}
                    type="button"
                    title={dia.label}
                    onClick={() => toggleDia(dia.id)}
                    className={`h-9 w-9 rounded-full text-xs font-bold border ${
                      activo ? 'bg-[#1A6B3A] text-white border-[#1A6B3A]' : 'bg-white text-[#334155] border-[#E5E7EB]'
                    }`}
                  >
                    {dia.chip}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <label className="flex items-center gap-2 text-sm text-[#111827]">
          <input
            type="checkbox"
            checked={omitirFestivos}
            onChange={(e) => setOmitirFestivos(e.target.checked)}
            data-testid="masiva-omitir-festivos"
          />
          Omitir festivos de Colombia
        </label>
        {festivosOmitidos.length > 0 && (
          <p className="text-xs text-[#B45309]" data-testid="masiva-festivos-omitidos">
            Se omitieron {festivosOmitidos.length} festivo{festivosOmitidos.length === 1 ? '' : 's'} en este rango
          </p>
        )}
        <button
          type="button"
          onClick={generar}
          data-testid="masiva-generar"
          className="inline-flex items-center justify-center rounded-md bg-[#1A6B3A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#14532D]"
        >
          Generar fechas
        </button>
      </div>

      <div className="rounded-md border border-[#E5E7EB] bg-white p-3 sm:p-4" data-testid="masiva-calendario">
        <div className="flex items-center justify-between mb-3">
          <button
            type="button"
            className="p-1 rounded-md hover:bg-[#F8FAFC]"
            onClick={() => setMesVisible((prev) => {
              const month = prev.month === 0 ? 11 : prev.month - 1
              const year = prev.month === 0 ? prev.year - 1 : prev.year
              return { year, month }
            })}
            aria-label="Mes anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <p className="text-sm font-semibold capitalize text-[#111827]">{tituloMes}</p>
          <button
            type="button"
            className="p-1 rounded-md hover:bg-[#F8FAFC]"
            onClick={() => setMesVisible((prev) => {
              const month = prev.month === 11 ? 0 : prev.month + 1
              const year = prev.month === 11 ? prev.year + 1 : prev.year
              return { year, month }
            })}
            aria-label="Mes siguiente"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#64748B] mb-1">
          {DIAS_CABECERA.map((d) => <span key={d}>{d}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {celdas.map((fecha, idx) => {
            if (!fecha) return <span key={`e-${idx}`} />
            const festivo = nombreFestivo(fecha)
            const activo = seleccion.has(fecha)
            const pasado = fecha < hoy
            return (
              <button
                key={fecha}
                type="button"
                title={festivo || fecha}
                disabled={pasado}
                onClick={() => toggleFecha(fecha)}
                data-testid={`masiva-dia-${fecha}`}
                className={`relative h-9 rounded-md text-xs font-semibold ${
                  activo
                    ? 'bg-[#1A6B3A] text-white'
                    : pasado
                      ? 'text-[#CBD5E1]'
                      : 'bg-[#F8FAFC] text-[#111827] hover:border-[#1A6B3A] border border-transparent'
                }`}
              >
                {Number(fecha.slice(-2))}
                {festivo && (
                  <span className="absolute bottom-0.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#D97706]" />
                )}
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-[11px] text-[#64748B]">Los puntos ámbar marcan festivos. Puedes reactivar un festivo si la empresa sí trabaja ese día.</p>
      </div>

      <div className="rounded-md border border-[#E5E7EB] bg-white" data-testid="masiva-resumen">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <button type="button" className="text-sm font-semibold text-[#111827]" onClick={() => setExpandido((v) => !v)}>
            {(fechas || []).length} fecha{(fechas || []).length === 1 ? '' : 's'} seleccionada{(fechas || []).length === 1 ? '' : 's'} · máx. {MAX_FECHAS_LOTE}
          </button>
          <button
            type="button"
            className="text-xs font-semibold text-[#1A6B3A]"
            onClick={() => { onChangeFechas([]); setFestivosOmitidos([]) }}
          >
            Limpiar
          </button>
        </div>
        {expandido && (
          <div className="max-h-56 overflow-y-auto border-t border-[#E5E7EB] divide-y divide-[#F1F5F9]">
            {(fechas || []).map((item) => (
              <div key={item.fecha} className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto_auto] gap-2 px-3 py-2 items-center">
                <p className="text-sm text-[#111827]">{item.fecha}{nombreFestivo(item.fecha) ? ` · ${nombreFestivo(item.fecha)}` : ''}</p>
                <TimePicker value={item.hora_inicio || horaInicio} onChange={(v) => actualizarHora(item.fecha, 'hora_inicio', v)} />
                <TimePicker value={item.hora_fin || horaFin} onChange={(v) => actualizarHora(item.fecha, 'hora_fin', v)} />
                <button type="button" className="text-xs font-semibold text-[#B91C1C]" onClick={() => toggleFecha(item.fecha)}>Quitar</button>
              </div>
            ))}
            {(fechas || []).length === 0 && (
              <p className="px-3 py-3 text-xs text-[#64748B]">Aún no hay fechas. Genera la recurrencia o márcalas en el calendario.</p>
            )}
          </div>
        )}
        {patron && <p className="px-3 pb-2 text-[11px] text-[#64748B]">{patron}</p>}
      </div>
    </div>
  )
}
