import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'
import SolicitudModal from '../components/SolicitudModal'
import { notify } from '../utils/notify'
import { formatHora } from '../utils/timeFormat'
import Filtros, { filtrosVacios, paramsDeFiltros } from './Filtros'
import CalendarioComercial from './CalendarioComercial'
import { rangoPeriodo, pct } from './constants'
import { Card, EstadoBadge, Kpi, MixDona } from './ui'
import ReprogramarModal from './ReprogramarModal'
import HistorialReprogramacion from './HistorialReprogramacion'
import SolicitudDetailModal from '../components/SolicitudDetailModal'
import AlertBanner from '../components/ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'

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
  const [detalle, setDetalle] = useState(null)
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
  const congeladas = lista.filter((s) => s.estado === 'congelada')
  const puedeReprogramar = (s) => ['pendiente', 'programado', 'congelada'].includes(s.estado)
  const k = dash?.kpis || {}
  const gestor = catalogos?.mi_gestor?.nombre || 'tu Gestor'

  if (tab === 'calendario') {
    return <CalendarioComercial rol="promotor" titulo="Mi calendario" />
  }

  return (
    <div className="space-y-5">
      {errorCarga && (
        <AlertBanner tone="error" title="No se pudo cargar tu gestión" onRetry={cargar}>
          {errorCarga}
        </AlertBanner>
      )}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-ink-900">Mi gestión comercial</h1>
          <p className="text-sm text-ink-400 mt-0.5">Radicas solicitudes, corriges las devueltas y sigues su avance · tu Gestor: {gestor}</p>
        </div>
        <button onClick={() => setNueva(true)} className="btn-primary">+ Nueva solicitud</button>
      </div>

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
              <p className="text-xs text-ink-500 mt-0.5">Devueltas por {gestor} · corrígelas y reenvíalas</p>
            )}
            {porCorregir.map((s) => (
              <div key={s.id} className="mt-3 bg-white border border-orange-200 rounded-md p-3 flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-ink-800">{s.empresa} · {s.tipo_servicio}</p>
                  <p className="text-xs text-ink-500">{s.fecha_evento} {formatHora(s.hora_inicio)}</p>
                  <p className="text-xs text-orange-800 mt-1">Motivo del Gestor: {s.motivo_devolucion}</p>
                </div>
                <button className="btn-primary btn-sm shrink-0" onClick={() => setCorregir(s)}>Corregir y reenviar</button>
              </div>
            ))}
          </div>

          {congeladas.length > 0 && (
            <div className="rounded-md border border-ink-300 bg-ink-50 px-4 py-3">
              <p className="text-sm font-semibold text-ink-800">
                Tienes {congeladas.length} actividad{congeladas.length > 1 ? 'es' : ''} Congelada{congeladas.length > 1 ? 's' : ''}
              </p>
              <p className="text-xs text-ink-500 mt-0.5">La reprogramación fue rechazada. El recreador no se reactivó. Puedes proponer otra reprogramación.</p>
              {congeladas.map((s) => (
                <div key={s.id} className="mt-3 bg-white border border-ink-200 rounded-md p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-ink-800">{s.empresa} · {s.tipo_servicio}</p>
                      <p className="text-xs text-ink-500">{s.fecha_evento} {formatHora(s.hora_inicio)}</p>
                      <p className="text-xs text-ink-700 mt-1">Motivo del rechazo: {s.motivo_congelacion}</p>
                    </div>
                    <button className="btn-primary btn-sm shrink-0" onClick={() => setReprogramar(s)}>Reprogramar</button>
                  </div>
                  <div className="mt-3"><HistorialReprogramacion items={s.reprogramaciones} compact /></div>
                </div>
              ))}
            </div>
          )}

          <div className="grid lg:grid-cols-2 gap-4 min-w-0">
            <div className="space-y-4 min-w-0">
              <Card title="Mi mix por tipo de solicitud" extra="Colores por tipo">
                <MixDona items={dash?.mix_tipos} total={k.radicadas} />
              </Card>
              <Card title="Mis solicitudes" extra={String(lista.length)}>
                {lista.length === 0 ? <p className="text-sm text-ink-400">Sin solicitudes con estos filtros</p> : (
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
                        {lista.map((s) => (
                          <tr key={s.id} className="border-b border-ink-50 align-top">
                            <td className="py-2 text-ink-400">{s.id}</td>
                            <td className="py-2 font-semibold text-ink-800">
                              <button className="text-left hover:underline" onClick={() => setDetalle(s)}>{s.empresa}</button>
                            </td>
                            <td className="py-2">{s.tipo_servicio}</td>
                            <td className="py-2">{s.fecha_evento}</td>
                            <td className="py-2">
                              <EstadoBadge estado={s.estado} visible={s.estado_visible} />
                              {s.es_reprogramacion && (
                                <p className="text-[10px] text-accent-800 mt-0.5 font-semibold uppercase">Cambio de programación</p>
                              )}
                              {s.estado_visible === 'en revision del gestor' && (
                                <p className="text-[10px] text-ink-400 mt-0.5">Solo lectura hasta que tu Gestor decida</p>
                              )}
                              {puedeReprogramar(s) && (
                                <button className="btn-outline btn-sm mt-1" onClick={() => setReprogramar(s)}>Reprogramar</button>
                              )}
                              {s.reprogramaciones?.length > 0 && (
                                <button className="block text-[10px] text-primary-800 font-semibold mt-1 hover:underline" onClick={() => setDetalle(s)}>
                                  Ver Antes → Ahora
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
            <CalendarioComercial rol="promotor" titulo="Mi calendario" />
          </div>
        </>
      )}

      {nueva && <SolicitudModal onClose={() => setNueva(false)} onSuccess={cargar} />}
      {reprogramar && (
        <ReprogramarModal
          solicitud={reprogramar}
          onClose={() => setReprogramar(null)}
          onSuccess={() => { setReprogramar(null); cargar() }}
        />
      )}
      {detalle && (
        <SolicitudDetailModal
          solicitud={detalle}
          onClose={() => setDetalle(null)}
          onReprogramar={puedeReprogramar(detalle) ? (sol) => { setDetalle(null); setReprogramar(sol) } : null}
        />
      )}
      {corregir && (
        <SolicitudModal
          solicitud={corregir}
          modo="corregir"
          onClose={() => setCorregir(null)}
          onSuccess={() => { setCorregir(null); cargar() }}
        />
      )}
    </div>
  )
}
