import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import useAuth from '../hooks/useAuth'
import { useVistaPanelOpcional } from '../contexts/VistaPanelContext'
import AlertBanner from './ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'
import HexagonPattern from './ui/HexagonPattern'
import ComfenalcoLoader from './ui/ComfenalcoLoader'

const PERIODOS = [
  { key: '7d', label: '7 d' },
  { key: '30d', label: '30 d' },
  { key: 'trimestre', label: 'Trimestre' },
  { key: 'anio', label: 'Año' },
]

const ESTADOS = [
  { key: 'finalizadas', label: 'Finalizadas', badge: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]', bar: 'bg-[#16A34A]' },
  { key: 'programadas', label: 'Programadas', badge: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]', bar: 'bg-[#2563EB]' },
  { key: 'por_corregir', label: 'Por Corregir', badge: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]', bar: 'bg-[#DC2626]' },
  { key: 'pendientes', label: 'Pendientes', badge: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]', bar: 'bg-[#D97706]' },
]

const BARRAS_TIPO = [
  'from-[#14532D] to-[#16A34A]',
  'from-[#166534] to-[#22C55E]',
  'from-[#1A6B3A] to-[#4ADE80]',
  'from-[#15803D] to-[#86EFAC]',
  'from-[#16A34A] to-[#BBF7D0]',
  'from-[#22C55E] to-[#DCFCE7]',
  'from-[#4ADE80] to-[#ECFDF5]',
  'from-[#86EFAC] to-[#F0FDF4]',
]

function ymd(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function rangoPeriodo(key) {
  const hoy = new Date()
  const hasta = ymd(hoy)
  if (key === '7d') {
    const d = new Date(hoy)
    d.setDate(d.getDate() - 6)
    return { desde: ymd(d), hasta }
  }
  if (key === '30d') {
    const d = new Date(hoy)
    d.setDate(d.getDate() - 29)
    return { desde: ymd(d), hasta }
  }
  if (key === 'trimestre') {
    const q = Math.floor(hoy.getMonth() / 3)
    const desde = new Date(hoy.getFullYear(), q * 3, 1)
    return { desde: ymd(desde), hasta }
  }
  if (key === 'anio') {
    return { desde: `${hoy.getFullYear()}-01-01`, hasta }
  }
  return { desde: '', hasta: '' }
}

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Buenos días'
  if (h < 18) return 'Buenas tardes'
  return 'Buenas noches'
}

const FILTRO_LABEL = 'block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5'
const FILTRO_CAMPO = 'h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 text-sm text-slate-800 transition-colors focus:bg-white focus:border-[#1A6B3A] focus:outline-none focus:ring-1 focus:ring-[#1A6B3A]'

function CampoFiltro({ label, children, className = '', htmlFor }) {
  return (
    <label className={`flex min-w-0 flex-col ${className}`} htmlFor={htmlFor}>
      <span className={FILTRO_LABEL}>{label}</span>
      {children}
    </label>
  )
}

function fmtEntero(n) {
  return Number(n || 0).toLocaleString('es-CO')
}

function fmtHoras(n) {
  return `${Number(n || 0).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} h`
}

function fmtPromedio(n) {
  return Number(n || 0).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function AnilloCumplimiento({ valor }) {
  const pct = Math.max(0, Math.min(100, Number(valor) || 0))
  const r = 28
  const c = 2 * Math.PI * r
  const offset = c - (pct / 100) * c
  return (
    <div
      className="relative w-[52px] h-[52px] sm:w-[72px] sm:h-[72px] shrink-0"
      aria-label={`Tasa de cumplimiento ${pct}%`}
    >
      <svg viewBox="0 0 72 72" className="w-full h-full -rotate-90">
        <circle cx="36" cy="36" r={r} fill="none" stroke="#E5E7EB" strokeWidth="7" />
        <circle
          cx="36" cy="36" r={r} fill="none" stroke="#16A34A" strokeWidth="7"
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[11px] sm:text-sm font-bold text-[#111827] leading-none">{Math.round(pct)}%</span>
        <span className="hidden sm:block text-[9px] uppercase tracking-wide text-[#6B7280] mt-0.5">Tasa</span>
      </div>
    </div>
  )
}

function TendenciaChart({ serie }) {
  const [hover, setHover] = useState(null)
  const width = 640
  const height = 240
  const pad = { top: 18, right: 18, bottom: 36, left: 36 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const maxY = Math.max(1, ...serie.map((p) => Math.max(p.total, p.finalizadas)))

  const puntos = serie.map((p, i) => {
    const x = pad.left + (serie.length === 1 ? innerW / 2 : (i / (serie.length - 1)) * innerW)
    const yTotal = pad.top + innerH - (p.total / maxY) * innerH
    const yFin = pad.top + innerH - (p.finalizadas / maxY) * innerH
    return { ...p, x, yTotal, yFin }
  })

  const linea = (campo) => puntos.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p[campo]}`).join(' ')
  const area = puntos.length
    ? `${linea('yTotal')} L ${puntos[puntos.length - 1].x} ${pad.top + innerH} L ${puntos[0].x} ${pad.top + innerH} Z`
    : ''

  if (!serie.length) {
    return (
      <div className="h-[240px] flex flex-col items-center justify-center text-center px-6">
        <div className="w-12 h-12 rounded-full bg-[#F0FDF4] text-[#1A6B3A] flex items-center justify-center mb-3">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 3v18h18M7 14l4-4 3 3 5-6" />
          </svg>
        </div>
        <p className="text-sm font-medium text-[#374151]">Sin datos en este período</p>
        <p className="text-xs text-[#6B7280] mt-1">Cuando haya solicitudes en tu alcance, la tendencia aparecerá aquí.</p>
      </div>
    )
  }

  const activo = hover != null ? puntos[hover] : null

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[240px]"
        role="img"
        aria-label="Tendencia mensual de solicitudes"
        onMouseLeave={() => setHover(null)}
      >
        {[0, 0.5, 1].map((t) => {
          const y = pad.top + innerH - t * innerH
          const label = Math.round(maxY * t)
          return (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#E5E7EB" strokeDasharray="3 4" />
              <text x={pad.left - 8} y={y + 3} textAnchor="end" className="fill-[#9CA3AF]" fontSize="10">{label}</text>
            </g>
          )
        })}
        <path d={area} fill="#16A34A" opacity="0.12" />
        <path d={linea('yTotal')} fill="none" stroke="#14532D" strokeWidth="2.5" />
        <path d={linea('yFin')} fill="none" stroke="#16A34A" strokeWidth="2" strokeDasharray="5 4" />
        {puntos.map((p, i) => (
          <g key={p.mes}>
            <circle cx={p.x} cy={p.yTotal} r={hover === i ? 5 : 3.5} fill="#14532D" />
            <circle cx={p.x} cy={p.yFin} r={hover === i ? 4.5 : 3} fill="#fff" stroke="#16A34A" strokeWidth="2" />
            <text x={p.x} y={height - 12} textAnchor="middle" fontSize="10" className="fill-[#6B7280]">{p.label}</text>
            <rect
              x={p.x - Math.max(16, innerW / Math.max(serie.length, 1) / 2)}
              y={pad.top}
              width={Math.max(32, innerW / Math.max(serie.length, 1))}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
          </g>
        ))}
      </svg>
      {activo && (
        <div
          className="pointer-events-none absolute z-10 bg-white border border-[#E5E7EB] rounded-md shadow-lg px-3 py-2 text-xs"
          style={{
            left: `${(activo.x / width) * 100}%`,
            top: `${(Math.min(activo.yTotal, activo.yFin) / height) * 100}%`,
            transform: 'translate(-50%, calc(-100% - 10px))',
          }}
        >
          <p className="font-semibold text-[#111827]">{activo.label}</p>
          <p className="text-[#14532D] mt-0.5">Total: <span className="font-bold">{activo.total}</span></p>
          <p className="text-[#16A34A]">Finalizadas: <span className="font-bold">{activo.finalizadas}</span></p>
        </div>
      )}
      <div className="flex items-center gap-4 mt-1 text-xs text-[#4B5563]">
        <span className="inline-flex items-center gap-1.5"><span className="w-4 h-0.5 bg-[#14532D]" /> Total</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-[#16A34A]" /> Finalizadas</span>
      </div>
    </div>
  )
}

function RankingLista({ items, vacio, onSelect, testId, meta }) {
  const max = Math.max(1, ...items.map((item) => item.total || 0))
  if (!items.length) {
    return <p className="text-sm text-[#6B7280] py-6 text-center">{vacio}</p>
  }
  return (
    <div className="space-y-2.5" data-testid={testId}>
      {items.map((item) => {
        const pct = Math.round(((item.total || 0) / max) * 100)
        const clickable = Boolean(onSelect && item.id)
        const contenido = (
          <>
            <div className="flex items-center justify-between gap-3 text-xs mb-1">
              <span className="text-[#374151] truncate font-medium">{item.nombre}</span>
              <span className="font-bold text-[#111827] shrink-0">{item.total}</span>
            </div>
            <div className="w-full bg-[#F1F5F9] rounded-full h-2.5 overflow-hidden">
              <div className="h-2.5 rounded-full bg-gradient-to-r from-[#14532D] to-[#16A34A]" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-[10px] sm:text-[11px] text-[#6B7280] mt-1">
              {meta(item)}
            </p>
          </>
        )
        if (!clickable) {
          return <div key={item.id || item.nombre}>{contenido}</div>
        }
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item)}
            className="w-full text-left rounded-md px-1 py-1 hover:bg-[#F0FDF4] transition-colors"
          >
            {contenido}
          </button>
        )
      })}
    </div>
  )
}

export default function StatsPanel() {
  const { user } = useAuth()
  const panel = useVistaPanelOpcional()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const periodoInicial = panel?.estado.periodo || ''
  const rangoInicial = periodoInicial ? rangoPeriodo(periodoInicial) : { desde: '', hasta: '' }
  const [fechaDesde, setFechaDesde] = useState(rangoInicial.desde)
  const [fechaHasta, setFechaHasta] = useState(rangoInicial.hasta)
  const [tipoServicio, setTipoServicio] = useState('')
  const [recreadorId, setRecreadorId] = useState('')
  const [empresaId, setEmpresaId] = useState('')
  const [promotorId, setPromotorId] = useState('')
  const [area, setArea] = useState(() => panel?.estado.area || 'recreacion')
  const [periodo, setPeriodo] = useState(() => panel?.estado.periodo || '')

  const fetchStats = useCallback(async (overrides = {}) => {
    const fd = overrides.fechaDesde ?? fechaDesde
    const fh = overrides.fechaHasta ?? fechaHasta
    const ts = overrides.tipoServicio ?? tipoServicio
    const rid = overrides.recreadorId ?? recreadorId
    const eid = overrides.empresaId ?? empresaId
    const pid = overrides.promotorId ?? promotorId
    const ar = overrides.area ?? area
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (fd) params.append('fecha_desde', fd)
      if (fh) params.append('fecha_hasta', fh)
      if (ts) params.append('tipo_servicio', ts)
      if (ar) {
        params.append('area', ar)
        params.append('view', ar)
      }
      if (eid) params.append('empresa_id', eid)
      if (pid) params.append('promotor_id', pid)
      if (rid && ar !== 'empresarial') params.append('recreador_id', rid)
      const { data: res } = await api.get(`/stats/panel?${params}`)
      setData(res)
      if (res?.area) setArea(res.area)
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudieron cargar las estadísticas'))
    } finally {
      setLoading(false)
    }
  }, [fechaDesde, fechaHasta, tipoServicio, recreadorId, empresaId, promotorId, area])

  useEffect(() => { fetchStats() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!panel || (panel.tab !== 'estadisticas' && panel.tab !== 'resumen')) return
    const nuevaArea = panel.estado.area || 'recreacion'
    const nuevoPeriodo = panel.estado.periodo || ''
    setArea(nuevaArea)
    setPeriodo(nuevoPeriodo)
    if (nuevoPeriodo) {
      const rango = rangoPeriodo(nuevoPeriodo)
      setFechaDesde(rango.desde)
      setFechaHasta(rango.hasta)
    }
  }, [panel, panel?.tab, panel?.estado.area, panel?.estado.periodo])

  const aplicarPeriodo = (key) => {
    const rango = rangoPeriodo(key)
    setPeriodo(key)
    setFechaDesde(rango.desde)
    setFechaHasta(rango.hasta)
    panel?.navegar({ vista: panel.tab === 'resumen' ? 'resumen' : 'estadisticas', area, periodo: key })
    fetchStats({ fechaDesde: rango.desde, fechaHasta: rango.hasta })
  }

  const aplicarFiltros = (e) => {
    e.preventDefault()
    setPeriodo('')
    fetchStats()
  }

  const limpiar = () => {
    setFechaDesde('')
    setFechaHasta('')
    setTipoServicio('')
    setRecreadorId('')
    setEmpresaId('')
    setPromotorId('')
    setPeriodo('')
    fetchStats({
      fechaDesde: '', fechaHasta: '', tipoServicio: '',
      recreadorId: '', empresaId: '', promotorId: '',
    })
  }

  const cambiarArea = (nueva) => {
    setArea(nueva)
    panel?.navegar({ vista: panel.tab === 'resumen' ? 'resumen' : 'estadisticas', area: nueva, periodo })
    setRecreadorId('')
    setEmpresaId('')
    setPromotorId('')
    setTipoServicio('')
    fetchStats({
      area: nueva,
      recreadorId: '',
      empresaId: '',
      promotorId: '',
      tipoServicio: '',
    })
  }

  const filtrarEmpresa = (item) => {
    if (!item?.id) return
    const id = String(item.id)
    setEmpresaId(id)
    fetchStats({ empresaId: id, area: 'empresarial' })
  }

  const filtrarPromotor = (item) => {
    if (!item?.id) return
    const id = String(item.id)
    setPromotorId(id)
    fetchStats({ promotorId: id, area: 'empresarial' })
  }

  const filtrarRecreador = (item) => {
    if (!item?.id) return
    const id = String(item.id)
    setRecreadorId(id)
    fetchStats({ recreadorId: id, area: 'recreacion' })
  }

  const filtrarActividad = (nombre) => {
    if (!nombre || nombre === 'Otros') return
    setTipoServicio(nombre)
    fetchStats({ tipoServicio: nombre })
  }

  const esEmpresarial = (data?.area || area) === 'empresarial'
  const hasFilters = Boolean(
    fechaDesde || fechaHasta || tipoServicio || recreadorId || empresaId || promotorId
  )
  const puedeRecreador = Boolean(data?.puede_filtrar_recreador)
  const puedeEmpresa = Boolean(data?.puede_filtrar_empresa)
  const puedePromotor = Boolean(data?.puede_filtrar_promotor)
  const puedeArea = Boolean(data?.puede_alternar_area)
  const mostrarRecreador = puedeRecreador && !esEmpresarial
  const recreacionDosFilas = !esEmpresarial && mostrarRecreador
  const filtrosActivos = [fechaDesde, fechaHasta, tipoServicio, recreadorId, empresaId, promotorId].filter(Boolean).length
  const nombre = user?.full_name?.split(' ')[0] || user?.username || ''
  const total = data?.total_solicitudes ?? 0
  const verificadas = data?.total_verificadas ?? 0
  const ranking = data?.por_tipo_servicio ?? []
  const maxTipo = Math.max(1, ...ranking.map((t) => t.cantidad))
  const mitad = Math.ceil(ranking.length / 2)
  const columnas = [ranking.slice(0, mitad), ranking.slice(mitad)]

  const badge = data?.alcance_badge || data?.alcance_label || 'Cargando alcance'

  const resumenEstados = useMemo(() => ESTADOS.map((e) => ({
    ...e,
    valor: data?.[e.key] ?? 0,
    pct: total ? Math.round(((data?.[e.key] ?? 0) / total) * 100) : 0,
  })), [data, total])

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]" data-testid="stats-panel">
      <header className="relative overflow-hidden bg-[#0F172A] text-white px-3 sm:px-6 pt-4 pb-12 sm:pt-6 sm:pb-20">
        <HexagonPattern />
        <div className="relative z-10 max-w-6xl 2xl:max-w-7xl mx-auto">
          <div className="flex flex-col gap-2.5 sm:gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <p className="text-xs sm:text-sm text-slate-300">{greeting()}, {nombre}</p>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mt-0.5 sm:mt-1">
                <h1 className="text-xl sm:text-3xl font-bold tracking-tight">Estadísticas</h1>
                <span
                  data-testid="stats-alcance"
                  className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-medium text-slate-100"
                >
                  {badge}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 mt-1 sm:mt-2">
                {data?.alcance_label ? `Estás viendo: ${data.alcance_label}` : 'Cifras según el alcance de tu rol'}
              </p>
            </div>
            <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2">
              {puedeArea && (
                <div className="inline-flex rounded-md border border-white/15 bg-white/5 p-0.5" data-testid="stats-area">
                  {[
                    { key: 'recreacion', label: 'Recreación' },
                    { key: 'empresarial', label: 'Empresarial' },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      data-testid={`stats-area-${opt.key}`}
                      onClick={() => cambiarArea(opt.key)}
                      className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded text-[11px] sm:text-xs font-semibold transition-colors ${
                        area === opt.key ? 'bg-white text-[#0F172A]' : 'text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => fetchStats()}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-2 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide hover:bg-white/15"
              >
                Actualizar
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 sm:gap-2 mt-2.5 sm:mt-5" data-testid="stats-periodos">
            {PERIODOS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => aplicarPeriodo(p.key)}
                className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-semibold border transition-colors ${
                  periodo === p.key
                    ? 'bg-[#16A34A] border-[#16A34A] text-white'
                    : 'border-white/20 text-slate-200 hover:bg-white/10'
                }`}
              >
                {p.label}
              </button>
            ))}
            {periodo && (
              <button
                type="button"
                onClick={limpiar}
                className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-medium text-slate-300 hover:text-white"
              >
                Todo el período
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-6xl 2xl:max-w-7xl mx-auto px-3 sm:px-6 -mt-8 sm:-mt-12 pb-28 space-y-3 sm:space-y-5">
        {error && (
          <AlertBanner tone="error" title="No se pudieron cargar las estadísticas" onRetry={() => fetchStats()}>
            {error}
          </AlertBanner>
        )}

        <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4 sm:gap-3" data-testid="stats-kpis">
          {esEmpresarial ? (
            <>
              <article className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#F0FDF4] text-[#1A6B3A] flex items-center justify-center mb-2 sm:mb-3">
                  <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
                <p className="text-[11px] sm:text-xs font-medium text-[#6B7280] leading-tight">Empresas atendidas</p>
                <p className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1" data-testid="kpi-empresas">{fmtEntero(data?.empresas_atendidas)}</p>
                <p className="text-[10px] sm:text-[11px] text-[#6B7280] mt-1 leading-tight">
                  {fmtEntero(data?.empresas_registradas)} registradas · {fmtPromedio(data?.cobertura_empresas)}% cobertura
                </p>
              </article>
              <article className="relative bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 shadow-[0_8px_24px_rgba(15,23,42,0.08)] flex items-start sm:items-center justify-between gap-2 sm:gap-3">
                <div className="min-w-0 pr-1">
                  <p className="text-[11px] sm:text-xs font-medium text-[#6B7280] leading-tight">Solicitudes empresariales</p>
                  <p className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1" data-testid="kpi-total">{fmtEntero(total)}</p>
                  <p className="text-[10px] sm:text-[11px] text-[#6B7280] mt-1 leading-tight">Tasa de cumplimiento</p>
                </div>
                <div className="absolute top-2 right-2 sm:static">
                  <AnilloCumplimiento valor={data?.tasa_cumplimiento ?? 0} />
                </div>
              </article>
              <article className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mb-2 sm:mb-3">
                  <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </div>
                <p className="text-[11px] sm:text-xs font-medium text-[#6B7280]">Asistentes / Beneficiarios</p>
                <p className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1" data-testid="kpi-asistentes">{fmtEntero(data?.asistentes)}</p>
              </article>
              <article className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#ECFDF5] text-[#16A34A] flex items-center justify-center mb-2 sm:mb-3">
                  <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <p className="text-[11px] sm:text-xs font-medium text-[#6B7280] leading-tight">Horas entregadas a empresas</p>
                <p className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1 leading-tight">{fmtHoras(data?.horas_finalizadas)}</p>
                <span className="inline-flex mt-1.5 sm:mt-2 rounded-full bg-[#ECFDF5] text-[#166534] border border-[#BBF7D0] px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-medium leading-tight">
                  <span className="sm:hidden">Promedio {fmtPromedio(data?.promedio_horas_empresa)} h</span>
                  <span className="hidden sm:inline">Promedio {fmtPromedio(data?.promedio_horas_empresa)} h / empresa</span>
                </span>
              </article>
            </>
          ) : (
            <>
              <article className="relative bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 shadow-[0_8px_24px_rgba(15,23,42,0.08)] flex items-start sm:items-center justify-between gap-2 sm:gap-3">
                <div className="min-w-0 pr-1">
                  <p className="text-[11px] sm:text-xs font-medium text-[#6B7280] leading-tight">Total solicitudes</p>
                  <p className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1" data-testid="kpi-total">{fmtEntero(total)}</p>
                  <p className="text-[10px] sm:text-[11px] text-[#6B7280] mt-1 leading-tight">Tasa de cumplimiento</p>
                </div>
                <div className="absolute top-2 right-2 sm:static">
                  <AnilloCumplimiento valor={data?.tasa_cumplimiento ?? 0} />
                </div>
              </article>
              <article className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#ECFDF5] text-[#16A34A] flex items-center justify-center mb-2 sm:mb-3">
                  <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <p className="text-[11px] sm:text-xs font-medium text-[#6B7280]">Finalizadas</p>
                <p className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1">{fmtEntero(data?.finalizadas)}</p>
              </article>
              <article className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mb-2 sm:mb-3">
                  <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
                <p className="text-[11px] sm:text-xs font-medium text-[#6B7280]">Programadas</p>
                <p className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1">{fmtEntero(data?.programadas)}</p>
              </article>
              <article className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#F0FDF4] text-[#1A6B3A] flex items-center justify-center mb-2 sm:mb-3">
                  <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <p className="text-[11px] sm:text-xs font-medium text-[#6B7280]">Horas finalizadas</p>
                <p className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1 leading-tight">{fmtHoras(data?.horas_finalizadas)}</p>
                <span className="inline-flex mt-1.5 sm:mt-2 rounded-full bg-[#ECFDF5] text-[#166534] border border-[#BBF7D0] px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-medium leading-tight">
                  <span className="sm:hidden">Promedio {fmtPromedio(data?.promedio_horas_actividad)} h</span>
                  <span className="hidden sm:inline">Promedio {fmtPromedio(data?.promedio_horas_actividad)} h / actividad</span>
                </span>
              </article>
            </>
          )}
        </div>

        <form onSubmit={aplicarFiltros} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" data-testid="stats-filtros">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Filtros{filtrosActivos ? ` · ${filtrosActivos} activo${filtrosActivos === 1 ? '' : 's'}` : ''}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={limpiar}
                className={`text-xs font-medium text-slate-500 hover:text-slate-800 ${recreacionDosFilas ? 'lg:hidden' : ''}`}
              >
                Limpiar
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 items-end gap-2.5 lg:hidden" data-testid="stats-filtros-movil">
            <CampoFiltro label="Desde">
              <input type="date" value={fechaDesde} onChange={(e) => { setFechaDesde(e.target.value); setPeriodo('') }} className={FILTRO_CAMPO} />
            </CampoFiltro>
            <CampoFiltro label="Hasta">
              <input type="date" value={fechaHasta} onChange={(e) => { setFechaHasta(e.target.value); setPeriodo('') }} className={FILTRO_CAMPO} />
            </CampoFiltro>
            <CampoFiltro label="Actividad" htmlFor="stats-filtro-actividad" className={!puedeEmpresa && !puedePromotor && !mostrarRecreador ? 'col-span-2' : ''}>
              <select id="stats-filtro-actividad" aria-label="Actividad" value={tipoServicio} onChange={(e) => setTipoServicio(e.target.value)} className={FILTRO_CAMPO} data-testid="filtro-actividad">
                <option value="">Todas</option>
                {(data?.tipos_servicio ?? []).map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </CampoFiltro>
            {puedeEmpresa && (
              <CampoFiltro label="Empresa" htmlFor="stats-filtro-empresa">
                <select id="stats-filtro-empresa" aria-label="Empresa" value={empresaId} onChange={(e) => setEmpresaId(e.target.value)} className={FILTRO_CAMPO} data-testid="filtro-empresa">
                  <option value="">Todas</option>
                  {(data?.empresas ?? []).map((e) => (
                    <option key={e.id} value={e.id}>{e.nombre}</option>
                  ))}
                </select>
              </CampoFiltro>
            )}
            {puedePromotor && (
              <CampoFiltro label="Promotor" htmlFor="stats-filtro-promotor" className={!mostrarRecreador ? 'col-span-2' : ''}>
                <select id="stats-filtro-promotor" aria-label="Promotor" value={promotorId} onChange={(e) => setPromotorId(e.target.value)} className={FILTRO_CAMPO} data-testid="filtro-promotor">
                  <option value="">Todos</option>
                  {(data?.promotores ?? []).map((p) => (
                    <option key={p.id} value={p.id}>{p.nombre}</option>
                  ))}
                </select>
              </CampoFiltro>
            )}
            {mostrarRecreador && (
              <CampoFiltro label="Recreador" htmlFor="stats-filtro-recreador" className={!puedePromotor ? 'col-span-2' : ''}>
                <select id="stats-filtro-recreador" aria-label="Recreador" value={recreadorId} onChange={(e) => setRecreadorId(e.target.value)} className={FILTRO_CAMPO} data-testid="filtro-recreador">
                  <option value="">Todos</option>
                  {(data?.recreadores ?? []).map((r) => (
                    <option key={r.id} value={r.id}>{r.nombre}</option>
                  ))}
                </select>
              </CampoFiltro>
            )}
            <button type="submit" className="col-span-2 h-10 w-full rounded-xl bg-[#1A6B3A] px-5 text-xs font-semibold uppercase tracking-wide text-white hover:bg-[#14532D]">
              Aplicar
            </button>
          </div>

          {recreacionDosFilas ? (
            <div className="hidden lg:flex lg:flex-col lg:gap-3" data-testid="stats-filtros-recreacion">
              <div className="grid grid-cols-4 items-end gap-3">
                <CampoFiltro label="Desde">
                  <input type="date" value={fechaDesde} onChange={(e) => { setFechaDesde(e.target.value); setPeriodo('') }} className={FILTRO_CAMPO} />
                </CampoFiltro>
                <CampoFiltro label="Hasta">
                  <input type="date" value={fechaHasta} onChange={(e) => { setFechaHasta(e.target.value); setPeriodo('') }} className={FILTRO_CAMPO} />
                </CampoFiltro>
                <CampoFiltro label="Actividad" htmlFor="stats-filtro-actividad-desk">
                  <select id="stats-filtro-actividad-desk" aria-label="Actividad" value={tipoServicio} onChange={(e) => setTipoServicio(e.target.value)} className={FILTRO_CAMPO}>
                    <option value="">Todas</option>
                    {(data?.tipos_servicio ?? []).map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </CampoFiltro>
                <CampoFiltro label="Recreador" htmlFor="stats-filtro-recreador-desk">
                  <select id="stats-filtro-recreador-desk" aria-label="Recreador" value={recreadorId} onChange={(e) => setRecreadorId(e.target.value)} className={FILTRO_CAMPO}>
                    <option value="">Todos</option>
                    {(data?.recreadores ?? []).map((r) => (
                      <option key={r.id} value={r.id}>{r.nombre}</option>
                    ))}
                  </select>
                </CampoFiltro>
              </div>
              <div className={`grid items-end gap-3 ${puedeEmpresa && puedePromotor ? 'grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]'}`}>
                {puedeEmpresa && (
                  <CampoFiltro label="Empresa" htmlFor="stats-filtro-empresa-desk">
                    <select id="stats-filtro-empresa-desk" aria-label="Empresa" value={empresaId} onChange={(e) => setEmpresaId(e.target.value)} className={FILTRO_CAMPO}>
                      <option value="">Todas</option>
                      {(data?.empresas ?? []).map((e) => (
                        <option key={e.id} value={e.id}>{e.nombre}</option>
                      ))}
                    </select>
                  </CampoFiltro>
                )}
                {puedePromotor && (
                  <CampoFiltro label="Promotor" htmlFor="stats-filtro-promotor-desk">
                    <select id="stats-filtro-promotor-desk" aria-label="Promotor" value={promotorId} onChange={(e) => setPromotorId(e.target.value)} className={FILTRO_CAMPO}>
                      <option value="">Todos</option>
                      {(data?.promotores ?? []).map((p) => (
                        <option key={p.id} value={p.id}>{p.nombre}</option>
                      ))}
                    </select>
                  </CampoFiltro>
                )}
                <div className="flex h-10 items-center justify-end gap-2">
                  {hasFilters && (
                    <button type="button" onClick={limpiar} className="h-10 px-2 text-xs font-medium text-slate-500 hover:text-slate-800">
                      Limpiar
                    </button>
                  )}
                  <button type="submit" className="h-10 rounded-xl bg-[#1A6B3A] px-5 text-xs font-semibold uppercase tracking-wide text-white hover:bg-[#14532D]">
                    Aplicar
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              className={`hidden lg:grid lg:items-end lg:gap-3 ${
                puedePromotor
                  ? 'lg:grid-cols-[minmax(130px,0.9fr)_minmax(130px,0.9fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,1.2fr)_auto]'
                  : puedeEmpresa
                    ? 'lg:grid-cols-[minmax(130px,0.9fr)_minmax(130px,0.9fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_auto]'
                    : 'lg:grid-cols-[minmax(130px,0.9fr)_minmax(130px,0.9fr)_minmax(0,1.2fr)_auto]'
              }`}
              data-testid={esEmpresarial ? 'stats-filtros-empresarial' : 'stats-filtros-recreacion'}
            >
              <CampoFiltro label="Desde">
                <input type="date" value={fechaDesde} onChange={(e) => { setFechaDesde(e.target.value); setPeriodo('') }} className={FILTRO_CAMPO} />
              </CampoFiltro>
              <CampoFiltro label="Hasta">
                <input type="date" value={fechaHasta} onChange={(e) => { setFechaHasta(e.target.value); setPeriodo('') }} className={FILTRO_CAMPO} />
              </CampoFiltro>
              <CampoFiltro label="Actividad" htmlFor="stats-filtro-actividad-lg">
                <select id="stats-filtro-actividad-lg" aria-label="Actividad" value={tipoServicio} onChange={(e) => setTipoServicio(e.target.value)} className={FILTRO_CAMPO}>
                  <option value="">Todas</option>
                  {(data?.tipos_servicio ?? []).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </CampoFiltro>
              {puedeEmpresa && (
                <CampoFiltro label="Empresa" htmlFor="stats-filtro-empresa-lg">
                  <select id="stats-filtro-empresa-lg" aria-label="Empresa" value={empresaId} onChange={(e) => setEmpresaId(e.target.value)} className={FILTRO_CAMPO}>
                    <option value="">Todas</option>
                    {(data?.empresas ?? []).map((e) => (
                      <option key={e.id} value={e.id}>{e.nombre}</option>
                    ))}
                  </select>
                </CampoFiltro>
              )}
              {puedePromotor && (
                <CampoFiltro label="Promotor" htmlFor="stats-filtro-promotor-lg">
                  <select id="stats-filtro-promotor-lg" aria-label="Promotor" value={promotorId} onChange={(e) => setPromotorId(e.target.value)} className={FILTRO_CAMPO}>
                    <option value="">Todos</option>
                    {(data?.promotores ?? []).map((p) => (
                      <option key={p.id} value={p.id}>{p.nombre}</option>
                    ))}
                  </select>
                </CampoFiltro>
              )}
              <button type="submit" className="h-10 rounded-xl bg-[#1A6B3A] px-5 text-xs font-semibold uppercase tracking-wide text-white hover:bg-[#14532D]">
                Aplicar
              </button>
            </div>
          )}
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
          <section className="lg:col-span-2 bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-5">
            <h2 className="font-bold text-[#111827] text-sm">
              {esEmpresarial ? 'Tendencia mensual empresarial' : 'Tendencia mensual de solicitudes'}
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5 mb-2 sm:mb-3">
              {esEmpresarial
                ? 'Solicitudes empresariales frente a finalizadas por mes'
                : 'Total frente a finalizadas en tu alcance'}
            </p>
            <TendenciaChart serie={data?.tendencia_mensual ?? []} />
          </section>
          <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 pr-20 sm:p-5 sm:pr-24">
            <h2 className="font-bold text-[#111827] text-sm">
              {esEmpresarial ? 'Resumen por estado empresarial' : 'Resumen por estado'}
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5 mb-3 sm:mb-4">Los 4 estados operativos</p>
            <div className="space-y-2.5 sm:space-y-3">
              {resumenEstados.map((e) => (
                <div key={e.key}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${e.badge}`}>{e.label}</span>
                    <span className="text-xs font-bold text-[#111827] shrink-0">{e.valor} <span className="font-normal text-[#6B7280]">({e.pct}%)</span></span>
                  </div>
                  <div className="w-full bg-[#F1F5F9] rounded-full h-2">
                    <div className={`h-2 rounded-full ${e.bar}`} style={{ width: `${e.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-[#E5E7EB] flex items-center justify-between text-sm">
              <span className="text-[#6B7280]">Total verificadas</span>
              <span className="font-bold text-[#111827]">{fmtEntero(verificadas)}</span>
            </div>
          </section>
        </div>

        <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-5" data-testid="stats-tipos">
          <h2 className="font-bold text-[#111827] text-sm">
            {esEmpresarial ? 'Por actividades' : 'Actividades por tipo de servicio'}
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5 mb-3 sm:mb-4">
            {esEmpresarial
              ? 'Distribución de actividades empresariales. Toca una para filtrar.'
              : 'Top 7 y el resto agrupado en Otros'}
          </p>
          {ranking.length === 0 ? (
            <p className="text-sm text-[#6B7280] py-6 sm:py-8 text-center">No hay actividades en tu alcance para este período.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2.5 sm:gap-y-3">
              {columnas.map((col, ci) => (
                <div key={ci} className="space-y-2.5 sm:space-y-3">
                  {col.map((item, i) => {
                    const idx = ci === 0 ? i : mitad + i
                    const pct = Math.round((item.cantidad / maxTipo) * 100)
                    const barra = (
                      <>
                        <div className="flex items-center justify-between gap-3 text-xs mb-1">
                          <span className="text-[#374151] truncate">{item.nombre}</span>
                          <span className="font-bold text-[#111827] shrink-0">{item.cantidad}</span>
                        </div>
                        <div className="w-full bg-[#F1F5F9] rounded-full h-2.5 overflow-hidden">
                          <div
                            className={`h-2.5 rounded-full bg-gradient-to-r ${BARRAS_TIPO[idx % BARRAS_TIPO.length]}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </>
                    )
                    if (!esEmpresarial || item.nombre === 'Otros') {
                      return <div key={item.nombre}>{barra}</div>
                    }
                    return (
                      <button
                        key={item.nombre}
                        type="button"
                        onClick={() => filtrarActividad(item.nombre)}
                        className="w-full text-left rounded-md px-1 py-1 hover:bg-[#F0FDF4] transition-colors"
                      >
                        {barra}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
        </section>

        {esEmpresarial && (
          <div className={`grid grid-cols-1 gap-3 sm:gap-4 ${data?.rol === 'promotor' ? '' : 'lg:grid-cols-2'}`}>
            <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-5">
              <h2 className="font-bold text-[#111827] text-sm">Por empresa</h2>
              <p className="text-xs text-[#6B7280] mt-0.5 mb-3">
                {data?.rol === 'promotor'
                  ? 'Desglose de tus solicitudes por empresa. Toca una para filtrar.'
                  : 'Ranking con solicitudes, finalizadas, horas y cumplimiento. Toca una empresa para filtrar.'}
              </p>
              <RankingLista
                items={data?.por_empresa ?? []}
                vacio="No hay empresas con actividad en este período."
                onSelect={filtrarEmpresa}
                testId="stats-por-empresa"
                meta={(item) => `${item.finalizadas} finalizadas · ${fmtHoras(item.horas)} · ${fmtPromedio(item.tasa_cumplimiento)}% cumplimiento`}
              />
            </section>
            {data?.rol !== 'promotor' && (
              <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-5">
                <h2 className="font-bold text-[#111827] text-sm">Por promotores</h2>
                <p className="text-xs text-[#6B7280] mt-0.5 mb-3">
                  Solicitudes, finalizadas y cumplimiento por promotor. Toca uno para filtrar.
                </p>
                <RankingLista
                  items={data?.por_promotor ?? []}
                  vacio="No hay promotores con solicitudes en este período."
                  onSelect={puedePromotor ? filtrarPromotor : undefined}
                  testId="stats-por-promotor"
                  meta={(item) => `${item.finalizadas} finalizadas de ${item.total} · ${fmtPromedio(item.tasa_cumplimiento)}% cumplimiento`}
                />
              </section>
            )}
          </div>
        )}

        {!esEmpresarial && (data?.por_recreador?.length ?? 0) > 0 && (
          <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-5">
            <h2 className="font-bold text-[#111827] text-sm">Ranking de recreadores</h2>
            <p className="text-xs text-[#6B7280] mt-0.5 mb-3">Finalizadas, programadas y horas. Toca uno para filtrar.</p>
            <RankingLista
              items={data.por_recreador}
              vacio="No hay recreadores con actividades en este período."
              onSelect={puedeRecreador ? filtrarRecreador : undefined}
              testId="stats-por-recreador"
              meta={(item) => `${item.finalizadas} finalizadas · ${item.programadas} programadas · ${fmtHoras(item.horas)}`}
            />
          </section>
        )}

        {loading && (
          <div className="fixed bottom-6 right-6 bg-white border border-[#E5E7EB] rounded-md shadow-lg px-4 py-2.5 flex items-center gap-2 text-sm text-[#4B5563]">
            <ComfenalcoLoader size="sm" />
            Actualizando...
          </div>
        )}
      </div>
    </div>
  )
}
