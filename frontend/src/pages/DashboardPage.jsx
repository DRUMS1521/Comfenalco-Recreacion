import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react'
import useAuth from '../hooks/useAuth'
import Sidebar from '../components/Sidebar'
import EstadoModal from '../components/EstadoModal'
import SolicitudDetailModal from '../components/SolicitudDetailModal'
import FinalizarModal from '../components/FinalizarModal'
import { SkeletonList } from '../components/ui/Skeleton'
import api from '../services/api'
import { notify } from '../utils/notify'
import { formatHora } from '../utils/timeFormat'
import { puedeCancelarSolicitud, puedeReprogramarSolicitud, rechazoReprogramacionPendiente } from '../comercial/constants'
import { MotivoModal } from '../comercial/ui'
import AlertBanner from '../components/ui/AlertBanner'
import LazyFallback from '../components/ui/LazyFallback'
import AppTopbar from '../components/AppTopbar'
import MobileBottomNav from '../components/MobileBottomNav'
import { getErrorMessage } from '../utils/apiError'
import { useVistaPanel } from '../contexts/VistaPanelContext'
import { ymdLocal } from '../components/calendar/calendarioDia'
import { hayFiltrosActivos as hayFiltrosSolicitudesActivos } from '../components/solicitudesFiltros'
import ExecutivePageHeader from '../components/ui/ExecutivePageHeader'
import { BotonActualizarSolicitudes } from '../components/ui/solicitudesHeaderButtons'
import TipoClienteBadge from '../components/TipoClienteBadge'
import EnlaceExternoBadge from '../components/EnlaceExternoBadge'
import { nombreVisibleSolicitud } from '../utils/tipoCliente'
import ChipFiltroSolicitudes from '../components/ChipFiltroSolicitudes'
import { esCotizacionesRecreacion, esSolicitanteArea, puedeVerCotizaciones } from '../utils/roles'

// Diferidas: no hacen falta en /login ni en el primer paint del panel.
const StatsPanel = lazy(() => import('../components/StatsPanel'))
const ViaticosView = lazy(() => import('../components/ViaticosView'))
const CotizacionesHub = lazy(() => import('../components/CotizacionesHub'))
const McpAdminView = lazy(() => import('../components/McpAdminView'))
const McpGuideView = lazy(() => import('../components/McpGuideView'))
const ComercialApp = lazy(() => import('../comercial/ComercialApp'))
const EmpresasView = lazy(() => import('../components/EmpresasView'))
const UsersView = lazy(() => import('../components/UsersView'))
const AsistenteChat = lazy(() => import('../components/AsistenteChat'))
const CalendarAgenda = lazy(() => import('../components/CalendarAgenda'))
const HorasExtraAdminView = lazy(() => import('../components/HorasExtraAdminView'))
const HorasExtraRecreadorView = lazy(() => import('../components/HorasExtraRecreadorView'))
const SolicitudesAdminView = lazy(() => import('../components/SolicitudesAdminView'))
const SolicitudModal = lazy(() => import('../components/SolicitudModal'))
const PromotorDashboard = lazy(() => import('../components/PromotorDashboard'))
const WelcomeModal = lazy(() => import('../components/WelcomeModal'))
const ReprogramarModal = lazy(() => import('../comercial/ReprogramarModal'))
const ReprogramacionReviewModal = lazy(() => import('../comercial/ReprogramacionReviewModal'))
const CancelacionReviewModal = lazy(() => import('../comercial/CancelacionReviewModal'))
const CancelarModal = lazy(() => import('../comercial/CancelarModal'))
const HomeDashboard = lazy(() => import('../components/HomeDashboard'))
const InicioAdmin = lazy(() => import('../components/InicioAdmin'))
const HistorialSolicitudesView = lazy(() => import('../components/HistorialSolicitudesView'))

