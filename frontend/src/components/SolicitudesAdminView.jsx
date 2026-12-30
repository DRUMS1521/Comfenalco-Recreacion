import { useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react'
import {
  BotonActualizarSolicitudes,
  CLASE_BTN_ENLACES_HEADER,
  CLASE_BTN_NUEVA_SOLICITUD_HEADER,
  IconoEnlacesTemporales,
} from './ui/solicitudesHeaderButtons'
import { formatHora } from '../utils/timeFormat'
import { textoJornadaOperativa } from '../utils/horarioAjustado'
import { formatFechaCorta } from '../comercial/fechas'
import { puedeCancelarSolicitud, puedeReprogramarSolicitud, rechazoReprogramacionPendiente } from '../comercial/constants'
import { BTN_REPROGRAMAR, BTN_SOLICITAR_CANCELACION } from './ui/btnCancel'
import ReprogramacionPendienteCard from '../comercial/ReprogramacionPendienteCard'
import CancelacionPendienteCard from '../comercial/CancelacionPendienteCard'
import { SkeletonList } from './ui/Skeleton'
import AlertBanner from './ui/AlertBanner'
import ExecutivePageHeader from './ui/ExecutivePageHeader'
import {
  contarFiltrosActivos,
  etiquetaBotonFiltros,
  panelFiltrosInicial,
  togglePanelFiltros,
} from './solicitudesFiltros'
import TipoClienteBadge from './TipoClienteBadge'
import DeportesBadges from './DeportesBadges'
import EnlaceExternoBadge from './EnlaceExternoBadge'
import EnlacesTemporalesPanel from './EnlacesTemporalesPanel'
import { nombreVisibleSolicitud } from '../utils/tipoCliente'
import { puedeGestionarEnlaces } from '../utils/enlacePublico'
import LoteMasivaCard from './LoteMasivaCard'
import ProgramarLoteModal from './ProgramarLoteModal'
import { loteDesdeApi, loteTienePendientesBandeja } from '../utils/agruparLotes'
import {
  CLASE_FILA_CLICKEABLE,
  CLASE_TARJETA_CLICKEABLE,
  detenerPropagacion,
  manejarTeclaFila,
} from '../utils/filaClickeable'
import ChipFiltroSolicitudes from './ChipFiltroSolicitudes'
import { BadgeFaltanRecreadores, BadgeSinRecreadorUrgente } from './AlertaRecreadorBadges'
import { esAlertaSinRecreador, puedeVerAlertaSinRecreador } from '../utils/alertaRecreador'

const PAGE_SIZES = [20, 50, 100]

const ESTADO_PILL = {
  pendiente: { label: 'Pendiente', dot: 'bg-[#D97706]', cls: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' },
  programado: { label: 'Programada', dot: 'bg-[#2563EB]', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  'por corregir': { label: 'Por Corregir', dot: 'bg-[#DC2626]', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  'devuelta por recreacion': { label: 'Por Corregir', dot: 'bg-[#DC2626]', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  finalizado: { label: 'Finalizada', dot: 'bg-[#16A34A]', cls: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]' },
  eliminado: { label: 'Eliminado', dot: 'bg-[#DC2626]', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  'reprogramacion por aprobar': { label: 'Reprogramación', dot: 'bg-[#2563EB]', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  'en reprogramacion comercial': { label: 'Reprog. comercial', dot: 'bg-[#2563EB]', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  'cancelacion por aprobar': { label: 'Cancelación por aprobar', dot: 'bg-[#BE123C]', cls: 'bg-[#FFF5F5] text-[#881337] border-[#FECDD3]' },
  cancelado: { label: 'Cancelada', dot: 'bg-[#334155]', cls: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]' },
}

function ymdLocal(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function mananaLocal() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return ymdLocal(d)
}

function inicialesEmpresa(nombre) {
  if (!nombre) return '?'
  const partes = String(nombre).trim().split(/\s+/).filter(Boolean)
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase()
}

function coberturaDe(sol) {
  const asignados = sol.recreadores_asignados?.length ?? (sol.recreador_id ? 1 : 0)
  const necesarios = Number(sol.cantidad_recreadores ?? 0)
  if (necesarios <= 0) {
    return { asignados, necesarios, etiqueta: 'sin cupo', tono: 'muted', completa: true }
  }
  if (asignados <= 0) {
    return { asignados, necesarios, etiqueta: 'sin asignar', tono: 'rojo', completa: false }
  }
  if (asignados < necesarios) {
    const faltan = necesarios - asignados
    return { asignados, necesarios, etiqueta: `faltan ${faltan}`, tono: 'ambar', completa: false }
  }
  return { asignados, necesarios, etiqueta: 'completa', tono: 'verde', completa: true }
}

function badgeFecha(fecha) {
  if (!fecha) return null
  if (fecha === ymdLocal()) return 'HOY'
  if (fecha === mananaLocal()) return 'MAÑANA'
  return null
}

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

function PinIcon({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  )
}

function EstadoPill({ estado }) {
  const cfg = ESTADO_PILL[estado] || { label: estado, dot: 'bg-slate-400', cls: 'bg-slate-50 text-slate-600 border-slate-200' }
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cfg.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  )
}

function BarraCobertura({ sol }) {
  const cob = coberturaDe(sol)
  const segmentos = Math.max(cob.necesarios, 1)
  const fillCls = cob.tono === 'verde' ? 'bg-[#16A34A]' : cob.tono === 'ambar' ? 'bg-[#D97706]' : cob.tono === 'rojo' ? 'bg-[#DC2626]' : 'bg-slate-300'
  const textCls = cob.tono === 'verde' ? 'text-[#166534]' : cob.tono === 'ambar' ? 'text-[#B45309]' : cob.tono === 'rojo' ? 'text-[#B91C1C]' : 'text-slate-500'
  return (
    <div className="min-w-[7.5rem]">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`text-xs font-bold ${textCls}`}>{cob.asignados}/{cob.necesarios || 0}</span>
        <span className={`text-[10px] font-medium ${textCls}`}>{cob.etiqueta}</span>
      </div>
      <div className="mt-1.5 flex gap-0.5" aria-hidden="true">
        {Array.from({ length: segmentos }).map((_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-sm ${i < cob.asignados ? fillCls : 'bg-slate-200'}`}
          />
        ))}
      </div>
    </div>
  )
}

function FechaHorario({ sol }) {
  const badge = badgeFecha(sol.fecha_evento)
  return (
    <div>
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-sm font-medium text-[#111827]">{formatFechaCorta(sol.fecha_evento)}</span>
        {badge && (
          <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${
            badge === 'HOY' ? 'bg-[#0F172A] text-white' : 'bg-[#EFF6FF] text-[#1D4ED8]'
          }`}>
            {badge}
          </span>
        )}
      </div>
      <p className="text-xs text-[#64748B] mt-0.5">
        {formatHora(sol.hora_inicio)}{sol.hora_fin ? ` – ${formatHora(sol.hora_fin)}` : ''}
      </p>
      {textoJornadaOperativa(sol) && (
        <p className="text-[10px] text-[#64748B] mt-0.5 leading-tight">{textoJornadaOperativa(sol)}</p>
      )}
    </div>
  )
}

function EmpresaServicio({ sol, user }) {
  const nombre = nombreVisibleSolicitud(sol)
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div className="w-9 h-9 rounded-full bg-[#E8F5EE] text-[#1A6B3A] flex items-center justify-center shrink-0 font-bold text-xs">
        {inicialesEmpresa(nombre)}
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <p className="font-semibold text-sm text-[#111827] truncate">{nombre}</p>
          <TipoClienteBadge tipo={sol.tipo_cliente} />
          <DeportesBadges solicitud={sol} />
          <EnlaceExternoBadge solicitud={sol} />
          <BadgeSinRecreadorUrgente sol={sol} user={user} />
          <BadgeFaltanRecreadores sol={sol} />
          {sol.lote_codigo && (
            <span className="inline-flex rounded-full bg-[#E8F5EE] px-1.5 py-0.5 text-[10px] font-semibold text-[#1A6B3A]">
              {sol.lote_codigo}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
          <span className="inline-flex max-w-full truncate rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-medium text-[#475569]">
            {sol.tipo_servicio}
          </span>
          <span className="text-[10px] font-medium text-[#94A3B8]">#{sol.id}</span>
        </div>
      </div>
    </div>
  )
}

function claseTarjetaEstado(estado, sol, user) {
  if (esAlertaSinRecreador(sol, user)) {
    return 'solicitud-card solicitud-card--alerta-urgente'
  }
  if (estado === 'cancelado') {
    return 'solicitud-card solicitud-card--cancelada'
  }
  if (estado === 'por corregir' || estado === 'devuelta por recreacion' || estado === 'eliminado') {
    return 'solicitud-card solicitud-card--corregir'
  }
  if (estado === 'pendiente') return 'solicitud-card solicitud-card--pendiente'
  if (estado === 'programado' || estado === 'reprogramacion por aprobar' || estado === 'en reprogramacion comercial' || estado === 'cancelacion por aprobar') {
    return 'solicitud-card solicitud-card--programada'
  }
  if (estado === 'finalizado') return 'solicitud-card solicitud-card--finalizada'
  return 'solicitud-card'
}

function AccionesSolicitud({
  sol,
  onVerDetalle,
  onCambiarEstado,
  onReprogramar,
  onSolicitarCancelacion,
  onRevisarReprog,
  onRechazarReprog,
  onRevisarCancelacion,
  onRechazarCancelacion,
  compact = false,
  modoSolicitante = false,
}) {
  const btn = compact
    ? 'inline-flex w-full items-center justify-center rounded-md border px-3 py-2 text-[11px] font-semibold min-h-[40px]'
    : 'inline-flex items-center justify-center rounded-md border px-2.5 py-1.5 text-[11px] font-semibold'
  const ghost = `${btn} solicitud-card-btn-ghost border-[#E5E7EB] bg-white text-[#334155] hover:border-[#1A6B3A] hover:text-[#1A6B3A]`
  const primary = `${btn} border-[#1A6B3A] bg-[#1A6B3A] text-white hover:bg-[#14532D]`
  const danger = `${btn} border-[#FECACA] bg-white text-[#B91C1C] hover:bg-[#FEF2F2]`
  const cob = coberturaDe(sol)
  const bloqueada = rechazoReprogramacionPendiente(sol)
  const layout = compact
    ? 'solicitud-card-actions grid grid-cols-2 gap-2 [&>:only-child]:col-span-2'
    : 'flex flex-wrap items-center gap-1.5'

  if (sol.estado === 'reprogramacion por aprobar') {
    return (
      <div className={layout}>
        <button type="button" className={ghost} onClick={detenerPropagacion(() => onVerDetalle(sol))}>Ver detalle</button>
        {onRechazarReprog && (
          <button type="button" className={danger} onClick={detenerPropagacion(() => onRechazarReprog(sol))}>Rechazar</button>
        )}
        {onRevisarReprog && (
          <button type="button" className={primary} onClick={detenerPropagacion(() => onRevisarReprog(sol))}>Revisar</button>
        )}
      </div>
    )
  }

  if (sol.estado === 'cancelacion por aprobar') {
    return (
      <div className={layout}>
        <button type="button" className={ghost} onClick={detenerPropagacion(() => onVerDetalle(sol))}>Ver detalle</button>
        {onRechazarCancelacion && (
          <button type="button" className={danger} onClick={detenerPropagacion(() => onRechazarCancelacion(sol))}>Rechazar</button>
        )}
        {onRevisarCancelacion && (
          <button type="button" className={primary} onClick={detenerPropagacion(() => onRevisarCancelacion(sol))}>Revisar</button>
        )}
      </div>
    )
  }

  return (
    <div className={layout}>
      <button type="button" className={ghost} onClick={detenerPropagacion(() => onVerDetalle(sol))}>Ver detalle</button>
      {!modoSolicitante && !bloqueada && sol.estado === 'pendiente' && onCambiarEstado && (
        <button type="button" className={primary} onClick={detenerPropagacion(() => onCambiarEstado(sol))}>Aprobar</button>
      )}
      {!modoSolicitante && !bloqueada && sol.estado === 'programado' && !cob.completa && onCambiarEstado && (
        <button type="button" className={primary} onClick={detenerPropagacion(() => onCambiarEstado(sol))}>Asignar</button>
      )}
      {!modoSolicitante && !bloqueada && sol.estado === 'programado' && cob.completa && onCambiarEstado && (
        <button type="button" className={ghost} onClick={detenerPropagacion(() => onCambiarEstado(sol))}>Estado</button>
      )}
      {!modoSolicitante && !bloqueada && (sol.estado === 'por corregir' || sol.estado === 'devuelta por recreacion') && onCambiarEstado && (
        <button type="button" className={primary} onClick={detenerPropagacion(() => onCambiarEstado(sol))}>Corregir</button>
      )}
      {puedeReprogramarSolicitud(sol) && onReprogramar && (
        <button type="button" className={`${btn} ${BTN_REPROGRAMAR} !px-2.5 !py-1.5 !text-[11px]`} onClick={detenerPropagacion(() => onReprogramar(sol))}>Reprogramar</button>
      )}
      {modoSolicitante && puedeCancelarSolicitud(sol) && onSolicitarCancelacion && (
        <button type="button" className={`${btn} ${BTN_SOLICITAR_CANCELACION} !px-2.5 !py-1.5 !text-[11px]`} onClick={detenerPropagacion(() => onSolicitarCancelacion(sol))}>Solicitar cancelación</button>
      )}
    </div>
  )
}

function TarjetaMovil({
  sol,
  tipoSolicitud,
  onVerDetalle,
  onCambiarEstado,
  onReprogramar,
  onSolicitarCancelacion,
  onRevisarReprog,
  onRechazarReprog,
  onRevisarCancelacion,
  onRechazarCancelacion,
  modoSolicitante = false,
  user = null,
}) {
  if (tipoSolicitud === 'por_reprogramar' && sol.estado === 'reprogramacion por aprobar') {
    return (
      <ReprogramacionPendienteCard
        solicitud={sol}
        onRevisar={onRevisarReprog}
        onRechazar={onRechazarReprog}
      />
    )
  }
  if ((tipoSolicitud === 'por_cancelar' || sol.estado === 'cancelacion por aprobar') && sol.estado === 'cancelacion por aprobar') {
    return (
      <CancelacionPendienteCard
        solicitud={sol}
        onRevisar={onRevisarCancelacion}
        onRechazar={onRechazarCancelacion}
      />
    )
  }
  return (
    <article
      className={`${claseTarjetaEstado(sol.estado, sol, user)} rounded-xl p-3.5 ${CLASE_TARJETA_CLICKEABLE}`}
      data-testid="solicitud-card"
      tabIndex={0}
      aria-label={`Ver detalle de ${sol.empresa}`}
      onClick={() => onVerDetalle(sol)}
      onKeyDown={manejarTeclaFila(() => onVerDetalle(sol))}
    >
      <div className="flex items-start justify-between gap-2">
        <EmpresaServicio sol={sol} user={user} />
        <EstadoPill estado={sol.estado} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <FechaHorario sol={sol} />
        <div className="flex items-start gap-1.5 text-sm text-[#334155] min-w-0">
          <PinIcon className="w-3.5 h-3.5 mt-0.5 text-[#94A3B8] shrink-0" />
          <span className="truncate">{sol.ciudad || '—'}</span>
        </div>
      </div>
      <div className="mt-3">
        <BarraCobertura sol={sol} />
      </div>
      {(sol.estado === 'por corregir' || sol.estado === 'devuelta por recreacion') && (sol.motivo_devolucion || sol.motivo_congelacion) && (
        <p className="solicitud-card-motivo mt-2">Motivo: {sol.motivo_devolucion || sol.motivo_congelacion}</p>
      )}
      <div className="solicitud-card-footer mt-3 pt-3">
        <AccionesSolicitud
          sol={sol}
          compact
          onVerDetalle={onVerDetalle}
          onCambiarEstado={onCambiarEstado}
          onReprogramar={onReprogramar}
          onSolicitarCancelacion={onSolicitarCancelacion}
          onRevisarReprog={onRevisarReprog}
          onRechazarReprog={onRechazarReprog}
          onRevisarCancelacion={onRevisarCancelacion}
          onRechazarCancelacion={onRechazarCancelacion}
          modoSolicitante={modoSolicitante}
        />
      </div>
    </article>
  )
}

export default function SolicitudesAdminView({
  user,
  resumen,
  pagina,
  loading,
  cargandoPagina,
  errorCarga,
  search,
  setSearch,
  fechaDesde,
  setFechaDesde,
  fechaHasta,
  setFechaHasta,
  filtroEstado,
  aplicarEstado,
  sortDir,
  setSortDir,
  tipoSolicitud,
  onCambiarTipo,
  incluirAdmin,
  setIncluirAdmin,
  hayFiltrosActivos,
  limpiarFiltros,
  page,
  pageSize,
  setPageSize,
  irAPagina,
  eventosHoy,
  dismissedHoy,
  onDismissHoy,
  onVerAgendaHoy,
  onRefresh,
  onNuevaSolicitud,
  puedeCrearSolicitud,
  onVerDetalle,
  onCambiarEstado,
  onReprogramar,
  onSolicitarCancelacion,
  onRevisarReprog,
  onRechazarReprog,
  cancelaciones = [],
  onRevisarCancelacion,
  onRechazarCancelacion,
  listaRef,
  modoSolicitante = false,
  filtroAlertaSinRecreador = false,
  onToggleAlertaSinRecreador,
}) {
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(panelFiltrosInicial)
  const [lotes, setLotes] = useState([])
  const [loteProgramar, setLoteProgramar] = useState(null)
  const [enlacesAbiertos, setEnlacesAbiertos] = useState(false)

  useEffect(() => {
    let vigente = true
    if (modoSolicitante) {
      setLotes([])
      return undefined
    }
    api.get('/lotes')
      .then(({ data }) => { if (vigente) setLotes(data || []) })
      .catch(() => { if (vigente) setLotes([]) })
    return () => { vigente = false }
  }, [pagina, filtroEstado, tipoSolicitud, modoSolicitante])
  const filtrosActivos = contarFiltrosActivos({
    search,
    incluirAdmin,
    fechaDesde,
    fechaHasta,
    filtroEstado,
    sortDir,
    tipoSolicitud,
  })
  const itemsBrutos = pagina.items || []
  const mostrarLotes = (filtroEstado === 'pendiente' || tipoSolicitud === 'por_programar' || (!filtroEstado && tipoSolicitud === 'todas'))
  const lotesPendientes = useMemo(
    () => (mostrarLotes ? (lotes || []).filter((l) => loteTienePendientesBandeja(l, 'secretaria')).map(loteDesdeApi) : []),
    [lotes, mostrarLotes],
  )
  const items = itemsBrutos.filter((sol) => !(sol.lote_id && sol.estado === 'pendiente' && mostrarLotes))
  const totalPages = pagina.total_pages ?? pagina.pages ?? 0
  const totalResultados = pagina.total || 0
  const mostrandoDesde = totalResultados === 0 ? 0 : (pagina.page - 1) * pagina.page_size + 1
  const mostrandoHasta = Math.min(pagina.page * pagina.page_size, totalResultados)

  const pendientes = resumen.pendientes ?? resumen.por_estado?.pendiente ?? 0
  const programadas = resumen.programadas ?? resumen.por_estado?.programado ?? 0
  const porCorregir = resumen.por_corregir ?? resumen.por_estado?.['por corregir'] ?? 0
  const finalizadasSemana = resumen.finalizadas_semana || 0
  const finalizadasTotal = resumen.finalizadas_total ?? resumen.por_estado?.finalizado ?? 0
  const reprogramaciones = resumen.reprogramaciones_por_aprobar ?? resumen.por_estado?.['reprogramacion por aprobar'] ?? 0
  const cancelacionesCount = resumen.cancelaciones_por_aprobar ?? resumen.por_estado?.['cancelacion por aprobar'] ?? cancelaciones.length ?? 0
  const canceladasCount = resumen.canceladas ?? resumen.kpis?.canceladas ?? resumen.por_estado?.cancelado ?? 0
  const alertasCount = resumen.alertas_sin_recreador ?? resumen.kpis?.alertas_sin_recreador ?? 0
  const totalSolicitudes = resumen.total ?? 0
  const canceladasActivo = tipoSolicitud === 'todas' && filtroEstado === 'cancelado'

  const kpis = [
    {
      estado: 'pendiente',
      label: 'Pendientes',
      value: pendientes,
      cardCls: 'shadow-lg shadow-orange-500/20',
      cardStyle: { background: 'linear-gradient(135deg, #F59E0B 0%, #EA580C 100%)' },
      filtroCls: 'kpi-filtro text-amber-800',
      icon: (
        <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
    {
      estado: 'programado',
      label: 'Programadas',
      value: programadas,
      cardCls: 'bg-gradient-to-br from-blue-600 via-blue-600 to-indigo-700 shadow-lg shadow-blue-600/20 dark:from-blue-700 dark:via-blue-800 dark:to-indigo-900 dark:border-blue-400/35',
      filtroCls: 'kpi-filtro text-blue-800',
      icon: (
        <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      estado: 'por corregir',
      label: 'Por Corregir',
      value: porCorregir,
      cardCls: 'bg-gradient-to-br from-rose-600 via-rose-600 to-red-700 shadow-lg shadow-rose-600/20 dark:from-rose-700 dark:via-rose-800 dark:to-red-900 dark:border-rose-400/35',
      filtroCls: 'kpi-filtro text-rose-800',
      alerta: porCorregir > 0,
      icon: (
        <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
        </svg>
      ),
    },
    {
      estado: 'finalizado',
      label: 'Finalizadas esta semana',
      labelCorto: 'Finalizadas',
      value: finalizadasSemana,
      total: finalizadasTotal,
      cardCls: 'bg-gradient-to-br from-emerald-600 via-green-600 to-emerald-700 shadow-lg shadow-emerald-600/20 dark:from-emerald-700 dark:via-green-800 dark:to-emerald-900 dark:border-emerald-400/35',
      filtroCls: 'kpi-filtro text-emerald-800',
      icon: (
        <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        </svg>
      ),
    },
  ]

  const tabs = modoSolicitante
    ? [{ key: 'todas', label: 'Solicitudes', count: totalSolicitudes }]
    : [
      { key: 'todas', label: 'Solicitudes', count: totalSolicitudes },
      { key: 'por_programar', label: 'Por programar', count: pendientes },
      { key: 'por_reprogramar', label: 'Por reprogramar', count: reprogramaciones },
      { key: 'por_cancelar', label: 'Por cancelar', count: cancelacionesCount },
    ]

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)] overflow-x-hidden" data-testid="solicitudes-panel">
      <ExecutivePageHeader
        title="Solicitudes"
        subtitle={modoSolicitante
          ? 'Consulta, reprograma o solicita cancelación de las solicitudes de tu área.'
          : 'Aprueba, programa y asigna recreadores a cada actividad solicitada.'}
        maxWidthClass="max-w-6xl 2xl:max-w-7xl"
        actions={(
          <>
            <BotonActualizarSolicitudes
              onClick={onRefresh}
              loading={Boolean(loading || cargandoPagina)}
            />
            {puedeGestionarEnlaces(user) && (
              <button
                type="button"
                onClick={() => setEnlacesAbiertos(true)}
                data-testid="btn-enlaces-temporales"
                className={CLASE_BTN_ENLACES_HEADER}
              >
                <IconoEnlacesTemporales />
                Enlaces temporales
              </button>
            )}
            {puedeCrearSolicitud && (
              <button
                type="button"
                onClick={onNuevaSolicitud}
                data-testid="btn-nueva-solicitud"
                className={CLASE_BTN_NUEVA_SOLICITUD_HEADER}
              >
                + Nueva Solicitud
              </button>
            )}
          </>
        )}
      />

      <div className="relative z-10 max-w-6xl 2xl:max-w-7xl mx-auto px-3 sm:px-6 -mt-9 sm:-mt-12 pb-16 space-y-2.5 sm:space-y-4">
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3" data-testid="solicitudes-kpis">
          {kpis.map((kpi) => {
            const activo = tipoSolicitud === 'todas' && filtroEstado === kpi.estado
            return (
              <button
                key={kpi.estado}
                type="button"
                onClick={() => aplicarEstado(kpi.estado)}
                data-testid={`kpi-${kpi.estado.replace(' ', '-')}`}
                style={kpi.cardStyle}
                className={`kpi-card relative text-left border border-white/20 rounded-xl p-2.5 sm:p-4 transition-transform duration-150 hover:-translate-y-0.5 ${kpi.cardCls} ${
                  activo ? 'ring-2 ring-white/90 dark:ring-white/80 ring-offset-2 ring-offset-slate-900/10 dark:ring-offset-slate-950 scale-[1.01]' : ''
                }`}
              >
                {!kpi.alerta && (
                  <span className="absolute top-2 right-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-sm">
                    {kpi.icon}
                  </span>
                )}
                <p className="pr-7 text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-none">{kpi.value}</p>
                <p className="text-[11px] sm:text-xs font-semibold text-white/95 mt-1 leading-tight">
                  <span className="sm:hidden">{kpi.labelCorto || kpi.label}</span>
                  <span className="hidden sm:inline">{kpi.label}</span>
                </p>
                {kpi.total !== undefined && (
                  <p className="text-[10px] text-white/80 mt-0.5">{kpi.total} en total</p>
                )}
                {activo && (
                  <span className={`inline-flex mt-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold shadow-sm ${kpi.filtroCls}`}>
                    Filtro activo
                  </span>
                )}
                {kpi.alerta && (
                  <span className="kpi-alerta-count absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 text-[10px] font-bold rounded-full flex items-center justify-center shadow-md">
                    {kpi.value}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {eventosHoy.length > 0 && !dismissedHoy && (
          <div
            className="bg-white border border-[#E5E7EB] rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3"
            data-testid="hoy-operacion"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#16A34A] opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#16A34A]" />
              </span>
              <span className="inline-flex items-center rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#166534] shrink-0">
                Hoy en operación
              </span>
              <button
                type="button"
                onClick={onDismissHoy}
                aria-label="Cerrar aviso de hoy"
                className="sm:hidden ml-auto text-[#94A3B8] hover:text-[#334155] p-2 rounded"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[#111827] truncate">
                {eventosHoy.length === 1
                  ? '1 actividad programada para hoy'
                  : `${eventosHoy.length} actividades programadas para hoy`}
              </p>
              <p className="text-xs text-[#64748B] mt-0.5 truncate">
                {eventosHoy.slice(0, 3).map((s) => s.empresa).join(' · ')}
                {eventosHoy.length > 3 && (
                  <span> y {eventosHoy.length - 3} más</span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onVerAgendaHoy}
              className="shrink-0 text-[11px] sm:text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] px-3 py-2 rounded-md"
            >
              Ver agenda de hoy →
            </button>
            <button
              type="button"
              onClick={onDismissHoy}
              aria-label="Cerrar aviso de hoy"
              className="hidden sm:inline-flex text-[#94A3B8] hover:text-[#334155] p-2 rounded"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}

        {!modoSolicitante && cancelaciones.length > 0 && (
          <div
            className="bg-[#FFF5F5] border border-[#FECDD3] border-l-4 border-l-[#E11D48] rounded-xl px-3 sm:px-4 py-3 space-y-2 dark:bg-[#3F1219] dark:border-[#9F1239]/45 dark:border-l-[#E11D48]"
            data-testid="cola-cancelaciones"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-sm font-semibold text-[#881337] dark:text-[#FECDD3]">Cancelaciones por aprobar</p>
                <p className="text-xs text-[#9F1239] mt-0.5 dark:text-[#FDA4AF]">
                  {cancelaciones.length === 1
                    ? 'Hay 1 solicitud de cancelación pendiente de Recreación'
                    : `Hay ${cancelaciones.length} solicitudes de cancelación pendientes de Recreación`}
                </p>
              </div>
              <button
                type="button"
                className="text-[11px] font-semibold text-[#1A6B3A] hover:underline"
                onClick={() => onCambiarTipo('por_cancelar')}
              >
                Ver cola
              </button>
            </div>
            <div className="space-y-2">
              {cancelaciones.slice(0, 3).map((sol) => (
                <CancelacionPendienteCard
                  key={sol.id}
                  solicitud={sol}
                  onRevisar={onRevisarCancelacion}
                  onRechazar={onRechazarCancelacion}
                />
              ))}
            </div>
          </div>
        )}

        {errorCarga && (
          <AlertBanner tone="error" title="No se pudieron cargar las solicitudes" onRetry={onRefresh}>
            {errorCarga}
          </AlertBanner>
        )}

        <section ref={listaRef} className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden" data-testid="solicitudes-lista">
          <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-[#E5E7EB] space-y-2.5" data-testid="solicitudes-filtros">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Colas de solicitudes">
                {tabs.map((tab) => {
                  const activo = tipoSolicitud === tab.key && !canceladasActivo
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={activo}
                      onClick={() => onCambiarTipo(tab.key)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                        activo
                          ? 'bg-[#0F172A] text-white border-[#0F172A]'
                          : 'bg-white text-[#475569] border-[#E5E7EB] hover:border-[#1A6B3A] hover:text-[#1A6B3A]'
                      }`}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  )
                })}
                <ChipFiltroSolicitudes
                  testId="chip-canceladas"
                  tono="canceladas"
                  label="Canceladas"
                  count={canceladasCount}
                  activo={canceladasActivo}
                  onClick={() => aplicarEstado(canceladasActivo ? 'pendiente' : 'cancelado')}
                />
                {!modoSolicitante && puedeVerAlertaSinRecreador(user) && alertasCount > 0 && onToggleAlertaSinRecreador && (
                  <ChipFiltroSolicitudes
                    testId="chip-alertas-sin-recreador"
                    tono="urgente"
                    label="Alertas sin recreador"
                    count={alertasCount}
                    activo={filtroAlertaSinRecreador}
                    onClick={onToggleAlertaSinRecreador}
                  />
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <button
                  type="button"
                  data-testid="btn-filtros-busqueda"
                  aria-expanded={filtrosAbiertos}
                  aria-controls="solicitudes-filtros-panel"
                  aria-label={etiquetaBotonFiltros(filtrosActivos)}
                  onClick={() => setFiltrosAbiertos((abierto) => togglePanelFiltros(abierto))}
                  className="solicitudes-filtros-toggle inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold"
                >
                  <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Filtros y búsqueda</span>
                  {filtrosActivos > 0 && (
                    <span className="solicitudes-filtros-badge" data-testid="filtros-activos-badge">
                      {filtrosActivos}
                    </span>
                  )}
                  <ChevronDown
                    className={`solicitudes-filtros-chevron h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                      filtrosAbiertos ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {filtrosActivos > 0 && (
                  <button
                    type="button"
                    data-testid="btn-limpiar-filtros"
                    onClick={limpiarFiltros}
                    className="solicitudes-filtros-limpiar text-xs font-semibold"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>

            <div
              id="solicitudes-filtros-panel"
              data-testid="solicitudes-filtros-panel"
              hidden={!filtrosAbiertos}
              className={filtrosAbiertos ? 'space-y-2.5 pt-1' : undefined}
            >
              {resumen.administrativas > 0 && (
                <label
                  className="inline-flex items-center gap-2 text-xs text-[#475569] cursor-pointer select-none"
                  title="Las tareas administrativas del cronograma migrado se ocultan por defecto"
                >
                  <button
                    type="button"
                    role="switch"
                    aria-checked={incluirAdmin}
                    aria-label="Incluir administrativas"
                    onClick={() => setIncluirAdmin(!incluirAdmin)}
                    className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${incluirAdmin ? 'bg-[#16A34A]' : 'bg-[#CBD5E1]'}`}
                  >
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${incluirAdmin ? 'left-4' : 'left-0.5'}`} />
                  </button>
                  Incluir administrativas ({resumen.administrativas})
                </label>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-12 gap-2">
                <div className="relative col-span-2 lg:col-span-4 min-w-0">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar empresa, ciudad, servicio..."
                    data-testid="solicitudes-buscar"
                    className="field-input pl-8 pr-9 py-2 text-xs bg-white border-[#E5E7EB] w-full"
                  />
                  {search ? (
                    <button
                      type="button"
                      data-testid="btn-limpiar-busqueda"
                      aria-label="Limpiar búsqueda"
                      onClick={() => setSearch('')}
                      className="solicitudes-buscar-limpiar absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
                <label className="min-w-0 lg:col-span-2">
                  <span className="solicitudes-filtro-fecha-label">Desde</span>
                  <input
                    type="date"
                    value={fechaDesde}
                    onChange={(e) => setFechaDesde(e.target.value)}
                    aria-label="Desde"
                    data-testid="solicitudes-fecha-desde"
                    className="field-input py-2 text-xs bg-white border-[#E5E7EB] w-full"
                  />
                </label>
                <label className="min-w-0 lg:col-span-2">
                  <span className="solicitudes-filtro-fecha-label">Hasta</span>
                  <input
                    type="date"
                    value={fechaHasta}
                    onChange={(e) => setFechaHasta(e.target.value)}
                    aria-label="Hasta"
                    data-testid="solicitudes-fecha-hasta"
                    className="field-input py-2 text-xs bg-white border-[#E5E7EB] w-full"
                  />
                </label>
                <label className="min-w-0 lg:col-span-2">
                  <span className="sr-only">Estado</span>
                  <select
                    value={filtroEstado || 'todas'}
                    onChange={(e) => aplicarEstado(e.target.value)}
                    aria-label="Estado"
                    className="field-input py-2 text-xs bg-white border-[#E5E7EB] w-full"
                  >
                    <option value="pendiente">Pendientes</option>
                    <option value="programado">Programadas</option>
                    <option value="finalizado">Finalizadas</option>
                    <option value="por corregir">Por corregir</option>
                    <option value="cancelacion por aprobar">Cancelación por aprobar</option>
                    <option value="cancelado">Cancelada</option>
                    <option value="todas">Todas</option>
                  </select>
                </label>
                <label className="min-w-0 lg:col-span-2">
                  <span className="sr-only">Orden</span>
                  <select
                    value={sortDir}
                    onChange={(e) => setSortDir(e.target.value)}
                    aria-label="Orden"
                    className="field-input py-2 text-xs bg-white border-[#E5E7EB] w-full"
                  >
                    <option value="asc">Más antigua primero</option>
                    <option value="desc">Más reciente primero</option>
                  </select>
                </label>
              </div>
              {(hayFiltrosActivos || filtrosActivos > 0) && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={limpiarFiltros}
                    className="solicitudes-filtros-limpiar text-xs font-semibold"
                  >
                    Limpiar filtros
                  </button>
                </div>
              )}
            </div>
          </div>

          {lotesPendientes.length > 0 && (
            <div className="space-y-2" data-testid="lotes-pendientes-secretaria">
              {lotesPendientes.map((lote) => (
                <LoteMasivaCard
                  key={lote.lote_id}
                  lote={lote}
                  accionLabel="Programar fechas"
                  onAccion={() => setLoteProgramar(lote.lote_id)}
                />
              ))}
            </div>
          )}

          {loading ? (
            <SkeletonList rows={6} />
          ) : items.length === 0 && lotesPendientes.length === 0 ? (
            <div className="text-center py-14 px-4">
              <p className="text-sm font-medium text-[#334155]">
                {search
                  ? `Sin resultados para "${search}"`
                  : filtroEstado === 'pendiente'
                    ? 'Sin solicitudes pendientes'
                    : 'No hay solicitudes con estos filtros'}
              </p>
              <p className="text-xs text-[#64748B] mt-1">
                {search ? 'Intenta con otro término' : 'Prueba otro filtro o elige Todas en el selector de estado'}
              </p>
            </div>
          ) : (
            <div className={`transition-opacity duration-150 ${cargandoPagina ? 'opacity-60' : 'opacity-100'}`}>
              <div className="hidden lg:block overflow-x-auto" data-testid="solicitudes-table">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC]">
                      {['Empresa y servicio', 'Fecha y horario', 'Sede / ciudad', 'Cobertura', 'Estado', 'Acciones'].map((col) => (
                        <th key={col} className="px-4 py-3 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {items.map((sol) => (
                      tipoSolicitud === 'por_reprogramar' && sol.estado === 'reprogramacion por aprobar' ? (
                        <tr key={sol.id}>
                          <td colSpan={6} className="px-3 py-2 bg-[#FFFBEB] dark:bg-amber-500/10">
                            <ReprogramacionPendienteCard
                              solicitud={sol}
                              onRevisar={onRevisarReprog}
                              onRechazar={onRechazarReprog}
                            />
                          </td>
                        </tr>
                      ) : tipoSolicitud === 'por_cancelar' && sol.estado === 'cancelacion por aprobar' ? (
                        <tr key={sol.id}>
                          <td colSpan={6} className="px-3 py-2 bg-[#F8FAFC]">
                            <CancelacionPendienteCard
                              solicitud={sol}
                              onRevisar={onRevisarCancelacion}
                              onRechazar={onRechazarCancelacion}
                            />
                          </td>
                        </tr>
                      ) : (
                        <tr
                          key={sol.id}
                          data-testid={`solicitud-fila-${sol.id}`}
                          className={`align-top ${CLASE_FILA_CLICKEABLE} ${
                            esAlertaSinRecreador(sol, user)
                              ? 'solicitud-fila--alerta-urgente'
                              : ''
                          }`}
                          tabIndex={0}
                          aria-label={`Ver detalle de ${sol.empresa}`}
                          onClick={() => onVerDetalle(sol)}
                          onKeyDown={manejarTeclaFila(() => onVerDetalle(sol))}
                        >
                          <td className="px-4 py-3">
                            <button type="button" className="text-left w-full" onClick={detenerPropagacion(() => onVerDetalle(sol))}>
                              <EmpresaServicio sol={sol} user={user} />
                            </button>
                          </td>
                          <td className="px-4 py-3"><FechaHorario sol={sol} /></td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5 text-sm text-[#334155]">
                              <PinIcon className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                              <span>{sol.ciudad || '—'}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3"><BarraCobertura sol={sol} /></td>
                          <td className="px-4 py-3"><EstadoPill estado={sol.estado} /></td>
                          <td className="px-4 py-3">
                            <AccionesSolicitud
                              sol={sol}
                              onVerDetalle={onVerDetalle}
                              onCambiarEstado={onCambiarEstado}
                              onReprogramar={onReprogramar}
                              onSolicitarCancelacion={onSolicitarCancelacion}
                              onRevisarReprog={onRevisarReprog}
                              onRechazarReprog={onRechazarReprog}
                              onRevisarCancelacion={onRevisarCancelacion}
                              onRechazarCancelacion={onRechazarCancelacion}
                              modoSolicitante={modoSolicitante}
                            />
                          </td>
                        </tr>
                      )
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="lg:hidden p-3 space-y-2.5 bg-[#F8FAFC]" data-testid="solicitudes-cards">
                {items.map((sol) => (
                  <TarjetaMovil
                    key={sol.id}
                    sol={sol}
                    tipoSolicitud={tipoSolicitud}
                    onVerDetalle={onVerDetalle}
                    onCambiarEstado={onCambiarEstado}
                    onReprogramar={onReprogramar}
                    onSolicitarCancelacion={onSolicitarCancelacion}
                    onRevisarReprog={onRevisarReprog}
                    onRechazarReprog={onRechazarReprog}
                    onRevisarCancelacion={onRevisarCancelacion}
                    onRechazarCancelacion={onRechazarCancelacion}
                    modoSolicitante={modoSolicitante}
                    user={user}
                  />
                ))}
              </div>
            </div>
          )}

          {!loading && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-3 sm:px-4 py-3 border-t border-[#E5E7EB] bg-white">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-xs text-[#64748B]">
                  {totalResultados === 0
                    ? '0 resultados'
                    : `Mostrando ${mostrandoDesde}–${mostrandoHasta} de ${totalResultados} resultados`}
                </span>
                <label className="flex items-center gap-1.5 text-xs text-[#64748B]">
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
                  <span className="text-[11px] text-[#94A3B8]">Actualizando…</span>
                )}
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => irAPagina(Math.max(1, page - 1))}
                    disabled={page === 1}
                    className="px-2.5 py-1.5 rounded-md text-xs font-semibold text-[#64748B] hover:text-[#111827] hover:bg-[#F1F5F9] disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    ‹ Anterior
                  </button>
                  {paginasConElipsis(page, totalPages).map((p, idx) => (
                    p === '…' ? (
                      <span key={`e-${idx}`} className="px-1 text-[#94A3B8] text-xs">…</span>
                    ) : (
                      <button
                        key={p}
                        type="button"
                        onClick={() => irAPagina(p)}
                        className={`min-w-8 h-8 px-1.5 rounded-md text-xs font-semibold transition-colors ${
                          p === page ? 'bg-[#0F172A] text-white' : 'text-[#64748B] hover:bg-[#F1F5F9]'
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
                    className="px-2.5 py-1.5 rounded-md text-xs font-semibold text-[#64748B] hover:text-[#111827] hover:bg-[#F1F5F9] disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    Siguiente ›
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
      {loteProgramar && (
        <ProgramarLoteModal
          loteId={loteProgramar}
          onClose={() => setLoteProgramar(null)}
          onSuccess={() => { setLoteProgramar(null); onRefresh?.() }}
        />
      )}
      {enlacesAbiertos && (
        <EnlacesTemporalesPanel onClose={() => setEnlacesAbiertos(false)} />
      )}
    </div>
  )
}
