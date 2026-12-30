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

function horarioSede(item) {
  const inicio = item.hora_inicio ? formatHora(item.hora_inicio) : ''
  const fin = item.hora_fin ? formatHora(item.hora_fin) : ''
  if (inicio && fin) return `${inicio} – ${fin}`
  return inicio || item.fecha || ''
}

function etiquetaMunicipio(item) {
  if (item.tipo === 'turismo') return `Turismo · ${item.ciudad}`
  if (item.count > 1) return `${item.ciudad} · ${item.count}`
  return item.ciudad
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

export default function MapaOperativo2D({ onNavigate, switchVista }) {
  const [ventana, setVentana] = useState('hoy')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const cargar = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const { data: payload } = await api.get('/dashboard/mapa-2d', { params: { window: ventana } })
      setData(payload)
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo cargar el mapa operativo'))
    } finally {
      setLoading(false)
    }
  }, [ventana])

  useEffect(() => { cargar() }, [cargar])

  const ir = (destino) => onNavigate?.(destino || {})
  const status = data?.status || {}
  const est = data?.estaciones || {}
  const mercadeo = est.mercadeo || {}
  const torre = est.torre || {}
  const salida = est.salida || {}
  const sedes = est.sedes || { items: [], vacio: true }
  const municipios = est.municipios || { items: [], vacio: true }
  const cotizaciones = est.cotizaciones || {}

  const horaVivo = useMemo(() => data?.hora_local || '', [data])

  if (loading && !data) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center" data-testid="mapa-operativo-2d">
        <ComfenalcoLoader size="lg" label="Cargando mapa operativo…" sublabel="Armando las seis estaciones con datos reales" />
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
          <h1>Mapa operativo 2D — Comfenalco</h1>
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
        <svg className="mapa2d-routes" viewBox="0 0 1320 650" preserveAspectRatio="none" aria-hidden="true">
          <path d="M 325 130 C 400 130, 415 210, 465 230" fill="none" stroke="#16A34A" strokeWidth="2.5" strokeDasharray="6 5" opacity="0.65" />
          <path d="M 325 395 C 400 395, 420 315, 465 295" fill="none" stroke="#0F172A" strokeWidth="2.2" strokeDasharray="5 5" opacity="0.35" />
          <path d="M 855 215 C 915 190, 935 135, 975 135" fill="none" stroke="#D97706" strokeWidth="2.2" strokeDasharray="6 5" opacity="0.6" />
          <path d="M 660 365 C 660 410, 660 420, 660 445" fill="none" stroke="#16A34A" strokeWidth="3" opacity="0.7" />
          <path d="M 855 295 C 920 320, 935 390, 975 400" fill="none" stroke="#0D9488" strokeWidth="2.8" opacity="0.75" />
        </svg>

        <Nodo className="mapa2d-mercadeo" testid="mapa-2d-estacion-mercadeo" onClick={() => ir(mercadeo.destino || { tab: 'lista' })}>
          <div className="mapa2d-node-head">
            <span className="mapa2d-node-title">Mercadeo Corporativo</span>
            <span className="mapa2d-step">1 · Entrada</span>
          </div>
          <p className="mapa2d-sub">Promotores y validación comercial</p>
          <div className="mapa2d-mini">
            <div className="mapa2d-row">
              <span>Solicitudes radicadas</span>
              <span className="mapa2d-tag amber">{mercadeo.radicadas || 0}</span>
            </div>
            <div className="mapa2d-row">
              <span>En validación comercial</span>
              <span className="mapa2d-tag amber">{mercadeo.en_validacion || 0}</span>
            </div>
            <div className="mapa2d-row">
              <span>Deportes (entre áreas)</span>
              <span className="mapa2d-tag live">{mercadeo.deportes ? 'Directo' : `${mercadeo.entre_areas || 0}`}</span>
            </div>
          </div>
        </Nodo>

        <Nodo className="mapa2d-torre hub" testid="mapa-2d-estacion-torre" onClick={() => ir(torre.destino || { tab: 'lista', estado: 'pendiente' })}>
          <div className="mapa2d-node-head">
            <span className="mapa2d-node-title">Torre de Control Comfenalco</span>
            <span className="mapa2d-step">2 · Secretaría</span>
          </div>
          <p className="mapa2d-sub">Programación, recreadores y alertas en tiempo real</p>
          <div className="mapa2d-hub-grid">
            <div className="mapa2d-hub-stat a"><strong>{torre.por_programar || 0}</strong><span>Por programar</span></div>
            <div className="mapa2d-hub-stat r"><strong>{torre.sin_recreador || 0}</strong><span>Sin recreador</span></div>
            <div className="mapa2d-hub-stat g"><strong>{torre.en_agenda || 0}</strong><span>En agenda</span></div>
          </div>
          <div className="mapa2d-torre-foot">
            <span>Clic para abrir cola de Secretaría →</span>
            {torre.requiere_atencion ? <span className="mapa2d-tag warn">Requiere atención</span> : <span className="mapa2d-tag live">Al día</span>}
          </div>
        </Nodo>

        <Nodo className="mapa2d-salida" testid="mapa-2d-estacion-salida" onClick={() => ir(salida.destino || { tab: 'calendario' })}>
          <div className="mapa2d-node-head">
            <span className="mapa2d-node-title">Estación de Salida</span>
            <span className="mapa2d-step">3 · Equipo</span>
          </div>
          <p className="mapa2d-sub">Recreadores despachados</p>
          <div className="mapa2d-mini">
            <div className="mapa2d-row">
              <span>En servicio activo</span>
              <span className="mapa2d-tag live">{salida.en_servicio || 0} recreadores</span>
            </div>
            <div className="mapa2d-row">
              <span>Disponibles</span>
              <span className="mapa2d-tag muted">{salida.disponibles || 0} libres</span>
            </div>
            <div className="mapa2d-row">
              <span>Con permiso / novedad</span>
              <span className="mapa2d-tag amber">{salida.permiso || 0}</span>
            </div>
          </div>
        </Nodo>

        <Nodo className="mapa2d-sedes" testid="mapa-2d-estacion-sedes" onClick={() => ir(sedes.destino || { tab: 'calendario' })}>
          <div className="mapa2d-node-head">
            <span className="mapa2d-node-title">Sedes Corporativas · Ibagué</span>
            <span className="mapa2d-step">4 · En campo</span>
          </div>
          {sedes.vacio || !sedes.items?.length ? (
            <p className="mapa2d-empty">Sin actividades en esta ventana</p>
          ) : (
            <div className="mapa2d-mini">
              {sedes.items.map((item) => {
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
        </Nodo>

        <Nodo className="mapa2d-municipios" testid="mapa-2d-estacion-municipios" onClick={() => ir(municipios.destino || { tab: 'calendario' })}>
          <div className="mapa2d-node-head">
            <span className="mapa2d-node-title">Ruta Paisaje Tolima</span>
            <span className="mapa2d-step">5 · Municipios</span>
          </div>
          <p className="mapa2d-sub">Desplazamientos y turismo fuera de Ibagué</p>
          {municipios.vacio || !municipios.items?.length ? (
            <p className="mapa2d-empty">Sin actividades en esta ventana</p>
          ) : (
            <div className="mapa2d-pills">
              {municipios.items.map((item) => (
                <span
                  key={`${item.tipo}-${item.ciudad}`}
                  className={`mapa2d-muni ${item.tipo === 'turismo' ? 'rose' : 'teal'}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    ir({ tab: 'calendario' })
                  }}
                >
                  {etiquetaMunicipio(item)}
                </span>
              ))}
            </div>
          )}
        </Nodo>

        <Nodo className="mapa2d-cotizaciones" testid="mapa-2d-estacion-cotizaciones" onClick={() => ir(cotizaciones.destino || { tab: 'cotizaciones' })}>
          <div className="mapa2d-node-head">
            <span className="mapa2d-node-title">Cotizaciones</span>
            <span className="mapa2d-step">6 · Comercial</span>
          </div>
          <p className="mapa2d-sub">Eventos y servicios en propuesta</p>
          <div className="mapa2d-mini">
            <div className="mapa2d-row">
              <span>Pendientes / borrador</span>
              <span className="mapa2d-tag amber">{cotizaciones.pendientes || 0}</span>
            </div>
            <div className="mapa2d-row">
              <span>Aprobadas recientes</span>
              <span className="mapa2d-tag live">{cotizaciones.aprobadas_recientes || 0}</span>
            </div>
          </div>
        </Nodo>

        <div className="mapa2d-legend">
          <div className="mapa2d-leg-items">
            <span><i className="mapa2d-dot" style={{ background: '#16A34A' }} />En curso / normal</span>
            <span><i className="mapa2d-dot" style={{ background: '#DC2626' }} />Alerta urgente</span>
            <span><i className="mapa2d-dot" style={{ background: '#0D9488' }} />Viaje a municipio</span>
            <span><i className="mapa2d-dot" style={{ background: '#E11D48' }} />Turismo</span>
            <span><i className="mapa2d-dot" style={{ background: '#F59E0B' }} />Pendiente / permiso</span>
          </div>
          <span>Cada estación es clicable y abre directo su vista o detalle · 0 KB de Three.js</span>
        </div>
      </div>
    </div>
  )
}
