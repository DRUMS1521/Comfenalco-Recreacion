import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import { formatHora } from '../utils/timeFormat'
import Filtros, { filtrosVacios, paramsDeFiltros } from './Filtros'
import { rangoPeriodo, pct, puedeReprogramarSolicitud, puedeCancelarSolicitud } from './constants'
import { Card, EstadoBadge, Kpi, MixDona } from './ui'
import ReprogramarModal from './ReprogramarModal'
import CancelarModal from './CancelarModal'
import HistorialReprogramacion from './HistorialReprogramacion'
import SolicitudDetailModal from '../components/SolicitudDetailModal'
import AlertBanner from '../components/ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'
import { SkeletonWeekGrid } from '../components/ui/Skeleton'
import LazyFallback from '../components/ui/LazyFallback'
import ExecutivePageHeader from '../components/ui/ExecutivePageHeader'
import LoteMasivaCard from '../components/LoteMasivaCard'
import { agruparSolicitudesLote } from '../utils/agruparLotes'
import ChipFiltroSolicitudes, { claseAcentoEstado } from '../components/ChipFiltroSolicitudes'

const SolicitudModal = lazy(() => import('../components/SolicitudModal'))
const CalendarioComercial = lazy(() => import('./CalendarioComercial'))

export default function PromotorComercialView({ tab }) {
  const [filtros, setFiltros] = useState(filtrosVacios)
  const [catalogos, setCatalogos] = useState(null)
  const [dash, setDash] = useState(null)
  const [lista, setLista] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState(null)
  const [nueva, setNueva] = useState(false)
  const [corregir, setCorregir] = useState(null)
  const [reprogramar, setReprogramar] = useState(null)
  const [cancelar, setCancelar] = useState(null)
  const [detalle, setDetalle] = useState(null)
  const [filtroChip, setFiltroChip] = useState('')
  const rango = rangoPeriodo(filtros.periodo)

  const cargar = useCallback(async () => {
    setLoading(true)
    setErrorCarga(null)
    try {
      const params = paramsDeFiltros(filtros, rango)
      const [{ data: cat }, { data: d }, { data: sols }] = await Promise.all([
        api.get('/comercial/catalogos'),
        api.get('/comercial/dashboard', { params }),
        api.get('/comercial/solicitudes', { params }),
      ])
      setCatalogos(cat)
      setDash(d)
      setLista(sols)
    } catch (e) {
      setErrorCarga(getErrorMessage(e, 'No se pudo cargar tu gestión'))
      notify.apiError(e, 'No se pudo cargar tu gestión')
    } finally {
      setLoading(false)
    }
  }, [filtros, rango.desde, rango.hasta])

  useEffect(() => { cargar() }, [cargar])

  const porCorregir = lista.filter((s) => s.estado === 'por corregir')
  const k = dash?.kpis || {}
  const conteoPorProgramar = k.por_programar ?? lista.filter((s) => s.estado === 'pendiente').length
  const conteoCanceladas = k.canceladas ?? lista.filter((s) => s.estado === 'cancelado').length
  const listaVisible = useMemo(() => {
    if (filtroChip === 'pendiente') return lista.filter((s) => s.estado === 'pendiente')
    if (filtroChip === 'cancelado') return lista.filter((s) => s.estado === 'cancelado')
    return lista
  }, [lista, filtroChip])
  const filasLista = agruparSolicitudesLote(listaVisible, { estados: ['pendiente', 'en validacion comercial'] })
  const puedeReprogramar = (s) => puedeReprogramarSolicitud(s)
  const puedeCancelar = (s) => puedeCancelarSolicitud(s)
  const gestor = catalogos?.mi_gestor?.nombre || 'tu Gestor'

  if (tab === 'calendario') {
    return (
      <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]">
        <ExecutivePageHeader
          title="Mi calendario"
          subtitle="Consulta las actividades comerciales programadas."
          maxWidthClass="max-w-6xl 2xl:max-w-7xl"
        />
        <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl px-3 sm:px-6 -mt-8 sm:-mt-10 pb-8">
          <Suspense fallback={<SkeletonWeekGrid />}>
            <CalendarioComercial rol="promotor" titulo="Mi calendario" />
          </Suspense>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]">
      <ExecutivePageHeader
        title="Mi gestión comercial"
        subtitle={`Radicas solicitudes, corriges las devueltas y sigues su avance · tu Gestor: ${gestor}`}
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
      <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl space-y-5 px-3 sm:px-6 -mt-8 sm:-mt-10 pb-8">
      {errorCarga && (
        <AlertBanner tone="error" title="No se pudo cargar tu gestión" onRetry={cargar}>
          {errorCarga}
        </AlertBanner>
      )}

      <Filtros rol="promotor" filtros={filtros} setFiltros={setFiltros} catalogos={catalogos} />

      {loading ? <p className="text-sm text-ink-400">Cargando…</p> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label="Mis radicados" value={k.radicadas || 0} sub={`${k.empresas_atendidas_mes || 0} empresas distintas atendidas este mes`} />
            <Kpi label="En validación con mi Gestor" value={k.por_validar || 0} sub={gestor} tone="violet" />
            <Kpi label="Finalizadas" value={k.finalizadas || 0} tone="green" />
            <Kpi label="% aprobación al 1er envío" value={pct(k.pct_aprobacion_primer_intento)} sub={`${k.revisadas || 0} solicitudes revisadas`} tone="gold" />
          </div>

          <div className={`rounded-md border px-4 py-3 ${porCorregir.length ? 'border-orange-300 bg-orange-50' : 'border-primary-200 bg-primary-50'}`}>
            <p className="text-sm font-semibold text-ink-800">
              {porCorregir.length
                ? `Tienes ${porCorregir.length} solicitud${porCorregir.length > 1 ? 'es' : ''} Por corregir`
                : 'No tienes solicitudes por corregir'}
            </p>
            {porCorregir.length > 0 && (
              <p className="text-xs text-ink-500 mt-0.5">Corrige los datos o define una nueva fecha y reenvía</p>
            )}
            {porCorregir.map((s) => (
              <div key={s.id} className="mt-3 bg-white border border-orange-200 rounded-md p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-ink-800">{s.empresa} · {s.tipo_servicio}</p>
                    <p className="text-xs text-ink-500">{s.fecha_evento} {formatHora(s.hora_inicio)}</p>
                    <p className="text-xs text-orange-800 mt-1">Motivo: {s.motivo_devolucion || s.motivo_congelacion}</p>
                  </div>
                  <div className="flex flex-col gap-1 shrink-0">
                    <button className="btn-primary btn-sm" onClick={() => setCorregir(s)}>Corregir y reenviar</button>
                    {puedeReprogramar(s) && (
                      <button className="btn-outline btn-sm" onClick={() => setReprogramar(s)}>Reprogramar</button>
                    )}
                    {puedeCancelar(s) && (
                      <button className="btn-outline btn-sm" onClick={() => setCancelar(s)}>Solicitar cancelación</button>
                    )}
                  </div>
                </div>
                {s.reprogramaciones?.length > 0 && (
                  <div className="mt-3"><HistorialReprogramacion items={s.reprogramaciones} compact /></div>
                )}
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-2 gap-4 min-w-0">
            <div className="space-y-4 min-w-0">
              <Card title="Mi mix por tipo de solicitud" extra="Colores por tipo">
                <MixDona items={dash?.mix_tipos} total={k.radicadas} />
              </Card>
              <Card title="Mis solicitudes" extra={String(listaVisible.length)}>
                <div className="flex flex-wrap items-center gap-2 mb-3" data-testid="promotor-filtros-solicitudes">
                  <ChipFiltroSolicitudes
                    testId="chip-todas"
                    tono="neutro"
                    label="Todas"
                    count={lista.length}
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
                {listaVisible.length === 0 ? <p className="text-sm text-ink-400">Sin solicitudes con estos filtros</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-[10px] uppercase tracking-wider text-ink-400 border-b border-ink-100">
                          <th className="text-left py-2">#</th>
                          <th className="text-left py-2">Empresa</th>
                          <th className="text-left py-2">Tipo</th>
                          <th className="text-left py-2">Fecha</th>
                          <th className="text-left py-2">Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filasLista.map((s) => (
                          s.esLote ? (
                            <tr key={s.id} className="border-b border-ink-50">
                              <td colSpan={5} className="py-2">
                                <LoteMasivaCard lote={s} />
                              </td>
                            </tr>
                          ) : (
                          <tr
                            key={s.id}
                            data-testid={`promotor-fila-${s.id}`}
                            className={`border-b align-top ${
                              ['en reprogramacion comercial', 'reprogramacion por aprobar'].includes(s.estado)
                                ? 'border-[#FDE68A] bg-[#FFFBEB] dark:bg-amber-500/15'
                                : `border-ink-50 ${claseAcentoEstado(s.estado)}`
                            }`}
                          >
                            <td className="py-2 text-ink-400">{s.id}</td>
                            <td className="py-2 font-semibold text-ink-800">
                              <button className="text-left hover:underline" onClick={() => setDetalle(s)}>{s.empresa}</button>
                            </td>
                            <td className="py-2">{s.tipo_servicio}</td>
                            <td className="py-2">{s.fecha_evento}</td>
                            <td className="py-2">
                              <EstadoBadge estado={s.estado} visible={s.estado_visible} />
                              {s.estado === 'cancelado' && s.motivo_cancelacion && (
                                <p className="text-[11px] text-[#334155] mt-0.5">Motivo: {s.motivo_cancelacion}</p>
                              )}
                              {s.es_reprogramacion && (
                                <p className="text-[10px] text-[#14532D] mt-0.5 font-semibold uppercase">Cambio de programación</p>
                              )}
                              {s.estado === 'devuelta por recreacion' && (
                                <p className="text-[10px] text-ink-400 mt-0.5">Solo lectura hasta que tu Gestor decida</p>
                              )}
                              {puedeReprogramar(s) && (
                                <button className="btn-outline btn-sm mt-1" onClick={() => setReprogramar(s)}>Reprogramar</button>
                              )}
                              {puedeCancelar(s) && (
                                <button className="btn-outline btn-sm mt-1 ml-1" onClick={() => setCancelar(s)}>Solicitar cancelación</button>
                              )}
                              {s.reprogramaciones?.length > 0 && (
                                <button className="block text-[10px] text-primary-800 font-semibold mt-1 hover:underline" onClick={() => setDetalle(s)}>
                                  Ver Antes → Ahora
                                </button>
                              )}
                            </td>
                          </tr>
                          )
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
            <Suspense fallback={<SkeletonWeekGrid />}>
              <CalendarioComercial rol="promotor" titulo="Mi calendario" />
            </Suspense>
          </div>
        </>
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
          onClose={() => setDetalle(null)}
          onReprogramar={puedeReprogramar(detalle) ? (sol) => { setDetalle(null); setReprogramar(sol) } : null}
          onSolicitarCancelacion={puedeCancelar(detalle) ? (sol) => { setDetalle(null); setCancelar(sol) } : null}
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
