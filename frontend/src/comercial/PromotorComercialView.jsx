import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Search,
} from 'lucide-react'
import api from '../services/api'
import { notify } from '../utils/notify'
import { formatHora } from '../utils/timeFormat'
import { formatFechaCorta } from './fechas'
import { filtrosVacios, paramsDeFiltros } from './Filtros'
import {
  opcionesPeriodo,
  rangoPeriodo,
  puedeReprogramarSolicitud,
  puedeCancelarSolicitud,
} from './constants'
import { EstadoBadge } from './ui'
import ReprogramarModal from './ReprogramarModal'
import CancelarModal from './CancelarModal'
import SolicitudDetailModal from '../components/SolicitudDetailModal'
import useAuth from '../hooks/useAuth'
import AlertBanner from '../components/ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'
import { SkeletonWeekGrid } from '../components/ui/Skeleton'
import LazyFallback from '../components/ui/LazyFallback'
import ExecutivePageHeader from '../components/ui/ExecutivePageHeader'
import LoteMasivaCard from '../components/LoteMasivaCard'
import { agruparSolicitudesLote } from '../utils/agruparLotes'
import {
  CLASE_FILA_CLICKEABLE,
  CLASE_TARJETA_CLICKEABLE,
  detenerPropagacion,
  manejarTeclaFila,
} from '../utils/filaClickeable'

const SolicitudModal = lazy(() => import('../components/SolicitudModal'))
const CalendarioComercial = lazy(() => import('./CalendarioComercial'))

const KPI_FILTROS = [
  {
    id: 'en_validacion',
    label: 'En validación',
    icon: Clock3,
    gradient: 'linear-gradient(135deg, #F59E0B 0%, #EA580C 100%)',
    shadow: '0 10px 22px rgba(234, 88, 12, 0.28)',
  },
  {
    id: 'por_corregir',
    label: 'Por corregir',
    icon: AlertTriangle,
    gradient: 'linear-gradient(135deg, #F43F5E 0%, #E11D48 100%)',
    shadow: '0 10px 22px rgba(225, 29, 72, 0.28)',
  },
  {
    id: 'programadas',
    label: 'Programadas',
    icon: CalendarDays,
    gradient: 'linear-gradient(135deg, #3B82F6 0%, #4F46E5 100%)',
    shadow: '0 10px 22px rgba(79, 70, 229, 0.28)',
  },
  {
    id: 'finalizadas',
    label: 'Finalizadas',
    icon: CheckCircle2,
    gradient: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
    shadow: '0 10px 22px rgba(5, 150, 105, 0.28)',
  },
]

const LEYENDA_FILTRO = {
  en_validacion: 'Mostrando solicitudes en validación comercial',
  por_corregir: 'Mostrando solicitudes por corregir',
  programadas: 'Mostrando solicitudes programadas',
  finalizadas: 'Mostrando solicitudes finalizadas',
  por_programar: 'Mostrando solicitudes por programar',
  canceladas: 'Mostrando solicitudes canceladas',
}

function coincideEmpresa(solicitud, termino) {
  const q = String(termino || '').trim().toLowerCase()
  if (!q) return true
  return String(solicitud.empresa || '').toLowerCase().includes(q)
}

function coincideTipo(solicitud, tipo) {
  if (!tipo) return true
  return String(solicitud.tipo_servicio || '') === String(tipo)
}

function esPorCorregir(solicitud) {
  return solicitud.estado === 'por corregir' || solicitud.estado === 'devuelta por recreacion'
}

function coincideFiltro(solicitud, filtro) {
  if (!filtro) return true
  if (filtro === 'en_validacion') return solicitud.estado === 'en validacion comercial'
  if (filtro === 'por_corregir') return esPorCorregir(solicitud)
  if (filtro === 'programadas') return solicitud.estado === 'programado'
  if (filtro === 'finalizadas') return solicitud.estado === 'finalizado'
  if (filtro === 'por_programar') return solicitud.estado === 'pendiente'
  if (filtro === 'canceladas') return solicitud.estado === 'cancelado'
  return true
}

function inicialesEmpresa(nombre) {
  if (!nombre) return '?'
  const partes = String(nombre).trim().split(/\s+/).filter(Boolean)
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase()
}

