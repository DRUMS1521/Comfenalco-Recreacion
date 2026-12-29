import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock3,
  List,
  Pencil,
  Search,
} from 'lucide-react'
import api from '../services/api'
import { notify } from '../utils/notify'
import { formatHora } from '../utils/timeFormat'
import { formatFechaCorta } from './fechas'
import { filtrosVacios, paramsDeFiltros } from './Filtros'
import { SkeletonWeekGrid } from '../components/ui/Skeleton'
import LazyFallback from '../components/ui/LazyFallback'
import {
  opcionesPeriodo,
  rangoPeriodo,
  puedeReprogramarSolicitud,
  puedeCancelarSolicitud,
} from './constants'
import { EstadoBadge, MotivoModal } from './ui'
import AlertBanner from '../components/ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'
import ExecutivePageHeader from '../components/ui/ExecutivePageHeader'
import SolicitudDetailModal from '../components/SolicitudDetailModal'
import useAuth from '../hooks/useAuth'
import ReprogramarModal from './ReprogramarModal'
import CancelarModal from './CancelarModal'
import RevisarSolicitudModal from './RevisarSolicitudModal'
import RevisarLoteModal from './RevisarLoteModal'
import LoteMasivaCard from '../components/LoteMasivaCard'
import { agruparSolicitudesLote } from '../utils/agruparLotes'
import {
  CLASE_FILA_CLICKEABLE,
  CLASE_TARJETA_CLICKEABLE,
  detenerPropagacion,
  manejarTeclaFila,
} from '../utils/filaClickeable'
import ChipFiltroSolicitudes, { claseAcentoEstado } from '../components/ChipFiltroSolicitudes'

const SolicitudModal = lazy(() => import('../components/SolicitudModal'))
const CalendarioComercial = lazy(() => import('./CalendarioComercial'))

const KPI_FILTROS = [
  {
    id: 'por_validar',
    label: 'Por validar',
    icon: Clock3,
    gradient: 'linear-gradient(135deg, #6366F1 0%, #4F46E5 100%)',
    shadow: '0 10px 22px rgba(79, 70, 229, 0.28)',
  },
  {
    id: 'reprogramaciones',
    label: 'Reprogramaciones',
    icon: CalendarDays,
    gradient: 'linear-gradient(135deg, #F59E0B 0%, #EA580C 100%)',
    shadow: '0 10px 22px rgba(234, 88, 12, 0.28)',
  },
  {
    id: 'por_corregir',
    label: 'Por corregir',
    icon: AlertTriangle,
    gradient: 'linear-gradient(135deg, #E11D48 0%, #BE185D 100%)',
    shadow: '0 10px 22px rgba(190, 24, 93, 0.28)',
  },
  {
    id: 'en_correccion',
    label: 'En corrección',
    icon: Pencil,
    gradient: 'linear-gradient(135deg, #0D9488 0%, #0F766E 100%)',
    shadow: '0 10px 22px rgba(15, 118, 110, 0.28)',
  },
]

const LEYENDA_FILTRO = {
  por_validar: 'Mostrando solo lo pendiente de validar',
  reprogramaciones: 'Mostrando reprogramaciones por aprobar',
  por_corregir: 'Mostrando solicitudes por corregir',
  en_correccion: 'Mostrando solicitudes en corrección',
  por_programar: 'Mostrando solicitudes por programar',
  canceladas: 'Mostrando solicitudes canceladas',
}

function coincideEmpresa(solicitud, termino) {
  const q = String(termino || '').trim().toLowerCase()
  if (!q) return true
  return String(solicitud.empresa || '').toLowerCase().includes(q)
}

function coincidePromotor(solicitud, promotorId) {
  if (!promotorId) return true
  return String(solicitud.user_id || solicitud.promotor_id || '') === String(promotorId)
}

function inicialesEmpresa(nombre) {
  if (!nombre) return '?'
  const partes = String(nombre).trim().split(/\s+/).filter(Boolean)
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase()
}

function esFilaRevision(solicitud) {
  return solicitud.estado === 'en validacion comercial' || solicitud.estado === 'en reprogramacion comercial'
}

