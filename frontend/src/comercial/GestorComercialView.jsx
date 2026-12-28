import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import { formatHora } from '../utils/timeFormat'
import Filtros, { filtrosVacios, paramsDeFiltros } from './Filtros'
import { SkeletonWeekGrid } from '../components/ui/Skeleton'
import LazyFallback from '../components/ui/LazyFallback'
import { rangoPeriodo, pct, iniciales } from './constants'
import { Card, EstadoBadge, Kpi, MixBarras, MotivoModal } from './ui'
import AlertBanner from '../components/ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'
import ExecutivePageHeader from '../components/ui/ExecutivePageHeader'
import HistorialReprogramacion from './HistorialReprogramacion'
import ReprogramarModal from './ReprogramarModal'
import CancelarModal from './CancelarModal'
import { puedeReprogramarSolicitud, puedeCancelarSolicitud } from './constants'

const SolicitudModal = lazy(() => import('../components/SolicitudModal'))
const CalendarioComercial = lazy(() => import('./CalendarioComercial'))

export default function GestorComercialView({ tab }) {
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
  const rango = rangoPeriodo(filtros.periodo)

  const cargar = useCallback(async () => {
    setLoading(true)
    setErrorCarga(null)
    try {
      const params = paramsDeFiltros(filtros, rango)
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
  const reprogramables = lista.filter((s) => puedeReprogramarSolicitud(s))
  const cancelables = lista.filter((s) => puedeCancelarSolicitud(s))

  const confirmar = async (id) => {
    try {
      await api.post(`/comercial/solicitudes/${id}/confirmar`)
      notify.success('Solicitud confirmada y enviada a Recreación')
      cargar()
    } catch (e) {
      notify.apiError(e, 'No se pudo confirmar')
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
      cargar()
    } catch (e) {
      notify.apiError(e, 'No se pudo aprobar la reprogramación')
    }
  }

  const banner = (
    <div className="bg-ink-900 text-white rounded-md px-4 py-3 flex items-center gap-3 border-l-2 border-[#16A34A]">
      <div className="w-10 h-10 rounded-full bg-primary-800 flex items-center justify-center font-bold text-sm">
        {iniciales(equipo?.nombre)}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[11px] uppercase tracking-wider text-[#16A34A] font-semibold">Gestor Comercial</p>
        <p className="text-sm font-semibold truncate">
          Equipo de {equipo?.nombre || '…'} · {(equipo?.promotores || []).map((p) => p.nombre).join(', ') || 'Sin promotores asignados'}
        </p>
      </div>
      <span className="hidden sm:inline text-[10px] uppercase tracking-wider text-ink-300">Solo ves y validas a tus promotores</span>
    </div>
  )

  if (tab === 'calendario') {
    return (
      <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]">
        <ExecutivePageHeader
          title="Calendario completo"
          subtitle="Consulta el calendario de tu equipo comercial."
          maxWidthClass="max-w-6xl 2xl:max-w-7xl"
        />
        <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl space-y-5 px-3 sm:px-6 -mt-8 sm:-mt-10 pb-8">
          {banner}
          <Suspense fallback={<SkeletonWeekGrid />}>
            <CalendarioComercial rol="gestor" titulo="Calendario completo" />
          </Suspense>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]">
      <ExecutivePageHeader
        title={tab === 'estadisticas' ? 'Estadísticas de mi equipo' : 'Validación comercial'}
        subtitle={tab === 'estadisticas'
          ? 'Visión táctica de los promotores que coordinas.'
          : 'Revisa las solicitudes de tus promotores antes de que lleguen a Recreación.'}
        maxWidthClass="max-w-6xl 2xl:max-w-7xl"
      />
      <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl space-y-5 px-3 sm:px-6 -mt-8 sm:-mt-10 pb-8">
      {banner}
      {errorCarga && (
        <AlertBanner tone="error" title="No se pudo cargar la validación" onRetry={cargar}>
          {errorCarga}
        </AlertBanner>
      )}
      <Filtros rol="gestor" filtros={filtros} setFiltros={setFiltros} catalogos={catalogos} />
      {loading ? <p className="text-sm text-ink-400">Cargando…</p> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
            <Kpi label="Por validar hoy" value={k.por_validar || 0} sub="Solicitudes nuevas de tus promotores" tone="violet" />
            <Kpi label="Reprogramaciones por aprobar" value={k.reprogramaciones_por_validar || cola.reprogramaciones?.length || 0} sub="Cambios de fecha, hora o actividad" tone="gold" />
            <Kpi label="Por corregir" value={(k.devueltas_recreacion || 0) + (k.en_correccion || 0)} sub="Devoluciones pendientes de corrección" tone="orange" />
            <Kpi label="En corrección con promotores" value={k.en_correccion || 0} sub="Esperan ajuste y reenvío" tone="gold" />
          </div>

          {tab !== 'estadisticas' && (
            <div className="grid lg:grid-cols-2 gap-4">
              <Card title="Cola de validación" extra={`${(cola.en_validacion?.length || 0) + (cola.reprogramaciones?.length || 0) + (cola.devueltas_recreacion?.length || 0)} por decidir`}>
                <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold mb-2">Solicitudes nuevas en validación ({cola.en_validacion?.length || 0})</p>
                {(cola.en_validacion || []).length === 0 && <p className="text-sm text-ink-400 mb-3">Sin solicitudes por validar</p>}
                {(cola.en_validacion || []).map((s) => (
                  <div key={s.id} className="border border-ink-100 rounded-md p-3 mb-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-ink-800">{s.empresa}</p>
                      <EstadoBadge estado={s.estado} />
                    </div>
                    <p className="text-xs text-ink-500 mt-1">{s.tipo_servicio} · {s.fecha_evento} {formatHora(s.hora_inicio)} · <b>{s.promotor_nombre}</b></p>
                    {s.reenviada && <p className="text-xs text-violet-700 mt-1">Reenviada tras corrección</p>}
                    <div className="flex gap-2 mt-2">
                      <button className="btn-primary btn-sm" onClick={() => confirmar(s.id)}>Confirmar → Recreación</button>
                      <button className="btn-danger btn-sm" onClick={() => setMotivo({ id: s.id, tipo: 'validacion', empresa: s.empresa })}>Devolver → Promotor</button>
                    </div>
                  </div>
                ))}

                <p className="text-[11px] uppercase tracking-wider text-[#78350F] dark:text-amber-200 font-semibold mt-4 mb-2">Reprogramaciones por aprobar ({cola.reprogramaciones?.length || 0})</p>
                {(cola.reprogramaciones || []).length === 0 && <p className="text-sm text-ink-400 mb-3">Sin reprogramaciones por validar</p>}
                {(cola.reprogramaciones || []).map((s) => (
                  <div key={s.id} className="border border-[#FDE68A] dark:border-amber-400/35 border-l-4 border-l-[#D97706] dark:border-l-amber-500 bg-[#FFFBEB] dark:bg-amber-500/15 rounded-md p-3 mb-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-[#78350F] dark:text-amber-200">{s.empresa}</p>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#B45309] text-white">
                        Por reprogramar
                      </span>
                    </div>
                    <p className="text-xs text-[#92400E] dark:text-amber-300 mt-1">{s.promotor_nombre}</p>
                    <div className="mt-2"><HistorialReprogramacion items={s.reprogramaciones} compact /></div>
                    <div className="flex gap-2 mt-2">
                      <button className="btn-primary btn-sm" onClick={() => aprobarReprogramacion(s.id)}>Aprobar → Recreación</button>
                      <button className="btn-danger btn-sm" onClick={() => setMotivo({ id: s.id, tipo: 'reprogramacion', empresa: s.empresa })}>Rechazar</button>
                    </div>
                  </div>
                ))}

                <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold mt-4 mb-2">Por corregir · Recreación ({cola.devueltas_recreacion?.length || 0})</p>
                {(cola.devueltas_recreacion || []).length === 0 && <p className="text-sm text-ink-400 mb-3">Sin devoluciones de Recreación</p>}
                {(cola.devueltas_recreacion || []).map((s) => (
                  <div key={s.id} className="border border-red-100 bg-red-50/40 rounded-md p-3 mb-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-ink-800">{s.empresa}</p>
                      <EstadoBadge estado={s.estado} />
                    </div>
                    <p className="text-xs text-ink-500 mt-1">{s.tipo_servicio} · {s.fecha_evento} · <b>{s.promotor_nombre}</b></p>
                    {s.motivo_devolucion && <p className="text-xs text-red-800 mt-1">Motivo de Recreación: {s.motivo_devolucion}</p>}
                    <div className="flex gap-2 mt-2">
                      <button className="btn-primary btn-sm" onClick={() => setSolucionar(s)}>Solucionar y reenviar</button>
                      <button className="btn-danger btn-sm" onClick={() => setMotivo({ id: s.id, tipo: 'promotor', empresa: s.empresa, motivo: s.motivo_devolucion })}>Devolver al Promotor</button>
                    </div>
                  </div>
                ))}

                {(cola.en_correccion || []).length > 0 && (
                  <>
                    <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold mt-4 mb-2">En corrección con tus promotores ({cola.en_correccion.length})</p>
                    {cola.en_correccion.map((s) => (
                      <div key={s.id} className="border border-orange-100 rounded-md p-3 mb-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-ink-800">{s.empresa}</p>
                          <EstadoBadge estado={s.estado} />
                        </div>
                        <p className="text-xs text-ink-500 mt-1">{s.tipo_servicio} · {s.fecha_evento} · <b>{s.promotor_nombre}</b></p>
                        {s.motivo_devolucion && <p className="text-xs text-orange-800 mt-1">Motivo: {s.motivo_devolucion}</p>}
                      </div>
                    ))}
                  </>
                )}
              </Card>
              <Suspense fallback={<SkeletonWeekGrid />}>
                <CalendarioComercial rol="gestor" titulo="Calendario completo" />
              </Suspense>
            </div>
          )}

          {tab !== 'estadisticas' && (
            <Card title="Solicitudes reprogramables del equipo" extra={`${reprogramables.length}`}>
              {reprogramables.length === 0 ? (
                <p className="text-sm text-ink-400">No hay solicitudes programadas para reprogramar</p>
              ) : (
                <div className="space-y-2">
                  {reprogramables.map((s) => (
                    <div key={s.id} className="border border-ink-100 rounded-md p-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-ink-800">{s.empresa}</p>
                        <p className="text-xs text-ink-500 mt-0.5">
                          {s.tipo_servicio} · {s.fecha_evento} {formatHora(s.hora_inicio)} · {s.promotor_nombre || s.user_full_name}
                        </p>
                        <div className="mt-1"><EstadoBadge estado={s.estado} visible={s.estado_visible} /></div>
                      </div>
                      <div className="flex flex-col gap-1 shrink-0">
                        <button className="btn-outline btn-sm" onClick={() => setReprogramar(s)}>Reprogramar</button>
                        {puedeCancelarSolicitud(s) && (
                          <button className="btn-outline btn-sm" onClick={() => setCancelar(s)}>Solicitar cancelación</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {tab !== 'estadisticas' && (
            <Card title="Solicitudes que puedes cancelar" extra={`${cancelables.length}`}>
              {cancelables.length === 0 ? (
                <p className="text-sm text-ink-400">No hay actividades pendientes, programadas o por corregir para cancelar</p>
              ) : (
                <div className="space-y-2">
                  {cancelables.map((s) => (
                    <div key={s.id} className="border border-ink-100 rounded-md p-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-ink-800">{s.empresa}</p>
                        <p className="text-xs text-ink-500 mt-0.5">
                          {s.tipo_servicio} · {s.fecha_evento} {formatHora(s.hora_inicio)} · {s.promotor_nombre || s.user_full_name}
                        </p>
                        <div className="mt-1"><EstadoBadge estado={s.estado} visible={s.estado_visible} /></div>
                      </div>
                      <button className="btn-outline btn-sm shrink-0" onClick={() => setCancelar(s)}>Solicitar cancelación</button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          <div className="grid lg:grid-cols-2 gap-4">
            <Card title="Calidad por promotor de mi equipo" extra={rango.label}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-ink-400 border-b border-ink-100">
                    <th className="text-left py-2">Promotor</th>
                    <th className="text-right py-2">Radicadas</th>
                    <th className="text-right py-2">% 1er intento</th>
                    <th className="text-right py-2">Devoluciones</th>
                    <th className="text-right py-2">Por validar</th>
                  </tr>
                </thead>
                <tbody>
                  {(dash?.ranking_promotores || []).map((r) => (
                    <tr key={r.promotor_id} className="border-b border-ink-50">
                      <td className="py-2 font-semibold">{r.promotor}</td>
                      <td className="py-2 text-right">{r.radicadas}</td>
                      <td className="py-2 text-right">{pct(r.pct_aprobacion_primer_intento)}</td>
                      <td className="py-2 text-right">{r.devoluciones}</td>
                      <td className="py-2 text-right">{r.por_validar}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card title="Mix por tipo de solicitud de mi grupo" extra="Colores por tipo">
              <MixBarras items={dash?.mix_tipos} />
            </Card>
          </div>
        </>
      )}
      </div>

      {motivo && (
        <MotivoModal
          title={motivo.tipo === 'reprogramacion' ? 'Rechazar reprogramación' : motivo.tipo === 'promotor' ? 'Devolver al Promotor' : 'Devolver → Promotor (Por corregir)'}
          confirmLabel={motivo.tipo === 'reprogramacion' ? 'Rechazar y restaurar' : 'Devolver'}
          info={motivo.tipo === 'reprogramacion'
            ? `${motivo.empresa} · la actividad volverá a Programado con su fecha, horario y recreadores originales${motivo.motivo ? ` · Motivo de Recreación: ${motivo.motivo}` : ''}`
            : `${motivo.empresa}${motivo.motivo ? ` · Motivo de Recreación: ${motivo.motivo}` : ''}`}
          placeholder={motivo.tipo === 'reprogramacion' ? 'Explica por qué se rechaza la reprogramación' : 'Explica qué debe corregirse'}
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
