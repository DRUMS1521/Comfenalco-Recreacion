import { useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { formatHora } from '../utils/timeFormat'
import { ESTADOS } from './constants'
import AlertBanner from '../components/ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function CalendarioComercial({ rol, titulo = 'Calendario' }) {
  const hoy = new Date()
  const [current, setCurrent] = useState({ year: hoy.getFullYear(), month: hoy.getMonth() })
  const [items, setItems] = useState([])
  const [sel, setSel] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [tick, setTick] = useState(0)

  const desde = ymd(new Date(current.year, current.month, 1))
  const hasta = ymd(new Date(current.year, current.month + 1, 0))

  useEffect(() => {
    let cancel = false
    setLoading(true)
    setError(null)
    api.get('/comercial/calendario', { params: { fecha_desde: desde, fecha_hasta: hasta } })
      .then(({ data }) => { if (!cancel) setItems(data) })
      .catch((e) => { if (!cancel) { setItems([]); setError(getErrorMessage(e, 'No se pudo cargar el calendario')) } })
      .finally(() => { if (!cancel) setLoading(false) })
    return () => { cancel = true }
  }, [desde, hasta, tick])

  const porDia = useMemo(() => {
    const m = {}
    items.forEach((e) => {
      const d = Number(e.fecha_evento.slice(-2))
      ;(m[d] = m[d] || []).push(e)
    })
    return m
  }, [items])

  const first = (new Date(current.year, current.month, 1).getDay() + 6) % 7
  const days = new Date(current.year, current.month + 1, 0).getDate()
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)

  const alcance = rol === 'promotor'
    ? 'Solo tus asignaciones'
    : 'Calendario completo · incluye actividades que no son de mercadeo'

  return (
    <div className="card-corp overflow-hidden">
      <div className="px-4 py-3 border-b border-ink-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-ink-700">{titulo}</h3>
        <span className="text-[10px] uppercase tracking-wider text-ink-400 font-semibold break-words">{alcance} · solo lectura</span>
      </div>
      <div className="p-3 sm:p-4 overflow-x-auto">
        {error && (
          <AlertBanner tone="error" title="No se pudo cargar el calendario" onRetry={() => setTick((n) => n + 1)} className="mb-3">
            {error}
          </AlertBanner>
        )}
        <div className="flex items-center justify-between mb-3">
          <button className="p-2 rounded-md hover:bg-ink-100" onClick={() => setCurrent(({ year, month }) => month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 })}>‹</button>
          <p className="text-sm font-bold capitalize text-ink-800">{MESES[current.month]} de {current.year}</p>
          <button className="p-2 rounded-md hover:bg-ink-100" onClick={() => setCurrent(({ year, month }) => month === 11 ? { year: year + 1, month: 0 } : { year, month: month + 1 })}>›</button>
        </div>
        {loading ? (
          <div className="py-10 text-center text-ink-400 text-sm">Cargando calendario…</div>
        ) : (
          <>
            <div className="min-w-[640px]">
            <div className="grid grid-cols-7 gap-1 text-[10px] font-semibold uppercase text-ink-400 mb-1">
              {DIAS.map((d) => <div key={d} className="text-center py-1">{d}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((d, i) => {
                if (!d) return <div key={`e${i}`} />
                const list = (porDia[d] || []).slice().sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio))
                const vis = list.slice(0, 3)
                return (
                  <button
                    key={d}
                    onClick={() => setSel(sel === d ? null : d)}
                    className={`min-h-[72px] text-left rounded-md border p-1 ${sel === d ? 'border-primary-700 bg-primary-50' : 'border-ink-100 bg-white hover:border-ink-300'}`}
                  >
                    <span className="text-[11px] font-semibold text-ink-600">{d}</span>
                    {vis.map((e) => {
                      const st = e.interno ? 'interno' : e.estado
                      const cfg = ESTADOS[st] || ESTADOS.pendiente
                      return (
                        <span key={e.id} className={`block truncate text-[9px] leading-tight px-1 py-0.5 rounded mt-0.5 ${cfg.chip}`}>
                          {formatHora(e.hora_inicio)} {e.empresa}
                        </span>
                      )
                    })}
                    {list.length > 3 && <span className="text-[9px] text-ink-400">+{list.length - 3} más</span>}
                  </button>
                )
              })}
            </div>
            </div>
            <div className="flex flex-wrap gap-2 mt-3 text-[10px] text-ink-500">
              {Object.entries(ESTADOS).filter(([k]) => rol !== 'promotor' || k !== 'interno').map(([k, v]) => (
                <span key={k} className="flex items-center gap-1"><i className="w-2 h-2 rounded-sm" style={{ background: v.color }} />{k === 'interno' ? 'Interno (no mercadeo)' : v.label}</span>
              ))}
            </div>
            {sel && (
              <div className="mt-3 border border-ink-100 rounded-md divide-y divide-ink-100">
                {(porDia[sel] || []).length === 0 && <p className="p-3 text-sm text-ink-400">Sin actividades este día</p>}
                {(porDia[sel] || []).map((e) => (
                  <div key={e.id} className="p-3 flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-ink-800">{e.empresa}</p>
                      <p className="text-xs text-ink-400">{formatHora(e.hora_inicio)} · {e.tipo_servicio}{rol !== 'promotor' && e.promotor_nombre ? ` · ${e.promotor_nombre}` : ''}</p>
                    </div>
                    <span className={`badge-corp ${(ESTADOS[e.interno ? 'interno' : e.estado] || {}).cls || ''}`}>
                      {e.interno ? 'Interno' : (ESTADOS[e.estado]?.label || e.estado)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
