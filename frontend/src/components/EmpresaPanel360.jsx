import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import AbrirEnGoogleMaps from './AbrirEnGoogleMaps'
import { getErrorMessage } from '../utils/apiError'
import { formatCelular } from '../utils/celular'
import { formatHora } from '../utils/timeFormat'
import { ESTADOS } from '../comercial/constants'
import ComfenalcoLoader from './ui/ComfenalcoLoader'
import {
  CLASE_FILA_CLICKEABLE,
  detenerPropagacion,
  manejarTeclaFila,
} from '../utils/filaClickeable'

const PAGE_SIZE = 15

const PESTANAS = [
  { key: 'resumen', label: 'Resumen' },
  { key: 'actividades', label: 'Actividades' },
  { key: 'promotores', label: 'Promotores' },
  { key: 'sucursales', label: 'Sucursales' },
]

const ESTADOS_FILTRO = [
  { value: '', label: 'Todos los estados' },
  { value: 'en validacion comercial', label: 'En validación comercial' },
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'programado', label: 'Programado' },
  { value: 'por corregir', label: 'Por corregir' },
  { value: 'en reprogramacion comercial', label: 'En reprogramación comercial' },
  { value: 'reprogramacion por aprobar', label: 'Reprogramación por aprobar' },
  { value: 'cancelacion por aprobar', label: 'Cancelación por aprobar' },
  { value: 'cancelado', label: 'Cancelada' },
  { value: 'finalizado', label: 'Finalizado' },
]

function formatFecha(valor) {
  if (!valor) return '—'
  const [y, m, d] = String(valor).slice(0, 10).split('-')
  if (!y || !m || !d) return valor
  return `${d}/${m}/${y}`
}

function formatMes(valor) {
  if (!valor) return ''
  const [y, m] = String(valor).split('-')
  const fecha = new Date(Number(y), Number(m) - 1, 1)
  if (Number.isNaN(fecha.getTime())) return valor
  return fecha.toLocaleDateString('es-CO', { month: 'short', year: '2-digit' })
}

