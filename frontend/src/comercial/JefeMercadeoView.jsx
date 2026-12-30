import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import Filtros, { filtrosVacios, paramsDeFiltros } from './Filtros'
import LazyFallback from '../components/ui/LazyFallback'
import { SkeletonWeekGrid } from '../components/ui/Skeleton'
import { mostrarPestanasJefeMercadeo } from './calendarioVista'
import { rangoPeriodo, pct, iniciales } from './constants'
import { Card, EstadoBadge, Kpi, MixDona, RankingEmpresas, Tendencia } from './ui'
import HistorialReprogramacion from './HistorialReprogramacion'
import ReprogramarModal from './ReprogramarModal'
import { puedeReprogramarSolicitud } from './constants'
import SolicitudDetailModal from '../components/SolicitudDetailModal'
import useAuth from '../hooks/useAuth'
import AlertBanner from '../components/ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'
import ExecutivePageHeader from '../components/ui/ExecutivePageHeader'
import LoteMasivaCard from '../components/LoteMasivaCard'
import { agruparSolicitudesLote } from '../utils/agruparLotes'
import ChipFiltroSolicitudes, { claseAcentoEstado } from '../components/ChipFiltroSolicitudes'
import {
  CLASE_TARJETA_CLICKEABLE,
  detenerPropagacion,
  manejarTeclaFila,
} from '../utils/filaClickeable'

const EmpresasView = lazy(() => import('../components/EmpresasView'))
const CalendarioComercial = lazy(() => import('./CalendarioComercial'))
const EmpresaModal = lazy(() => import('../components/EmpresaModal'))