function nombresRecreadores(solicitud) {
  const lista = solicitud?.recreadores_asignados || []
  if (lista.length) {
    return lista.map((r) => r.full_name || r.username).filter(Boolean).join(', ')
  }
  return solicitud?.recreador || solicitud?.recreador_full_name || ''
}

function motivoVisible(solicitud) {
  if (solicitud.estado === 'cancelado') {
    return solicitud.motivo_cancelacion || solicitud.motivo_devolucion || ''
  }
  if (esPorCorregir(solicitud)) {
    return solicitud.motivo_devolucion || solicitud.motivo_congelacion || ''
  }
  return ''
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

function AccionesFila({ solicitud, onCorregir, onReprogramar, onCancelar }) {
  const btn = 'inline-flex items-center justify-center rounded-md border px-2.5 py-1.5 text-[11px] font-semibold min-h-[36px]'
  const ghost = `${btn} border-[#E5E7EB] bg-white text-[#334155] hover:border-[#1A6B3A] hover:text-[#1A6B3A]`
  const primary = `${btn} border-[#1A6B3A] bg-[#1A6B3A] text-white hover:bg-[#14532D]`
  const danger = `${btn} border-[#FECACA] bg-white text-[#B91C1C] hover:bg-[#FEF2F2]`
  const puedeCorregir = solicitud.estado === 'por corregir'
  const puedeReprogramar = puedeReprogramarSolicitud(solicitud)
  const puedeCancelar = puedeCancelarSolicitud(solicitud)

  if (!puedeCorregir && !puedeReprogramar && !puedeCancelar) return null

  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {puedeCorregir && (
        <button type="button" className={primary} onClick={detenerPropagacion(() => onCorregir(solicitud))}>
          Corregir y reenviar
        </button>
      )}
      {puedeReprogramar && (
        <button type="button" className={ghost} onClick={detenerPropagacion(() => onReprogramar(solicitud))}>
          Reprogramar
        </button>
      )}
      {puedeCancelar && (
        <button type="button" className={danger} onClick={detenerPropagacion(() => onCancelar(solicitud))}>
          Cancelar
        </button>
      )}
    </div>
  )
}

function FilaSolicitud({ solicitud, acciones, variant = 'tabla' }) {
  const abrir = () => acciones.onDetalle(solicitud)
  const etiqueta = `Ver detalle de ${solicitud.empresa}`
  const recreador = nombresRecreadores(solicitud)
  const motivo = motivoVisible(solicitud)
  const mostrarRecreador = solicitud.estado === 'programado' || solicitud.estado === 'finalizado'

  if (variant === 'movil') {
    return (
      <div
        className={`space-y-2 px-3 py-3 border-b border-[#F1F5F9] last:border-b-0 ${CLASE_TARJETA_CLICKEABLE}`}
        data-testid={`promotor-fila-movil-${solicitud.id}`}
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
          <p className="text-[10px] uppercase tracking-wider text-[#94A3B8] font-semibold">Ciudad / sede</p>
          <p className="text-sm text-[#334155] truncate">{solicitud.ciudad || solicitud.direccion || '—'}</p>
        </div>
        {mostrarRecreador && (
          <div>
            <p className="text-[10px] uppercase tracking-wider text-[#94A3B8] font-semibold">Recreador</p>
            <p className="text-sm text-[#334155] truncate">{recreador || '—'}</p>
          </div>
        )}
        <EstadoBadge estado={solicitud.estado} visible={solicitud.estado_visible} />
        {motivo && (
          <p className="text-[11px] text-[#B91C1C] leading-snug">Motivo: {motivo}</p>
        )}
        {solicitud.estado === 'devuelta por recreacion' && (
          <p className="text-[10px] text-[#64748B]">Solo lectura hasta que tu Gestor decida</p>
        )}
        <AccionesFila solicitud={solicitud} {...acciones} />
      </div>
    )
  }

  return (
    <tr
      className={`border-b border-[#F1F5F9] last:border-b-0 ${CLASE_FILA_CLICKEABLE}`}
      data-testid={`promotor-fila-${solicitud.id}`}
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
        <p className="text-sm text-[#334155] truncate">{solicitud.ciudad || '—'}</p>
        {solicitud.direccion && (
          <p className="text-[11px] text-[#94A3B8] truncate">{solicitud.direccion}</p>
        )}
      </td>
      <td className="px-3 py-3 align-middle">
        <p className="text-sm text-[#334155] truncate">{mostrarRecreador ? (recreador || '—') : '—'}</p>
      </td>
      <td className="px-3 py-3 align-middle">
        <EstadoBadge estado={solicitud.estado} visible={solicitud.estado_visible} />
        {motivo && (
          <p className="text-[11px] text-[#B91C1C] mt-1 leading-snug line-clamp-2">Motivo: {motivo}</p>
        )}
        {solicitud.estado === 'devuelta por recreacion' && (
          <p className="text-[10px] text-[#64748B] mt-0.5">Solo lectura hasta que tu Gestor decida</p>
        )}
      </td>
      <td className="px-4 py-3 align-middle">
        <AccionesFila solicitud={solicitud} {...acciones} />
      </td>
    </tr>
  )
}