function BadgeEstado({ estado }) {
  const cfg = ESTADOS[estado] || { corto: estado, cls: 'bg-ink-50 text-ink-600 border-ink-200' }
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide border ${cfg.cls}`}>
      {cfg.corto || cfg.label || estado}
    </span>
  )
}

function Kpi({ label, value, hint }) {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-md px-3 py-3 min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280] truncate">{label}</p>
      <p className="text-lg sm:text-xl font-bold text-[#111827] mt-1 truncate">{value}</p>
      {hint && <p className="text-[11px] text-[#6B7280] mt-0.5 truncate">{hint}</p>}
    </div>
  )
}

function Avatar({ nombre }) {
  const iniciales = String(nombre || '?').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  return (
    <div className="w-10 h-10 bg-[#1A6B3A] text-white rounded-full flex items-center justify-center font-bold shrink-0 text-xs">
      {iniciales}
    </div>
  )
}

export default function EmpresaPanel360({
  empresa,
  sucursales,
  pestana,
  setPestana,
  onNuevaSucursal,
  onEditarSucursal,
  onCambioEstado,
  onEditarEmpresa,
  copiado,
  onCopiarCelular,
}) {
  const [resumen, setResumen] = useState(null)
  const [cargandoResumen, setCargandoResumen] = useState(false)
  const [errorResumen, setErrorResumen] = useState(null)

  const [actividades, setActividades] = useState({ items: [], total: 0, page: 1, page_size: PAGE_SIZE, total_pages: 0 })
  const [cargandoActs, setCargandoActs] = useState(false)
  const [errorActs, setErrorActs] = useState(null)
  const [page, setPage] = useState(1)
  const [estado, setEstado] = useState('')
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [busquedaAplicada, setBusquedaAplicada] = useState('')

  const cargarResumen = useCallback(async () => {
    if (!empresa?.id) return
    setCargandoResumen(true)
    setErrorResumen(null)
    try {
      const { data } = await api.get(`/empresas/${empresa.id}/resumen`)
      setResumen(data)
    } catch (e) {
      setErrorResumen(getErrorMessage(e, 'No se pudo cargar el resumen de la empresa'))
    } finally {
      setCargandoResumen(false)
    }
  }, [empresa?.id, empresa?.sucursales_count, empresa?.sucursales_activas_count])

  const cargarActividades = useCallback(async () => {
    if (!empresa?.id) return
    setCargandoActs(true)
    setErrorActs(null)
    try {
      const params = { page, page_size: PAGE_SIZE }
      if (estado) params.estado = estado
      if (fechaDesde) params.fecha_desde = fechaDesde
      if (fechaHasta) params.fecha_hasta = fechaHasta
      if (busquedaAplicada) params.search = busquedaAplicada
      const { data } = await api.get(`/empresas/${empresa.id}/actividades`, { params })
      setActividades(data)
    } catch (e) {
      setErrorActs(getErrorMessage(e, 'No se pudieron cargar las actividades'))
    } finally {
      setCargandoActs(false)
    }
  }, [empresa?.id, page, estado, fechaDesde, fechaHasta, busquedaAplicada])

  useEffect(() => { cargarResumen() }, [cargarResumen])

  useEffect(() => {
    setPage(1)
    setEstado('')
    setFechaDesde('')
    setFechaHasta('')
    setBusqueda('')
    setBusquedaAplicada('')
  }, [empresa?.id])

  useEffect(() => {
    if (pestana === 'actividades') cargarActividades()
  }, [pestana, cargarActividades])

  const kpis = resumen?.kpis || {}
  const top = resumen?.top_actividades || []
  const promotores = resumen?.promotores || []
  const porMes = resumen?.por_mes || []
  const porSucursal = resumen?.por_sucursal || []
  const principal = promotores[0] || null
  const maxMes = Math.max(1, ...porMes.map((m) => m.total || 0))
  const maxTop = Math.max(1, ...top.map((t) => t.cantidad || 0))
  const proximas = (kpis.programadas || 0) + (kpis.pendientes || 0)
  const tasaReprog = kpis.total_actividades
    ? Math.round(((kpis.reprogramadas || 0) / kpis.total_actividades) * 100)
    : 0

  const conteoPorSucursal = useMemo(() => {
    const mapa = { sede: 0 }
    for (const item of porSucursal) {
      if (item.es_sede_principal || item.sucursal_id == null) mapa.sede = item.total
      else mapa[item.sucursal_id] = item.total
    }
    return mapa
  }, [porSucursal])

  const tieneSede = Boolean(empresa?.direccion || empresa?.latitud)
  const tieneContacto = Boolean(empresa?.persona_contacto || empresa?.celular)
  const totalSucursales = sucursales.length

  const desde = actividades.total === 0 ? 0 : (actividades.page - 1) * actividades.page_size + 1
  const hasta = Math.min(actividades.page * actividades.page_size, actividades.total)

  return (
    <div className="space-y-4 min-w-0">
      <div className="bg-white border border-[#E5E7EB] rounded-md overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4" role="tablist" aria-label="Ficha 360 de la empresa">
          {PESTANAS.map((tab) => {
            const activa = pestana === tab.key
            const etiqueta = tab.key === 'sucursales' ? `Sucursales (${totalSucursales})` : tab.label
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activa}
                onClick={() => setPestana(tab.key)}
                className={`px-2 sm:px-3 py-2.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide border-b-2 min-w-0 truncate ${
                  activa
                    ? 'border-[#1A6B3A] text-[#1A6B3A] bg-[#F0FDF4]'
                    : 'border-transparent text-[#6B7280] hover:text-[#111827] hover:bg-[#F8FAFC]'
                }`}
              >
                {etiqueta}
              </button>
            )
          })}
        </div>
      </div>

      {errorResumen && pestana !== 'actividades' && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm rounded-md px-3 py-2">
          {errorResumen}
        </div>
      )}

      {pestana === 'resumen' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
            <Kpi label="Total actividades" value={cargandoResumen ? '…' : (kpis.total_actividades ?? 0)} />
            <Kpi label="Finalizadas" value={cargandoResumen ? '…' : (kpis.finalizadas ?? 0)} />
            <Kpi
              label="Próximas / Pendientes"
              value={cargandoResumen ? '…' : proximas}
              hint={`${kpis.programadas || 0} programadas · ${kpis.pendientes || 0} pendientes`}
            />
            <Kpi
              label="Última actividad"
              value={cargandoResumen ? '…' : formatFecha(kpis.ultima_actividad_fecha)}
              hint={kpis.total_actividades ? `Reprogramación ${tasaReprog}%` : 'Sin historial'}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <article className="card-corp p-4 sm:p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Sede principal</p>
              {tieneSede || empresa.municipio ? (
                <>
                  <p className="text-sm font-semibold text-[#111827] mt-2 break-words">
                    {empresa.direccion || 'Dirección pendiente'}
                  </p>
                  <p className="text-sm text-[#4B5563] mt-1">{empresa.municipio || 'Municipio pendiente'}</p>
                  {empresa.observacion && (
                    <p className="text-xs text-[#6B7280] mt-2 break-words">{empresa.observacion}</p>
                  )}
                  <p className="text-xs text-[#6B7280] mt-2">
                    {conteoPorSucursal.sede || 0} actividad{(conteoPorSucursal.sede || 0) !== 1 ? 'es' : ''} en sede principal
                  </p>
                  <div className="mt-4">
                    {tieneSede ? (
                      <AbrirEnGoogleMaps
                        latitud={empresa.latitud}
                        longitud={empresa.longitud}
                        direccion={empresa.direccion}
                        municipio={empresa.municipio}
                        variant="button"
                      />
                    ) : (
                      <button type="button" onClick={() => onEditarEmpresa(empresa)} className="btn-primary btn-sm">
                        Completar sede
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="mt-3">
                  <p className="text-sm text-[#6B7280]">La sede principal aún no tiene dirección ni municipio.</p>
                  <button type="button" onClick={() => onEditarEmpresa(empresa)} className="btn-primary btn-sm mt-3">
                    Completar sede
                  </button>
                </div>
              )}
            </article>

            <article className="card-corp p-4 sm:p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Contacto</p>
              {tieneContacto ? (
                <div className="flex items-start gap-3 mt-3">
                  <Avatar nombre={empresa.persona_contacto || empresa.nombre} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#111827] break-words">
                      {empresa.persona_contacto || 'Sin nombre de contacto'}
                    </p>
                    {empresa.celular ? (
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <p className="text-sm font-mono text-[#4B5563]">{formatCelular(empresa.celular)}</p>
                        <button
                          type="button"
                          onClick={() => onCopiarCelular(empresa.celular)}
                          className="text-[11px] font-semibold uppercase tracking-wide text-[#1A6B3A] hover:underline"
                        >
                          {copiado ? 'Copiado' : 'Copiar'}
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-[#B45309] mt-1">Celular pendiente</p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-3">
                  <p className="text-sm text-[#6B7280]">Sin contacto registrado</p>
                  <button
                    type="button"
                    onClick={() => onEditarEmpresa(empresa)}
                    className="text-sm font-semibold text-[#1A6B3A] hover:underline mt-2"
                  >
                    Completar contacto
                  </button>
                </div>
              )}
            </article>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <article className="card-corp p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Servicios más solicitados</p>
              {top.length === 0 ? (
                <p className="text-sm text-[#6B7280] mt-3">Aún no hay actividades registradas para esta empresa.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {top.map((item) => (
                    <li key={item.actividad}>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium text-[#111827] truncate">{item.actividad}</span>
                        <span className="text-xs text-[#4B5563] shrink-0">{item.cantidad} · {item.porcentaje}%</span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#1A6B3A]"
                          style={{ width: `${Math.max(8, (item.cantidad / maxTop) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </article>

            <article className="card-corp p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Promotor principal</p>
              {principal ? (
                <div className="flex items-start gap-3 mt-3">
                  <Avatar nombre={principal.promotor_nombre} />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111827] break-words">{principal.promotor_nombre}</p>
                    <p className="text-xs text-[#4B5563] mt-1">
                      {principal.total} solicitud{principal.total !== 1 ? 'es' : ''} · {principal.finalizadas} finalizada{principal.finalizadas !== 1 ? 's' : ''}
                    </p>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Última gestión: {formatFecha(principal.ultima_solicitud)}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#6B7280] mt-3">Ningún promotor ha radicado actividades para esta empresa.</p>
              )}

              {porMes.length > 0 && (
                <div className="mt-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Tendencia mensual</p>
                  <div className="mt-3 flex items-end gap-2 h-20">
                    {porMes.map((mes) => (
                      <div key={mes.mes} className="flex-1 min-w-0 flex flex-col items-center gap-1">
                        <span className="text-[10px] font-semibold text-[#111827]">{mes.total}</span>
                        <div className="w-full bg-[#F1F5F9] rounded-sm flex items-end h-12 overflow-hidden">
                          <div
                            className="w-full bg-[#16A34A] rounded-sm"
                            style={{ height: `${Math.max(8, (mes.total / maxMes) * 100)}%` }}
                            title={`${mes.total} actividades, ${mes.finalizadas} finalizadas`}
                          />
                        </div>
                        <span className="text-[10px] text-[#6B7280] truncate w-full text-center">{formatMes(mes.mes)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </article>
          </div>
        </div>
      )}

      {pestana === 'actividades' && (
        <article className="card-corp overflow-hidden flex flex-col max-h-[calc(100dvh-22rem)] min-h-[22rem]">
          <div className="px-4 sm:px-5 py-3 border-b border-[#E5E7EB] space-y-3 shrink-0">
            <h4 className="text-sm font-bold text-[#111827]">Actividades de la empresa</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={estado}
                onChange={(e) => { setEstado(e.target.value); setPage(1) }}
                className="field-select py-2 text-sm"
              >
                {ESTADOS_FILTRO.map((op) => (
                  <option key={op.value || 'todos'} value={op.value}>{op.label}</option>
                ))}
              </select>
              <input
                type="date"
                value={fechaDesde}
                onChange={(e) => { setFechaDesde(e.target.value); setPage(1) }}
                className="field-input py-2 text-sm"
                aria-label="Fecha desde"
              />
              <input
                type="date"
                value={fechaHasta}
                onChange={(e) => { setFechaHasta(e.target.value); setPage(1) }}
                className="field-input py-2 text-sm"
                aria-label="Fecha hasta"
              />
            </div>
            <form
              className="flex gap-2 min-w-0"
              onSubmit={(e) => {
                e.preventDefault()
                setPage(1)
                setBusquedaAplicada(busqueda.trim())
              }}
            >
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar actividad o promotor"
                className="field-input py-2 text-sm min-w-0"
              />
              <button type="submit" className="btn-secondary btn-sm shrink-0">Buscar</button>
            </form>
          </div>

          {errorActs && (
            <p className="px-4 py-3 text-sm text-[#B91C1C]">{errorActs}</p>
          )}

          {cargandoActs ? (
            <div className="flex items-center justify-center py-12">
              <ComfenalcoLoader size="md" />
            </div>
          ) : actividades.items.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-semibold text-[#111827]">Sin actividades para mostrar</p>
              <p className="text-xs text-[#6B7280] mt-1">Ajusta los filtros o espera a que se radique la primera solicitud.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB] overflow-y-auto scroll-area min-h-0 flex-1">
              {actividades.items.map((item) => (
                <div key={item.id} className="px-4 sm:px-5 py-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[#111827] break-words">{item.actividad}</p>
                        <BadgeEstado estado={item.estado} />
                        {item.tiene_reprogramacion && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide border bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]">
                            Reprogramada
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#4B5563] mt-1">
                        {formatFecha(item.fecha)} · {formatHora(item.hora_inicio)} – {formatHora(item.hora_fin)}
                      </p>
                      <p className="text-xs text-[#6B7280] mt-0.5 break-words">
                        {item.sucursal_nombre} · {item.municipio || item.ciudad || 'Sin municipio'}
                      </p>
                      <p className="text-xs text-[#111827] mt-1">
                        Promotor: <span className="font-semibold">{item.promotor_nombre}</span>
                      </p>
                      <p className="text-xs text-[#6B7280] mt-0.5 break-words">
                        Recreadores: {item.recreadores?.length ? item.recreadores.join(', ') : 'Sin asignar'}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="px-4 sm:px-5 py-3 border-t border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0 bg-white">
            <p className="text-xs text-[#6B7280]">
              Mostrando {desde}–{hasta} de {actividades.total}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || cargandoActs}
                className="btn-secondary btn-sm"
              >
                Anterior
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={!actividades.total_pages || page >= actividades.total_pages || cargandoActs}
                className="btn-secondary btn-sm"
              >
                Siguiente
              </button>
            </div>
          </div>
        </article>
      )}

      {pestana === 'promotores' && (
        <article className="card-corp overflow-hidden">
          <div className="px-4 sm:px-5 py-3 border-b border-[#E5E7EB]">
            <h4 className="text-sm font-bold text-[#111827]">Promotores que han solicitado actividades</h4>
          </div>
          {cargandoResumen ? (
            <div className="flex items-center justify-center py-12">
              <ComfenalcoLoader size="md" />
            </div>
          ) : promotores.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-semibold text-[#111827]">Esta empresa aún no tiene historial de promotores</p>
              <p className="text-xs text-[#6B7280] mt-1">Cuando un promotor radique una actividad, aparecerá aquí con su desglose.</p>
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-[#6B7280]">
                    <tr>
                      <th className="text-left font-semibold px-4 py-2">Promotor</th>
                      <th className="text-right font-semibold px-4 py-2">Total</th>
                      <th className="text-right font-semibold px-4 py-2">Finalizadas</th>
                      <th className="text-right font-semibold px-4 py-2">Reprogramaciones</th>
                      <th className="text-right font-semibold px-4 py-2">Última gestión</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {promotores.map((p) => (
                      <tr key={p.promotor_id}>
                        <td className="px-4 py-3 font-semibold text-[#111827]">{p.promotor_nombre}</td>
                        <td className="px-4 py-3 text-right text-[#111827]">{p.total}</td>
                        <td className="px-4 py-3 text-right text-[#1A6B3A]">{p.finalizadas}</td>
                        <td className="px-4 py-3 text-right text-[#4B5563]">{p.reprogramaciones}</td>
                        <td className="px-4 py-3 text-right text-[#4B5563]">{formatFecha(p.ultima_solicitud)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-[#E5E7EB]">
                {promotores.map((p) => (
                  <div key={p.promotor_id} className="px-4 py-3">
                    <p className="text-sm font-semibold text-[#111827]">{p.promotor_nombre}</p>
                    <p className="text-xs text-[#4B5563] mt-1">
                      {p.total} solicitudes · {p.finalizadas} finalizadas · {p.reprogramaciones} reprogramaciones
                    </p>
                    <p className="text-xs text-[#6B7280] mt-0.5">Última gestión: {formatFecha(p.ultima_solicitud)}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </article>
      )}

      {pestana === 'sucursales' && (
        <article className="card-corp overflow-hidden">
          <div className="px-4 sm:px-5 py-3 border-b border-[#E5E7EB] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <h4 className="text-sm font-bold text-[#111827]">Sucursales</h4>
              <span className="inline-flex items-center justify-center min-w-[1.5rem] h-6 px-1.5 rounded-full bg-[#ECFDF5] text-[#166534] border border-[#BBF7D0] text-xs font-bold">
                {totalSucursales}
              </span>
            </div>
            <button type="button" onClick={onNuevaSucursal} className="btn-primary btn-sm shrink-0">
              + Nueva sucursal
            </button>
          </div>

          <div className="px-4 sm:px-5 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC]">
            <p className="text-xs text-[#4B5563]">
              Sede principal · {conteoPorSucursal.sede || 0} actividad{(conteoPorSucursal.sede || 0) !== 1 ? 'es' : ''}
            </p>
          </div>

          {sucursales.length === 0 ? (
            <div className="px-4 sm:px-5 py-10 text-center">
              <p className="text-sm font-semibold text-[#111827]">Esta empresa aún no tiene sucursales</p>
              <p className="text-xs text-[#6B7280] mt-1">Agrega la primera sede adicional en el Tolima.</p>
              <button type="button" onClick={onNuevaSucursal} className="btn-primary btn-sm mt-4">
                + Nueva sucursal
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {sucursales.map((suc) => {
                const nActs = conteoPorSucursal[suc.id] || 0
                return (
                  <div
                    key={suc.id}
                    data-testid={`sucursal-fila-${suc.id}`}
                    tabIndex={0}
                    aria-label={`Editar sucursal ${suc.municipio}`}
                    onClick={() => onEditarSucursal(suc)}
                    onKeyDown={manejarTeclaFila(() => onEditarSucursal(suc))}
                    className={`px-4 sm:px-5 py-4 ${CLASE_FILA_CLICKEABLE} ${suc.activa ? 'bg-white' : 'bg-ink-50'}`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[#111827] break-words">
                            {suc.municipio} — {suc.direccion}
                          </p>
                          <span className={suc.activa ? 'badge-ok' : 'badge-corp'}>
                            {suc.activa ? 'Activa' : 'Inactiva'}
                          </span>
                        </div>
                        <p className="text-xs text-[#4B5563] mt-1 break-words">
                          {suc.persona_contacto} · {formatCelular(suc.celular)}
                        </p>
                        <p className="text-xs font-semibold text-[#1A6B3A] mt-1">
                          {nActs} actividad{nActs !== 1 ? 'es' : ''} en esta sucursal
                        </p>
                        <div className="mt-2" onClick={detenerPropagacion()} onKeyDown={detenerPropagacion()}>
                          <AbrirEnGoogleMaps
                            latitud={suc.latitud}
                            longitud={suc.longitud}
                            direccion={suc.direccion}
                            municipio={suc.municipio}
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={detenerPropagacion(() => onCambioEstado(suc))}
                          className={suc.activa ? 'btn-danger btn-sm' : 'btn-outline btn-sm'}
                        >
                          {suc.activa ? 'Desactivar' : 'Reactivar'}
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </article>
      )}
    </div>
  )
}