export default function JefeMercadeoView({ tab, setTab }) {
  const { user } = useAuth()
  const [filtros, setFiltros] = useState(filtrosVacios)
  const [catalogos, setCatalogos] = useState(null)
  const [dash, setDash] = useState(null)
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState(null)
  const [showEmpresa, setShowEmpresa] = useState(false)
  const [solicitudes, setSolicitudes] = useState([])
  const [detalle, setDetalle] = useState(null)
  const [reprogramar, setReprogramar] = useState(null)
  const [filtroChip, setFiltroChip] = useState('')
  const rango = rangoPeriodo(filtros.periodo)

  const cargar = useCallback(async () => {
    setLoading(true)
    setErrorCarga(null)
    try {
      const params = paramsDeFiltros(filtros, rango)
      const [{ data: cat }, { data }, { data: sols }] = await Promise.all([
        api.get('/comercial/catalogos'),
        api.get('/comercial/dashboard', { params }),
        api.get('/comercial/solicitudes', { params }),
      ])
      setCatalogos(cat)
      setDash(data)
      setSolicitudes(sols || [])
    } catch (e) {
      setErrorCarga(getErrorMessage(e, 'No se pudieron cargar las estadísticas'))
      notify.apiError(e, 'No se pudieron cargar las estadísticas')
    } finally {
      setLoading(false)
    }
  }, [filtros, rango.desde, rango.hasta])

  useEffect(() => { cargar() }, [cargar])

  const k = dash?.kpis || {}
  const conteoPorProgramar = k.por_programar ?? solicitudes.filter((s) => s.estado === 'pendiente').length
  const conteoCanceladas = k.canceladas ?? solicitudes.filter((s) => s.estado === 'cancelado').length
  const solicitudesVisibles = useMemo(() => {
    if (filtroChip === 'pendiente') return solicitudes.filter((s) => s.estado === 'pendiente')
    if (filtroChip === 'cancelado') return solicitudes.filter((s) => s.estado === 'cancelado')
    return solicitudes
  }, [solicitudes, filtroChip])

  if (tab === 'empresas') {
    return (
      <Suspense fallback={<LazyFallback label="Cargando empresas…" />}>
        <EmpresasView soloCrear />
      </Suspense>
    )
  }

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]">
      <ExecutivePageHeader
        title={tab === 'calendario' ? 'Calendario de mercadeo' : 'Estadísticas de Mercadeo'}
        subtitle={tab === 'calendario'
          ? 'Consulta el calendario comercial del área de mercadeo.'
          : 'Visión estratégica de toda el área comercial · sin cotizaciones'}
        maxWidthClass="max-w-6xl 2xl:max-w-7xl"
        actions={tab !== 'calendario' ? (
          <button
            type="button"
            onClick={() => setShowEmpresa(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#16A34A] hover:bg-[#1A6B3A] px-2.5 py-1.5 sm:px-3.5 text-[11px] sm:text-xs font-semibold text-white"
          >
            + Crear empresa
          </button>
        ) : null}
      />
      <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl space-y-5 px-3 sm:px-6 -mt-8 sm:-mt-10 pb-8">
      {errorCarga && (
        <AlertBanner tone="error" title="No se pudieron cargar las estadísticas" onRetry={cargar}>
          {errorCarga}
        </AlertBanner>
      )}

      {mostrarPestanasJefeMercadeo(tab) && (
      <div className="flex gap-1 border-b border-ink-200">
        {[
          ['resumen', 'Resumen'],
          ['empresas', 'Empresas'],
          ['calendario', 'Calendario completo'],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-3 py-2 text-xs font-semibold uppercase tracking-wide border-b-2 ${
              tab === key ? 'border-[#1A6B3A] text-primary-800' : 'border-transparent text-ink-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      )}

      {tab === 'calendario' && (
        <Suspense fallback={<SkeletonWeekGrid />}>
          <CalendarioComercial rol="jefe" titulo="Calendario de mercadeo" />
        </Suspense>
      )}

      {tab === 'resumen' && (
        <>
          <Filtros rol="jefe" filtros={filtros} setFiltros={setFiltros} catalogos={catalogos} />
          {loading || !dash ? (
            <p className="text-sm text-ink-400">Cargando indicadores…</p>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Kpi label="Radicadas" value={k.radicadas} sub={rango.label} />
                <Kpi label="Validadas comercialmente" value={k.validadas} sub={`${pct(k.pct_validadas)} de las radicadas`} tone="green" />
                <Kpi label="Finalizadas por Recreación" value={k.finalizadas} sub={`${pct(k.pct_finalizadas)} de las radicadas`} tone="blue" />
                <Kpi label="% de cumplimiento" value={pct(k.pct_cumplimiento)} sub="Finalizadas / validadas" tone="gold" />
              </div>

              <div className="grid lg:grid-cols-2 gap-4">
                <Card title="Comparativo por gestor" extra="Equipos comerciales">
                  <div className="space-y-4">
                    {(dash.equipos || []).map((eq) => (
                      <div key={eq.gestor_id} className="border border-ink-100 rounded-md p-3">
                        <div className="flex items-center gap-2 mb-2">
                          <div className="w-8 h-8 rounded-full bg-primary-800 text-white text-xs font-bold flex items-center justify-center">{iniciales(eq.gestor)}</div>
                          <div>
                            <p className="text-sm font-semibold text-ink-800">{eq.equipo} · {eq.gestor}</p>
                            <p className="text-xs text-ink-400">{(eq.promotores || []).join(', ') || 'Sin promotores'}</p>
                          </div>
                        </div>
                        <div className="h-2 bg-ink-100 rounded-sm overflow-hidden mb-2">
                          <div className="h-full bg-primary-600" style={{ width: `${Math.min(100, eq.radicadas * 8)}%` }} />
                        </div>
                        <div className="grid grid-cols-5 gap-2 text-center">
                          <div><b className="block text-ink-900">{eq.radicadas}</b><span className="text-[10px] uppercase text-ink-400">Radicadas</span></div>
                          <div><b className="block text-ink-900">{eq.validadas}</b><span className="text-[10px] uppercase text-ink-400">Validadas</span></div>
                          <div><b className="block text-ink-900">{eq.finalizadas}</b><span className="text-[10px] uppercase text-ink-400">Finalizadas</span></div>
                          <div><b className="block text-ink-900">{pct(eq.pct_devoluciones)}</b><span className="text-[10px] uppercase text-ink-400">Devoluciones</span></div>
                          <div><b className="block text-ink-900">{eq.tiempo_promedio_horas != null ? `${eq.tiempo_promedio_horas} h` : '—'}</b><span className="text-[10px] uppercase text-ink-400">Validación</span></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card title="Ranking por promotor" extra="Cantidad y % devoluciones">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-[10px] uppercase tracking-wider text-ink-400 border-b border-ink-100">
                          <th className="text-left py-2">#</th>
                          <th className="text-left py-2">Promotor</th>
                          <th className="text-left py-2">Gestor</th>
                          <th className="text-right py-2">Radicadas</th>
                          <th className="text-right py-2">Finalizadas</th>
                          <th className="text-right py-2">% devoluciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(dash.ranking_promotores || []).map((r, i) => (
                          <tr key={r.promotor_id} className="border-b border-ink-50">
                            <td className="py-2 text-ink-400">{i + 1}</td>
                            <td className="py-2 font-semibold text-ink-800">{r.promotor}</td>
                            <td className="py-2 text-ink-500">{r.gestor || '—'}</td>
                            <td className="py-2 text-right font-bold">{r.radicadas}</td>
                            <td className="py-2 text-right">{r.finalizadas}</td>
                            <td className="py-2 text-right">
                              <span className="inline-flex items-center gap-2 justify-end">
                                <span className="w-16 h-1.5 bg-ink-100 rounded-sm overflow-hidden">
                                  <span className="block h-full" style={{ width: `${r.pct_devoluciones || 0}%`, background: (r.pct_devoluciones || 0) > 20 ? '#ea580c' : '#165830' }} />
                                </span>
                                {pct(r.pct_devoluciones)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>

              <div className="grid lg:grid-cols-2 gap-4">
                <Card title="Cobertura de empresas" extra="Top activas">
                  <RankingEmpresas items={dash.cobertura?.top_activas} limit={6} />
                  <div className="grid grid-cols-2 gap-3 mt-4">
                    <div className="bg-ink-50 rounded-md p-3">
                      <b className="text-xl text-ink-900">{dash.cobertura?.nuevas_del_mes?.length || 0}</b>
                      <p className="text-xs text-ink-500">Empresas nuevas del mes</p>
                      <p className="text-[11px] text-ink-400 mt-1">{(dash.cobertura?.nuevas_del_mes || []).map((e) => e.nombre).join(', ') || '—'}</p>
                    </div>
                    <div className="bg-ink-50 rounded-md p-3">
                      <b className="text-xl text-ink-900">{dash.cobertura?.empresas_con_solicitud || 0}</b>
                      <p className="text-xs text-ink-500">Empresas con solicitudes</p>
                    </div>
                  </div>
                </Card>
                <Card title="Cartera dormida" extra="Sin actividad ≥ 60 días">
                  {(dash.cobertura?.cartera_dormida || []).length === 0 && <p className="text-sm text-ink-400">Sin empresas dormidas</p>}
                  {(dash.cobertura?.cartera_dormida || []).map((e) => (
                    <div key={e.id} className="flex items-center justify-between py-2 border-b border-ink-50 text-sm">
                      <span className="font-medium text-ink-800">{e.nombre}</span>
                      <span className="text-xs text-ink-400">{e.ultima ? `Última: ${e.ultima}` : 'Sin actividad'}</span>
                      <span className="badge-corp border-orange-500 text-orange-800">{e.dias} días</span>
                    </div>
                  ))}
                  {(dash.cobertura?.nuevas_sin_actividad || []).length > 0 && (
                    <div className="mt-3">
                      <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold mb-1">Nuevas sin primera actividad</p>
                      {dash.cobertura.nuevas_sin_actividad.map((e) => (
                        <div key={e.id} className="flex justify-between text-sm py-1">
                          <span>{e.nombre}</span>
                          <span className="text-xs text-ink-400">Creada {e.creada}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              <div className="grid lg:grid-cols-2 gap-4">
                <Card title="Mix por tipo de solicitud" extra="Colores por tipo">
                  <MixDona items={dash.mix_tipos} total={k.radicadas} />
                </Card>
                <Card title="Tendencia mensual" extra="Radicadas, validadas y finalizadas">
                  <Tendencia series={dash.tendencia} />
                </Card>
              </div>

              <Card title="Solicitudes" extra={`${solicitudesVisibles.length}`}>
                <div className="flex flex-wrap items-center gap-2 mb-3" data-testid="jefe-filtros-solicitudes">
                  <ChipFiltroSolicitudes
                    testId="chip-todas"
                    tono="neutro"
                    label="Todas"
                    count={solicitudes.length}
                    activo={!filtroChip}
                    onClick={() => setFiltroChip('')}
                  />
                  <ChipFiltroSolicitudes
                    testId="chip-por-programar"
                    tono="por_programar"
                    label="Por programar"
                    count={conteoPorProgramar}
                    activo={filtroChip === 'pendiente'}
                    onClick={() => setFiltroChip((actual) => (actual === 'pendiente' ? '' : 'pendiente'))}
                  />
                  <ChipFiltroSolicitudes
                    testId="chip-canceladas"
                    tono="canceladas"
                    label="Canceladas"
                    count={conteoCanceladas}
                    activo={filtroChip === 'cancelado'}
                    onClick={() => setFiltroChip((actual) => (actual === 'cancelado' ? '' : 'cancelado'))}
                  />
                </div>
                {solicitudesVisibles.length === 0 ? <p className="text-sm text-ink-400">Sin solicitudes en este periodo</p> : (
                  <div className="space-y-2 max-h-[420px] overflow-y-auto">
                    {agruparSolicitudesLote(
                      (filtroChip
                        ? solicitudesVisibles
                        : solicitudesVisibles.filter((s) => s.reprogramaciones?.length || ['en reprogramacion comercial', 'reprogramacion por aprobar', 'por corregir'].includes(s.estado)).concat(
                          solicitudesVisibles.filter((s) => !(s.reprogramaciones?.length || ['en reprogramacion comercial', 'reprogramacion por aprobar', 'por corregir'].includes(s.estado)))
                        ).slice(0, 12)
                      ),
                      { estados: ['pendiente', 'en validacion comercial'] },
                    ).map((s) => (
                      s.esLote ? (
                        <LoteMasivaCard key={s.id} lote={s} />
                      ) : (
                      <div
                        key={s.id}
                        data-testid={`jefe-solicitud-${s.id}`}
                        tabIndex={0}
                        aria-label={`Ver detalle de ${s.empresa}`}
                        onClick={() => setDetalle(s)}
                        onKeyDown={manejarTeclaFila(() => setDetalle(s))}
                        className={`w-full text-left rounded-md p-3 ${CLASE_TARJETA_CLICKEABLE} ${
                          ['en reprogramacion comercial', 'reprogramacion por aprobar'].includes(s.estado)
                            ? 'border border-[#FDE68A] dark:border-amber-400/35 border-l-4 border-l-[#D97706] dark:border-l-amber-500 bg-[#FFFBEB] dark:bg-amber-500/15'
                            : `border border-ink-100 ${claseAcentoEstado(s.estado)}`
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <p className={`font-semibold ${['en reprogramacion comercial', 'reprogramacion por aprobar'].includes(s.estado) ? 'text-[#78350F] dark:text-amber-200' : 'text-ink-800'}`}>{s.empresa}</p>
                            {['en reprogramacion comercial', 'reprogramacion por aprobar'].includes(s.estado) ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#B45309] text-white">
                                Por reprogramar
                              </span>
                            ) : (
                              <EstadoBadge estado={s.estado} visible={s.estado_visible} />
                            )}
                          </div>
                          <p className={`text-xs mt-1 ${['en reprogramacion comercial', 'reprogramacion por aprobar'].includes(s.estado) ? 'text-[#92400E] dark:text-amber-300' : 'text-ink-500'}`}>{s.tipo_servicio} · {s.fecha_evento} · {s.promotor_nombre}</p>
                          {s.estado === 'cancelado' && s.motivo_cancelacion && (
                            <p className="text-[11px] text-[#334155] mt-1">Motivo: {s.motivo_cancelacion}</p>
                          )}
                        </div>
                        {puedeReprogramarSolicitud(s) && (
                          <button type="button" className="btn-outline btn-sm mt-2" onClick={detenerPropagacion(() => setReprogramar(s))}>Reprogramar</button>
                        )}
                        {s.reprogramaciones?.length > 0 && (
                          <div className="mt-2"><HistorialReprogramacion items={s.reprogramaciones} compact /></div>
                        )}
                      </div>
                      )
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </>
      )}
      </div>

      {showEmpresa && (
        <Suspense fallback={<LazyFallback fullScreen label="Cargando formulario…" />}>
          <EmpresaModal onClose={() => setShowEmpresa(false)} onSuccess={cargar} />
        </Suspense>
      )}
      {detalle && (
        <SolicitudDetailModal
          solicitud={detalle}
          user={user}
          onClose={() => setDetalle(null)}
          onReprogramar={puedeReprogramarSolicitud(detalle) ? (sol) => { setDetalle(null); setReprogramar(sol) } : null}
        />
      )}
      {reprogramar && (
        <ReprogramarModal
          solicitud={reprogramar}
          onClose={() => setReprogramar(null)}
          onSuccess={() => { setReprogramar(null); cargar() }}
        />
      )}
    </div>
  )
}