const ESTADO_CONFIG = {
  pendiente:       { label: 'Pendiente',    cls: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' },
  programado:      { label: 'Programado',   cls: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]' },
  'por corregir':  { label: 'Por Corregir', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  eliminado:       { label: 'Eliminado',    cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  finalizado:      { label: 'Finalizado',   cls: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]' },
  'reprogramacion por aprobar': { label: 'Reprogramación por aprobar', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  'en reprogramacion comercial': { label: 'En reprogramación comercial', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  'cancelacion por aprobar': { label: 'Cancelación por aprobar', cls: 'bg-[#FFF5F5] text-[#881337] border-[#FECDD3]' },
  cancelado: { label: 'Cancelada', cls: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]' },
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
          sol.estado === 'cancelado' ? 'bg-[#475569]' :
          sol.estado === 'pendiente' ? 'bg-[#D97706]' :
          'bg-red-300'
        }`} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-ink-800 text-sm">{nombreVisibleSolicitud(sol)}</span>
            <TipoClienteBadge tipo={sol.tipo_cliente} />
            <EnlaceExternoBadge solicitud={sol} />
            <EstadoBadge estado={sol.estado} />
          </div>
          {sol.estado === 'cancelado' && sol.motivo_cancelacion && (
            <p className="text-[11px] text-[#334155] mt-1">Motivo: {sol.motivo_cancelacion}</p>
          )}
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
  // La ventana activa vive en la URL para sobrevivir a F5 y a Atrás/Adelante.
  const { tab, setTab, estado: vistaEstado, navegar } = useVistaPanel()
  const calView = vistaEstado.modo || 'dia'
  const calFecha = vistaEstado.fecha || ''
  const [estadoTarget, setEstadoTarget] = useState(null)
  const [detailTarget, setDetailTarget] = useState(null)
  const [finalizarTarget, setFinalizarTarget] = useState(null)
  const [recreadores, setRecreadores] = useState([])
  const [diaSeleccionado, setDiaSeleccionado] = useState(() => vistaEstado.dia || toYMD(new Date()))
  const [filtroEstado, setFiltroEstado] = useState(() => {
    if (vistaEstado.estado === 'todas') return null
    return vistaEstado.estado || 'pendiente'
  })
  const [showWelcome, setShowWelcome] = useState(false)

  // Admin list controls
  const [search, setSearch] = useState('')
  const [searchDebounced, setSearchDebounced] = useState('')
  const [sortDir, setSortDir] = useState('asc')   // 'asc' | 'desc' por fecha_evento
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE_DEFAULT)
  const [tipoSolicitud, setTipoSolicitud] = useState(() => vistaEstado.tipo || 'todas')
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
  const [filtroAlertaSinRecreador, setFiltroAlertaSinRecreador] = useState(false)
  const [reprogramaciones, setReprogramaciones] = useState([])
  const [rechazoReprog, setRechazoReprog] = useState(null)
  const [reprogramarTarget, setReprogramarTarget] = useState(null)
  const [revisionReprog, setRevisionReprog] = useState(null)
  const [cancelaciones, setCancelaciones] = useState([])
  const [revisionCancel, setRevisionCancel] = useState(null)
  const [rechazoCancel, setRechazoCancel] = useState(null)
  const [cancelarTarget, setCancelarTarget] = useState(null)

  const isRecreador = user?.is_recreador
  const isAdmin = user?.is_admin
  const isPromotor = user?.is_promotor
  const isSuperAdmin = user?.is_super_admin
  const isCotizador = user?.is_cotizador
  const isSolicitanteArea = esSolicitanteArea(user)
  const isCotizacionesRecreacion = esCotizacionesRecreacion(user)
  const usaListadoSolicitudes = isAdmin || isSolicitanteArea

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
      if (filtroAlertaSinRecreador) params.alerta_sin_recreador = true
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
          cancelaciones_por_aprobar: data.kpis.cancelaciones_por_aprobar,
          canceladas: data.kpis.canceladas,
          alertas_sin_recreador: data.kpis.alertas_sin_recreador,
          por_estado: {
            ...(prev.por_estado || {}),
            pendiente: data.kpis.pendientes,
            programado: data.kpis.programadas,
            'por corregir': data.kpis.por_corregir,
            finalizado: data.kpis.finalizadas_total,
            'reprogramacion por aprobar': data.kpis.reprogramaciones_por_aprobar,
            'cancelacion por aprobar': data.kpis.cancelaciones_por_aprobar,
            cancelado: data.kpis.canceladas,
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
  }, [page, pageSize, filtroEstado, searchDebounced, sortDir, incluirAdmin, tipoSolicitud, fechaDesde, fechaHasta, filtroAlertaSinRecreador])

  /** Lista completa bajo demanda (calendarios, vistas por día, recreador/promotor). */
  const fetchListaCompleta = useCallback(async (force = false) => {
    if (!force && solicitudes.length) return
    try {
      const params = { incluir_administrativo: incluirAdmin, limit: 2000 }
      if (isRecreador && filtroEstado === 'cancelado') params.estado = 'cancelado'
      else if (isRecreador && filtroEstado == null) params.estado = 'todas'
      const { data } = await api.get('/solicitudes/', { params })
      setSolicitudes(data)
      setErrorCarga(null)
    } catch (e) {
      setErrorCarga(getErrorMessage(e, 'No se pudieron cargar las solicitudes'))
    }
  }, [solicitudes.length, incluirAdmin, isRecreador, filtroEstado])

  const fetchReprogramaciones = useCallback(async () => {
    if (!isAdmin) return
    try {
      const { data } = await api.get('/solicitudes/reprogramaciones')
      setReprogramaciones(data || [])
    } catch (e) {
      console.error(e)
    }
  }, [isAdmin])

  const fetchCancelaciones = useCallback(async () => {
    if (!isAdmin) return
    try {
      const { data } = await api.get('/solicitudes/cancelaciones')
      setCancelaciones(data || [])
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
          incluir_administrativo: incluirAdmin, limit: 2000,
        },
      })
      setEventosHoy(data)
    } catch (e) {
      console.error(e)
    }
  }, [isAdmin, hoy, incluirAdmin])

  /** Recarga lo que el usuario está viendo ahora mismo. */
  const refrescar = useCallback(async () => {
    if (usaListadoSolicitudes) {
      await Promise.all([fetchPagina(), fetchResumen(), fetchReprogramaciones(), fetchCancelaciones()])
      fetchEventosHoy()
    } else {
      await fetchListaCompleta(true)
    }
  }, [usaListadoSolicitudes, fetchPagina, fetchResumen, fetchEventosHoy, fetchListaCompleta, fetchReprogramaciones, fetchCancelaciones])

  useEffect(() => { fetchResumen() }, [fetchResumen])
  useEffect(() => { fetchReprogramaciones() }, [fetchReprogramaciones])
  useEffect(() => { fetchCancelaciones() }, [fetchCancelaciones])

  // El admin pagina en el servidor; el resto de roles usan su lista completa
  // (los recreadores solo ven sus asignaciones, un conjunto pequeño).
  useEffect(() => {
    if (usaListadoSolicitudes) {
      fetchPagina()
    } else {
      // El resto de roles usan su lista completa: al terminar se apaga el spinner
      fetchListaCompleta(true)
        .catch(() => {})
        .finally(() => setLoading(false))
    }
  }, [usaListadoSolicitudes, fetchPagina, fetchListaCompleta, filtroEstado])

  useEffect(() => { if (tab === 'lista') fetchEventosHoy() }, [tab, fetchEventosHoy])

  useEffect(() => {
    if (tab !== 'lista') return
    if (vistaEstado.estado === 'todas') setFiltroEstado(null)
    else setFiltroEstado(vistaEstado.estado || 'pendiente')
    setTipoSolicitud(vistaEstado.tipo || 'todas')
    if (vistaEstado.dia) setDiaSeleccionado(vistaEstado.dia)
  }, [tab, vistaEstado.estado, vistaEstado.tipo, vistaEstado.dia])

  useEffect(() => {
    // El resumen de hoy no debe tapar ni redirigir una ventana restaurada desde la URL.
    if (tab !== 'home') return
    if (isAdmin) return
    if (!sessionStorage.getItem('welcomeShown')) {
      sessionStorage.setItem('welcomeShown', '1')
      setShowWelcome(true)
    }
  }, [tab, isAdmin])

  useEffect(() => {
    if (user?.is_admin) {
      api.get('/auth/recreadores').then(({ data }) => setRecreadores(data)).catch(() => {})
    }
  }, [user?.is_admin])

  // Reset page cuando cambia filtro, búsqueda, tipo, fechas, tamaño u orden
  useEffect(() => { setPage(1) }, [filtroEstado, searchDebounced, sortDir, tipoSolicitud, fechaDesde, fechaHasta, pageSize, incluirAdmin, filtroAlertaSinRecreador])

  const irAPagina = (siguiente) => {
    setPage(siguiente)
    listaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const hayFiltrosActivos = hayFiltrosSolicitudesActivos({
    search,
    incluirAdmin,
    fechaDesde,
    fechaHasta,
    filtroEstado,
    sortDir,
    tipoSolicitud,
  })

  const elegirDia = (ymd) => {
    setDiaSeleccionado(ymd)
    navegar({ vista: 'lista', dia: ymd }, { replace: true })
  }

  const limpiarFiltros = () => {
    setSearch('')
    setSearchDebounced('')
    setTipoSolicitud('todas')
    setFechaDesde('')
    setFechaHasta('')
    setFiltroEstado('pendiente')
    setSortDir('asc')
    setIncluirAdmin(false)
    setFiltroAlertaSinRecreador(false)
    setPage(1)
    navegar({ vista: 'lista', estado: 'pendiente', tipo: 'todas' }, { replace: true })
  }

  const aplicarEstado = (estado) => {
    setTipoSolicitud('todas')
    setFiltroEstado(estado === 'todas' ? null : estado)
    navegar({
      vista: 'lista',
      tipo: 'todas',
      estado: estado === 'todas' ? 'todas' : (estado || 'pendiente'),
    })
  }

  const cambiarTipoSolicitud = (chipKey) => {
    setTipoSolicitud(chipKey)
    let siguienteEstado = filtroEstado
    if (chipKey === 'todas' && !filtroEstado) {
      siguienteEstado = 'pendiente'
      setFiltroEstado('pendiente')
    }
    if (chipKey === 'por_programar' && filtroEstado && filtroEstado !== 'pendiente') {
      siguienteEstado = null
      setFiltroEstado(null)
    }
    if (chipKey === 'por_reprogramar' && filtroEstado) {
      siguienteEstado = null
      setFiltroEstado(null)
    }
    if (chipKey === 'por_cancelar' && filtroEstado) {
      siguienteEstado = null
      setFiltroEstado(null)
    }
    navegar({
      vista: 'lista',
      tipo: chipKey,
      estado: siguienteEstado == null ? 'todas' : siguienteEstado,
    })
  }

  // La búsqueda se envía al servidor con un pequeño retardo (evita una petición por tecla)
  useEffect(() => {
    const t = setTimeout(() => setSearchDebounced(search), 300)
    return () => clearTimeout(t)
  }, [search])

  const handleEstadoChange = async (id, estado, recreadorIds = null, tipoHoraExtra = null, horasExtra = null, motivo = null, horario = null) => {
    try {
      const body = { estado }
      if (recreadorIds?.length) body.recreador_ids = recreadorIds
      if (tipoHoraExtra) body.tipo_hora_extra = tipoHoraExtra
      // Clasificación del exceso por recreador: [{recreador_id, tipo, horas}]
      if (horasExtra?.length) body.horas_extra = horasExtra
      if (motivo) body.motivo = motivo
      if (horario?.hora_inicio_recreador && horario?.hora_fin_recreador) {
        body.hora_inicio_recreador = horario.hora_inicio_recreador
        body.hora_fin_recreador = horario.hora_fin_recreador
        if (horario.motivo_cambio_horario) body.motivo_cambio_horario = horario.motivo_cambio_horario
      }
      await api.patch(`/solicitudes/${id}/estado`, body)
      window.dispatchEvent(new Event('solicitudes:changed'))
      // El cambio puede sacar la fila del filtro actual: se recarga desde el servidor
      await refrescar()
      notify.success(
        estado === 'eliminado'
          ? 'Solicitud cancelada'
          : `Estado actualizado: ${ESTADO_CONFIG[estado]?.label || estado}`,
      )
    } catch (err) {
      notify.apiError(err, 'No se pudo actualizar el estado')
      throw err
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

  // Contadores para el admin: vienen del servidor (GROUP BY), no de la lista completa.
  const conteo = (estado) => resumen.por_estado?.[estado] || 0

  const statsRecreador = [
    { label: 'Asignadas', value: solicitudes.length, dot: 'bg-blue-400' },
    { label: 'Próximas',  value: solicitudes.filter((s) => s.fecha_evento >= hoy).length, dot: 'bg-green-400' },
  ]

  const irDesdeInicio = (destino = {}) => {
    if (destino.action === 'nueva_solicitud') {
      setShowSolicitudModal(true)
      return
    }
    const siguiente = {}
    if (destino.tab) siguiente.vista = destino.tab
    const modo = destino.calView
      || (destino.vista === 'dia' || destino.vista === 'semana' || destino.vista === 'mes' ? destino.vista : null)
    if (modo) {
      siguiente.vista = siguiente.vista || 'calendario'
      siguiente.modo = modo
    }
    if (destino.estado) {
      siguiente.vista = siguiente.vista || 'lista'
      siguiente.estado = destino.estado
      siguiente.tipo = 'todas'
    }
    if (destino.solicitud) {
      siguiente.vista = siguiente.vista || 'lista'
      siguiente.solicitud = String(destino.solicitud)
    }
    if (Object.keys(siguiente).length) navegar(siguiente)
  }

  const esComercial = user?.is_jefe_mercadeo || user?.is_gestor
    || user?.cargo === 'Jefe de Mercadeo' || user?.cargo === 'Gestor Comercial'
    || (user?.is_promotor && user?.cargo !== 'Gestor Comercial')
  if (esComercial) {
    return (
      <Suspense fallback={<LazyFallback fullScreen label="Cargando módulo comercial…" />}>
        <ComercialApp />
      </Suspense>
    )
  }

  const vistaSolicitudesAdmin = tab === 'lista' && usaListadoSolicitudes
  const vistaHome = tab === 'home'

  return (
    <div className="flex min-h-screen bg-[var(--cf-bg)]" data-testid="vista-activa" data-vista={tab}>
      <Sidebar
        tab={tab}
        setTab={setTab}
        isAdmin={isAdmin}
        isRecreador={isRecreador}
        isPromotor={isPromotor}
        isSuperAdmin={isSuperAdmin}
        isCotizador={isCotizador}
        isSolicitanteArea={isSolicitanteArea}
        isCotizacionesRecreacion={isCotizacionesRecreacion}
        badgeCount={isAdmin ? conteo('programado') : solicitudes.filter((s) => s.estado === 'programado').length}
        onNuevaSolicitud={() => setShowSolicitudModal(true)}
      />

      {/* min-w-0: sin esto el contenido no puede encogerse y la página
          desbordaba a lo ancho en móvil (969-1216 px en una pantalla de 390) */}
      <div className="flex-1 min-w-0 ml-0 pt-14 lg:ml-[72px] lg:pt-0">
        <AppTopbar />
        <main className={`${tab === 'empresas' ? 'max-w-[1600px]' : 'max-w-none'} mx-auto px-0 py-0 ${vistaSolicitudesAdmin ? '' : 'space-y-0'} pb-24`}>

          {errorCarga && !vistaSolicitudesAdmin && !vistaHome && tab !== 'lista' && (
            <div className="px-3 sm:px-6 pt-4">
              <AlertBanner tone="error" title="No se pudieron cargar las solicitudes" onRetry={refrescar}>
                {errorCarga}
              </AlertBanner>
            </div>
          )}

          {/* Contenido principal */}
          {vistaHome ? (
            <div className="view-enter">
              <Suspense fallback={<LazyFallback label="Cargando inicio…" />}>
                {isAdmin
                  ? <InicioAdmin onNavigate={irDesdeInicio} />
                  : <HomeDashboard onNavigate={irDesdeInicio} />}
              </Suspense>
            </div>
          ) : tab === 'empresas' && isAdmin ? (
            <div className="view-enter">
              <Suspense fallback={<LazyFallback label="Cargando empresas…" />}>
                <EmpresasView />
              </Suspense>
            </div>
          ) : tab === 'historial' && isAdmin ? (
            <Suspense fallback={<LazyFallback label="Cargando historial…" />}>
              <HistorialSolicitudesView vistaEstado={vistaEstado} navegar={navegar} />
            </Suspense>
          ) : tab === 'mcp-admin' && isSuperAdmin ? (
            <div className="view-enter">
              <Suspense fallback={<LazyFallback label="Cargando MCP…" />}>
                <McpAdminView />
              </Suspense>
            </div>
          ) : tab === 'mcp-guia' ? (
            <div className="view-enter">
              <Suspense fallback={<LazyFallback label="Cargando guía MCP…" />}>
                <McpGuideView />
              </Suspense>
            </div>
          ) : vistaSolicitudesAdmin ? (
            <Suspense fallback={<LazyFallback label="Cargando solicitudes…" />}>
            <SolicitudesAdminView
              user={user}
              resumen={resumen}
              pagina={pagina}
              loading={loading}
              cargandoPagina={cargandoPagina}
              errorCarga={errorCarga}
              search={search}
              setSearch={setSearch}
              fechaDesde={fechaDesde}
              setFechaDesde={setFechaDesde}
              fechaHasta={fechaHasta}
              setFechaHasta={setFechaHasta}
              filtroEstado={filtroEstado}
              aplicarEstado={aplicarEstado}
              sortDir={sortDir}
              setSortDir={setSortDir}
              tipoSolicitud={tipoSolicitud}
              onCambiarTipo={cambiarTipoSolicitud}
              incluirAdmin={incluirAdmin}
              setIncluirAdmin={setIncluirAdmin}
              hayFiltrosActivos={hayFiltrosActivos}
              limpiarFiltros={limpiarFiltros}
              page={page}
              pageSize={pageSize}
              setPageSize={setPageSize}
              irAPagina={irAPagina}
              eventosHoy={eventosHoy}
              dismissedHoy={dismissedHoy}
              onDismissHoy={() => { setDismissedHoy(true); sessionStorage.setItem('hoyDismissed', '1') }}
              onVerAgendaHoy={() => setTab('calendario')}
              onRefresh={refrescar}
              onNuevaSolicitud={() => setShowSolicitudModal(true)}
              puedeCrearSolicitud={!isRecreador && !isPromotor}
              modoSolicitante={isSolicitanteArea}
              onVerDetalle={setDetailTarget}
              onCambiarEstado={isAdmin ? setEstadoTarget : undefined}
              onReprogramar={setReprogramarTarget}
              onSolicitarCancelacion={isSolicitanteArea ? setCancelarTarget : undefined}
              onRevisarReprog={setRevisionReprog}
              onRechazarReprog={setRechazoReprog}
              cancelaciones={cancelaciones}
              onRevisarCancelacion={setRevisionCancel}
              onRechazarCancelacion={setRechazoCancel}
              listaRef={listaRef}
              filtroAlertaSinRecreador={filtroAlertaSinRecreador}
              onToggleAlertaSinRecreador={() => setFiltroAlertaSinRecreador((v) => !v)}
            />
            </Suspense>
          ) : (
          <div ref={listaRef} className={tab === 'lista' ? 'bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]' : ''}>

            {/* Tab: Lista */}
            {tab === 'lista' && (
              <>
                {isPromotor ? (
                  <Suspense fallback={<LazyFallback label="Cargando solicitudes…" />}>
                    <PromotorDashboard />
                  </Suspense>
                ) : (
                <>
                <ExecutivePageHeader
                  title={isRecreador ? 'Mis Asignaciones' : 'Solicitudes'}
                  subtitle={isRecreador ? 'Revisa tus actividades asignadas y márcalas como finalizadas.' : 'Consulta y da seguimiento a tus solicitudes de recreación.'}
                  maxWidthClass="max-w-6xl 2xl:max-w-7xl"
                  actions={(
                    <BotonActualizarSolicitudes onClick={refrescar} loading={loading} />
                  )}
                />
                <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl space-y-4 px-3 sm:px-6 -mt-8 sm:-mt-10 pb-8">
                {tab === 'lista' && !isPromotor && !isAdmin && (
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
                )}
                {errorCarga && (
                  <AlertBanner tone="error" title="No se pudieron cargar las solicitudes" onRetry={refrescar}>
                    {errorCarga}
                  </AlertBanner>
                )}
                {isRecreador && (
                  <div className="flex flex-wrap items-center gap-2" data-testid="recreador-filtros-solicitudes">
                    <ChipFiltroSolicitudes
                      testId="chip-activas"
                      tono="neutro"
                      label="Activas"
                      count={resumen.programadas ?? solicitudes.filter((s) => s.estado !== 'cancelado').length}
                      activo={filtroEstado !== 'cancelado' && filtroEstado != null}
                      onClick={() => aplicarEstado('pendiente')}
                    />
                    <ChipFiltroSolicitudes
                      testId="chip-todas"
                      tono="neutro"
                      label="Todas"
                      count={resumen.total ?? solicitudes.length}
                      activo={filtroEstado == null}
                      onClick={() => aplicarEstado(filtroEstado == null ? 'pendiente' : 'todas')}
                    />
                    <ChipFiltroSolicitudes
                      testId="chip-canceladas"
                      tono="canceladas"
                      label="Canceladas"
                      count={resumen.canceladas ?? resumen.por_estado?.cancelado ?? 0}
                      activo={filtroEstado === 'cancelado'}
                      onClick={() => aplicarEstado(filtroEstado === 'cancelado' ? 'pendiente' : 'cancelado')}
                    />
                  </div>
                )}
                <div className="card-corp overflow-hidden bg-white border-[#E5E7EB]">
                {loading ? (
                  <SkeletonList rows={6} />
                ) : isRecreador && filtroEstado === 'cancelado' ? (
                  (() => {
                    const canceladas = solicitudes
                      .filter((s) => s.estado === 'cancelado')
                      .sort((a, b) => String(b.fecha_evento || '').localeCompare(String(a.fecha_evento || '')))
                    return canceladas.length === 0 ? (
                      <div className="text-center py-14 text-ink-400">
                        <p className="text-sm font-medium">No hay solicitudes canceladas asignadas</p>
                      </div>
                    ) : (
                      <div className="divide-y divide-ink-100 max-h-[520px] overflow-y-auto scroll-area" data-testid="recreador-lista-canceladas">
                        {canceladas.map((sol) => (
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
                  })()
                ) : isRecreador && filtroEstado == null ? (
                  (() => {
                    const todas = solicitudes
                      .filter((s) => s.estado !== 'eliminado')
                      .sort((a, b) => String(a.fecha_evento || '').localeCompare(String(b.fecha_evento || '')))
                    return todas.length === 0 ? (
                      <div className="text-center py-14 text-ink-400">
                        <p className="text-sm font-medium">Sin solicitudes asignadas</p>
                      </div>
                    ) : (
                      <div className="divide-y divide-ink-100 max-h-[520px] overflow-y-auto scroll-area" data-testid="recreador-lista-todas">
                        {todas.map((sol) => (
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
                    )
                  })()
                ) : isRecreador ? (
                  /* ───── Vista Recreador por día ───── */
                  (() => {
                    const diaDate = new Date(diaSeleccionado + 'T12:00:00')
                    const esHoy = diaSeleccionado === hoy
                    const labelDia = `${DIAS_ES[diaDate.getDay()]} ${diaDate.getDate()} de ${MESES_ES[diaDate.getMonth()]} ${diaDate.getFullYear()}`

                    const prevDia = () => {
                      const d = new Date(diaSeleccionado + 'T12:00:00')
                      d.setDate(d.getDate() - 1)
                      elegirDia(toYMD(d))
                    }
                    const nextDia = () => {
                      const d = new Date(diaSeleccionado + 'T12:00:00')
                      d.setDate(d.getDate() + 1)
                      elegirDia(toYMD(d))
                    }

                    const tareasDelDia = solicitudes.filter(
                      (s) => s.fecha_evento === diaSeleccionado && s.estado !== 'eliminado' && s.estado !== 'cancelado'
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
                              <button onClick={() => elegirDia(hoy)}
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
                </div>
                </div>
                </>
                )}
              </>
            )}

            {/* Tab: Usuarios (super admin) */}
            {tab === 'usuarios' && isSuperAdmin && (
              <div className="view-enter">
                <Suspense fallback={<LazyFallback label="Cargando usuarios…" />}>
                  <UsersView />
                </Suspense>
              </div>
            )}

            {/* Tab: Cotizaciones (admin, promotor y persona de cotizaciones) */}
            {tab === 'cotizaciones' && puedeVerCotizaciones(user) && (
              <div className="view-enter">
                <Suspense fallback={<LazyFallback label="Cargando cotizaciones…" />}>
                  <CotizacionesHub />
                </Suspense>
              </div>
            )}

            {/* Tab: Viáticos (super admin) */}
            {tab === 'viaticos' && isSuperAdmin && (
              <Suspense fallback={<LazyFallback label="Cargando viáticos…" />}>
                <ViaticosView />
              </Suspense>
            )}

            {/* Tab: Estadísticas */}
            {tab === 'estadisticas' && (
              <div className="view-enter">
                <Suspense fallback={<LazyFallback label="Cargando estadísticas…" />}>
                  <StatsPanel />
                </Suspense>
              </div>
            )}

            {/* Tab: Horas Extras y Recargos */}
            {tab === 'horas-extra' && (
              <div className="view-enter">
                <Suspense fallback={<LazyFallback label="Cargando horas extra…" />}>
                  {isAdmin
                    ? <HorasExtraAdminView />
                    : <HorasExtraRecreadorView />
                  }
                </Suspense>
              </div>
            )}

            {/* Tab: Calendario */}
            {tab === 'calendario' && (
              <div>
                {/* Día es la pestaña inicial; Semana y Mes conservan las vistas existentes. */}
                <Suspense fallback={<LazyFallback label="Cargando calendario…" />}>
                  <CalendarAgenda
                    vista={calView}
                    onVistaChange={(modo) => navegar({ vista: 'calendario', modo, fecha: calFecha })}
                    fecha={calFecha}
                    onFechaChange={(fecha) => navegar({
                      vista: 'calendario',
                      modo: calView,
                      fecha: ymdLocal(fecha),
                    }, { replace: true })}
                    isAdmin={isAdmin}
                    isRecreador={isRecreador}
                    user={user}
                    userId={user?.id}
                    onVerDetalle={setDetailTarget}
                    onAsignar={isAdmin ? setEstadoTarget : undefined}
                    onFinalizar={isRecreador ? setFinalizarTarget : undefined}
                    onCrearSolicitud={() => setShowSolicitudModal(true)}
                    puedeCrearSolicitud={isAdmin || isSolicitanteArea}
                  />
                </Suspense>
              </div>
            )}
          </div>
          )}
        </main>
      </div>

      {/* Modales */}
      {showSolicitudModal && (
        <Suspense fallback={<LazyFallback fullScreen label="Cargando formulario…" />}>
          <SolicitudModal onClose={() => setShowSolicitudModal(false)} onSuccess={refrescar} />
        </Suspense>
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
          user={user}
          mostrarJornadaRecreador={isAdmin || isRecreador}
          onClose={() => setDetailTarget(null)}
          onDesasignado={(isAdmin || isSuperAdmin) ? (actualizada) => {
            setDetailTarget(actualizada)
            refrescar()
          } : null}
          onCambiarEstado={isAdmin && !rechazoReprogramacionPendiente(detailTarget)
            && detailTarget.estado !== 'cancelacion por aprobar'
            && detailTarget.estado !== 'cancelado'
            ? (sol) => { setDetailTarget(null); setEstadoTarget(sol) }
            : null}
          onReprogramar={(isAdmin || isSolicitanteArea) && puedeReprogramarSolicitud(detailTarget)
            ? (sol) => { setDetailTarget(null); setReprogramarTarget(sol) }
            : null}
          onSolicitarCancelacion={isSolicitanteArea && puedeCancelarSolicitud(detailTarget)
            ? (sol) => { setDetailTarget(null); setCancelarTarget(sol) }
            : null}
        />
      )}

      {revisionCancel && (
        <Suspense fallback={null}>
          <CancelacionReviewModal
            solicitud={revisionCancel}
            onClose={() => setRevisionCancel(null)}
            onVerDetalle={(sol) => { setRevisionCancel(null); setDetailTarget(sol) }}
            onRechazar={async (sol, motivo) => {
              if (!motivo) {
                setRevisionCancel(null)
                setRechazoCancel(sol)
                return
              }
              try {
                await api.post(`/solicitudes/${sol.id}/cancelacion/rechazar`, { motivo })
                notify.success('Cancelación rechazada. Se restauró el estado anterior')
                setRevisionCancel(null)
                await refrescar()
              } catch (err) {
                notify.apiError(err, 'No se pudo rechazar la cancelación')
              }
            }}
            onAprobar={async (sol) => {
              try {
                await api.post(`/solicitudes/${sol.id}/cancelacion/aprobar`)
                notify.success('Cancelación aprobada. La actividad quedó Cancelada')
                setRevisionCancel(null)
                await refrescar()
              } catch (err) {
                notify.apiError(err, 'No se pudo aprobar la cancelación')
              }
            }}
          />
        </Suspense>
      )}

      {revisionReprog && (
        <Suspense fallback={null}>
          <ReprogramacionReviewModal
            solicitud={revisionReprog}
            onClose={() => setRevisionReprog(null)}
            onVerDetalle={(sol) => { setRevisionReprog(null); setDetailTarget(sol) }}
            onRechazar={(sol) => { setRevisionReprog(null); setRechazoReprog(sol) }}
            onAprobar={(sol) => { setRevisionReprog(null); setEstadoTarget(sol) }}
          />
        </Suspense>
      )}

      {reprogramarTarget && (
        <Suspense fallback={null}>
          <ReprogramarModal
            solicitud={reprogramarTarget}
            onClose={() => setReprogramarTarget(null)}
            onSuccess={async (actualizada) => {
              setReprogramarTarget(null)
              await refrescar()
              if (isAdmin && actualizada) setEstadoTarget(actualizada)
            }}
          />
        </Suspense>
      )}

      {finalizarTarget && (
        <FinalizarModal
          solicitud={finalizarTarget}
          onClose={() => setFinalizarTarget(null)}
          onConfirm={handleFinalizar}
        />
      )}

      <MobileBottomNav
        tab={tab}
        setTab={setTab}
        isAdmin={isAdmin}
        isRecreador={isRecreador}
        isPromotor={isPromotor}
        isCotizador={isCotizador}
        isSolicitanteArea={isSolicitanteArea}
      />

      {/* Asistente flotante: disponible en todo el panel, saluda por su nombre */}
      <Suspense fallback={null}>
        <AsistenteChat onNavegar={setTab} />
      </Suspense>

      {rechazoCancel && (
        <MotivoModal
          title="Rechazar cancelación"
          info={`${rechazoCancel.empresa} · la actividad volverá a su estado anterior, con recreadores, fecha y horario intactos`}
          confirmLabel="Rechazar cancelación"
          onClose={() => setRechazoCancel(null)}
          onConfirm={async (motivo) => {
            try {
              await api.post(`/solicitudes/${rechazoCancel.id}/cancelacion/rechazar`, { motivo })
              notify.success('Cancelación rechazada. Se restauró el estado anterior')
              setRechazoCancel(null)
              await refrescar()
            } catch (err) {
              notify.apiError(err, 'No se pudo rechazar la cancelación')
            }
          }}
        />
      )}

      {rechazoReprog && (
        <MotivoModal
          title="Rechazar reprogramación"
          info={`${rechazoReprog.empresa} · la actividad volverá a Programado con su fecha, horario y recreadores originales`}
          confirmLabel="Rechazar y restaurar"
          onClose={() => setRechazoReprog(null)}
          onConfirm={async (motivo) => {
            try {
              await api.post(`/solicitudes/${rechazoReprog.id}/reprogramacion/rechazar`, { motivo })
              notify.success('Reprogramación rechazada. Se restauró la programación original')
              setRechazoReprog(null)
              await refrescar()
            } catch (err) {
              notify.apiError(err, 'No se pudo rechazar')
            }
          }}
        />
      )}

      {cancelarTarget && (
        <Suspense fallback={null}>
          <CancelarModal
            solicitud={cancelarTarget}
            onClose={() => setCancelarTarget(null)}
            onSuccess={async () => {
              setCancelarTarget(null)
              await refrescar()
            }}
          />
        </Suspense>
      )}

      {showWelcome && (
        <Suspense fallback={null}>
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
                  elegirDia(hoy)
                } else if (destino === 'finalizar' && extra?.fecha_evento) {
                  elegirDia(extra.fecha_evento)
                }
              }
            }}
          />
        </Suspense>
      )}
    </div>
  )
}
