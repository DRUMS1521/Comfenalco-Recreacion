import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react'
import useAuth from '../hooks/useAuth'
import Sidebar from '../components/Sidebar'
import SolicitudModal from '../components/SolicitudModal'
import CalendarView from '../components/CalendarView'
import CalendarAdminView from '../components/CalendarAdminView'
import CalendarRecreadorView from '../components/CalendarRecreadorView'
import EstadoModal from '../components/EstadoModal'
import SolicitudDetailModal from '../components/SolicitudDetailModal'
import FinalizarModal from '../components/FinalizarModal'
import { SkeletonChart, SkeletonList } from '../components/ui/Skeleton'
import EmpresasView from '../components/EmpresasView'
import PromotorDashboard from '../components/PromotorDashboard'
import UsersView from '../components/UsersView'
import HorasExtraRecreadorView from '../components/HorasExtraRecreadorView'
import HorasExtraAdminView from '../components/HorasExtraAdminView'
import api from '../services/api'
import { notify } from '../utils/notify'
import { formatHora } from '../utils/timeFormat'
import WelcomeModal from '../components/WelcomeModal'
import AsistenteChat from '../components/AsistenteChat'
import ComercialApp from '../comercial/ComercialApp'
import ReprogramarModal from '../comercial/ReprogramarModal'
import ReprogramacionPendienteCard from '../comercial/ReprogramacionPendienteCard'
import ReprogramacionReviewModal from '../comercial/ReprogramacionReviewModal'
import { puedeReprogramarSolicitud, rechazoReprogramacionPendiente } from '../comercial/constants'
import { MotivoModal } from '../comercial/ui'
import AlertBanner from '../components/ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'

// Diferidas: el panel de estadísticas y Viáticos no hacen falta en el primer paint.
const StatsPanel = lazy(() => import('../components/StatsPanel'))
const ViaticosView = lazy(() => import('../components/ViaticosView'))
const CotizacionesView = lazy(() => import('../components/CotizacionesView'))
const McpAdminView = lazy(() => import('../components/McpAdminView'))
const McpGuideView = lazy(() => import('../components/McpGuideView'))

