import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  AlertTriangle,
} from 'lucide-react'
import api from '../services/api'
import ComfenalcoLoader from './ui/ComfenalcoLoader'
import AlertBanner from './ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'
import { formatHora } from '../utils/timeFormat'
import { buildGoogleMapsUrl } from '../utils/googleMaps'

const KPI_TONES = {
  amber: 'bg-gradient-to-br from-amber-500 via-amber-500 to-orange-600 shadow-lg shadow-amber-500/20 dark:from-amber-600 dark:via-amber-700 dark:to-orange-800 dark:border-amber-400/35',
  blue: 'bg-gradient-to-br from-blue-600 via-blue-600 to-indigo-700 shadow-lg shadow-blue-600/20 dark:from-blue-700 dark:via-blue-800 dark:to-indigo-900 dark:border-blue-400/35',
  rose: 'bg-gradient-to-br from-rose-600 via-rose-600 to-red-700 shadow-lg shadow-rose-600/20 dark:from-rose-700 dark:via-rose-800 dark:to-red-900 dark:border-rose-400/35',
  green: 'bg-gradient-to-br from-emerald-600 via-green-600 to-emerald-700 shadow-lg shadow-emerald-600/20 dark:from-emerald-700 dark:via-green-800 dark:to-emerald-900 dark:border-emerald-400/35',
}

const KPI_ICONS = {
  amber: Clock3,
  blue: CalendarDays,
  rose: AlertTriangle,
  green: CheckCircle2,
}

const PERIODOS = [
  { key: 'today', label: 'Hoy' },
  { key: 'week', label: 'Semana' },
  { key: 'month', label: 'Mes' },
]

function ymdLocal(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function etiquetaFechaBandeja(item) {
  const fecha = item.fecha_evento
  if (!fecha) return item.fecha_legible || ''
  const hoy = ymdLocal()
  if (fecha === hoy) return 'Hoy'
  const manana = new Date()
  manana.setDate(manana.getDate() + 1)
  if (fecha === ymdLocal(manana)) return 'Mañana'
  const [y, m, d] = String(fecha).slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return item.fecha_legible || fecha
  return `${d} ${MESES_CORTOS[m - 1]}`
}

function detalleBandeja(item) {
  const servicio = item.tipo_servicio || ''
  const fecha = etiquetaFechaBandeja(item)
  const hora = item.hora_inicio ? formatHora(item.hora_inicio) : ''
  const cuando = [fecha, hora].filter(Boolean).join(' · ')
  const partes = [servicio, cuando].filter(Boolean)
  if (partes.length) return partes.join(' · ')
  return item.detalle || ''
}

function barraPrioridad(prioridad) {
  if (prioridad === 'Urgente' || prioridad === 'Vence hoy') return 'home-bandeja-bar-urgente'
  return 'home-bandeja-bar-pendiente'
}

function saludoBogota() {
  const hora = Number(
    new Intl.DateTimeFormat('es-CO', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'America/Bogota',
    }).format(new Date()),
  )
  if (hora < 12) return 'Buenos días'
  if (hora < 18) return 'Buenas tardes'
  return 'Buenas noches'
}

function AnilloCumplimiento({ porcentaje }) {
  const valor = Math.max(0, Math.min(100, Number(porcentaje) || 0))
  const radio = 34
  const circ = 2 * Math.PI * radio
  const offset = circ - (valor / 100) * circ
  return (
    <div className="relative h-[88px] w-[88px] shrink-0" data-testid="home-cumplimiento-anillo">
      <svg viewBox="0 0 88 88" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="44" cy="44" r={radio} fill="none" stroke="currentColor" className="text-slate-200 dark:text-slate-700" strokeWidth="8" />
        <circle
          cx="44"
          cy="44"
          r={radio}
          fill="none"
          stroke="#16A34A"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-lg font-extrabold text-[var(--cf-text)]">{Math.round(valor)}%</span>
      </div>
    </div>
  )
}

function EmptyState({ title, hint }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--cf-border)] px-4 py-10 text-center">
      <p className="text-sm font-semibold text-[var(--cf-text)]">{title}</p>
      {hint && <p className="mt-1 text-xs text-[var(--cf-muted)]">{hint}</p>}
    </div>
  )
}