function abrirDesdeFila(solicitud, acciones) {
  if (esFilaRevision(solicitud)) acciones.onRevisar(solicitud)
  else acciones.onDetalle(solicitud)
}

function AccionesFila({ solicitud, onRevisar, onDevolver, onRechazarReprog, onSolucionar, onDetalle, onReprogramar, onCancelar }) {
  const btn = 'inline-flex items-center justify-center rounded-md border px-2.5 py-1.5 text-[11px] font-semibold min-h-[36px]'
  const ghost = `${btn} border-[#E5E7EB] bg-white text-[#334155] hover:border-[#1A6B3A] hover:text-[#1A6B3A]`
  const primary = `${btn} border-[#1A6B3A] bg-[#1A6B3A] text-white hover:bg-[#14532D]`
  const danger = `${btn} border-[#FECACA] bg-white text-[#B91C1C] hover:bg-[#FEF2F2]`
  const estado = solicitud.estado

  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {estado === 'en validacion comercial' && (
        <>
          <button type="button" className={primary} onClick={detenerPropagacion(() => onRevisar(solicitud))}>Revisar</button>
          <button type="button" className={danger} onClick={detenerPropagacion(() => onDevolver(solicitud, 'validacion'))}>Devolver</button>
        </>
      )}
      {estado === 'en reprogramacion comercial' && (
        <>
          <button type="button" className={primary} onClick={detenerPropagacion(() => onRevisar(solicitud))}>Revisar</button>
          <button type="button" className={danger} onClick={detenerPropagacion(() => onRechazarReprog(solicitud))}>Devolver</button>
        </>
      )}
      {estado === 'devuelta por recreacion' && (
        <>
          <button type="button" className={ghost} onClick={detenerPropagacion(() => onDetalle(solicitud))}>Ver detalle</button>
          <button type="button" className={primary} onClick={detenerPropagacion(() => onSolucionar(solicitud))}>Solucionar</button>
          <button type="button" className={danger} onClick={detenerPropagacion(() => onDevolver(solicitud, 'promotor'))}>Devolver</button>
        </>
      )}
      {estado === 'por corregir' && (
        <button type="button" className={ghost} onClick={detenerPropagacion(() => onDetalle(solicitud))}>Ver detalle</button>
      )}
      {!['en validacion comercial', 'en reprogramacion comercial', 'devuelta por recreacion', 'por corregir'].includes(estado) && (
        <>
          <button type="button" className={ghost} onClick={detenerPropagacion(() => onDetalle(solicitud))}>Ver detalle</button>
          {puedeReprogramarSolicitud(solicitud) && (
            <button type="button" className={ghost} onClick={detenerPropagacion(() => onReprogramar(solicitud))}>Reprogramar</button>
          )}
          {puedeCancelarSolicitud(solicitud) && (
            <button type="button" className={danger} onClick={detenerPropagacion(() => onCancelar(solicitud))}>Cancelar</button>
          )}
        </>
      )}
    </div>
  )
}

function EmpresaCelda({ solicitud }) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div className="w-9 h-9 rounded-full bg-[#E8F5EE] text-[#1A6B3A] flex items-center justify-center shrink-0 font-bold text-xs">
        {inicialesEmpresa(solicitud.empresa)}
      </div>
      <div className="min-w-0">
        <p className="font-semibold text-sm text-[#111827] truncate">{solicitud.empresa}</p>
        <p className="text-[11px] text-[#64748B] truncate mt-0.5">{solicitud.tipo_servicio}</p>
      </div>
    </div>
  )
}

