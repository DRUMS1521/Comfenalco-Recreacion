import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import ComfenalcoLoader from './ui/ComfenalcoLoader'
import AlertBanner from './ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'
import { formatHora } from '../utils/timeFormat'
import './mapaOperativo2d.css'

const VENTANAS = [
  { key: 'ahora', label: 'Ahora' },
  { key: 'hoy', label: 'Hoy' },
  { key: '7dias', label: 'Próx. 7 días' },
]

const BADGE_SEDE = {
  en_curso: { label: 'EN CURSO', cls: 'mapa2d-tag live' },
  sin_recreador: { label: 'Sin recreador', cls: 'mapa2d-tag warn' },
  por_programar: { label: 'Por programar', cls: 'mapa2d-tag amber' },
  programado: { label: 'Programado', cls: 'mapa2d-tag live' },
}

const TONO_COLOR = {
  emerald: '#059669',
  amber: '#D97706',
  rose: '#E11D48',
  teal: '#0D9488',
  danger: '#DC2626',
  indigo: '#4F46E5',
  blue: '#2563EB',
}

const NOMBRE_ESTACION = {
  mercadeo: 'Mercadeo',
  torre: 'Secretaría',
  salida: 'Grupo Recreadores',
  grupo_recreadores: 'Grupo Recreadores',
  sedes: 'Empresas',
  empresas: 'Empresas',
  ruta: 'Municipios',
  municipios: 'Municipios',
  turismo: 'Destinos Turísticos',
  cotizaciones: 'Cotizaciones',
}

const RUTAS = {
  mercadeo: {
    haciaTorre: 'M 348 108 L 448 108',
    desdeTorre: 'M 448 108 L 348 108',
    base: 'M 348 108 L 448 108',
    stroke: '#2563EB',
    width: 2.8,
    dash: '6 5',
    opacity: 0.85,
    marker: 'url(#mapa2d-arr-blue)',
  },
  cotizaciones: {
    haciaTorre: 'M 968 108 L 868 108',
    desdeTorre: 'M 868 108 L 968 108',
    base: 'M 868 108 L 968 108',
    stroke: '#D97706',
    width: 2.8,
    dash: '6 5',
    opacity: 0.85,
    marker: 'url(#mapa2d-arr-amber)',
  },
  grupo: {
    haciaTorre: 'M 660 248 L 660 188',
    desdeTorre: 'M 660 188 L 660 248',
    base: 'M 660 188 L 660 248',
    stroke: '#4F46E5',
    width: 3.2,
    dash: undefined,
    opacity: 0.9,
    marker: 'url(#mapa2d-arr-indigo)',
  },
  empresas: {
    haciaTorre: 'M 228 430 C 260 392, 420 388, 518 368',
    desdeTorre: 'M 518 368 C 420 388, 260 392, 228 430',
    base: 'M 518 368 C 420 388, 260 392, 228 430',
    stroke: '#059669',
    width: 3,
    dash: undefined,
    opacity: 0.9,
    marker: 'url(#mapa2d-arr-emeral)',
  },
  municipios: {
    haciaTorre: 'M 660 430 L 660 378',
    desdeTorre: 'M 660 378 L 660 430',
    base: 'M 660 378 L 660 430',
    stroke: '#0D9488',
    width: 3,
    dash: undefined,
    opacity: 0.9,
    marker: 'url(#mapa2d-arr-teal)',
  },
  turismo: {
    haciaTorre: 'M 1092 430 C 1060 392, 900 388, 802 368',
    desdeTorre: 'M 802 368 C 900 388, 1060 392, 1092 430',
    base: 'M 802 368 C 900 388, 1060 392, 1092 430',
    stroke: '#E11D48',
    width: 3,
    dash: undefined,
    opacity: 0.9,
    marker: 'url(#mapa2d-arr-rose)',
  },
}

function horarioSede(item) {
  const inicio = item.hora_inicio ? formatHora(item.hora_inicio) : ''
  const fin = item.hora_fin ? formatHora(item.hora_fin) : ''
  if (inicio && fin) return `${inicio} – ${fin}`
  return inicio || item.fecha || ''
}

function etiquetaChip(item, ventana) {
  const sufijo = ventana === 'hoy' ? ' hoy' : ventana === 'ahora' ? ' ahora' : ''
  if ((item.count || 1) > 1) return `${item.ciudad} · ${item.count}${sufijo}`
  if (ventana === 'hoy') return `${item.ciudad} · 1 hoy`
  return item.ciudad
}