const ESTADO_CONFIG = {
  pendiente:       { label: 'Pendiente',    cls: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' },
  programado:      { label: 'Programado',   cls: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]' },
  'por corregir':  { label: 'Por Corregir', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  eliminado:       { label: 'Eliminado',    cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  finalizado:      { label: 'Finalizado',   cls: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]' },
  'reprogramacion por aprobar': { label: 'Reprogramación por aprobar', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  'en reprogramacion comercial': { label: 'En reprogramación comercial', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  'devuelta por recreacion': { label: 'Por Corregir', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
}

function EstadoBadge({ estado }) {
  const cfg = ESTADO_CONFIG[estado] || { label: estado, cls: 'bg-ink-50 text-ink-600 border-ink-200' }
  return (
    <span className={`badge-corp ${cfg.cls}`}>
      {cfg.label}
    </span>
  )
}

const DIAS_ES  = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado']
const MESES_ES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']

function toYMD(d) { return d.toISOString().split('T')[0] }

function puedeFinalizarSol(sol) {
  if (sol.estado !== 'programado') return false
  const ahora = new Date()
  const finEvento = new Date(`${sol.fecha_evento}T${sol.hora_fin}:00`)
  return ahora > finEvento
}

/* ── Card mejorada para admin ── */
function AdminSolicitudCard({ sol, onVerDetalle, onCambiarEstado, onReprogramar }) {
  const asignados = sol.recreadores_asignados?.length ?? 0
  const necesarios = Number(sol.cantidad_recreadores ?? 0)
  const esPorCorregir = sol.estado === 'por corregir'

  const recFill = necesarios > 0 && sol.estado === 'programado'
    ? asignados >= necesarios ? 'full' : 'partial'
    : null

  return (
    <div className={`flex items-stretch group border-l-2 transition-colors
      ${esPorCorregir
        ? 'border-l-orange-400 bg-orange-50/40'
        : 'border-l-transparent hover:border-l-primary-300'
      }`}>
      <button
        onClick={() => onVerDetalle(sol)}
        className="flex-1 text-left px-4 sm:px-5 py-3 hover:bg-primary-50/30 transition-colors duration-150 flex items-start gap-3"
      >
        {/* Dot de estado */}
        <div className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
          sol.estado === 'pendiente'    ? 'bg-yellow-400' :
          sol.estado === 'programado'   ? 'bg-blue-400' :
          sol.estado === 'por corregir' ? 'bg-orange-400' :
          sol.estado === 'finalizado'   ? 'bg-emerald-500' :
          sol.estado === 'reprogramacion por aprobar' ? 'bg-[#16A34A]' :
          'bg-red-300'
        }`} />

        <div className="flex-1 min-w-0">
          {/* Empresa + badge */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-ink-800 text-sm">{sol.empresa}</span>
            <EstadoBadge estado={sol.estado} />
            {esPorCorregir && (
              <span className="text-[10px] font-semibold uppercase tracking-wide text-orange-800 border-l-2 border-orange-500 bg-orange-50 px-1.5 py-0.5">
                Requiere atención
              </span>
            )}
          </div>

          {/* Detalles */}
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
            <span className="text-ink-500 text-xs flex items-center gap-1">
              <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              {sol.fecha_evento} · {formatHora(sol.hora_inicio)}{sol.hora_fin ? `–${formatHora(sol.hora_fin)}` : ''}
            </span>
            <span className="text-ink-400 text-xs">{sol.ciudad} · {sol.tipo_servicio}</span>
          </div>

          {esPorCorregir && (sol.motivo_devolucion || sol.motivo_congelacion) && (
            <p className="text-xs text-orange-800 mt-1.5">
              Motivo: {sol.motivo_devolucion || sol.motivo_congelacion}
            </p>
          )}

          {/* Recreadores fill */}
          {necesarios > 0 && (
            <div className="flex items-center gap-1.5 mt-1.5">
              <svg className="w-3 h-3 text-ink-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <span className={`text-xs font-semibold ${
                recFill === 'full'    ? 'text-emerald-600' :
                recFill === 'partial' ? 'text-orange-500' :
                'text-ink-400'
              }`}>
                {asignados}/{necesarios} recreador{necesarios !== 1 ? 'es' : ''}
              </span>
              {/* Pills de avatares */}
              {sol.recreadores_asignados?.length > 0 && (
                <div className="flex -space-x-1">
                  {sol.recreadores_asignados.slice(0, 3).map((r) => (
                    <div key={r.id}
                      title={r.full_name || r.username}
                      className="w-4 h-4 rounded-full bg-primary-100 border border-white flex items-center justify-center shrink-0">
                      <span className="text-[8px] font-bold text-primary-700">
                        {(r.full_name || r.username).charAt(0).toUpperCase()}
                      </span>
                    </div>
                  ))}
                  {sol.recreadores_asignados.length > 3 && (
                    <div className="w-4 h-4 rounded-full bg-ink-200 border border-white flex items-center justify-center shrink-0">
                      <span className="text-[8px] font-bold text-ink-500">+{sol.recreadores_asignados.length - 3}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </button>

      {puedeReprogramarSolicitud(sol) && onReprogramar && (
        <button
          onClick={() => onReprogramar(sol)}
          title="Reprogramar"
          className="px-3 flex items-center text-[11px] font-semibold uppercase tracking-wide text-primary-800 hover:bg-primary-50 transition-colors"
        >
          Reprogramar
        </button>
      )}

      {/* Acción rápida cambiar estado */}
      {!rechazoReprogramacionPendiente(sol) && (
      <button
        onClick={() => onCambiarEstado(sol)}
        title="Cambiar estado"
        className="px-3.5 flex items-center text-ink-300 hover:text-primary-500 hover:bg-primary-50 transition-colors duration-150 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
        </svg>
      </button>
      )}
    </div>
  )
}

/* ── Card para recreador/empresa ── */
function SolicitudCard({ sol, isAdmin, onVerDetalle, onCambiarEstado, onFinalizar }) {
  return (
    <div className={`flex items-stretch divide-x divide-ink-100 ${sol.estado === 'eliminado' ? 'opacity-40' : ''}`}>
      <button
        onClick={() => onVerDetalle(sol)}
        className="flex-1 text-left px-4 sm:px-5 py-3 hover:bg-primary-50/40 transition-colors duration-150 flex items-start gap-3"
      >
        <div className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
          sol.estado === 'pendiente'    ? 'bg-yellow-400' :
          sol.estado === 'programado'   ? 'bg-blue-400' :
          sol.estado === 'por corregir' ? 'bg-orange-400' :
          sol.estado === 'finalizado'   ? 'bg-emerald-500' :
          sol.estado === 'reprogramacion por aprobar' ? 'bg-[#16A34A]' :
          'bg-red-300'
        }`} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-ink-800 text-sm">{sol.empresa}</span>
            <EstadoBadge estado={sol.estado} />
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
            <span className="text-ink-500 text-xs flex items-center gap-1">
              <svg className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              {sol.fecha_evento} · {formatHora(sol.hora_inicio)}{sol.hora_fin ? `–${formatHora(sol.hora_fin)}` : ''}
            </span>
            <span className="text-ink-500 text-xs">{sol.ciudad} · {sol.tipo_servicio}</span>
            <span className="text-ink-400 text-xs">{sol.cantidad_recreadores} recreador{sol.cantidad_recreadores !== 1 ? 'es' : ''}</span>
          </div>
        </div>
      </button>

      {isAdmin && (
        <button onClick={() => onCambiarEstado(sol)} title="Cambiar estado"
          className="px-3 text-ink-300 hover:text-orange-500 hover:bg-orange-50 transition">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
          </svg>
        </button>
      )}

      {!isAdmin && onFinalizar && puedeFinalizarSol(sol) && (
        <button onClick={(e) => { e.stopPropagation(); onFinalizar(sol) }} title="Finalizar actividad"
          className="px-3 text-emerald-500 hover:text-emerald-600 hover:bg-emerald-50 transition">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </button>
      )}
    </div>
  )
}

const PAGE_SIZE_DEFAULT = 20
const PAGE_SIZES = [20, 50, 100]

function paginasConElipsis(page, totalPages) {
  if (totalPages <= 0) return []
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
  const visibles = new Set([1, totalPages, page, page - 1, page + 1])
  if (page <= 3) {
    visibles.add(2)
    visibles.add(3)
    visibles.add(4)
  }
  if (page >= totalPages - 2) {
    visibles.add(totalPages - 1)
    visibles.add(totalPages - 2)
    visibles.add(totalPages - 3)
  }
  const nums = [...visibles].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b)
  const out = []
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push('…')
    out.push(n)
  })
  return out
}

export default function DashboardPage() {
  const { user } = useAuth()
  const [showSolicitudModal, setShowSolicitudModal] = useState(false)
  // Dataset completo: solo lo usan los calendarios y las vistas por día (se carga
  // bajo demanda). El listado del admin usa paginación en servidor.
  const [solicitudes, setSolicitudes] = useState([])
  // Página actual del listado (admin) resuelta en el servidor
  const [pagina, setPagina] = useState({ items: [], total: 0, page: 1, page_size: PAGE_SIZE_DEFAULT, pages: 0, total_pages: 0 })
  // Contadores por estado resueltos con GROUP BY en el servidor
  const [resumen, setResumen] = useState({ total: 0, por_estado: {}, finalizadas_semana: 0 })
  const listaRef = useRef(null)
  const primeraCarga = useRef(true)
  const [eventosHoy, setEventosHoy] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState(null)
  // Un usuario solo de cotizaciones entra directo a su módulo
  const [tab, setTab] = useState(() =>
    (user?.is_cotizador && !user?.is_admin && !user?.is_promotor && !user?.is_recreador)
      ? 'cotizaciones'
      : 'lista'
  )
  const [calView, setCalView] = useState('semana')
  const [estadoTarget, setEstadoTarget] = useState(null)
  const [detailTarget, setDetailTarget] = useState(null)
  const [finalizarTarget, setFinalizarTarget] = useState(null)
  const [recreadores, setRecreadores] = useState([])
  const [diaSeleccionado, setDiaSeleccionado] = useState(() => toYMD(new Date()))
  const [filtroEstado, setFiltroEstado] = useState('pendiente')
  const [showWelcome, setShowWelcome] = useState(false)

  // Admin list controls
  const [search, setSearch] = useState('')
  const [searchDebounced, setSearchDebounced] = useState('')
  const [sortDir, setSortDir] = useState('asc')   // 'asc' | 'desc' por fecha_evento
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE_DEFAULT)
  const [tipoSolicitud, setTipoSolicitud] = useState('todas')
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')
  const [cargandoPagina, setCargandoPagina] = useState(false)
  // El descarte del aviso de hoy se recuerda durante la sesión (antes volvía a
  // aparecer en cada recarga).
  const [dismissedHoy, setDismissedHoy] = useState(
    () => sessionStorage.getItem('hoyDismissed') === '1'
  )
  // El backend oculta por defecto las solicitudes administrativas (ruido de la
  // migración del cronograma). Este interruptor las vuelve a mostrar.
  const [incluirAdmin, setIncluirAdmin] = useState(false)
  const [reprogramaciones, setReprogramaciones] = useState([])
  const [rechazoReprog, setRechazoReprog] = useState(null)
  const [reprogramarTarget, setReprogramarTarget] = useState(null)
  const [revisionReprog, setRevisionReprog] = useState(null)

  const isRecreador = user?.is_recreador
  const isAdmin = user?.is_admin
  const isPromotor = user?.is_promotor
  const isSuperAdmin = user?.is_super_admin
  const isCotizador = user?.is_cotizador

  // Fecha de hoy estable durante la sesión (evita recrear los callbacks en cada render)
  const hoy = useMemo(() => toYMD(new Date()), [])

  /** Contadores por estado, calculados en el servidor. */
  const fetchResumen = useCallback(async () => {
    try {
      const { data } = await api.get('/solicitudes/resumen', {
        params: { incluir_administrativo: incluirAdmin },
      })
      setResumen(data)
    } catch (e) {
      console.error(e)
    }
  }, [incluirAdmin])

  /** Página del listado del admin: filtra, cuenta y ordena en el servidor. */
  const fetchPagina = useCallback(async () => {
    if (primeraCarga.current) setLoading(true)
    else setCargandoPagina(true)
    try {
      const params = {
        page, page_size: pageSize, sort_dir: sortDir,
        orden: sortDir === 'desc' ? 'fecha_desc' : 'fecha_asc',
        incluir_administrativo: incluirAdmin,
        incluir_administrativas: incluirAdmin,
        tipo_solicitud: tipoSolicitud,
      }
      if (tipoSolicitud === 'todas') {
        if (filtroEstado) params.estado = filtroEstado
        else params.estado = 'todas'
      } else {
        params.estado = 'todas'
      }
      if (searchDebounced) params.q = searchDebounced
      if (fechaDesde) params.fecha_desde = fechaDesde
      if (fechaHasta) params.fecha_hasta = fechaHasta
      const { data } = await api.get('/solicitudes/paginadas', { params })
      setPagina(data)
      if (data.kpis) {
        setResumen((prev) => ({
          ...prev,
          pendientes: data.kpis.pendientes,
          programadas: data.kpis.programadas,
          por_corregir: data.kpis.por_corregir,
          finalizadas_semana: data.kpis.finalizadas_semana,
          finalizadas_total: data.kpis.finalizadas_total,
          administrativas: data.kpis.administrativas,
          reprogramaciones_por_aprobar: data.kpis.reprogramaciones_por_aprobar,
          por_estado: {
            ...(prev.por_estado || {}),
            pendiente: data.kpis.pendientes,
            programado: data.kpis.programadas,
            'por corregir': data.kpis.por_corregir,
            finalizado: data.kpis.finalizadas_total,
            'reprogramacion por aprobar': data.kpis.reprogramaciones_por_aprobar,
          },
        }))
      }
      setErrorCarga(null)
    } catch (e) {
      setErrorCarga(getErrorMessage(e, 'No se pudieron cargar las solicitudes'))
    } finally {
      primeraCarga.current = false
      setLoading(false)
      setCargandoPagina(false)
    }
  }, [page, pageSize, filtroEstado, searchDebounced, sortDir, incluirAdmin, tipoSolicitud, fechaDesde, fechaHasta])

  /** Lista completa bajo demanda (calendarios, vistas por día, recreador/promotor). */
  const fetchListaCompleta = useCallback(async (force = false) => {
    if (!force && solicitudes.length) return
    try {
      const { data } = await api.get('/solicitudes/', {
        params: { incluir_administrativo: incluirAdmin },
      })
      setSolicitudes(data)
      setErrorCarga(null)
    } catch (e) {
      setErrorCarga(getErrorMessage(e, 'No se pudieron cargar las solicitudes'))
    }
  }, [solicitudes.length, incluirAdmin])

  const fetchReprogramaciones = useCallback(async () => {
    if (!isAdmin) return
    try {
      const { data } = await api.get('/solicitudes/reprogramaciones')
      setReprogramaciones(data || [])
    } catch (e) {
      console.error(e)
    }
  }, [isAdmin])

  /** Actividades programadas para hoy (banner del admin). */
  const fetchEventosHoy = useCallback(async () => {
    if (!isAdmin) return
    try {
      const { data } = await api.get('/solicitudes/', {
        params: {
          fecha_desde: hoy, fecha_hasta: hoy, estado: 'programado',
          incluir_administrativo: incluirAdmin,
        },
      })
      setEventosHoy(data)
    } catch (e) {
      console.error(e)
    }
  }, [isAdmin, hoy, incluirAdmin])

  /** Recarga lo que el usuario está viendo ahora mismo. */
  const refrescar = useCallback(async () => {
    if (isAdmin) {
      await Promise.all([fetchPagina(), fetchResumen(), fetchReprogramaciones()])
      fetchEventosHoy()
    } else {
      await fetchListaCompleta(true)
    }
  }, [isAdmin, fetchPagina, fetchResumen, fetchEventosHoy, fetchListaCompleta, fetchReprogramaciones])

  useEffect(() => { fetchResumen() }, [fetchResumen])
  useEffect(() => { fetchReprogramaciones() }, [fetchReprogramaciones])

  // El admin pagina en el servidor; el resto de roles usan su lista completa
  // (los recreadores solo ven sus asignaciones, un conjunto pequeño).
  useEffect(() => {
    if (isAdmin) {
      fetchPagina()
    } else {
      // El resto de roles usan su lista completa: al terminar se apaga el spinner
      fetchListaCompleta().then(() => setLoading(false))
    }
  }, [isAdmin, fetchPagina, fetchListaCompleta])

  useEffect(() => { if (tab === 'lista') fetchEventosHoy() }, [tab, fetchEventosHoy])

  useEffect(() => {
    if (!sessionStorage.getItem('welcomeShown')) {
      sessionStorage.setItem('welcomeShown', '1')
      setShowWelcome(true)
    }
  }, [])

  useEffect(() => {
    if (user?.is_admin) {
      api.get('/auth/recreadores').then(({ data }) => setRecreadores(data)).catch(() => {})
    }
  }, [user?.is_admin])

  // Reset page cuando cambia filtro, búsqueda, tipo, fechas, tamaño u orden
  useEffect(() => { setPage(1) }, [filtroEstado, searchDebounced, sortDir, tipoSolicitud, fechaDesde, fechaHasta, pageSize, incluirAdmin])

  const irAPagina = (siguiente) => {
    setPage(siguiente)
    listaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const hayFiltrosActivos = Boolean(
    search || tipoSolicitud !== 'todas' || fechaDesde || fechaHasta || (filtroEstado && filtroEstado !== 'pendiente')
  )

  const limpiarFiltros = () => {
    setSearch('')
    setSearchDebounced('')
    setTipoSolicitud('todas')
    setFechaDesde('')
    setFechaHasta('')
    setFiltroEstado('pendiente')
    setSortDir('asc')
    setPage(1)
  }

  const aplicarEstado = (estado) => {
    setTipoSolicitud('todas')
    setFiltroEstado(estado === 'todas' ? null : estado)
  }

  // La búsqueda se envía al servidor con un pequeño retardo (evita una petición por tecla)
  useEffect(() => {
    const t = setTimeout(() => setSearchDebounced(search), 300)
    return () => clearTimeout(t)
  }, [search])

  const handleEstadoChange = async (id, estado, recreadorIds = null, tipoHoraExtra = null, horasExtra = null, motivo = null) => {
    try {
      const body = { estado }
      if (recreadorIds?.length) body.recreador_ids = recreadorIds
      if (tipoHoraExtra) body.tipo_hora_extra = tipoHoraExtra
      // Clasificación del exceso por recreador: [{recreador_id, tipo, horas}]
      if (horasExtra?.length) body.horas_extra = horasExtra
      if (motivo) body.motivo = motivo
      await api.patch(`/solicitudes/${id}/estado`, body)
      // El cambio puede sacar la fila del filtro actual: se recarga desde el servidor
      await refrescar()
      notify.success(`Estado actualizado: ${ESTADO_CONFIG[estado]?.label || estado}`)
    } catch (err) {
      notify.apiError(err, 'No se pudo actualizar el estado')
    }
  }

  const handleFinalizar = async (id, observacion) => {
    try {
      await api.patch(`/solicitudes/${id}/finalizar`, { observacion })
      setFinalizarTarget(null)
      await refrescar()
      notify.success('Actividad marcada como finalizada')
    } catch (err) {
      notify.apiError(err, 'No se pudo finalizar la actividad')
    }
  }

  const greeting = () => {
    const h = new Date().getHours()
    if (h < 12) return 'Buenos días'
    if (h < 18) return 'Buenas tardes'
    return 'Buenas noches'
  }

  // Contadores para el admin: vienen del servidor (GROUP BY), no de la lista completa.
  const conteo = (estado) => resumen.por_estado?.[estado] || 0

  const ADMIN_STATS = [
    {
      estado: 'pendiente',
      label: 'Pendientes',
      value: conteo('pendiente'),
      inactiveCls: 'bg-white border-[#E5E7EB] text-[#4B5563] hover:border-[#FDE68A] shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
      activeCls:   'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]',
      iconBgInactive: 'bg-[#FFFBEB] text-[#B45309]',
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
    {
      estado: 'programado',
      label: 'Programadas',
      value: conteo('programado'),
      inactiveCls: 'bg-white border-[#E5E7EB] text-[#4B5563] hover:border-[#BBF7D0] shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
      activeCls:   'bg-[#ECFDF5] border-[#BBF7D0] text-[#166534]',
      iconBgInactive: 'bg-[#ECFDF5] text-[#166534]',
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      estado: 'por corregir',
      label: 'Por Corregir',
      value: conteo('por corregir'),
      inactiveCls: 'bg-white border-[#E5E7EB] text-[#4B5563] hover:border-[#FECACA] shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
      activeCls:   'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
      iconBgInactive: 'bg-[#FEF2F2] text-[#B91C1C]',
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      ),
    },
    {
      estado: 'finalizado',
      label: 'Finalizadas esta semana',
      labelCorto: 'Finalizadas',
      value: resumen.finalizadas_semana || 0,
      total: conteo('finalizado'),
      inactiveCls: 'bg-white border-[#E5E7EB] text-[#4B5563] hover:border-[#BBF7D0] shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
      activeCls:   'bg-[#ECFDF5] border-[#BBF7D0] text-[#166534]',
      iconBgInactive: 'bg-[#ECFDF5] text-[#166534]',
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
  ]

  const statsRecreador = [
    { label: 'Asignadas', value: solicitudes.length, dot: 'bg-blue-400' },
    { label: 'Próximas',  value: solicitudes.filter((s) => s.fecha_evento >= hoy).length, dot: 'bg-green-400' },
  ]

  // El admin ya no filtra, ordena ni pagina en el navegador: la página y el total
  // vienen resueltos por el servidor.
  const solicitudesFiltradas = pagina.items
  const totalPages = pagina.total_pages ?? pagina.pages ?? 0
  const paginadas = pagina.items
  const totalResultados = pagina.total
  const mostrandoDesde = totalResultados === 0 ? 0 : (pagina.page - 1) * pagina.page_size + 1
  const mostrandoHasta = Math.min(pagina.page * pagina.page_size, totalResultados)

  const PAGE_TITLES = {
    lista:        isRecreador ? 'Mis Asignaciones' : isPromotor ? 'Mis Solicitudes' : 'Solicitudes',
    calendario:   'Calendario',
    estadisticas: 'Estadísticas',
    empresas:     'Empresas',
    usuarios:     'Gestión de Usuarios',
    'horas-extra': isRecreador ? 'Mis Horas Extras' : 'Horas Extras y Recargos',
    viaticos:     'Mis Viáticos',
    cotizaciones: 'Cotizaciones',
    'mcp-admin':  'MCP / IA',
    'mcp-guia':   'Conectar mi IA',
  }

  const esComercial = user?.is_jefe_mercadeo || user?.is_gestor
    || user?.cargo === 'Jefe de Mercadeo' || user?.cargo === 'Gestor Comercial'
    || (user?.is_promotor && user?.cargo !== 'Gestor Comercial')
  if (esComercial) return <ComercialApp />

  return (
    <div className="flex min-h-screen bg-ink-50">
      <Sidebar
        tab={tab}
        setTab={setTab}
        isAdmin={isAdmin}
        isRecreador={isRecreador}
        isPromotor={isPromotor}
        isSuperAdmin={isSuperAdmin}
        isCotizador={isCotizador}
        badgeCount={isAdmin ? conteo('programado') : solicitudes.filter((s) => s.estado === 'programado').length}
        onNuevaSolicitud={() => setShowSolicitudModal(true)}
      />

      {/* min-w-0: sin esto el contenido no puede encogerse y la página
          desbordaba a lo ancho en móvil (969-1216 px en una pantalla de 390) */}
      <div className="flex-1 min-w-0 ml-0 pt-14 lg:ml-[72px] lg:pt-0">
        <main className={`${tab === 'empresas' ? 'max-w-[1600px]' : (tab === 'estadisticas' || tab === 'mcp-admin' || tab === 'mcp-guia' || tab === 'usuarios') ? 'max-w-none' : 'max-w-6xl 2xl:max-w-7xl'} mx-auto ${(tab === 'estadisticas' || tab === 'mcp-admin' || tab === 'mcp-guia' || tab === 'usuarios') ? 'px-0 py-0' : 'px-4 sm:px-6 py-6 sm:py-8'} space-y-5`}>

          {/* Header de página */}
          {tab !== 'empresas' && tab !== 'estadisticas' && tab !== 'mcp-admin' && tab !== 'mcp-guia' && tab !== 'usuarios' && (
          <div className="flex items-center justify-between">
            <div>
              <p className="text-ink-400 text-sm">{greeting()}, {user?.full_name?.split(' ')[0] || user?.username}</p>
              <h1 className="text-2xl font-bold text-ink-900 mt-0.5">{PAGE_TITLES[tab]}</h1>
            </div>
            <button
              onClick={refrescar}
              className="btn-ghost text-xs uppercase tracking-wider font-semibold px-3 py-1.5"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Actualizar
            </button>
          </div>
          )}

          {/* KPIs de solicitudes: solo en la vista de Solicitudes */}
          {tab === 'lista' && !isPromotor && (
            isAdmin ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {ADMIN_STATS.map((s) => {
                  const activo = tipoSolicitud === 'todas' && filtroEstado === s.estado
                  return (
                    <button
                      key={s.estado}
                      onClick={() => aplicarEstado(s.estado)}
                      className={`relative text-left rounded-md border p-4 flex items-center gap-3
                        transition-colors duration-150
                        ${activo ? s.activeCls : s.inactiveCls}`}
                    >
                      <div className={`hidden sm:flex w-8 h-8 rounded-md items-center justify-center shrink-0 ${s.iconBgInactive}`}>
                        {s.icon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xl sm:text-2xl font-bold leading-none">
                          {s.value}
                        </p>
                        <p className="text-[11px] sm:text-xs mt-0.5 leading-tight opacity-80">
                          <span className="sm:hidden">{s.labelCorto || s.label}</span>
                          <span className="hidden sm:inline">{s.label}</span>
                        </p>
                        {s.total !== undefined && (
                          <p className="text-[10px] mt-0.5 opacity-50 leading-tight">
                            {s.total} en total
                          </p>
                        )}
                      </div>
                      {s.estado === 'por corregir' && s.value > 0 && !activo && (
                        <span className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-orange-600 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                          {s.value}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {statsRecreador.map((s) => (
                  <div key={s.label} className="card-corp p-4 flex items-center gap-3">
                    <span className={`w-2 h-8 rounded-sm shrink-0 ${s.dot}`} />
                    <div>
                      <p className="text-2xl font-bold text-ink-800 leading-none">{s.value}</p>
                      <p className="text-xs text-ink-400 mt-0.5">{s.label}</p>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {/* Banner: Eventos de hoy (solo admin, tab lista) */}
          {isAdmin && tab === 'lista' && eventosHoy.length > 0 && !dismissedHoy && (
            <div className="view-enter bg-[#111827] border-l-2 border-[#16A34A] rounded-md px-4 py-2.5 flex items-center gap-3">
              <div className="hidden sm:flex w-8 h-8 bg-white/10 rounded-md items-center justify-center shrink-0">
                <svg className="w-4 h-4 text-[#16A34A]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white font-semibold text-sm">
                  {eventosHoy.length === 1
                    ? '1 actividad programada para hoy'
                    : `${eventosHoy.length} actividades programadas para hoy`}
                </p>
                {/* Solo las tres primeras empresas: con 27 actividades el listado
                    completo ocupaba una pantalla entera en móvil. */}
                <p className="text-ink-300 text-xs mt-0.5 truncate">
                  {eventosHoy.slice(0, 3).map((s) => s.empresa).join(' · ')}
                  {eventosHoy.length > 3 && (
                    <span className="text-ink-400"> y {eventosHoy.length - 3} más</span>
                  )}
                </p>
              </div>
              <button
                onClick={() => aplicarEstado('programado')}
                className="shrink-0 text-xs font-semibold uppercase tracking-wider text-white bg-[#1A6B3A] hover:bg-[#14532D] px-3.5 py-2 rounded-md transition-colors"
              >
                Ver
              </button>
              <button
                onClick={() => { setDismissedHoy(true); sessionStorage.setItem('hoyDismissed', '1') }}
                className="text-ink-400 hover:text-white transition-colors p-2.5 sm:p-1 rounded"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}

          {errorCarga && (
            <AlertBanner tone="error" title="No se pudieron cargar las solicitudes" onRetry={refrescar}>
              {errorCarga}
            </AlertBanner>
          )}

          {/* Contenido principal */}
          {tab === 'empresas' && isAdmin ? (
            <div className="view-enter"><EmpresasView /></div>
          ) : tab === 'mcp-admin' && isSuperAdmin ? (
            <div className="view-enter">
              <Suspense fallback={<div className="p-6"><SkeletonList rows={6} /></div>}>
                <McpAdminView />
              </Suspense>
            </div>
          ) : tab === 'mcp-guia' ? (
            <div className="view-enter">
              <Suspense fallback={<div className="p-6"><SkeletonList rows={6} /></div>}>
                <McpGuideView />
              </Suspense>
            </div>
          ) : (
          <div ref={listaRef} className="card-corp overflow-hidden bg-white border-[#E5E7EB]">

            {/* Tab: Lista */}
            {tab === 'lista' && (
              <>
                {isPromotor ? (
                  <div className="p-4 sm:p-6">
                    <PromotorDashboard />
                  </div>
                ) : isAdmin ? (
                  /* ───── Vista Admin ───── */
                  <>
                    {/* Toolbar: tipo + búsqueda + fechas + sort */}
                    <div className="px-4 sm:px-5 py-3 border-b border-[#E5E7EB] bg-white space-y-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        {[
                          { key: 'todas', label: 'Solicitudes' },
                          { key: 'por_programar', label: 'Por programar' },
                          { key: 'por_reprogramar', label: 'Por reprogramar' },
                        ].map((chip) => {
                          const activo = tipoSolicitud === chip.key
                          return (
                            <button
                              key={chip.key}
                              type="button"
                              onClick={() => {
                                setTipoSolicitud(chip.key)
                                if (chip.key === 'todas' && !filtroEstado) {
                                  setFiltroEstado('pendiente')
                                }
                                // Evita 0 resultados si la tarjeta KPI contradice la cola
                                if (chip.key === 'por_programar' && filtroEstado && filtroEstado !== 'pendiente') {
                                  setFiltroEstado(null)
                                }
                                if (chip.key === 'por_reprogramar' && filtroEstado) {
                                  setFiltroEstado(null)
                                }
                              }}
                              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                                activo
                                  ? 'bg-[#111827] text-white border-[#111827]'
                                  : 'bg-white text-ink-600 border-[#E5E7EB] hover:border-[#1A6B3A] hover:text-[#1A6B3A]'
                              }`}
                            >
                              {chip.label}
                            </button>
                          )
                        })}
                        {hayFiltrosActivos && (
                          <button
                            type="button"
                            onClick={limpiarFiltros}
                            className="ml-auto text-xs font-semibold text-[#1A6B3A] hover:underline"
                          >
                            Limpiar filtros
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                        <div className="relative flex-1 min-w-[160px]">
                          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-300"
                            fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                          </svg>
                          <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Buscar empresa, ciudad, servicio..."
                            className="field-input pl-8 py-2.5 sm:py-2 text-xs bg-white border-[#E5E7EB]"
                          />
                          {search && (
                            <button onClick={() => setSearch('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-300 hover:text-ink-600">
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 w-full sm:w-auto">
                          <input
                            type="date"
                            value={fechaDesde}
                            onChange={(e) => setFechaDesde(e.target.value)}
                            aria-label="Fecha desde"
                            className="field-input py-2 text-xs bg-white border-[#E5E7EB] flex-1 sm:flex-none sm:w-[9.5rem] min-w-0"
                          />
                          <span className="text-ink-300 text-xs shrink-0">–</span>
                          <input
                            type="date"
                            value={fechaHasta}
                            onChange={(e) => setFechaHasta(e.target.value)}
                            aria-label="Fecha hasta"
                            className="field-input py-2 text-xs bg-white border-[#E5E7EB] flex-1 sm:flex-none sm:w-[9.5rem] min-w-0"
                          />
                        </div>

                        {tipoSolicitud === 'todas' && (
                          <label className="flex items-center gap-1.5 text-xs text-ink-500 shrink-0">
                            <span className="hidden sm:inline">Estado</span>
                            <select
                              value={filtroEstado || 'todas'}
                              onChange={(e) => aplicarEstado(e.target.value)}
                              aria-label="Filtrar por estado"
                              className="field-input py-2 text-xs bg-white border-[#E5E7EB] w-auto min-w-[11rem]"
                            >
                              <option value="pendiente">Pendientes por aprobar</option>
                              <option value="programado">Pendientes de ejecutar</option>
                              <option value="finalizado">Finalizadas</option>
                              <option value="por corregir">Por corregir</option>
                              <option value="todas">Todas</option>
                            </select>
                          </label>
                        )}

                        <label className="flex items-center gap-1.5 text-xs text-ink-500 shrink-0">
                          <span className="hidden sm:inline">Orden</span>
                          <select
                            value={sortDir}
                            onChange={(e) => setSortDir(e.target.value)}
                            aria-label="Ordenar por fecha"
                            className="field-input py-2 text-xs bg-white border-[#E5E7EB] w-auto min-w-[11.5rem]"
                          >
                            <option value="asc">Más antigua primero</option>
                            <option value="desc">Más reciente primero</option>
                          </select>
                        </label>

                        {resumen.administrativas > 0 && (
                          <label
                            className="flex items-center gap-2 text-xs text-ink-500 shrink-0 cursor-pointer select-none py-2 sm:py-0"
                            title="Las tareas administrativas del cronograma migrado se ocultan por defecto"
                          >
                            <input
                              type="checkbox"
                              checked={incluirAdmin}
                              onChange={(e) => setIncluirAdmin(e.target.checked)}
                              className="accent-primary-800 w-4 h-4 shrink-0"
                            />
                            Incluir administrativas
                            <span className="text-ink-400">({resumen.administrativas})</span>
                          </label>
                        )}

                      </div>
                    </div>

                    {loading ? (
                      <SkeletonList rows={6} />
                    ) : solicitudesFiltradas.length === 0 ? (
                      <div className="text-center py-14 px-4">
                        <div className="w-11 h-11 mx-auto mb-3 rounded-md border border-ink-200 flex items-center justify-center text-ink-300">
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                              d={search
                                ? 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z'
                                : 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z'} />
                          </svg>
                        </div>
                        <p className="text-sm font-medium text-ink-600">
                          {search
                            ? `Sin resultados para "${search}"`
                            : filtroEstado === 'pendiente'
                              ? 'Sin solicitudes pendientes'
                              : 'No hay solicitudes con estos filtros'}
                        </p>
                        <p className="text-xs text-ink-400 mt-1">
                          {search ? 'Intenta con otro término' : 'Prueba otro filtro o elige Todas en el selector de estado'}
                        </p>
                      </div>
                    ) : (
                      <div className={`transition-opacity duration-150 ${cargandoPagina ? 'opacity-60' : 'opacity-100'} ${
                        tipoSolicitud === 'por_reprogramar' ? 'p-3 sm:p-4 space-y-2 bg-[#F8FAFC]' : 'divide-y divide-ink-100'
                      }`}>
                        {paginadas.map((sol) => (
                          tipoSolicitud === 'por_reprogramar' && sol.estado === 'reprogramacion por aprobar' ? (
                            <ReprogramacionPendienteCard
                              key={sol.id}
                              solicitud={sol}
                              onRevisar={setRevisionReprog}
                              onRechazar={setRechazoReprog}
                            />
                          ) : (
                            <AdminSolicitudCard
                              key={sol.id}
                              sol={sol}
                              onVerDetalle={setDetailTarget}
                              onCambiarEstado={setEstadoTarget}
                              onReprogramar={setReprogramarTarget}
                            />
                          )
                        ))}
                      </div>
                    )}

                    {!loading && (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-4 sm:px-5 py-3 border-t border-[#E5E7EB] bg-white">
                        <div className="flex items-center gap-3 flex-wrap">
                          <span className="text-xs text-ink-500">
                            {totalResultados === 0
                              ? '0 resultados'
                              : `Mostrando ${mostrandoDesde}–${mostrandoHasta} de ${totalResultados} resultados`}
                          </span>
                          <label className="flex items-center gap-1.5 text-xs text-ink-500">
                            <select
                              value={pageSize}
                              onChange={(e) => setPageSize(Number(e.target.value))}
                              className="field-input py-1.5 text-xs bg-white border-[#E5E7EB] w-auto"
                            >
                              {PAGE_SIZES.map((n) => (
                                <option key={n} value={n}>{n} por página</option>
                              ))}
                            </select>
                          </label>
                          {cargandoPagina && (
                            <span className="text-[11px] text-ink-400">Actualizando…</span>
                          )}
                        </div>
                        {totalPages > 1 && (
                          <div className="flex items-center justify-center gap-1 flex-wrap">
                            <button
                              type="button"
                              onClick={() => irAPagina(Math.max(1, page - 1))}
                              disabled={page === 1}
                              className="px-2.5 py-1.5 rounded-md text-xs font-semibold text-ink-500 hover:text-ink-800 hover:bg-ink-100 disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              ‹ Anterior
                            </button>
                            {paginasConElipsis(page, totalPages).map((p, idx) => (
                              p === '…' ? (
                                <span key={`e-${idx}`} className="px-1 text-ink-400 text-xs">…</span>
                              ) : (
                                <button
                                  key={p}
                                  type="button"
                                  onClick={() => irAPagina(p)}
                                  className={`min-w-8 h-8 sm:min-w-7 sm:h-7 px-1.5 rounded-md text-xs font-semibold transition-colors ${
                                    p === page
                                      ? 'bg-[#111827] text-white'
                                      : 'text-ink-500 hover:bg-ink-100'
                                  }`}
                                >
                                  {p}
                                </button>
                              )
                            ))}
                            <button
                              type="button"
                              onClick={() => irAPagina(Math.min(totalPages, page + 1))}
                              disabled={page === totalPages}
                              className="px-2.5 py-1.5 rounded-md text-xs font-semibold text-ink-500 hover:text-ink-800 hover:bg-ink-100 disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              Siguiente ›
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : loading ? (
                  <SkeletonList rows={6} />
                ) : isRecreador ? (
                  /* ───── Vista Recreador por día ───── */
                  (() => {
                    const diaDate = new Date(diaSeleccionado + 'T12:00:00')
                    const esHoy = diaSeleccionado === hoy
                    const labelDia = `${DIAS_ES[diaDate.getDay()]} ${diaDate.getDate()} de ${MESES_ES[diaDate.getMonth()]} ${diaDate.getFullYear()}`

                    const prevDia = () => {
                      const d = new Date(diaSeleccionado + 'T12:00:00')
                      d.setDate(d.getDate() - 1)
                      setDiaSeleccionado(toYMD(d))
                    }
                    const nextDia = () => {
                      const d = new Date(diaSeleccionado + 'T12:00:00')
                      d.setDate(d.getDate() + 1)
                      setDiaSeleccionado(toYMD(d))
                    }

                    const tareasDelDia = solicitudes.filter(
                      (s) => s.fecha_evento === diaSeleccionado && s.estado !== 'eliminado'
                    ).sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio))

                    return (
                      <div>
                        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-ink-100">
                          <button onClick={prevDia}
                            className="p-2 rounded-md hover:bg-ink-100 transition-colors text-ink-500">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                            </svg>
                          </button>

                          <div className="text-center">
                            <p className={`text-sm font-bold ${esHoy ? 'text-primary-800' : 'text-ink-800'}`}>
                              {esHoy ? 'Hoy — ' : ''}{labelDia}
                            </p>
                            <p className="text-xs text-ink-400 mt-0.5">
                              {tareasDelDia.length === 0
                                ? 'Sin actividades'
                                : `${tareasDelDia.length} actividad${tareasDelDia.length !== 1 ? 'es' : ''}`}
                            </p>
                          </div>

                          <div className="flex items-center gap-1">
                            {!esHoy && (
                              <button onClick={() => setDiaSeleccionado(hoy)}
                                className="text-xs text-primary-800 hover:text-[#14532D] font-semibold uppercase tracking-wide px-2 py-1 rounded-md hover:bg-ink-100 transition-colors">
                                Hoy
                              </button>
                            )}
                            <button onClick={nextDia}
                              className="p-2 rounded-md hover:bg-ink-100 transition-colors text-ink-500">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                              </svg>
                            </button>
                          </div>
                        </div>

                        {tareasDelDia.length === 0 ? (
                          <div className="text-center py-14 text-ink-400">
                            <div className="w-11 h-11 mx-auto mb-3 rounded-md border border-ink-200 flex items-center justify-center text-ink-300">
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                                  d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                              </svg>
                            </div>
                            <p className="text-sm font-medium">Sin actividades para este día</p>
                            <p className="text-xs mt-1">Usa las flechas para navegar a otro día</p>
                          </div>
                        ) : (
                          <div className="divide-y divide-ink-100 max-h-[420px] overflow-y-auto scroll-area">
                            {tareasDelDia.map((sol) => (
                              <SolicitudCard
                                key={sol.id}
                                sol={sol}
                                isAdmin={false}
                                onVerDetalle={setDetailTarget}
                                onCambiarEstado={null}
                                onFinalizar={setFinalizarTarget}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })()
                ) : (
                  /* ───── Vista empresa/usuario normal ───── */
                  solicitudes.length === 0 ? (
                    <div className="text-center py-16 px-4">
                      <div className="w-12 h-12 mx-auto mb-3 rounded-md border border-ink-200 flex items-center justify-center text-ink-300">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                            d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                        </svg>
                      </div>
                      <h3 className="text-ink-700 font-semibold mb-1">Aún no tienes solicitudes</h3>
                      <p className="text-ink-400 text-sm mb-4">Crea tu primera solicitud de servicio de recreación</p>
                      <button onClick={() => setShowSolicitudModal(true)} className="btn-primary">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                        </svg>
                        Nueva solicitud
                      </button>
                    </div>
                  ) : (
                    <div className="max-h-[480px] overflow-y-auto divide-y divide-ink-100 scroll-area">
                      {solicitudes.filter((s) => s.estado !== 'eliminado').map((sol) => (
                        <SolicitudCard
                          key={sol.id}
                          sol={sol}
                          isAdmin={false}
                          onVerDetalle={setDetailTarget}
                          onCambiarEstado={null}
                        />
                      ))}
                    </div>
                  )
                )}
              </>
            )}

            {/* Tab: Usuarios (super admin) */}
            {tab === 'usuarios' && isSuperAdmin && <div className="view-enter"><UsersView /></div>}

            {/* Tab: Cotizaciones (admin, promotor y persona de cotizaciones) */}
            {tab === 'cotizaciones' && (isAdmin || isPromotor || isCotizador) && (
              <div className="p-4 sm:p-6 view-enter">
                <Suspense fallback={<SkeletonList rows={6} />}>
                  <CotizacionesView />
                </Suspense>
              </div>
            )}

            {/* Tab: Viáticos (super admin) */}
            {tab === 'viaticos' && isSuperAdmin && (
              <Suspense fallback={<div className="p-4 sm:p-6"><SkeletonList rows={6} /></div>}>
                <ViaticosView />
              </Suspense>
            )}

            {/* Tab: Estadísticas */}
            {tab === 'estadisticas' && (
              <div className="view-enter">
                <Suspense fallback={<SkeletonChart className="h-80" />}>
                  <StatsPanel />
                </Suspense>
              </div>
            )}

            {/* Tab: Horas Extras y Recargos */}
            {tab === 'horas-extra' && (
              <div className="p-4 sm:p-6 view-enter">
                {isAdmin
                  ? <HorasExtraAdminView />
                  : <HorasExtraRecreadorView />
                }
              </div>
            )}

            {/* Tab: Calendario */}
            {tab === 'calendario' && (
              <div>
                {isAdmin && (
                  <div className="flex border-b border-ink-100 px-4 pt-3 gap-1">
                    {[
                      { key: 'semana', label: 'Cronograma semanal', icon: 'M3 10h18M3 14h18M10 3v18M14 3v18' },
                      { key: 'mes',    label: 'Vista mensual',      icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
                    ].map(({ key, label, icon }) => (
                      <button key={key} onClick={() => setCalView(key)}
                        className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold uppercase tracking-wide border-b-2 transition-colors ${
                          calView === key
                            ? 'border-[#1A6B3A] text-[#1A6B3A]'
                            : 'border-transparent text-ink-400 hover:text-ink-600'
                        }`}>
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={icon} />
                        </svg>
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="p-4 sm:p-6">
                  {/* Cada calendario pide su propio rango de fechas al servidor */}
                  {isAdmin
                    ? calView === 'semana'
                      ? <CalendarAdminView onVerDetalle={setDetailTarget} />
                      : <CalendarView isAdmin={true} onVerDetalle={setDetailTarget} />
                    : isRecreador
                      ? <CalendarRecreadorView userId={user?.id} onVerDetalle={setDetailTarget} onFinalizar={setFinalizarTarget} />
                      : <CalendarView isAdmin={false} onVerDetalle={setDetailTarget} />
                  }
                </div>
              </div>
            )}
          </div>
          )}
        </main>
      </div>

      {/* Modales */}
      {showSolicitudModal && (
        <SolicitudModal onClose={() => setShowSolicitudModal(false)} onSuccess={refrescar} />
      )}

      {estadoTarget && (
        <EstadoModal
          solicitud={estadoTarget}
          onClose={() => setEstadoTarget(null)}
          onConfirm={handleEstadoChange}
        />
      )}

      {detailTarget && (
        <SolicitudDetailModal
          solicitud={detailTarget}
          onClose={() => setDetailTarget(null)}
          onCambiarEstado={isAdmin && !rechazoReprogramacionPendiente(detailTarget)
            ? (sol) => { setDetailTarget(null); setEstadoTarget(sol) }
            : null}
          onReprogramar={isAdmin && puedeReprogramarSolicitud(detailTarget)
            ? (sol) => { setDetailTarget(null); setReprogramarTarget(sol) }
            : null}
        />
      )}

      {revisionReprog && (
        <ReprogramacionReviewModal
          solicitud={revisionReprog}
          onClose={() => setRevisionReprog(null)}
          onVerDetalle={(sol) => { setRevisionReprog(null); setDetailTarget(sol) }}
          onRechazar={(sol) => { setRevisionReprog(null); setRechazoReprog(sol) }}
          onAprobar={(sol) => { setRevisionReprog(null); setEstadoTarget(sol) }}
        />
      )}

      {reprogramarTarget && (
        <ReprogramarModal
          solicitud={reprogramarTarget}
          onClose={() => setReprogramarTarget(null)}
          onSuccess={async (actualizada) => {
            setReprogramarTarget(null)
            await refrescar()
            if (actualizada) setEstadoTarget(actualizada)
          }}
        />
      )}

      {finalizarTarget && (
        <FinalizarModal
          solicitud={finalizarTarget}
          onClose={() => setFinalizarTarget(null)}
          onConfirm={handleFinalizar}
        />
      )}

      {/* Asistente flotante: disponible en todo el panel, saluda por su nombre */}
      <AsistenteChat onNavegar={setTab} />

      {rechazoReprog && (
        <MotivoModal
          title="Rechazar reprogramación"
          info={`${rechazoReprog.empresa} · la actividad quedará Por corregir para definir una nueva fecha; el recreador anterior no se reactivará`}
          confirmLabel="Rechazar y devolver"
          onClose={() => setRechazoReprog(null)}
          onConfirm={async (motivo) => {
            try {
              await api.post(`/solicitudes/${rechazoReprog.id}/reprogramacion/rechazar`, { motivo })
              notify.success('Reprogramación rechazada. La actividad quedó Por corregir')
              setRechazoReprog(null)
              await refrescar()
            } catch (err) {
              notify.apiError(err, 'No se pudo rechazar')
            }
          }}
        />
      )}

      {showWelcome && (
        <WelcomeModal
          user={user}
          solicitudes={solicitudes}
          resumen={resumen}
          onClose={() => setShowWelcome(false)}
          onNavigate={(destino, extra) => {
            setShowWelcome(false)
            setTab('lista')
            if (isAdmin) {
              if (destino === 'pendiente' || destino === 'por corregir' || destino === 'programado') {
                aplicarEstado(destino)
              }
              return
            }
            if (isRecreador) {
              if (destino === 'hoy' || destino === 'programado') {
                setDiaSeleccionado(hoy)
              } else if (destino === 'finalizar' && extra?.fecha_evento) {
                setDiaSeleccionado(extra.fecha_evento)
              }
            }
          }}
        />
      )}
    </div>
  )
}