function FilaSolicitud({ solicitud, acciones, variant = 'tabla' }) {
  const abrir = () => abrirDesdeFila(solicitud, acciones)
  const etiqueta = esFilaRevision(solicitud)
    ? `Revisar solicitud de ${solicitud.empresa}`
    : `Ver detalle de ${solicitud.empresa}`

  if (variant === 'movil') {
    return (
      <div
        className={`space-y-2 px-3 py-3 border-b border-[#F1F5F9] last:border-b-0 ${CLASE_TARJETA_CLICKEABLE} ${claseAcentoEstado(solicitud.estado)}`}
        data-testid={`gestor-fila-movil-${solicitud.id}`}
        tabIndex={0}
        aria-label={etiqueta}
        onClick={abrir}
        onKeyDown={manejarTeclaFila(abrir)}
      >
        <EmpresaCelda solicitud={solicitud} />
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[#94A3B8] font-semibold">Fecha y hora</p>
          <p className="text-sm font-medium text-[#0F172A]">{formatFechaCorta(solicitud.fecha_evento)}</p>
          <p className="text-xs text-[#64748B]">{formatHora(solicitud.hora_inicio)}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[#94A3B8] font-semibold">Promotor</p>
          <p className="text-sm text-[#334155] truncate">{solicitud.promotor_nombre || solicitud.user_full_name || '—'}</p>
        </div>
        <EstadoBadge estado={solicitud.estado} visible={solicitud.estado_visible} />
        {solicitud.estado === 'cancelado' && solicitud.motivo_cancelacion && (
          <p className="text-[11px] text-[#334155]">Motivo: {solicitud.motivo_cancelacion}</p>
        )}
        <AccionesFila solicitud={solicitud} {...acciones} />
      </div>
    )
  }

  return (
    <tr
      className={`border-b border-[#F1F5F9] last:border-b-0 ${CLASE_FILA_CLICKEABLE} ${claseAcentoEstado(solicitud.estado)}`}
      data-testid={`gestor-fila-${solicitud.id}`}
      tabIndex={0}
      aria-label={etiqueta}
      onClick={abrir}
      onKeyDown={manejarTeclaFila(abrir)}
    >
      <td className="px-4 py-3 align-middle"><EmpresaCelda solicitud={solicitud} /></td>
      <td className="px-3 py-3 align-middle whitespace-nowrap">
        <p className="text-sm font-medium text-[#0F172A]">{formatFechaCorta(solicitud.fecha_evento)}</p>
        <p className="text-xs text-[#64748B]">{formatHora(solicitud.hora_inicio)}</p>
      </td>
      <td className="px-3 py-3 align-middle">
        <p className="text-sm text-[#334155] truncate">{solicitud.promotor_nombre || solicitud.user_full_name || '—'}</p>
      </td>
      <td className="px-3 py-3 align-middle whitespace-nowrap">
        <EstadoBadge estado={solicitud.estado} visible={solicitud.estado_visible} />
        {solicitud.estado === 'cancelado' && solicitud.motivo_cancelacion && (
          <p className="text-[11px] text-[#334155] mt-1 whitespace-normal">Motivo: {solicitud.motivo_cancelacion}</p>
        )}
      </td>
      <td className="px-4 py-3 align-middle">
        <AccionesFila solicitud={solicitud} {...acciones} />
      </td>
    </tr>
  )
}

export default function GestorComercialView({ tab }) {
  const { user } = useAuth()
  const [filtros, setFiltros] = useState(filtrosVacios)
  const [catalogos, setCatalogos] = useState(null)
  const [dash, setDash] = useState(null)
  const [cola, setCola] = useState({ en_validacion: [], reprogramaciones: [], devueltas_recreacion: [], en_correccion: [] })
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState(null)
  const [motivo, setMotivo] = useState(null)
  const [solucionar, setSolucionar] = useState(null)
  const [lista, setLista] = useState([])
  const [reprogramar, setReprogramar] = useState(null)
  const [cancelar, setCancelar] = useState(null)
  const [detalle, setDetalle] = useState(null)
  const [revisar, setRevisar] = useState(null)
  const [revisarLote, setRevisarLote] = useState(null)
  const [filtroKpi, setFiltroKpi] = useState('por_validar')
  const [modoVista, setModoVista] = useState('lista')
  const [busqueda, setBusqueda] = useState('')
  const rango = rangoPeriodo(filtros.periodo)
  const meses = useMemo(() => opcionesPeriodo().filter((o) => o.value !== 'trimestre'), [])

  const cargar = useCallback(async () => {
    setLoading(true)
    setErrorCarga(null)
    try {
      const params = paramsDeFiltros({ ...filtros, empresa: '' }, rango)
      const [{ data: cat }, { data: d }, { data: c }, { data: sols }] = await Promise.all([
        api.get('/comercial/catalogos'),
        api.get('/comercial/dashboard', { params }),
        api.get('/comercial/cola', { params }),
        api.get('/comercial/solicitudes', { params }),
      ])
      setCatalogos(cat)
      setDash(d)
      setCola(c)
      setLista(sols || [])
    } catch (e) {
      setErrorCarga(getErrorMessage(e, 'No se pudo cargar la validación'))
      notify.apiError(e, 'No se pudo cargar la validación')
    } finally {
      setLoading(false)
    }
  }, [filtros, rango.desde, rango.hasta])

  useEffect(() => { cargar() }, [cargar])

  const equipo = catalogos?.gestor_actual
  const k = dash?.kpis || {}
  const conteos = {
    por_validar: cola.en_validacion?.length ?? k.por_validar ?? 0,
    reprogramaciones: cola.reprogramaciones?.length ?? k.reprogramaciones_por_validar ?? 0,
    por_corregir: cola.devueltas_recreacion?.length ?? k.devueltas_recreacion ?? 0,
    en_correccion: cola.en_correccion?.length ?? k.en_correccion ?? 0,
    por_programar: cola.conteos?.por_programar ?? cola.por_programar?.length ?? k.por_programar ?? lista.filter((s) => s.estado === 'pendiente').length,
    canceladas: cola.conteos?.canceladas ?? cola.canceladas?.length ?? k.canceladas ?? lista.filter((s) => s.estado === 'cancelado').length,
  }

  const filas = useMemo(() => {
    let fuente = lista
    if (filtroKpi === 'por_validar') fuente = cola.en_validacion || []
    else if (filtroKpi === 'reprogramaciones') fuente = cola.reprogramaciones || []
    else if (filtroKpi === 'por_corregir') fuente = cola.devueltas_recreacion || []
    else if (filtroKpi === 'en_correccion') fuente = cola.en_correccion || []
    else if (filtroKpi === 'por_programar') fuente = (cola.por_programar && cola.por_programar.length) ? cola.por_programar : lista.filter((s) => s.estado === 'pendiente')
    else if (filtroKpi === 'canceladas') fuente = (cola.canceladas && cola.canceladas.length) ? cola.canceladas : lista.filter((s) => s.estado === 'cancelado')
    const filtradas = fuente.filter((s) => coincideEmpresa(s, busqueda) && coincidePromotor(s, filtros.promotor_id))
    if (filtroKpi === 'por_validar' || !filtroKpi) {
      return agruparSolicitudesLote(filtradas, { estados: ['en validacion comercial'] })
    }
    return filtradas
  }, [lista, cola, filtroKpi, busqueda, filtros.promotor_id])

  const confirmar = async (id) => {
    try {
      await api.post(`/comercial/solicitudes/${id}/confirmar`)
      notify.success('Solicitud confirmada y enviada a Recreación')
      await cargar()
    } catch (e) {
      notify.apiError(e, 'No se pudo confirmar')
      throw e
    }
  }

  const enviarMotivo = async (texto) => {
    try {
      if (motivo.tipo === 'reprogramacion') {
        await api.post(`/comercial/solicitudes/${motivo.id}/reprogramacion/rechazar`, { motivo: texto })
        notify.success('Reprogramación rechazada. Se restauró la programación original')
      } else if (motivo.tipo === 'promotor') {
        await api.post(`/comercial/solicitudes/${motivo.id}/devolver-promotor`, { motivo: texto })
        notify.success('Solicitud devuelta al promotor')
      } else {
        await api.post(`/comercial/solicitudes/${motivo.id}/devolver`, { motivo: texto })
        notify.success('Solicitud devuelta al promotor')
      }
      setMotivo(null)
      cargar()
    } catch (e) {
      notify.apiError(e, 'No se pudo devolver')
    }
  }

  const aprobarReprogramacion = async (id) => {
    try {
      await api.post(`/comercial/solicitudes/${id}/reprogramacion/aprobar`)
      notify.success('Reprogramación aprobada y enviada a Recreación')
      await cargar()
    } catch (e) {
      notify.apiError(e, 'No se pudo aprobar la reprogramación')
      throw e
    }
  }

  const abrirDetalle = async (solicitud) => {
    setDetalle(solicitud)
    try {
      const { data } = await api.get(`/solicitudes/${solicitud.id}`)
      setDetalle((actual) => (actual && actual.id === solicitud.id ? { ...solicitud, ...data } : actual))
    } catch {
      // El listado ya trae empresa, fecha, promotor y estado.
    }
  }

  const abrirMotivo = (solicitud, tipo) => setMotivo({
    id: solicitud.id,
    tipo,
    empresa: solicitud.empresa,
    motivo: solicitud.motivo_devolucion,
  })

  const acciones = {
    onRevisar: setRevisar,
    onDevolver: abrirMotivo,
    onRechazarReprog: (solicitud) => setMotivo({ id: solicitud.id, tipo: 'reprogramacion', empresa: solicitud.empresa }),
    onSolucionar: setSolucionar,
    onDetalle: abrirDetalle,
    onReprogramar: setReprogramar,
    onCancelar: setCancelar,
  }

  const pillEquipo = equipo?.nombre ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200">
      Equipo de {equipo.nombre}
      {(equipo.promotores || []).length > 0 && (
        <span className="text-slate-400">· {(equipo.promotores || []).length} promotor{(equipo.promotores || []).length !== 1 ? 'es' : ''}</span>
      )}
    </span>
  ) : null

  const encabezado = (title) => (
    <ExecutivePageHeader
      title={title}
      maxWidthClass="max-w-6xl 2xl:max-w-7xl"
      actions={pillEquipo}
    />
  )

  if (tab === 'calendario') {
    return (
      <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]">
        {encabezado('Calendario completo')}
        <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl px-3 sm:px-6 -mt-8 sm:-mt-10 pb-8">
          <Suspense fallback={<SkeletonWeekGrid />}>
            <CalendarioComercial rol="gestor" titulo="Calendario" compacto />
          </Suspense>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]" data-testid="gestor-validacion">
      {encabezado('Solicitudes')}
      <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl space-y-4 px-3 sm:px-6 -mt-8 sm:-mt-10 pb-8">
        {errorCarga && (
          <AlertBanner tone="error" title="No se pudo cargar la validación" onRetry={cargar}>
            {errorCarga}
          </AlertBanner>
        )}

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3" data-testid="gestor-kpis">
          {KPI_FILTROS.map((kpi) => {
            const Icon = kpi.icon
            const activo = filtroKpi === kpi.id
            return (
              <button
                key={kpi.id}
                type="button"
                data-testid={`gestor-kpi-${kpi.id}`}
                aria-pressed={activo}
                onClick={() => setFiltroKpi((actual) => (actual === kpi.id ? '' : kpi.id))}
                className={`relative text-left rounded-xl p-2.5 sm:p-4 text-white border transition-transform duration-150 hover:-translate-y-0.5 ${
                  activo ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0B1220] border-white/70' : 'border-white/20'
                }`}
                style={{ background: kpi.gradient, boxShadow: kpi.shadow }}
              >
                <span className="absolute top-2 right-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-white">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                {activo && (
                  <span className="absolute bottom-2 right-2 hidden sm:inline-flex rounded-full bg-white/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide">
                    Filtro activo
                  </span>
                )}
                <p className="pr-7 text-2xl sm:text-3xl font-extrabold tracking-tight leading-none">{conteos[kpi.id]}</p>
                <p className="text-[11px] sm:text-xs font-semibold text-white/95 mt-1 leading-tight">{kpi.label}</p>
              </button>
            )
          })}
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center gap-2" data-testid="gestor-controles">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Buscar empresa</span>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
            <input
              aria-label="Buscar empresa"
              className="field-input py-2 pl-9 text-xs w-full"
              placeholder="Buscar empresa…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <label>
              <span className="sr-only">Mes</span>
              <select
                aria-label="Mes"
                className="field-select py-2 text-xs"
                value={filtros.periodo}
                onChange={(e) => setFiltros((prev) => ({ ...prev, periodo: e.target.value }))}
              >
                {meses.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            <label>
              <span className="sr-only">Promotor</span>
              <select
                aria-label="Promotor"
                className="field-select py-2 text-xs"
                value={filtros.promotor_id}
                onChange={(e) => setFiltros((prev) => ({ ...prev, promotor_id: e.target.value }))}
              >
                <option value="">Promotor</option>
                {(catalogos?.promotores || []).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </label>
            <button
              type="button"
              data-testid="gestor-filtro-todas"
              onClick={() => setFiltroKpi('')}
              className={`rounded-md px-2.5 py-2 text-[11px] font-semibold ${
                !filtroKpi ? 'bg-[#0F172A] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Todas
            </button>
            <ChipFiltroSolicitudes
              testId="chip-por-programar"
              tono="por_programar"
              label="Por programar"
              count={conteos.por_programar}
              activo={filtroKpi === 'por_programar'}
              onClick={() => setFiltroKpi((actual) => (actual === 'por_programar' ? '' : 'por_programar'))}
            />
            <ChipFiltroSolicitudes
              testId="chip-canceladas"
              tono="canceladas"
              label="Canceladas"
              count={conteos.canceladas}
              activo={filtroKpi === 'canceladas'}
              onClick={() => setFiltroKpi((actual) => (actual === 'canceladas' ? '' : 'canceladas'))}
            />
            <div className="ml-auto inline-flex rounded-lg border border-[#E5E7EB] bg-white p-0.5" role="group" aria-label="Vista">
              <button
                type="button"
                data-testid="gestor-modo-lista"
                onClick={() => setModoVista('lista')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${
                  modoVista === 'lista' ? 'bg-[#0F172A] text-white' : 'text-[#64748B]'
                }`}
              >
                <List className="w-3.5 h-3.5" aria-hidden="true" />
                Lista
              </button>
              <button
                type="button"
                data-testid="gestor-modo-calendario"
                onClick={() => setModoVista('calendario')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${
                  modoVista === 'calendario' ? 'bg-[#0F172A] text-white' : 'text-[#64748B]'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
                Calendario
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-ink-400">Cargando…</p>
        ) : modoVista === 'calendario' ? (
          <Suspense fallback={<SkeletonWeekGrid />}>
            <CalendarioComercial rol="gestor" titulo="Calendario" compacto />
          </Suspense>
        ) : (
          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]" data-testid="gestor-lista">
            <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-[#F8FAFC]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                {filtroKpi === 'canceladas' ? 'Canceladas' : filtroKpi === 'por_programar' ? 'Por programar' : filtroKpi ? (KPI_FILTROS.find((item) => item.id === filtroKpi)?.label || 'Filtro') : 'Todas'} · {filas.length}
              </p>
              <p className="text-[11px] text-[#94A3B8] hidden sm:block">
                {filtroKpi ? LEYENDA_FILTRO[filtroKpi] : 'Solicitudes del equipo'}
              </p>
            </div>
            {filas.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <CheckCircle2 className="w-8 h-8 text-[#16A34A] mx-auto mb-2" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#111827]">No hay solicitudes en esta vista</p>
                <p className="text-xs text-[#64748B] mt-1">Prueba otro filtro, mes o búsqueda.</p>
              </div>
            ) : (
              <>
                <table className="hidden lg:table w-full table-fixed">
                  <colgroup>
                    <col className="w-[26%]" />
                    <col className="w-[13%]" />
                    <col className="w-[15%]" />
                    <col className="w-[20%]" />
                    <col className="w-[26%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-[#F1F5F9] text-[10px] uppercase tracking-wider text-[#94A3B8] font-semibold">
                      <th className="text-left px-4 py-2.5">Empresa / actividad</th>
                      <th className="text-left px-3 py-2.5">Fecha y hora</th>
                      <th className="text-left px-3 py-2.5">Promotor</th>
                      <th className="text-left px-3 py-2.5">Estado</th>
                      <th className="text-right px-4 py-2.5">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((s) => (
                      s.esLote ? (
                        <tr
                          key={s.id}
                          data-testid={`gestor-lote-${s.lote_id}`}
                          className={CLASE_FILA_CLICKEABLE}
                          tabIndex={0}
                          aria-label={`Revisar lote de ${s.empresa}`}
                          onClick={() => setRevisarLote(s.lote_id)}
                          onKeyDown={manejarTeclaFila(() => setRevisarLote(s.lote_id))}
                        >
                          <td colSpan={5} className="px-3 py-2">
                            <LoteMasivaCard lote={s} accionLabel="Revisar" onAccion={() => setRevisarLote(s.lote_id)} />
                          </td>
                        </tr>
                      ) : (
                        <FilaSolicitud key={s.id} solicitud={s} acciones={acciones} variant="tabla" />
                      )
                    ))}
                  </tbody>
                </table>
                <div className="lg:hidden">
                  {filas.map((s) => (
                    s.esLote ? (
                      <div
                        key={`m-${s.id}`}
                        className={`p-3 ${CLASE_TARJETA_CLICKEABLE}`}
                        data-testid={`gestor-lote-movil-${s.lote_id}`}
                        tabIndex={0}
                        aria-label={`Revisar lote de ${s.empresa}`}
                        onClick={() => setRevisarLote(s.lote_id)}
                        onKeyDown={manejarTeclaFila(() => setRevisarLote(s.lote_id))}
                      >
                        <LoteMasivaCard lote={s} accionLabel="Revisar" onAccion={() => setRevisarLote(s.lote_id)} />
                      </div>
                    ) : (
                      <FilaSolicitud key={`m-${s.id}`} solicitud={s} acciones={acciones} variant="movil" />
                    )
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {motivo && (
        <MotivoModal
          title={motivo.tipo === 'reprogramacion' ? 'Rechazar reprogramación' : motivo.tipo === 'promotor' ? 'Devolver al Promotor' : 'Devolver al promotor'}
          confirmLabel={motivo.tipo === 'reprogramacion' ? 'Rechazar y restaurar' : 'Devolver'}
          info={motivo.tipo === 'reprogramacion'
            ? `${motivo.empresa} · la actividad volverá a Programado con su fecha, horario y recreadores originales${motivo.motivo ? ` · Motivo de Recreación: ${motivo.motivo}` : ''}`
            : `${motivo.empresa}${motivo.motivo ? ` · Motivo de Recreación: ${motivo.motivo}` : ''}`}
          onClose={() => setMotivo(null)}
          onConfirm={enviarMotivo}
        />
      )}
      {solucionar && (
        <Suspense fallback={<LazyFallback fullScreen label="Cargando formulario…" />}>
          <SolicitudModal
            solicitud={solucionar}
            modo="solucionar"
            onClose={() => setSolucionar(null)}
            onSuccess={() => { setSolucionar(null); cargar() }}
          />
        </Suspense>
      )}
      {revisarLote && (
        <RevisarLoteModal
          loteId={revisarLote}
          onClose={() => setRevisarLote(null)}
          onSuccess={() => { setRevisarLote(null); cargar() }}
        />
      )}
      {revisar && (
        <RevisarSolicitudModal
          solicitud={revisar}
          modo={revisar.estado === 'en reprogramacion comercial' ? 'reprogramacion' : 'validacion'}
          empresas={catalogos?.empresas}
          onClose={() => setRevisar(null)}
          onAprobar={revisar.estado === 'en reprogramacion comercial' ? aprobarReprogramacion : confirmar}
          onDevolver={(solicitud, tipo) => {
            setRevisar(null)
            abrirMotivo(solicitud, tipo)
          }}
        />
      )}
      {detalle && (
        <SolicitudDetailModal
          solicitud={detalle}
          user={user}
          onClose={() => setDetalle(null)}
          onReprogramar={puedeReprogramarSolicitud(detalle) ? (sol) => { setDetalle(null); setReprogramar(sol) } : undefined}
          onSolicitarCancelacion={puedeCancelarSolicitud(detalle) ? (sol) => { setDetalle(null); setCancelar(sol) } : undefined}
        />
      )}
      {reprogramar && (
        <ReprogramarModal
          solicitud={reprogramar}
          onClose={() => setReprogramar(null)}
          onSuccess={() => { setReprogramar(null); cargar() }}
        />
      )}
      {cancelar && (
        <CancelarModal
          solicitud={cancelar}
          onClose={() => setCancelar(null)}
          onSuccess={() => { setCancelar(null); cargar() }}
        />
      )}
    </div>
  )
}