export default function PromotorComercialView({ tab }) {
  const { user } = useAuth()
  const [filtros, setFiltros] = useState(filtrosVacios)
  const [catalogos, setCatalogos] = useState(null)
  const [lista, setLista] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState(null)
  const [nueva, setNueva] = useState(false)
  const [corregir, setCorregir] = useState(null)
  const [reprogramar, setReprogramar] = useState(null)
  const [cancelar, setCancelar] = useState(null)
  const [detalle, setDetalle] = useState(null)
  const [filtroVista, setFiltroVista] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const rango = rangoPeriodo(filtros.periodo)
  const meses = useMemo(() => opcionesPeriodo().filter((o) => o.value !== 'trimestre'), [])

  const cargar = useCallback(async () => {
    setLoading(true)
    setErrorCarga(null)
    try {
      const params = paramsDeFiltros({ ...filtros, empresa: '', tipo: '', estado: '' }, rango)
      const [{ data: cat }, { data: sols }] = await Promise.all([
        api.get('/comercial/catalogos'),
        api.get('/comercial/solicitudes', { params }),
      ])
      setCatalogos(cat)
      setLista(sols || [])
    } catch (e) {
      setErrorCarga(getErrorMessage(e, 'No se pudo cargar tus solicitudes'))
      notify.apiError(e, 'No se pudo cargar tus solicitudes')
    } finally {
      setLoading(false)
    }
  }, [filtros.periodo, rango.desde, rango.hasta])

  useEffect(() => { cargar() }, [cargar])

  const gestor = catalogos?.mi_gestor?.nombre || 'tu Gestor'
  const baseFiltrada = useMemo(
    () => lista.filter((s) => coincideEmpresa(s, busqueda) && coincideTipo(s, filtros.tipo)),
    [lista, busqueda, filtros.tipo],
  )
  const conteos = useMemo(() => ({
    en_validacion: baseFiltrada.filter((s) => s.estado === 'en validacion comercial').length,
    por_corregir: baseFiltrada.filter(esPorCorregir).length,
    programadas: baseFiltrada.filter((s) => s.estado === 'programado').length,
    finalizadas: baseFiltrada.filter((s) => s.estado === 'finalizado').length,
    por_programar: baseFiltrada.filter((s) => s.estado === 'pendiente').length,
    canceladas: baseFiltrada.filter((s) => s.estado === 'cancelado').length,
    todas: baseFiltrada.length,
  }), [baseFiltrada])

  const filas = useMemo(() => {
    const filtradas = baseFiltrada.filter((s) => coincideFiltro(s, filtroVista))
    return agruparSolicitudesLote(filtradas, { estados: ['pendiente', 'en validacion comercial'] })
  }, [baseFiltrada, filtroVista])

  const abrirDetalle = async (solicitud) => {
    setDetalle(solicitud)
    try {
      const { data } = await api.get(`/solicitudes/${solicitud.id}`)
      setDetalle((actual) => (actual && actual.id === solicitud.id ? { ...solicitud, ...data } : actual))
    } catch {
      // El listado ya trae empresa, fecha, ciudad y estado.
    }
  }

  const abrirLote = (lote) => {
    const primera = lote?.hijas?.[0]
    if (primera) abrirDetalle(primera)
  }

  const acciones = {
    onDetalle: abrirDetalle,
    onCorregir: setCorregir,
    onReprogramar: setReprogramar,
    onCancelar: setCancelar,
  }

  const toggleFiltro = (id) => {
    setFiltroVista((actual) => (actual === id ? '' : id))
  }

  if (tab === 'calendario') {
    return (
      <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]">
        <ExecutivePageHeader
          title="Calendario"
          subtitle="Consulta las actividades comerciales programadas."
          maxWidthClass="max-w-6xl 2xl:max-w-7xl"
        />
        <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl px-3 sm:px-6 -mt-8 sm:-mt-10 pb-8">
          <Suspense fallback={<SkeletonWeekGrid />}>
            <CalendarioComercial rol="promotor" titulo="Calendario" />
          </Suspense>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]" data-testid="promotor-solicitudes">
      <ExecutivePageHeader
        title="Solicitudes"
        subtitle={`Tu Gestor asignado: ${gestor}`}
        maxWidthClass="max-w-6xl 2xl:max-w-7xl"
        actions={(
          <button
            type="button"
            onClick={() => setNueva(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#16A34A] hover:bg-[#1A6B3A] px-2.5 py-1.5 sm:px-3.5 text-[11px] sm:text-xs font-semibold text-white"
          >
            + Nueva solicitud
          </button>
        )}
      />
      <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl space-y-4 px-3 sm:px-6 -mt-8 sm:-mt-10 pb-8">
        {errorCarga && (
          <AlertBanner tone="error" title="No se pudo cargar tus solicitudes" onRetry={cargar}>
            {errorCarga}
          </AlertBanner>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="promotor-kpis">
          {KPI_FILTROS.map((kpi) => {
            const Icon = kpi.icon
            const activo = filtroVista === kpi.id
            return (
              <button
                key={kpi.id}
                type="button"
                data-testid={`promotor-kpi-${kpi.id}`}
                aria-pressed={activo}
                onClick={() => toggleFiltro(kpi.id)}
                className={`kpi-card relative text-left rounded-xl p-2.5 sm:p-4 text-white border transition-transform duration-150 hover:-translate-y-0.5 ${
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

        {conteos.por_corregir > 0 && filtroVista !== 'por_corregir' && (
          <div
            className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2"
            data-testid="promotor-aviso-corregir"
          >
            <p className="text-xs sm:text-sm font-semibold text-[#9F1239] min-w-0">
              Tienes {conteos.por_corregir} solicitud{conteos.por_corregir !== 1 ? 'es' : ''} por corregir
            </p>
            <button
              type="button"
              onClick={() => setFiltroVista('por_corregir')}
              className="sm:ml-auto inline-flex items-center justify-center rounded-md border border-[#E11D48] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#BE185D] hover:bg-[#FFF1F2]"
            >
              Ver por corregir
            </button>
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-center gap-2" data-testid="promotor-controles">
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
              <span className="sr-only">Periodo</span>
              <select
                aria-label="Periodo"
                className="field-select py-2 text-xs"
                value={filtros.periodo}
                onChange={(e) => setFiltros((prev) => ({ ...prev, periodo: e.target.value }))}
              >
                {meses.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            <label>
              <span className="sr-only">Tipo</span>
              <select
                aria-label="Tipo"
                className="field-select py-2 text-xs"
                value={filtros.tipo}
                onChange={(e) => setFiltros((prev) => ({ ...prev, tipo: e.target.value }))}
              >
                <option value="">Todos los tipos</option>
                {(catalogos?.tipos || []).map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2" data-testid="promotor-chips">
          <button
            type="button"
            data-testid="promotor-chip-todas"
            onClick={() => setFiltroVista('')}
            className={`rounded-full border px-2.5 py-1.5 text-[11px] font-semibold ${
              !filtroVista
                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                : 'bg-white text-[#64748B] border-[#E5E7EB] hover:text-[#0F172A]'
            }`}
          >
            Todas ({conteos.todas})
          </button>
          <button
            type="button"
            data-testid="promotor-chip-por_programar"
            onClick={() => toggleFiltro('por_programar')}
            className={`rounded-full border px-2.5 py-1.5 text-[11px] font-semibold ${
              filtroVista === 'por_programar'
                ? 'bg-[#D97706] text-white border-[#D97706]'
                : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
            }`}
          >
            Por programar ({conteos.por_programar})
          </button>
          <button
            type="button"
            data-testid="promotor-chip-canceladas"
            onClick={() => toggleFiltro('canceladas')}
            className={`rounded-full border px-2.5 py-1.5 text-[11px] font-semibold ${
              filtroVista === 'canceladas'
                ? 'bg-[#334155] text-white border-[#334155]'
                : 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]'
            }`}
          >
            Canceladas ({conteos.canceladas})
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-ink-400">Cargando…</p>
        ) : (
          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]" data-testid="promotor-lista">
            <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-[#F8FAFC]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                {filtroVista
                  ? (KPI_FILTROS.find((item) => item.id === filtroVista)?.label
                    || (filtroVista === 'por_programar' ? 'Por programar' : filtroVista === 'canceladas' ? 'Canceladas' : 'Filtro'))
                  : 'Todas'} · {filas.length}
              </p>
              <p className="text-[11px] text-[#94A3B8] hidden sm:block">
                {filtroVista ? LEYENDA_FILTRO[filtroVista] : 'Tus solicitudes del periodo'}
              </p>
            </div>
            {filas.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <CheckCircle2 className="w-8 h-8 text-[#16A34A] mx-auto mb-2" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#111827]">No hay solicitudes en esta vista</p>
                <p className="text-xs text-[#64748B] mt-1">Prueba otro filtro, periodo o búsqueda.</p>
              </div>
            ) : (
              <>
                <table className="hidden lg:table w-full table-fixed">
                  <colgroup>
                    <col className="w-[24%]" />
                    <col className="w-[12%]" />
                    <col className="w-[16%]" />
                    <col className="w-[14%]" />
                    <col className="w-[16%]" />
                    <col className="w-[18%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-[#F1F5F9] text-[10px] uppercase tracking-wider text-[#94A3B8] font-semibold">
                      <th className="text-left px-4 py-2.5">Empresa / actividad</th>
                      <th className="text-left px-3 py-2.5">Fecha y hora</th>
                      <th className="text-left px-3 py-2.5">Ciudad / sede</th>
                      <th className="text-left px-3 py-2.5">Recreador</th>
                      <th className="text-left px-3 py-2.5">Estado</th>
                      <th className="text-right px-4 py-2.5">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((s) => (
                      s.esLote ? (
                        <tr
                          key={s.id}
                          data-testid={`promotor-lote-${s.lote_id}`}
                          className={CLASE_FILA_CLICKEABLE}
                          tabIndex={0}
                          aria-label={`Ver detalle del lote de ${s.empresa}`}
                          onClick={() => abrirLote(s)}
                          onKeyDown={manejarTeclaFila(() => abrirLote(s))}
                        >
                          <td colSpan={6} className="px-3 py-2">
                            <LoteMasivaCard lote={s} accionLabel="Ver detalle" onAccion={() => abrirLote(s)} />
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
                        data-testid={`promotor-lote-movil-${s.lote_id}`}
                        tabIndex={0}
                        aria-label={`Ver detalle del lote de ${s.empresa}`}
                        onClick={() => abrirLote(s)}
                        onKeyDown={manejarTeclaFila(() => abrirLote(s))}
                      >
                        <LoteMasivaCard lote={s} accionLabel="Ver detalle" onAccion={() => abrirLote(s)} />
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

      {nueva && (
        <Suspense fallback={<LazyFallback fullScreen label="Cargando formulario…" />}>
          <SolicitudModal onClose={() => setNueva(false)} onSuccess={cargar} />
        </Suspense>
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
      {detalle && (
        <SolicitudDetailModal
          solicitud={detalle}
          user={user}
          onClose={() => setDetalle(null)}
          onReprogramar={puedeReprogramarSolicitud(detalle) ? (sol) => { setDetalle(null); setReprogramar(sol) } : undefined}
          onSolicitarCancelacion={puedeCancelarSolicitud(detalle) ? (sol) => { setDetalle(null); setCancelar(sol) } : undefined}
        />
      )}
      {corregir && (
        <Suspense fallback={<LazyFallback fullScreen label="Cargando formulario…" />}>
          <SolicitudModal
            solicitud={corregir}
            modo="corregir"
            onClose={() => setCorregir(null)}
            onSuccess={() => { setCorregir(null); cargar() }}
          />
        </Suspense>
      )}
    </div>
  )
}