function claveRuta(flujo) {
  const a = flujo?.desde
  const b = flujo?.hacia
  const pair = new Set([a, b])
  if (pair.has('mercadeo') && pair.has('torre')) return 'mercadeo'
  if (pair.has('cotizaciones') && pair.has('torre')) return 'cotizaciones'
  if (pair.has('torre') && (pair.has('grupo_recreadores') || pair.has('salida'))) return 'grupo'
  if ((pair.has('grupo_recreadores') || pair.has('salida')) && (pair.has('empresas') || pair.has('sedes'))) return 'empresas'
  if ((pair.has('grupo_recreadores') || pair.has('salida')) && pair.has('municipios')) return 'municipios'
  if ((pair.has('grupo_recreadores') || pair.has('salida')) && pair.has('turismo')) return 'turismo'
  if (pair.has('ruta') && pair.has('torre')) return 'municipios'
  return null
}

function pathDeFlujo(flujo) {
  const ruta = RUTAS[claveRuta(flujo)]
  if (!ruta) return null
  const haciaOrigen = flujo.hacia === 'torre' || flujo.hacia === 'grupo_recreadores' || flujo.hacia === 'salida'
  if (flujo.direccion === 'entrante' || haciaOrigen) return ruta.haciaTorre
  return ruta.desdeTorre
}

function textoFlujo(flujo) {
  if (!flujo) return 'Sin movimientos recientes'
  const origen = NOMBRE_ESTACION[flujo.desde] || flujo.desde
  const destino = NOMBRE_ESTACION[flujo.hacia] || flujo.hacia
  return `${origen} → ${destino} · ${flujo.etiqueta}`
}

function pulsosActivos(flujos) {
  const vistos = new Set()
  const out = []
  for (const flujo of flujos || []) {
    const clave = `${claveRuta(flujo)}:${flujo.direccion}:${flujo.desde}:${flujo.hacia}`
    if (!claveRuta(flujo) || vistos.has(clave) || !pathDeFlujo(flujo)) continue
    vistos.add(clave)
    out.push(flujo)
  }
  return out
}

function Nodo({ className = '', testid, onClick, children }) {
  return (
    <div
      role="button"
      tabIndex={0}
      data-testid={testid}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick?.()
        }
      }}
      className={`mapa2d-node ${className}`}
    >
      {children}
    </div>
  )
}

function Cabecera({ titulo, badge }) {
  return (
    <div className="mapa2d-node-head">
      <span className="mapa2d-node-title">{titulo}</span>
      <span className="mapa2d-step">{badge}</span>
    </div>
  )
}