function TimelineItem({ item, destacado, enCurso, onOpen }) {
  const hora = item.hora_inicio ? formatHora(item.hora_inicio) : (item.fecha_evento || '')
  if (destacado) {
    return (
      <div className="relative flex min-w-0 gap-3" data-testid="home-timeline-destacado">
        <div className="w-[4.5rem] shrink-0 pt-3 text-right text-[11px] font-semibold text-[var(--cf-muted)]">
          {hora}
        </div>
        <div className="relative flex flex-col items-center">
          <span className="mt-3 h-3 w-3 rounded-full bg-[#16A34A] ring-4 ring-[#16A34A]/20" />
          <span className="w-px flex-1 bg-[var(--cf-border)]" />
        </div>
        <div className="mb-3 min-w-0 flex-1 rounded-2xl bg-[#14532D] p-4 text-white shadow-[0_12px_28px_-16px_rgba(20,83,45,0.9)]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold tracking-wide">
            <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
            {enCurso ? 'EN CURSO · AHORA' : 'PRÓXIMO'}
          </span>
          <h3 className="mt-2 text-base font-bold leading-snug">
            {item.empresa}{item.tipo_servicio ? ` — ${item.tipo_servicio}` : ''}
          </h3>
          <p className="mt-1 text-xs text-emerald-100">
            {item.hora_inicio ? `${formatHora(item.hora_inicio)}${item.hora_fin ? ` – ${formatHora(item.hora_fin)}` : ''}` : item.fecha_legible}
            {item.ciudad ? ` · ${item.ciudad}` : ''}
            {item.promotor_nombre ? ` · ${item.promotor_nombre}` : ''}
          </p>
          {item.recreadores?.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {item.recreadores.map((r) => (
                <span key={r.id} className="rounded-full bg-white/15 px-2 py-0.5 text-[11px]">{r.nombre}</span>
              ))}
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpen(item)}
              className="rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-[#14532D]"
            >
              Ver evento
            </button>
            {(item.latitud || item.direccion) && (
              <a
                href={buildGoogleMapsUrl({
                  latitud: item.latitud,
                  longitud: item.longitud,
                  direccion: item.direccion || item.lugar,
                  municipio: item.ciudad,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border border-white/30 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Cómo llegar
              </a>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="relative flex min-w-0 gap-3">
      <div className="w-[4.5rem] shrink-0 pt-1 text-right text-[11px] font-semibold text-[var(--cf-muted)]">
        {hora}
      </div>
      <div className="relative flex flex-col items-center">
        <span className={`mt-1.5 h-2.5 w-2.5 rounded-full ${item.fase === 'pasado' ? 'bg-slate-300' : 'bg-[#16A34A]'}`} />
        <span className="w-px flex-1 bg-[var(--cf-border)]" />
      </div>
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="mb-3 min-w-0 flex-1 overflow-hidden rounded-xl border border-[var(--cf-border)] bg-[var(--cf-card)] px-3 py-2.5 text-left hover:bg-[var(--cf-elevated)]"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[var(--cf-text)]">{item.empresa}</p>
            <p className="truncate text-xs text-[var(--cf-muted)]">
              {item.tipo_servicio}
              {item.ciudad ? ` · ${item.ciudad}` : ''}
            </p>
          </div>
          <span className="max-w-[42%] shrink truncate rounded-full border border-[var(--cf-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--cf-muted)]">
            {item.cobertura_label || item.estado_label}
          </span>
        </div>
      </button>
    </div>
  )
}

export default function HomeDashboard({ onNavigate }) {
  const [period, setPeriod] = useState('today')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const cargar = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const { data: payload } = await api.get('/dashboard/home', { params: { period } })
      setData(payload)
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo cargar el inicio'))
    } finally {
      setLoading(false)
    }
  }, [period])

  useEffect(() => { cargar() }, [cargar])

  const saludo = useMemo(() => saludoBogota(), [])
  const ir = (destino) => onNavigate?.(destino || {})

  if (loading && !data) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center" data-testid="home-dashboard">
        <ComfenalcoLoader size="lg" label="Cargando inicio…" sublabel="Preparando tu tablero según tu rol" />
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="px-4 py-8" data-testid="home-dashboard">
        <AlertBanner tone="error" title="No se pudo cargar Inicio" onRetry={cargar}>
          {error}
        </AlertBanner>
      </div>
    )
  }

  const usuario = data?.usuario || {}
  const kpis = data?.kpis || []
  const timeline = data?.timeline || { items: [] }
  const items = timeline.items || []
  const bandeja = data?.bandeja || { total: 0, items: [] }
  const cumplimiento = data?.cumplimiento || { porcentaje: 0, metricas: [] }
  const primaria = data?.accion_primaria
  const destacadoId = timeline.destacado_id
  let mostroSiguiente = false

  return (
    <div className="bg-[var(--cf-bg)] min-h-[calc(100vh-3.5rem)] overflow-x-hidden px-3 sm:px-6 py-4 sm:py-6 pb-32 lg:pb-10" data-testid="home-dashboard">
      <div className="mx-auto w-full max-w-6xl 2xl:max-w-7xl space-y-4">
        <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--cf-muted)]" data-testid="home-fecha-editorial">
              {data?.fecha_editorial}
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--cf-text)]">
              {saludo}, {usuario.nombre_corto || usuario.nombre}
            </h1>
            <p className="mt-1 text-sm text-[var(--cf-muted)]">{data?.subtitulo_operativo || usuario.subtitulo}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-[var(--cf-border)] bg-[var(--cf-card)] p-0.5" data-testid="home-period">
              {PERIODOS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPeriod(p.key)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                    period === p.key
                      ? 'home-period-active bg-[#0B1220] text-white'
                      : 'text-[var(--cf-muted)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {primaria && (
              <button
                type="button"
                onClick={() => ir(primaria.destino)}
                className="inline-flex items-center rounded-md bg-[#16A34A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1A6B3A]"
              >
                {primaria.label}
              </button>
            )}
          </div>
        </header>

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3" data-testid="home-kpis">
          {kpis.map((kpi) => {
            const Icon = KPI_ICONS[kpi.tone] || CalendarDays
            return (
              <button
                key={kpi.id}
                type="button"
                onClick={() => ir(kpi.destino)}
                data-testid={`home-kpi-${kpi.id}`}
                className={`kpi-card relative text-left border border-white/20 rounded-xl p-2.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5 ${KPI_TONES[kpi.tone] || KPI_TONES.blue}`}
              >
                <span className="absolute top-2 right-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-white">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <p className="pr-7 text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-none">{kpi.value}</p>
                <p className="text-[11px] sm:text-xs font-semibold text-white/95 mt-1 leading-tight">
                  <span className="sm:hidden">{kpi.label_corto || kpi.label}</span>
                  <span className="hidden sm:inline">{kpi.label}</span>
                </p>
                {kpi.subtitulo && (
                  <p className="text-[10px] text-white/80 mt-0.5">{kpi.subtitulo}</p>
                )}
              </button>
            )
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] gap-3 sm:gap-4">
          <section className="rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-card)] p-3 sm:p-4" data-testid="home-timeline">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--cf-text)]">{timeline.titulo || 'Agenda · Ahora y siguiente'}</h2>
              <button
                type="button"
                onClick={() => ir({ tab: 'calendario', vista: data?.rol === 'jefe_mercadeo' ? 'dia' : undefined })}
                className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#16A34A]"
              >
                Ver calendario →
              </button>
            </div>
            {!items.length ? (
              <EmptyState title="Sin eventos en este periodo" hint="Cambia a Semana o Mes, o revisa el calendario." />
            ) : (
              <div>
                {items.map((item) => {
                  const destacado = item.id === destacadoId
                  const mostrarSep = !destacado && item.fase !== 'pasado' && destacadoId && !mostroSiguiente && items.findIndex((i) => i.id === item.id) > items.findIndex((i) => i.id === destacadoId)
                  if (mostrarSep) mostroSiguiente = true
                  return (
                    <div key={item.id}>
                      {mostrarSep && (
                        <p className="mb-2 ml-[5.4rem] text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--cf-muted)]">Siguiente</p>
                      )}
                      <TimelineItem
                        item={item}
                        destacado={destacado}
                        enCurso={timeline.en_curso && destacado}
                        onOpen={() => ir({
                          tab: data?.rol === 'cotizador' ? 'cotizaciones' : (data?.rol === 'admin_recreacion' ? 'lista' : 'calendario'),
                        })}
                      />
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <div className="space-y-3 sm:space-y-4">
            <section className="rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-card)] p-3 sm:p-4" data-testid="home-bandeja">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[var(--cf-text)]">Bandeja de pendientes</h2>
                <span className="text-xs font-semibold text-[#D97706]">{bandeja.total || 0} por resolver</span>
              </div>
              {!bandeja.items?.length ? (
                <EmptyState title="Nada pendiente" hint="Cuando haya acciones por resolver aparecerán aquí." />
              ) : (
                <ul className="home-bandeja-lista divide-y divide-[var(--cf-border)] overflow-hidden rounded-xl border border-[var(--cf-border)]" data-testid="home-bandeja-lista">
                  {bandeja.items.map((item) => (
                    <li key={item.id} className="home-bandeja-fila flex min-w-0 items-stretch">
                      <span className={`home-bandeja-bar ${barraPrioridad(item.prioridad)}`} aria-hidden="true" />
                      <div className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[var(--cf-text)]">{item.titulo}</p>
                          <p className="truncate text-xs text-[var(--cf-muted)]">{detalleBandeja(item)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => ir(item.destino)}
                          className="home-bandeja-accion shrink-0"
                        >
                          {item.accion || 'Ver'} →
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-card)] p-3 sm:p-4" data-testid="home-cumplimiento">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[var(--cf-text)]">Cumplimiento del mes</h2>
                {cumplimiento.destino_stats && (
                  <button
                    type="button"
                    onClick={() => ir(cumplimiento.destino_stats)}
                    className="text-xs font-semibold text-[#16A34A]"
                  >
                    Estadísticas →
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4">
                <AnilloCumplimiento porcentaje={cumplimiento.porcentaje} />
                <ul className="min-w-0 flex-1 space-y-1.5">
                  {(cumplimiento.metricas || []).map((m) => (
                    <li key={m.label} className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--cf-muted)]">{m.label}</span>
                      <span className="font-bold tabular-nums text-[var(--cf-text)]">{m.value}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  )
}
