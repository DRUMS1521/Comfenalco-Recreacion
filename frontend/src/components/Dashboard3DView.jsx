import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import api from '../services/api'
import { getErrorMessage } from '../utils/apiError'
import ComfenalcoLoader from './ui/ComfenalcoLoader'
import AlertBanner from './ui/AlertBanner'
import { NODOS, POLL_MS, VENTANAS, nodoPorId } from '../dashboard3d/constants'
import { datosVacios3d } from '../dashboard3d/datosDemo'
import { detectarWebGL } from '../dashboard3d/webgl'
import { createIslandScene } from '../dashboard3d/createIslandScene'
import { resolverColisionesEtiquetas } from '../dashboard3d/labelDeclutter'

function etiquetaVentana(windowKey) {
  return VENTANAS.find((v) => v.key === windowKey)?.label || 'Hoy'
}

function horaEnVivo(iso) {
  const fecha = iso ? new Date(iso) : new Date()
  if (Number.isNaN(fecha.getTime())) return ''
  return new Intl.DateTimeFormat('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'America/Bogota',
  }).format(fecha)
}

export default function Dashboard3DView({
  onNavigate,
  onFallbackClasica,
  user,
}) {
  const canvasRef = useRef(null)
  const escenaRef = useRef(null)
  const prevContadores = useRef(null)
  const [windowKey, setWindowKey] = useState('hoy')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [nodoId, setNodoId] = useState(null)
  const [labels, setLabels] = useState([])
  const [webglOk, setWebglOk] = useState(() => detectarWebGL())
  const [esMovil, setEsMovil] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  ))

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true)
    setError(null)
    try {
      const { data: payload } = await api.get('/dashboard/3d', { params: { window: windowKey } })
      setData(payload)
      const previos = prevContadores.current
      if (previos && escenaRef.current?.pulseSobre) {
        if ((payload.por_programar || 0) > (previos.por_programar || 0)
          || (payload.alertas_urgentes || 0) > (previos.alertas_urgentes || 0)
          || (payload.asignaciones_activas || 0) > (previos.asignaciones_activas || 0)) {
          escenaRef.current.pulseSobre()
        }
      }
      prevContadores.current = {
        por_programar: payload.por_programar,
        alertas_urgentes: payload.alertas_urgentes,
        recreadores: payload.recreadores_activos_total,
        salidas: payload.programadas_por_salir,
        asignaciones_activas: payload.asignaciones_activas,
        actividades_hoy: payload.actividades_hoy,
      }
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo cargar el Dashboard 3D'))
    } finally {
      setLoading(false)
    }
  }, [windowKey])

  useEffect(() => { cargar() }, [cargar])

  useEffect(() => {
    const onResize = () => setEsMovil(window.innerWidth < 768)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (!webglOk) {
      onFallbackClasica?.('webgl')
      return undefined
    }
    const canvas = canvasRef.current
    if (!canvas) return undefined
    let escena
    try {
      escena = createIslandScene(canvas, {
        datos: data || datosVacios3d(),
        onSelect: (id) => {
          if (!id) {
            setNodoId(null)
            return
          }
          if (id === 'cluster') {
            onNavigate?.({ tab: 'lista', estado: 'todas' })
            return
          }
          setNodoId(id)
        },
        onContextLost: () => {
          setWebglOk(false)
          onFallbackClasica?.('contextlost')
        },
        onLabels: (payload) => {
          const crudas = Array.isArray(payload) ? payload : (payload?.labels || [])
          setLabels(resolverColisionesEtiquetas(crudas, {
            ancho: payload?.ancho,
            alto: payload?.alto,
            esMovil: window.innerWidth < 768,
            estacion: `HOY · ${prevContadores.current?.actividades_hoy || 0}`,
          }))
        },
      })
      escenaRef.current = escena
    } catch {
      setWebglOk(false)
      onFallbackClasica?.('webgl')
      return undefined
    }
    return () => {
      escena?.dispose()
      escenaRef.current = null
    }
    // La escena se monta una vez; los datos se empujan en el efecto siguiente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglOk])

  useEffect(() => {
    if (data && escenaRef.current) escenaRef.current.setData(data)
  }, [data])

  useEffect(() => {
    let timer = null
    const tick = () => {
      if (document.visibilityState === 'hidden') return
      cargar(true)
    }
    const armar = () => {
      if (timer) clearInterval(timer)
      timer = setInterval(tick, POLL_MS)
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        cargar(true)
        armar()
      } else if (timer) {
        clearInterval(timer)
        timer = null
      }
    }
    armar()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      if (timer) clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [cargar])

  useEffect(() => {
    const onKey = (event) => {
      const tag = String(event.target?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return
      const nodo = NODOS.find((n) => n.tecla === event.key)
      if (nodo) {
        event.preventDefault()
        setNodoId(nodo.id)
      }
      if (event.key === 'Escape') setNodoId(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const nodo = nodoPorId(nodoId)
  const payload = data || datosVacios3d()
  const panel = nodo ? (payload.pendientes_por_modulo?.[nodo.panel] || { items: [], pendientes: 0 }) : null

  const abrirModulo = () => {
    if (!nodo) return
    onNavigate?.(nodo.destino)
  }

  const abrirSolicitud = (item) => {
    if (item?.solicitud_id) {
      onNavigate?.({ tab: 'lista', solicitud: item.solicitud_id })
      return
    }
    if (item?.cotizacion_id) onNavigate?.({ tab: 'cotizaciones' })
  }

  const cinturon = useMemo(() => (
    `${payload.por_programar || 0} por programar · ${payload.reprogramaciones_pendientes || 0} reprog. · ${payload.alertas_urgentes || 0} alertas urgentes`
  ), [payload])

  if (!webglOk) {
    return (
      <div className="px-4 py-8" data-testid="dashboard-3d-fallback">
        <AlertBanner tone="warning" title="Vista 3D no disponible">
          Este equipo no pudo iniciar WebGL. Se muestra la Vista Clásica.
        </AlertBanner>
      </div>
    )
  }

  return (
    <div
      className="dashboard-3d relative min-h-[calc(100vh-3.5rem)] overflow-x-hidden bg-[#F4F6FA] pb-20 lg:pb-6"
      data-testid="dashboard-3d"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2 sm:px-5 sm:pt-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#1A6B3A] sm:text-[11px]">Inicio · Secretaría y Jefes</p>
          <h1 className="text-base font-extrabold text-[#0F172A] sm:text-xl">Ciudad operativa Comfenalco</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-[#D1D5DB] bg-white p-0.5" data-testid="dashboard-3d-ventana">
            {VENTANAS.map((v) => (
              <button
                key={v.key}
                type="button"
                onClick={() => setWindowKey(v.key)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                  windowKey === v.key ? 'bg-[#1A6B3A] text-white' : 'text-[#334155]'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        className="mx-3 mt-1.5 rounded-full border border-[#E5E7EB] bg-white/90 px-3 py-1 text-xs font-semibold text-[#334155] sm:mx-5 sm:mt-2 sm:py-1.5"
        data-testid="dashboard-3d-cinturon"
      >
        {cinturon}
        <span className="ml-2 font-medium text-[#64748B]">· {etiquetaVentana(windowKey)}</span>
        <span className="ml-2 font-semibold text-[#1A6B3A]" data-testid="dashboard-3d-en-vivo">
          En vivo · {horaEnVivo(payload.updated_at)}
        </span>
      </div>

      <div className="sr-only" aria-live="polite">
        Nodos del mundo 3D. Usa las teclas 1 a 8 o los botones para seleccionar.
      </div>
      <div className="mx-3 mt-1.5 flex gap-1.5 overflow-x-auto pb-1 sm:mx-5 sm:mt-2 sm:flex-wrap" data-testid="dashboard-3d-nodos-teclado">
        {NODOS.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => setNodoId(n.id)}
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              nodoId === n.id
                ? 'border-[#1A6B3A] bg-[#1A6B3A] text-white'
                : 'border-[#D1D5DB] bg-white text-[#334155]'
            }`}
            aria-pressed={nodoId === n.id}
          >
            {n.tecla}. {n.titulo}
          </button>
        ))}
      </div>

      {error && (
        <div className="px-3 pt-2 sm:px-5">
          <AlertBanner tone="error" title="No se pudo actualizar la ciudad" onRetry={() => cargar()}>
            {error}
          </AlertBanner>
        </div>
      )}

      <div className={`relative mx-auto mt-1.5 w-full ${esMovil ? 'px-2' : 'px-4'}`}>
        <div
          className={`relative overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#F4F6FA] ${
            esMovil ? 'h-[min(56vh,470px)]' : 'h-[min(72vh,680px)]'
          }`}
          data-testid="dashboard-3d-escena"
        >
          {loading && !data && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#F4F6FA]/80">
              <ComfenalcoLoader size="lg" label="Cargando ciudad 3D…" sublabel="Leyendo la operación en America/Bogota" />
            </div>
          )}
          <canvas ref={canvasRef} className="h-full w-full touch-none" data-testid="dashboard-3d-canvas" />
          <div className="pointer-events-none absolute inset-0">
            {labels.filter((l) => l.visible).map((label) => {
              const texto = label.id === 'estacion'
                ? `HOY · ${payload.actividades_hoy || 0}`
                : (label.textoCorto || label.texto || label.sede?.empresa || '')
              const claseMovil = esMovil
                ? 'max-w-[78px] truncate text-[9px]'
                : 'max-w-[128px] truncate text-[10px]'
              if (label.sede) {
                const sede = label.sede
                return (
                  <div
                    key={label.id}
                    data-etiqueta-3d="1"
                    className="absolute -translate-x-1/2 -translate-y-full"
                    style={{ left: label.x, top: label.y }}
                  >
                    <div className={`rounded-full bg-[#16A34A] px-1.5 py-0.5 font-bold text-white shadow ${claseMovil}`}>
                      {texto}
                      {!esMovil && sede.faltante_parcial ? ` ${sede.recreadores_asignados}/${sede.recreadores_solicitados}` : ''}
                      {!esMovil && sede.en_curso ? ' · EN CURSO' : ''}
                    </div>
                  </div>
                )
              }
              if (label.cluster) {
                return (
                  <button
                    key={label.id}
                    type="button"
                    data-etiqueta-3d="1"
                    className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-full rounded-full bg-[#1A6B3A] px-2 py-0.5 font-bold text-white shadow ${claseMovil}`}
                    style={{ left: label.x, top: label.y }}
                    onClick={() => onNavigate?.({ tab: 'lista', estado: 'todas' })}
                    data-testid="dashboard-3d-cluster"
                  >
                    +{label.cluster} más
                  </button>
                )
              }
              if (label.texto || label.textoCorto) {
                return (
                  <div
                    key={label.id}
                    data-etiqueta-3d="1"
                    className={`absolute -translate-x-1/2 -translate-y-full rounded-full bg-white px-1.5 py-0.5 font-bold text-[#0F172A] shadow ${claseMovil}`}
                    style={{ left: label.x, top: label.y }}
                  >
                    {texto}
                  </div>
                )
              }
              const meta = nodoPorId(label.id)
              if (!meta) return null
              return (
                <div
                  key={label.id}
                  data-etiqueta-3d="1"
                  className={`absolute -translate-x-1/2 -translate-y-full rounded-md bg-white/90 px-1.5 py-0.5 font-bold text-[#1A6B3A] shadow ${claseMovil}`}
                  style={{ left: label.x, top: label.y }}
                >
                  {texto || meta.titulo}
                </div>
              )
            })}
          </div>
        </div>

        {nodo && panel && (
          <aside
            className={`${
              esMovil
                ? 'relative mt-3'
                : 'absolute right-6 top-4 z-20 w-[320px]'
            } mb-24 rounded-2xl border border-[#E5E7EB] bg-white p-3 pb-20 shadow-lg lg:mb-0 lg:pb-3`}
            data-testid="dashboard-3d-panel"
          >
            <div className="mb-2 flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#1A6B3A]">{nodo.subtitulo}</p>
                <h2 className="text-sm font-extrabold text-[#0F172A]">{nodo.titulo}</h2>
                <p className="text-xs text-[#64748B]">
                  {nodo.id === 'estacion'
                    ? `${payload.actividades_hoy || 0} actividades hoy`
                    : `${panel.pendientes || 0} pendientes`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNodoId(null)}
                className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9]"
                aria-label="Cerrar panel"
                data-testid="dashboard-3d-cerrar-panel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="mb-3 max-h-48 space-y-1 overflow-y-auto" data-testid="dashboard-3d-panel-lista">
              {(panel.items || []).length === 0 && (
                <li className="text-xs text-[#64748B]">Sin ítems accionables en esta ventana.</li>
              )}
              {(panel.items || []).map((item) => (
                <li key={`${item.solicitud_id || item.cotizacion_id}-${item.empresa}`}>
                  <button
                    type="button"
                    onClick={() => abrirSolicitud(item)}
                    className="flex w-full items-center justify-between rounded-lg border border-[#E5E7EB] px-2 py-1.5 text-left hover:bg-[#F0FDF4]"
                  >
                    <span className="min-w-0 truncate text-xs font-semibold text-[#0F172A]">
                      {item.empresa}
                      {item.actividad ? ` · ${item.actividad}` : ''}
                    </span>
                    {item.solicitud_id ? (
                      <span className="ml-2 shrink-0 text-[11px] font-bold text-[#1A6B3A]">#{item.solicitud_id}</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={abrirModulo}
              className="w-full rounded-md bg-[#16A34A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1A6B3A]"
              data-testid="dashboard-3d-abrir-modulo"
            >
              Abrir {nodo.modulo}
            </button>
          </aside>
        )}
      </div>
      <p className="hidden px-4 pt-2 text-[11px] text-[#64748B] sm:block">
        Arrastra para orbitar · clic para abrir un nodo · {user?.full_name || ''}
      </p>
    </div>
  )
}
