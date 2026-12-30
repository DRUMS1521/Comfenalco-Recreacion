import { useCallback, useEffect, useMemo, useState } from 'react'
import { nombreEmpresaSinNit } from '../utils/empresa'
import { formatHora } from '../utils/timeFormat'
import { formatFechaCorta } from '../comercial/fechas'
import { textoJornadaOperativa, jornadaRecreadorAjustada, horarioRecreador } from '../utils/horarioAjustado'
import { getErrorMessage } from '../utils/apiError'
import api from '../services/api'
import ModalOverlay from './ui/ModalOverlay'
import AlertBanner from './ui/AlertBanner'
import { SkeletonList } from './ui/Skeleton'
import CalendarioRangoPopover from './historial/CalendarioRangoPopover'
import ExecutivePageHeader from './ui/ExecutivePageHeader'
import { CLASE_FILA_CLICKEABLE, CLASE_TARJETA_CLICKEABLE, manejarTeclaFila } from '../utils/filaClickeable'

const PAGE_SIZE = 25

const ESTADO_PILL = {
  pendiente: { label: 'Pendiente', cls: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' },
  programado: { label: 'Programado', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  'por corregir': { label: 'Por corregir', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  'devuelta por recreacion': { label: 'Por corregir', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  finalizado: { label: 'Finalizado', cls: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]' },
  eliminado: { label: 'Eliminado', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
  'reprogramacion por aprobar': { label: 'Reprogramación', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  'en reprogramacion comercial': { label: 'Reprog. comercial', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
  'en validacion comercial': { label: 'Validación comercial', cls: 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]' },
  'cancelacion por aprobar': { label: 'Cancelación por aprobar', cls: 'bg-[#FFF5F5] text-[#881337] border-[#FECDD3]' },
  cancelado: { label: 'Cancelada', cls: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]' },
}

function EstadoPill({ estado }) {
  const cfg = ESTADO_PILL[estado] || { label: estado, cls: 'bg-[#F8FAFC] text-[#475569] border-[#E5E7EB]' }
  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cfg.cls}`}>
      {cfg.label}
    </span>
  )
}

function formatColombia(iso) {
  if (!iso) return '—'
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return String(iso)
  return fecha.toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function recreadoresTexto(sol) {
  const lista = sol?.recreadores_asignados || []
  if (!lista.length) return 'Sin asignar'
  return lista.map((r) => r.full_name || r.username).join(', ')
}

function Campo({ label, value, full }) {
  if (value == null || value === '') return null
  return (
    <div className={full ? 'sm:col-span-2' : ''}>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">{label}</p>
      <p className="text-sm font-medium text-[#0F172A] break-words mt-0.5">{value}</p>
    </div>
  )
}

function CambiosLista({ cambios }) {
  if (!cambios) return null
  if (Array.isArray(cambios) && cambios.length) {
    return (
      <ul className="mt-2 space-y-1">
        {cambios.map((cambio, idx) => (
          <li key={`${cambio.campo || idx}`} className="text-xs text-[#334155]">
            <span className="font-semibold">{cambio.etiqueta || cambio.campo}:</span>
            {' '}{cambio.antes || '—'} → {cambio.despues || '—'}
          </li>
        ))}
      </ul>
    )
  }
  if (typeof cambios === 'object') {
    const filas = []
    if (cambios.fecha_evento_anterior || cambios.fecha_evento_nueva) {
      filas.push(`Fecha: ${cambios.fecha_evento_anterior || '—'} → ${cambios.fecha_evento_nueva || '—'}`)
    }
    if (cambios.hora_inicio_anterior || cambios.hora_inicio_nueva) {
      filas.push(
        `Horario: ${cambios.hora_inicio_anterior || '—'}–${cambios.hora_fin_anterior || '—'} → ${cambios.hora_inicio_nueva || '—'}–${cambios.hora_fin_nueva || '—'}`,
      )
    }
    if (cambios.tipo_servicio_anterior || cambios.tipo_servicio_nueva) {
      filas.push(`Actividad: ${cambios.tipo_servicio_anterior || '—'} → ${cambios.tipo_servicio_nueva || '—'}`)
    }
    if (cambios.recreadores_antes || cambios.recreadores_despues) {
      const antes = (cambios.recreadores_antes || []).join(', ') || '—'
      const despues = (cambios.recreadores_despues || []).join(', ') || '—'
      filas.push(`Recreadores: ${antes} → ${despues}`)
    }
    if (!filas.length) return null
    return (
      <ul className="mt-2 space-y-1">
        {filas.map((fila) => (
          <li key={fila} className="text-xs text-[#334155]">{fila}</li>
        ))}
      </ul>
    )
  }
  return null
}

function HistorialModal({ solicitudId, onClose }) {
  const [detalle, setDetalle] = useState(null)
  const [error, setError] = useState(null)
  const [pestana, setPestana] = useState('datos')
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    let vivo = true
    setDetalle(null)
    setError(null)
    setPestana('datos')
    api.get(`/solicitudes/${solicitudId}/historial`)
      .then(({ data }) => { if (vivo) setDetalle(data) })
      .catch((err) => { if (vivo) setError(getErrorMessage(err, 'No se pudo cargar el historial')) })
    return () => { vivo = false }
  }, [solicitudId])

  const copiarId = async () => {
    try {
      await navigator.clipboard.writeText(String(solicitudId))
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1500)
    } catch {
      setCopiado(false)
    }
  }

  const historial = detalle?.historial || []
  const jornada = detalle && jornadaRecreadorAjustada(detalle) ? horarioRecreador(detalle) : null

  return (
    <ModalOverlay onClose={onClose} labelledBy="historial-modal-titulo">
      {({ requestClose }) => (
        <div
          data-testid="historial-modal"
          className="bg-white rounded-xl border border-[#E5E7EB] w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden"
        >
          <div className="shrink-0 px-4 sm:px-5 py-4 border-b border-[#E5E7EB] bg-[#0F172A]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-emerald-300 font-semibold">Historial de solicitudes</p>
                <h2 id="historial-modal-titulo" className="text-white font-bold text-base truncate mt-0.5">
                  {detalle ? nombreEmpresaSinNit(detalle.empresa) : `Solicitud #${solicitudId}`}
                </h2>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <span className="inline-flex items-center rounded-md bg-white/10 px-2 py-0.5 text-xs font-bold text-white">
                    #{solicitudId}
                  </span>
                  <button
                    type="button"
                    data-testid="historial-copiar-id"
                    onClick={copiarId}
                    className="text-[11px] font-semibold text-emerald-200 hover:text-white"
                  >
                    {copiado ? 'Copiado' : 'Copiar'}
                  </button>
                  {detalle && <EstadoPill estado={detalle.estado} />}
                </div>
              </div>
              <button
                type="button"
                onClick={requestClose}
                aria-label="Cerrar"
                className="text-slate-300 hover:text-white p-2 rounded-md hover:bg-white/10"
              >
                ×
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg bg-white/10 p-1" role="tablist">
              <button
                type="button"
                role="tab"
                data-testid="historial-tab-datos"
                aria-selected={pestana === 'datos'}
                onClick={() => setPestana('datos')}
                className={`rounded-md px-3 py-2 text-xs font-semibold ${pestana === 'datos' ? 'bg-white text-[#0F172A]' : 'text-slate-200'}`}
              >
                Datos de la actividad
              </button>
              <button
                type="button"
                role="tab"
                data-testid="historial-tab-historial"
                aria-selected={pestana === 'historial'}
                onClick={() => setPestana('historial')}
                className={`rounded-md px-3 py-2 text-xs font-semibold ${pestana === 'historial' ? 'bg-white text-[#0F172A]' : 'text-slate-200'}`}
              >
                Ver historial ({historial.length})
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
            {error && <AlertBanner tone="error" title="No se pudo abrir el detalle">{error}</AlertBanner>}
            {!detalle && !error && <SkeletonList rows={5} />}

            {detalle && pestana === 'datos' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" data-testid="historial-panel-datos">
                <Campo label="Empresa" value={nombreEmpresaSinNit(detalle.empresa)} />
                <Campo label="NIT" value={detalle.empresa_nit} />
                <Campo label="Solicitante / promotor" value={detalle.user_full_name || detalle.user_username} />
                <Campo label="Contacto" value={detalle.contacto} />
                <Campo label="Teléfono / email" value={detalle.telefono_email} />
                <Campo label="Contacto adicional" value={detalle.telefono_email_2} />
                <Campo label="Actividad" value={detalle.tipo_servicio} />
                <Campo label="Tipo de público" value={detalle.tipo_publico} />
                <Campo label="Municipio" value={detalle.ciudad} />
                <Campo label="Sede / dirección" value={detalle.sucursal_nombre || detalle.direccion} full />
                <Campo label="Fecha" value={detalle.fecha_evento} />
                <Campo
                  label="Horario del evento"
                  value={detalle.hora_inicio && detalle.hora_fin
                    ? `${formatHora(detalle.hora_inicio)} – ${formatHora(detalle.hora_fin)}`
                    : formatHora(detalle.hora_inicio)}
                />
                {jornada && (
                  <Campo
                    label="Horario operativo del recreador"
                    value={`${formatHora(jornada.inicio)} – ${formatHora(jornada.fin)}`}
                    full
                  />
                )}
                {textoJornadaOperativa(detalle) && (
                  <p className="sm:col-span-2 text-xs text-[#64748B]">{textoJornadaOperativa(detalle)}</p>
                )}
                <Campo label="Recreadores asignados" value={recreadoresTexto(detalle)} full />
                <Campo label="Personas" value={detalle.cantidad_personas} />
                <Campo label="Recreadores solicitados" value={detalle.cantidad_recreadores} />
                <Campo label="Observaciones" value={detalle.observaciones} full />
                <Campo label="Motivo de devolución" value={detalle.motivo_devolucion} full />
                <Campo label="Motivo de reprogramación" value={detalle.motivo_reprogramacion} full />
                <Campo label="Fecha de creación" value={formatColombia(detalle.created_at)} />
                <Campo
                  label="Última actualización"
                  value={formatColombia(historial[historial.length - 1]?.created_at || detalle.fecha_finalizacion || detalle.created_at)}
                />
              </div>
            )}

            {detalle && pestana === 'historial' && (
              <ol className="relative border-l-2 border-[#BBF7D0] ml-2 space-y-4" data-testid="historial-timeline">
                {historial.map((evento) => (
                  <li key={evento.id} className="ml-4">
                    <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full bg-[#16A34A] border-2 border-white" />
                    <p className="text-sm font-bold text-[#0F172A]">{evento.accion_etiqueta || evento.accion}</p>
                    <p className="text-[11px] text-[#64748B] mt-0.5">
                      {formatColombia(evento.created_at)}
                      {evento.usuario_nombre ? ` · ${evento.usuario_nombre}` : ''}
                      {evento.usuario_rol ? ` · ${evento.usuario_rol}` : ''}
                    </p>
                    {evento.resumen && <p className="text-xs text-[#334155] mt-1">{evento.resumen}</p>}
                    {evento.motivo && (
                      <p className="text-xs text-[#9A3412] mt-1">Motivo: {evento.motivo}</p>
                    )}
                    <CambiosLista cambios={evento.cambios} />
                    {evento.es_historico_base && (
                      <p className="text-[11px] text-[#64748B] mt-1">Registro base con la fecha real de creación.</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
          <div className="shrink-0 bg-[#F8FAFC] border-t border-[#E5E7EB] px-4 sm:px-5 py-3">
            <div className="flex sm:justify-between">
              <button type="button" onClick={requestClose} className="btn-secondary">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </ModalOverlay>
  )
}

export default function HistorialSolicitudesView({ vistaEstado, navegar }) {
  const [q, setQ] = useState(vistaEstado.q || '')
  const [qDebounced, setQDebounced] = useState(vistaEstado.q || '')
  const [estado, setEstado] = useState(vistaEstado.estado || 'todas')
  const [fechaDesde, setFechaDesde] = useState(vistaEstado.fecha_desde || '')
  const [fechaHasta, setFechaHasta] = useState(vistaEstado.fecha_hasta || '')
  const [page, setPage] = useState(1)
  const [pagina, setPagina] = useState({ items: [], total: 0, page: 1, pages: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const solicitudAbierta = vistaEstado.solicitud || ''

  useEffect(() => {
    setQ(vistaEstado.q || '')
    setQDebounced(vistaEstado.q || '')
    setEstado(vistaEstado.estado || 'todas')
    setFechaDesde(vistaEstado.fecha_desde || '')
    setFechaHasta(vistaEstado.fecha_hasta || '')
  }, [vistaEstado.q, vistaEstado.estado, vistaEstado.fecha_desde, vistaEstado.fecha_hasta])

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 300)
    return () => clearTimeout(t)
  }, [q])

  const persistir = useCallback((parcial = {}) => {
    navegar({
      vista: 'historial',
      q: parcial.q ?? qDebounced,
      estado: parcial.estado ?? estado,
      fecha_desde: parcial.fecha_desde ?? fechaDesde,
      fecha_hasta: parcial.fecha_hasta ?? fechaHasta,
      solicitud: parcial.solicitud ?? solicitudAbierta,
    }, { replace: true })
  }, [navegar, qDebounced, estado, fechaDesde, fechaHasta, solicitudAbierta])

  useEffect(() => {
    persistir({ q: qDebounced })
  }, [qDebounced]) // eslint-disable-line react-hooks/exhaustive-deps

  const cargar = useCallback(async () => {
    setLoading(true)
    try {
      const params = { page, page_size: PAGE_SIZE }
      if (qDebounced) params.q = qDebounced
      if (estado && estado !== 'todas') params.estado = estado
      if (fechaDesde) params.fecha_desde = fechaDesde
      if (fechaHasta) params.fecha_hasta = fechaHasta
      const { data } = await api.get('/historial/solicitudes', { params })
      setPagina(data)
      setError(null)
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo cargar el historial'))
    } finally {
      setLoading(false)
    }
  }, [page, qDebounced, estado, fechaDesde, fechaHasta])

  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { setPage(1) }, [qDebounced, estado, fechaDesde, fechaHasta])

  const hayFiltros = Boolean(q || (estado && estado !== 'todas') || fechaDesde || fechaHasta)

  const limpiarFiltros = () => {
    setQ('')
    setQDebounced('')
    setEstado('todas')
    setFechaDesde('')
    setFechaHasta('')
    setPage(1)
    navegar({ vista: 'historial', q: '', estado: '', fecha_desde: '', fecha_hasta: '', solicitud: solicitudAbierta }, { replace: true })
  }

  const abrir = (id) => persistir({ solicitud: String(id) })
  const cerrar = () => persistir({ solicitud: '' })

  const totalPages = pagina.pages || pagina.total_pages || 0
  const items = pagina.items || []

  const paginacion = useMemo(() => (
    `Página ${pagina.page || page} de ${Math.max(totalPages, 1)} · ${pagina.total || 0} solicitudes`
  ), [pagina, page, totalPages])

  return (
    <div className="view-enter bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]" data-testid="historial-view">
      <ExecutivePageHeader
        kicker="Control y auditoría"
        title="Historial de Solicitudes"
        subtitle="Consulta el detalle completo y la línea de tiempo de cada actividad."
        maxWidthClass="max-w-6xl 2xl:max-w-7xl"
      />

      <div className="relative z-10 max-w-6xl 2xl:max-w-7xl mx-auto px-3 sm:px-6 -mt-8 sm:-mt-10 pb-6 space-y-4">
        <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4 space-y-3">
          <div className="relative">
            <input
              data-testid="historial-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por #ID, nombre, empresa o recreador..."
              className="field-input pr-10"
            />
            {q && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setQ('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-[#64748B] hover:bg-[#F1F5F9]"
              >
                ×
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">Estado</span>
              <select
                data-testid="historial-filtro-estado"
                value={estado || 'todas'}
                onChange={(e) => {
                  setEstado(e.target.value)
                  persistir({ estado: e.target.value })
                }}
                className="field-input"
              >
                <option value="todas">Todas</option>
                <option value="pendiente">Pendiente</option>
                <option value="programado">Programado</option>
                <option value="por corregir">Por corregir</option>
                <option value="finalizado">Finalizado</option>
                <option value="reprogramacion por aprobar">Reprogramación por aprobar</option>
                <option value="cancelacion por aprobar">Cancelación por aprobar</option>
                <option value="cancelado">Cancelada</option>
              </select>
            </label>
            <div className="sm:col-span-2">
              <div className="grid grid-cols-2 gap-2 mb-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Desde</span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Hasta</span>
              </div>
              <CalendarioRangoPopover
                fechaDesde={fechaDesde}
                fechaHasta={fechaHasta}
                onAplicar={({ desde, hasta }) => {
                  setFechaDesde(desde)
                  setFechaHasta(hasta)
                  persistir({ fecha_desde: desde, fecha_hasta: hasta })
                }}
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                data-testid="historial-limpiar-filtros"
                onClick={limpiarFiltros}
                disabled={!hayFiltros}
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-xs font-semibold text-[#334155] disabled:opacity-40"
              >
                Limpiar filtros
              </button>
            </div>
          </div>
        </section>

        {error && (
          <AlertBanner tone="error" title="No se pudo cargar el historial" onRetry={cargar}>
            {error}
          </AlertBanner>
        )}

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-[#475569]" data-testid="historial-paginacion">{paginacion}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-[#E5E7EB] px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={!totalPages || page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-md border border-[#E5E7EB] px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              Siguiente
            </button>
          </div>
        </div>

        {loading ? (
          <SkeletonList rows={6} />
        ) : items.length === 0 ? (
          <div className="bg-white border border-[#E5E7EB] rounded-xl py-12 text-center">
            <p className="text-sm font-semibold text-[#334155]">No hay solicitudes con estos filtros</p>
          </div>
        ) : (
          <>
            <div className="hidden lg:block bg-white border border-[#E5E7EB] rounded-xl overflow-hidden" data-testid="historial-tabla">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E5E7EB]">
                    {['ID', 'Empresa', 'Actividad', 'Fecha y horario', 'Recreadores', 'Estado', 'Eventos'].map((col) => (
                      <th key={col} className="px-4 py-3 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {items.map((sol) => (
                    <tr
                      key={sol.id}
                      data-testid={`historial-fila-${sol.id}`}
                      className={CLASE_FILA_CLICKEABLE}
                      tabIndex={0}
                      aria-label={`Ver detalle de solicitud ${sol.id}`}
                      onClick={() => abrir(sol.id)}
                      onKeyDown={manejarTeclaFila(() => abrir(sol.id))}
                    >
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-md bg-[#ECFDF5] text-[#166534] border border-[#BBF7D0] px-2 py-0.5 text-xs font-bold">
                          #{sol.id}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-[#0F172A]">{nombreEmpresaSinNit(sol.empresa)}</td>
                      <td className="px-4 py-3 text-sm text-[#334155]">{sol.tipo_servicio}</td>
                      <td className="px-4 py-3 text-sm text-[#334155]">
                        {formatFechaCorta(sol.fecha_evento)} · {formatHora(sol.hora_inicio)}–{formatHora(sol.hora_fin)}
                      </td>
                      <td className="px-4 py-3 text-sm text-[#334155]">{recreadoresTexto(sol)}</td>
                      <td className="px-4 py-3"><EstadoPill estado={sol.estado} /></td>
                      <td className="px-4 py-3 text-sm font-semibold text-[#166534]">{sol.eventos_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="lg:hidden space-y-2.5" data-testid="historial-tarjetas">
              {items.map((sol) => (
                <button
                  key={sol.id}
                  type="button"
                  data-testid={`historial-tarjeta-${sol.id}`}
                  onClick={() => abrir(sol.id)}
                  className={`w-full text-left bg-white border border-[#E5E7EB] rounded-xl p-3 ${CLASE_TARJETA_CLICKEABLE}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex rounded-md bg-[#ECFDF5] text-[#166534] border border-[#BBF7D0] px-2 py-0.5 text-xs font-bold">
                      #{sol.id}
                    </span>
                    <EstadoPill estado={sol.estado} />
                  </div>
                  <p className="mt-2 text-sm font-semibold text-[#0F172A]">{nombreEmpresaSinNit(sol.empresa)}</p>
                  <p className="text-xs text-[#64748B] mt-0.5">{sol.tipo_servicio}</p>
                  <p className="text-xs text-[#475569] mt-1">
                    {formatFechaCorta(sol.fecha_evento)} · {formatHora(sol.hora_inicio)}–{formatHora(sol.hora_fin)}
                  </p>
                  <p className="text-xs text-[#475569] mt-1">{recreadoresTexto(sol)}</p>
                  <p className="text-[11px] font-semibold text-[#166534] mt-1">{sol.eventos_count} eventos</p>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {solicitudAbierta && (
        <HistorialModal solicitudId={solicitudAbierta} onClose={cerrar} />
      )}
    </div>
  )
}