export default function MapaOperativo2D({ onNavigate, switchVista }) {
  const [ventana, setVentana] = useState('hoy')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [flujoIdx, setFlujoIdx] = useState(0)
  const [pausado, setPausado] = useState(false)
  const [verLista, setVerLista] = useState(false)
  const [reducirMovimiento, setReducirMovimiento] = useState(false)

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) {
      setLoading(true)
      setError(null)
    }
    try {
      const { data: payload } = await api.get('/dashboard/mapa-2d', { params: { window: ventana } })
      setData(payload)
    } catch (e) {
      if (!silencioso) setError(getErrorMessage(e, 'No se pudo cargar el mapa operativo'))
    } finally {
      if (!silencioso) setLoading(false)
    }
  }, [ventana])

  useEffect(() => { cargar() }, [cargar])

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return
      cargar(true)
    }, 30000)
    return () => window.clearInterval(id)
  }, [cargar])

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq) return undefined
    const sync = () => setReducirMovimiento(Boolean(mq.matches))
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  const ir = (destino) => onNavigate?.(destino || {})
  const status = data?.status || {}
  const est = data?.estaciones || {}
  const mercadeo = est.mercadeo || {}
  const torre = est.torre || {}
  const grupo = est.grupo_recreadores || est.salida || {}
  const empresas = est.empresas || est.sedes || { items: [], vacio: true }
  const municipios = est.municipios || { items: [], vacio: true }
  const turismo = est.destinos_turisticos || { items: [], vacio: true }
  const cotizaciones = est.cotizaciones || {}
  const flujos = data?.flujos_recientes || []

  const horaVivo = useMemo(() => data?.hora_local || '', [data])
  const pulsos = useMemo(() => pulsosActivos(flujos), [flujos])
  const flujoActual = flujos.length ? flujos[flujoIdx % flujos.length] : null
  const animar = !pausado && !reducirMovimiento

  useEffect(() => {
    setFlujoIdx(0)
  }, [ventana, flujos.length])

  useEffect(() => {
    if (!animar || flujos.length < 2) return undefined
    const id = window.setInterval(() => {
      setFlujoIdx((i) => (i + 1) % flujos.length)
    }, 4200)
    return () => window.clearInterval(id)
  }, [animar, flujos.length])

  if (loading && !data) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center" data-testid="mapa-operativo-2d">
        <ComfenalcoLoader size="lg" label="Cargando mapa operativo…" sublabel="Armando las siete estaciones con datos reales" />
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="px-4 py-8" data-testid="mapa-operativo-2d">
        <AlertBanner tone="error" title="No se pudo cargar el Mapa 2D" onRetry={cargar}>
          {error}
        </AlertBanner>
      </div>
    )
  }

  return (
    <div className="mapa2d-page" data-testid="mapa-operativo-2d">
      <div className="mapa2d-head">
        <div>
          <p className="mapa2d-eyebrow">INICIO · SECRETARÍA Y JEFES</p>
          <h1>Mapa Operativo 2D — Comfenalco</h1>
        </div>
        <div className="mapa2d-switches">
          {switchVista}
          <div className="mapa2d-seg" data-testid="mapa-2d-ventana">
            {VENTANAS.map((v) => (
              <button
                key={v.key}
                type="button"
                className={ventana === v.key ? 'on' : ''}
                onClick={() => setVentana(v.key)}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mapa2d-status" data-testid="mapa-2d-status">
        <div className="mapa2d-status-left">
          <button type="button" className="mapa2d-chip amber" onClick={() => ir({ tab: 'lista', estado: 'pendiente' })}>
            {status.por_programar || 0} por programar
          </button>
          <button type="button" className="mapa2d-chip blue" onClick={() => ir({ tab: 'lista' })}>
            {status.reprogramaciones || 0} reprogramaciones
          </button>
          <button type="button" className="mapa2d-chip red" onClick={() => ir({ tab: 'lista', estado: 'pendiente' })}>
            {status.sin_recreador || 0} alerta{(status.sin_recreador || 0) === 1 ? '' : 's'} sin recreador
          </button>
          <button type="button" className="mapa2d-chip green" onClick={() => ir({ tab: 'calendario' })}>
            {status.actividades || 0} {status.actividades_label || 'actividades hoy'}
          </button>
        </div>
        <div className="mapa2d-live">
          <span className="mapa2d-live-dot" />
          En vivo · {horaVivo}
        </div>
      </div>

      <div className="mapa2d-stage">
        <svg className="mapa2d-routes" viewBox="0 0 1320 704" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <marker id="mapa2d-arr-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563EB" />
            </marker>
            <marker id="mapa2d-arr-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#D97706" />
            </marker>
            <marker id="mapa2d-arr-indigo" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#4F46E5" />
            </marker>
            <marker id="mapa2d-arr-emeral" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#059669" />
            </marker>
            <marker id="mapa2d-arr-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#0D9488" />
            </marker>
            <marker id="mapa2d-arr-rose" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#E11D48" />
            </marker>
          </defs>
          {Object.entries(RUTAS).map(([clave, ruta]) => (
            <path
              key={clave}
              id={`mapa2d-path-${clave}`}
              d={ruta.base}
              fill="none"
              stroke={ruta.stroke}
              strokeWidth={ruta.width}
              strokeDasharray={ruta.dash}
              opacity={ruta.opacity}
              markerEnd={ruta.marker}
            />
          ))}
          {animar && pulsos.map((flujo, i) => {
            const d = pathDeFlujo(flujo)
            const color = TONO_COLOR[flujo.tono] || TONO_COLOR.emerald
            return (
              <circle
                key={`${flujo.id}-${flujo.direccion}`}
                r="5.5"
                fill={color}
                className="mapa2d-pulso"
                data-testid="mapa-2d-pulso"
                data-direccion={flujo.direccion}
                data-tono={flujo.tono}
              >
                <animateMotion
                  dur={`${2.6 + (i % 3) * 0.35}s`}
                  repeatCount="indefinite"
                  path={d}
                  rotate="auto"
                />
              </circle>
            )
          })}
        </svg>

        <Nodo className="mapa2d-mercadeo t-blue" testid="mapa-2d-estacion-mercadeo" onClick={() => ir(mercadeo.destino || { tab: 'lista' })}>
          <Cabecera titulo="Mercadeo Corporativo" badge="1 · Entrada" />
          <div className="mapa2d-node-body">
            <p className="mapa2d-sub">Promotores, gestores y áreas internas</p>
            <div className="mapa2d-mini">
              <div className="mapa2d-row">
                <span>Solicitudes radicadas hoy</span>
                <span className="mapa2d-tag blue">{mercadeo.radicadas || 0} nuevas</span>
              </div>
              <div className="mapa2d-row">
                <span>Deportes (Entre áreas)</span>
                <span className="mapa2d-tag live">{mercadeo.deportes ? 'Directo' : `${mercadeo.entre_areas || 0}`}</span>
              </div>
            </div>
          </div>
        </Nodo>

        <Nodo className="mapa2d-torre t-green" testid="mapa-2d-estacion-torre" onClick={() => ir(torre.destino || { tab: 'lista', estado: 'pendiente' })}>
          <Cabecera titulo="Torre de Control · Secretaría" badge="2 · Decisión" />
          <div className="mapa2d-node-body">
            <p className="mapa2d-sub">Aprueba, programa y despacha al Grupo de Recreadores</p>
            <div className="mapa2d-hub-grid">
              <div className="mapa2d-hub-stat a"><strong>{torre.por_programar || 0}</strong><span>Por programar</span></div>
              <div className="mapa2d-hub-stat r"><strong>{torre.sin_recreador || 0}</strong><span>Sin recreador</span></div>
              <div className="mapa2d-hub-stat g"><strong>{torre.en_agenda || 0}</strong><span>En agenda hoy</span></div>
            </div>
          </div>
        </Nodo>

        <Nodo className="mapa2d-cotizaciones t-amber" testid="mapa-2d-estacion-cotizaciones" onClick={() => ir(cotizaciones.destino || { tab: 'cotizaciones' })}>
          <Cabecera titulo="Cotizaciones" badge="Comercial" />
          <div className="mapa2d-node-body">
            <p className="mapa2d-sub">Propuestas y servicios cotizados</p>
            <div className="mapa2d-mini">
              <div className="mapa2d-row">
                <span>Pendientes de envío</span>
                <span className="mapa2d-tag amber">{cotizaciones.pendientes || 0}</span>
              </div>
              <div className="mapa2d-row">
                <span>Aprobadas esta semana</span>
                <span className="mapa2d-tag live">{cotizaciones.aprobadas_recientes || 0}</span>
              </div>
            </div>
          </div>
        </Nodo>

        <Nodo className="mapa2d-grupo t-indigo" testid="mapa-2d-estacion-grupo-recreadores" onClick={() => ir(grupo.destino || { tab: 'calendario' })}>
          <Cabecera titulo="Grupo Recreadores" badge="3 · Equipo operativo" />
          <div className="mapa2d-node-body">
            <p className="mapa2d-sub">Recibe programación de Secretaría y se despliega a Empresas, Municipios y Turismo</p>
            <div className="mapa2d-rec-grid">
              <div className="mapa2d-rec-stat g"><strong>{grupo.en_servicio || 0}</strong><span>En servicio</span></div>
              <div className="mapa2d-rec-stat i"><strong>{grupo.disponibles || 0}</strong><span>Disponibles</span></div>
              <div className="mapa2d-rec-stat a"><strong>{grupo.permiso || 0}</strong><span>Permiso / desc.</span></div>
            </div>
          </div>
        </Nodo>

        <Nodo className="mapa2d-empresas t-emeral" testid="mapa-2d-estacion-empresas" onClick={() => ir(empresas.destino || { tab: 'calendario' })}>
          <Cabecera titulo="Empresas" badge="Sedes Ibagué" />
          <div className="mapa2d-node-body">
            {empresas.vacio || !empresas.items?.length ? (
              <p className="mapa2d-empty">Sin actividades en esta ventana</p>
            ) : (
              <div className="mapa2d-mini">
                {empresas.items.map((item) => {
                  const badge = BADGE_SEDE[item.badge] || BADGE_SEDE.programado
                  return (
                    <div
                      key={item.solicitud_id}
                      className="mapa2d-row"
                      onClick={(e) => {
                        e.stopPropagation()
                        ir({ tab: 'lista', solicitud: item.solicitud_id })
                      }}
                    >
                      <span>{item.empresa} · {horarioSede(item)}</span>
                      <span className={badge.cls}>{badge.label}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </Nodo>

        <Nodo className="mapa2d-municipios t-teal" testid="mapa-2d-estacion-municipios" onClick={() => ir(municipios.destino || { tab: 'calendario' })}>
          <Cabecera titulo="Municipios" badge="Viajes Tolima" />
          <div className="mapa2d-node-body">
            <p className="mapa2d-sub">Desplazamientos operativos fuera de Ibagué</p>
            {municipios.vacio || !municipios.items?.length ? (
              <p className="mapa2d-empty">Sin actividades en esta ventana</p>
            ) : (
              <div className="mapa2d-pills">
                {municipios.items.map((item) => (
                  <span
                    key={`municipio-${item.ciudad}`}
                    className="mapa2d-muni teal"
                    onClick={(e) => {
                      e.stopPropagation()
                      ir({ tab: 'calendario' })
                    }}
                  >
                    {etiquetaChip(item, ventana)}
                  </span>
                ))}
              </div>
            )}
          </div>
        </Nodo>

        <Nodo className="mapa2d-turismo t-rose" testid="mapa-2d-estacion-turismo" onClick={() => ir(turismo.destino || { tab: 'calendario' })}>
          <Cabecera titulo="Destinos Turísticos" badge="Turismo" />
          <div className="mapa2d-node-body">
            <p className="mapa2d-sub">Parques, balnearios y experiencias de Turismo</p>
            {turismo.vacio || !turismo.items?.length ? (
              <p className="mapa2d-empty">Sin actividades en esta ventana</p>
            ) : (
              <div className="mapa2d-pills">
                {turismo.items.map((item) => (
                  <span
                    key={`turismo-${item.ciudad}`}
                    className="mapa2d-muni rose"
                    onClick={(e) => {
                      e.stopPropagation()
                      ir({ tab: 'calendario' })
                    }}
                  >
                    {etiquetaChip(item, ventana)}
                  </span>
                ))}
              </div>
            )}
          </div>
        </Nodo>

        <div className="mapa2d-foot">
          <div className="mapa2d-flujos" data-testid="mapa-2d-flujos">
            <span
              className="mapa2d-flujos-pill"
              data-testid="mapa-2d-flujo-activo"
              style={{ borderColor: TONO_COLOR[flujoActual?.tono] || 'var(--cf-border)' }}
            >
              <i
                className="mapa2d-dot"
                style={{ background: TONO_COLOR[flujoActual?.tono] || '#94A3B8' }}
              />
              {textoFlujo(flujoActual)}
            </span>
            <div className="mapa2d-flujos-acciones">
              <button
                type="button"
                className="mapa2d-flujos-btn"
                data-testid="mapa-2d-ver-flujo"
                onClick={() => setVerLista((v) => !v)}
              >
                {verLista ? 'Ocultar' : 'Ver flujo'}
              </button>
              <button
                type="button"
                className="mapa2d-flujos-btn"
                data-testid="mapa-2d-pausar-flujo"
                onClick={() => setPausado((v) => !v)}
              >
                {pausado ? 'Reanudar' : 'Pausa'}
              </button>
            </div>
            {verLista && (
              <ul className="mapa2d-flujos-lista" data-testid="mapa-2d-flujos-lista">
                {flujos.length === 0 ? (
                  <li>Sin movimientos recientes en esta ventana</li>
                ) : flujos.map((flujo) => (
                  <li key={flujo.id}>
                    <i className="mapa2d-dot" style={{ background: TONO_COLOR[flujo.tono] || '#94A3B8' }} />
                    {textoFlujo(flujo)}
                    {flujo.detalle ? ` · ${flujo.detalle}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mapa2d-legend">
            <div className="mapa2d-leg-items">
              <span><i className="mapa2d-dot" style={{ background: '#2563EB' }} />Mercadeo</span>
              <span><i className="mapa2d-dot" style={{ background: '#16A34A' }} />Secretaría</span>
              <span><i className="mapa2d-dot" style={{ background: '#D97706' }} />Cotizaciones</span>
              <span><i className="mapa2d-dot" style={{ background: '#4F46E5' }} />Grupo Recreadores</span>
              <span><i className="mapa2d-dot" style={{ background: '#059669' }} />Empresas</span>
              <span><i className="mapa2d-dot" style={{ background: '#0D9488' }} />Municipios</span>
              <span><i className="mapa2d-dot" style={{ background: '#E11D48' }} />Destinos Turísticos</span>
            </div>
            <span>Flujo: Secretaría → Grupo Recreadores → Empresas / Municipios / Destinos Turísticos</span>
          </div>
        </div>
      </div>
    </div>
  )
}
