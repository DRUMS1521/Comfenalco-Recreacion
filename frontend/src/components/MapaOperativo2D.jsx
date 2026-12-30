import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Building2,
  FileText,
  MapPin,
  Megaphone,
  Radio,
  Sun,
  Users,
  X,
} from 'lucide-react'
import api from '../services/api'
import ComfenalcoLoader from './ui/ComfenalcoLoader'
import AlertBanner from './ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'
import { formatHora } from '../utils/timeFormat'
import './mapaOperativo2d.css'

const VENTANAS = [
  { key: 'ahora', label: 'Ahora' },
  { key: 'hoy', label: 'Hoy' },
  { key: '7dias', label: '7 días' },
]

const BADGE_SEDE = {
  en_curso: { label: 'EN CURSO', cls: 'mapa2d-tag live' },
  sin_recreador: { label: 'Sin recr.', cls: 'mapa2d-tag warn' },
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

const ICONO_ESTACION = {
  mercadeo: Megaphone,
  torre: Radio,
  cotizaciones: FileText,
  grupo_recreadores: Users,
  empresas: Building2,
  municipios: MapPin,
  destinos_turisticos: Sun,
}

const RUTAS = {
  mercadeo: {
    haciaTorre: 'M 348 108 L 448 108',
    desdeTorre: 'M 448 108 L 348 108',
    base: 'M 348 108 L 448 108',
    stroke: '#2563EB',
    width: 2.6,
    dash: '5 4',
    opacity: 0.9,
    marker: 'url(#mapa2d-arr-blue)',
    tag: { left: '30.2%', top: '15.3%' },
  },
  cotizaciones: {
    haciaTorre: 'M 968 108 L 868 108',
    desdeTorre: 'M 868 108 L 968 108',
    base: 'M 868 108 L 968 108',
    stroke: '#D97706',
    width: 2.6,
    dash: '5 4',
    opacity: 0.9,
    marker: 'url(#mapa2d-arr-amber)',
    tag: { left: '69.6%', top: '15.3%' },
  },
  grupo: {
    haciaTorre: 'M 660 248 L 660 188',
    desdeTorre: 'M 660 188 L 660 248',
    base: 'M 660 188 L 660 248',
    stroke: '#4F46E5',
    width: 3.4,
    dash: undefined,
    opacity: 0.92,
    marker: 'url(#mapa2d-arr-indigo)',
    tag: { left: '50%', top: '31.2%' },
  },
  empresas: {
    haciaTorre: 'M 228 430 C 260 392, 420 388, 518 368',
    desdeTorre: 'M 518 368 C 420 388, 260 392, 228 430',
    base: 'M 518 368 C 420 388, 260 392, 228 430',
    stroke: '#059669',
    width: 3,
    dash: undefined,
    opacity: 0.92,
    marker: 'url(#mapa2d-arr-emeral)',
    tag: { left: '28.4%', top: '57.4%' },
  },
  municipios: {
    haciaTorre: 'M 660 430 L 660 378',
    desdeTorre: 'M 660 378 L 660 430',
    base: 'M 660 378 L 660 430',
    stroke: '#0D9488',
    width: 3,
    dash: undefined,
    opacity: 0.92,
    marker: 'url(#mapa2d-arr-teal)',
    tag: { left: '50%', top: '57.8%' },
  },
  turismo: {
    haciaTorre: 'M 1092 430 C 1060 392, 900 388, 802 368',
    desdeTorre: 'M 802 368 C 900 388, 1060 392, 1092 430',
    base: 'M 802 368 C 900 388, 1060 392, 1092 430',
    stroke: '#E11D48',
    width: 3,
    dash: undefined,
    opacity: 0.92,
    marker: 'url(#mapa2d-arr-rose)',
    tag: { left: '71.6%', top: '57.4%' },
  },
}

const INSPECTOR_CLAVE = {
  mercadeo: 'mercadeo',
  torre: 'torre',
  cotizaciones: 'cotizaciones',
  grupo_recreadores: 'grupo_recreadores',
  empresas: 'empresas',
  municipios: 'municipios',
  turismo: 'destinos_turisticos',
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

function cableFallback(clave, data, ventana) {
  const est = data?.estaciones || {}
  const status = data?.status || {}
  const sufijo = ventana === 'ahora' ? 'ahora' : ventana === '7dias' ? '7 días' : 'hoy'
  if (clave === 'mercadeo') {
    const n = est.mercadeo?.radicadas || 0
    return { volumen: n, etiqueta: `${n} →`, alerta: false, sin_recreador: 0 }
  }
  if (clave === 'cotizaciones') {
    const n = est.cotizaciones?.pendientes || est.cotizaciones?.aprobadas_recientes || 0
    return { volumen: n, etiqueta: `${n} ↔`, alerta: false, sin_recreador: 0 }
  }
  if (clave === 'grupo') {
    const n = est.grupo_recreadores?.en_servicio || est.salida?.en_servicio || 0
    return { volumen: n, etiqueta: `${n} despachados ↓`, alerta: false, sin_recreador: 0 }
  }
  if (clave === 'empresas') {
    const n = est.empresas?.total ?? (est.empresas?.items || []).length
    const alertaN = est.empresas?.sin_recreador || (est.empresas?.items || []).filter((i) => i.alerta_sin_recreador || i.badge === 'sin_recreador').length
    return {
      volumen: n,
      etiqueta: alertaN > 0 ? `! ${alertaN} sin recreador` : `${n} ${sufijo} ↓`,
      alerta: alertaN > 0,
      sin_recreador: alertaN,
    }
  }
  if (clave === 'municipios') {
    const items = est.municipios?.items || []
    const n = est.municipios?.total ?? items.reduce((acc, i) => acc + (i.count || 1), 0)
    const alertaN = est.municipios?.sin_recreador || 0
    return {
      volumen: n,
      etiqueta: alertaN > 0 ? `! ${alertaN} sin recreador` : `${n} viajes ↓`,
      alerta: alertaN > 0,
      sin_recreador: alertaN,
    }
  }
  const items = est.destinos_turisticos?.items || []
  const n = est.destinos_turisticos?.total ?? items.reduce((acc, i) => acc + (i.count || 1), 0)
  const alertaN = est.destinos_turisticos?.sin_recreador || 0
  return {
    volumen: n,
    etiqueta: alertaN > 0 ? `! ${alertaN} sin recreador` : `${n} turismo ↓`,
    alerta: alertaN > 0,
    sin_recreador: alertaN,
  }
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

function IconoCapsula({ estacion, className = '' }) {
  const Icono = ICONO_ESTACION[estacion]
  if (!Icono) return null
  return (
    <span className={`mapa2d-ico ${className}`} aria-hidden="true">
      <Icono size={15} strokeWidth={1.75} />
    </span>
  )
}

function CabeceraEstacion({ estacion, titulo, subtitulo, badge, alerta }) {
  return (
    <div className="mapa2d-c-head">
      <div className="mapa2d-c-id">
        <IconoCapsula estacion={estacion} />
        <div>
          <h2>{titulo}</h2>
          {subtitulo ? <p>{subtitulo}</p> : null}
        </div>
      </div>
      <span className={`mapa2d-c-tag ${alerta ? 'alerta' : ''}`}>{badge}</span>
    </div>
  )
}

function Inspector({ estacion, bloque, hoy, onClose, onNavigate }) {
  if (!estacion || !bloque) return null
  const alertas = bloque.alertas || []
  const items = bloque.items || []
  const esGrupo = estacion === 'grupo_recreadores'
  const esCotizacion = estacion === 'cotizaciones'

  const abrirItem = (item) => {
    if (item.solicitud_id) {
      onNavigate?.({ tab: 'lista', solicitud: item.solicitud_id })
      return
    }
    if (item.cotizacion_id) {
      onNavigate?.(bloque.abrir || { tab: 'cotizaciones' })
    }
  }

  return (
    <aside className="mapa2d-inspector" data-testid="mapa-2d-inspector">
      <div className="mapa2d-inspector-head">
        <div>
          <p className="mapa2d-inspector-eyebrow">Inspector en vivo · Sin salir del mapa</p>
          <h3>{bloque.titulo}{bloque.subtitulo ? ` (${bloque.subtitulo})` : ''}</h3>
        </div>
        <button
          type="button"
          className="mapa2d-inspector-close"
          data-testid="mapa-2d-inspector-cerrar"
          aria-label="Cerrar inspector"
          onClick={onClose}
        >
          <X size={16} strokeWidth={2} />
        </button>
      </div>
      <div className="mapa2d-inspector-body">
        {alertas.length > 0 && (
          <div className="mapa2d-inspector-alertas" data-testid="mapa-2d-inspector-alertas">
            {alertas.map((item) => (
              <div key={`alerta-${item.solicitud_id}`} className="mapa2d-inspector-alerta">
                <div className="mapa2d-inspector-alerta-top">
                  <strong>{item.empresa}</strong>
                  <span className="mapa2d-tag warn">Sin recreador</span>
                </div>
                <p>
                  {(item.fecha && hoy && item.fecha !== hoy) ? item.fecha : 'Hoy'} {horarioSede(item)}
                  {item.motivo_alerta ? ` · ${item.motivo_alerta}` : ' · Requiere asignar recreador.'}
                </p>
                <button
                  type="button"
                  className="mapa2d-inspector-cta"
                  onClick={() => onNavigate?.({ tab: 'lista', solicitud: item.solicitud_id, estado: 'pendiente' })}
                >
                  Asignar recreador ahora →
                </button>
              </div>
            ))}
          </div>
        )}

        <p className="mapa2d-inspector-sec">
          {esGrupo ? 'Equipo operativo' : esCotizacion ? 'Cotizaciones' : 'Actividades de la ventana'}
        </p>
        {items.length === 0 ? (
          <p className="mapa2d-empty">Sin registros en esta ventana</p>
        ) : items.map((item) => {
          if (esGrupo) {
            const etiqueta = item.estado === 'en_servicio' ? 'En servicio' : item.estado === 'permiso' ? 'Permiso' : 'Disponible'
            const cls = item.estado === 'en_servicio' ? 'live' : item.estado === 'permiso' ? 'amber' : 'muted'
            return (
              <div key={`rec-${item.id}`} className="mapa2d-inspector-item">
                <div className="mapa2d-inspector-item-top">
                  <strong>{item.nombre}</strong>
                  <span className={`mapa2d-tag ${cls}`}>{etiqueta}</span>
                </div>
              </div>
            )
          }
          if (esCotizacion) {
            return (
              <button
                type="button"
                key={`cot-${item.cotizacion_id}`}
                className="mapa2d-inspector-item"
                onClick={() => abrirItem(item)}
              >
                <div className="mapa2d-inspector-item-top">
                  <strong>{item.empresa}</strong>
                  <span className="mapa2d-tag amber">{item.estado}</span>
                </div>
                <span>{item.radicado} · {item.fecha || 'Sin fecha'} · {item.pax || 0} pax</span>
              </button>
            )
          }
          const badge = BADGE_SEDE[item.badge] || BADGE_SEDE.programado
          return (
            <button
              type="button"
              key={`sol-${item.solicitud_id}`}
              className="mapa2d-inspector-item"
              onClick={() => abrirItem(item)}
            >
              <div className="mapa2d-inspector-item-top">
                <strong>{item.empresa}</strong>
                <span className={badge.cls}>{badge.label}</span>
              </div>
              <span>
                {horarioSede(item)}
                {item.ciudad ? ` · ${item.ciudad}` : ''}
                {item.recreadores != null ? ` · ${item.recreadores}/${item.cantidad_recreadores || item.recreadores} recreadores` : ''}
              </span>
            </button>
          )
        })}
      </div>
      <div className="mapa2d-inspector-foot">
        <button
          type="button"
          className="mapa2d-inspector-abrir"
          data-testid="mapa-2d-inspector-abrir"
          onClick={() => onNavigate?.(bloque.abrir || { tab: 'lista' })}
        >
          {bloque.abrir_label || 'Abrir en Solicitudes →'}
        </button>
      </div>
    </aside>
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
  const [estacionSel, setEstacionSel] = useState(null)
  const dockRef = useRef(null)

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

  useEffect(() => {
    if (!estacionSel && !verLista) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      if (verLista) {
        setVerLista(false)
        return
      }
      setEstacionSel(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [estacionSel, verLista])

  useEffect(() => {
    if (!verLista) return undefined
    const onPointerDown = (e) => {
      if (dockRef.current && !dockRef.current.contains(e.target)) {
        setVerLista(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [verLista])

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
  const inspectorData = data?.inspector || {}

  const horaVivo = useMemo(() => data?.hora_local || '', [data])
  const pulsos = useMemo(() => pulsosActivos(flujos), [flujos])
  const flujoActual = flujos.length ? flujos[flujoIdx % flujos.length] : null
  const animar = !pausado && !reducirMovimiento
  const inspectorAbierto = Boolean(estacionSel)
  const claveInspector = estacionSel ? INSPECTOR_CLAVE[estacionSel] : null
  const bloqueInspector = claveInspector
    ? (inspectorData[claveInspector] || {
      titulo: NOMBRE_ESTACION[estacionSel] || estacionSel,
      subtitulo: '',
      alertas: [],
      items: [],
      abrir: { tab: 'lista' },
      abrir_label: 'Abrir en Solicitudes →',
    })
    : null

  const cables = useMemo(() => {
    const remoto = data?.cables || {}
    const out = {}
    for (const clave of Object.keys(RUTAS)) {
      out[clave] = remoto[clave] || cableFallback(clave, data, ventana)
    }
    return out
  }, [data, ventana])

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

  const abrirEstacion = (clave) => setEstacionSel(clave)

  if (loading && !data) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center" data-testid="mapa-operativo-2d">
        <ComfenalcoLoader size="lg" label="Cargando centro de comando…" sublabel="Armando las siete estaciones con datos reales" />
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="px-4 py-8" data-testid="mapa-operativo-2d">
        <AlertBanner tone="error" title="No se pudo cargar el Centro de Comando 2D" onRetry={cargar}>
          {error}
        </AlertBanner>
      </div>
    )
  }

  const alertaEmpresas = (cables.empresas?.sin_recreador || empresas.sin_recreador || 0) > 0
  const alertaMunicipios = (cables.municipios?.sin_recreador || municipios.sin_recreador || 0) > 0
  const alertaTurismo = (cables.turismo?.sin_recreador || turismo.sin_recreador || 0) > 0

  return (
    <div
      className={`mapa2d-page ${inspectorAbierto ? 'inspector-abierto' : ''}`}
      data-testid="mapa-operativo-2d"
    >
      <div className="mapa2d-head">
        <div className="mapa2d-head-left">
          <h1>Centro de Comando Operativo</h1>
          <span className="mapa2d-live-chip">
            <span className="mapa2d-live-dot" />
            En vivo · {horaVivo}
          </span>
        </div>
        <div className="mapa2d-status" data-testid="mapa-2d-status">
          <button type="button" className="mapa2d-chip amber" onClick={() => ir({ tab: 'lista', estado: 'pendiente' })}>
            {status.por_programar || 0} por programar
          </button>
          <button type="button" className="mapa2d-chip red" onClick={() => ir({ tab: 'lista', estado: 'pendiente' })}>
            {(status.sin_recreador || 0) > 0 ? '! ' : ''}{status.sin_recreador || 0} sin recreador
          </button>
          <button type="button" className="mapa2d-chip" onClick={() => ir({ tab: 'calendario' })}>
            {status.actividades || 0} {ventana === 'hoy' ? 'hoy' : status.actividades_label || 'actividades'}
          </button>
        </div>
        <div className="mapa2d-switches">
          {switchVista}
          <div className="mapa2d-seg mapa2d-seg-ventana" data-testid="mapa-2d-ventana">
            {VENTANAS.map((v) => (
              <button
                key={v.key}
                type="button"
                className={ventana === v.key ? 'on dark' : ''}
                onClick={() => setVentana(v.key)}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={`mapa2d-workspace ${inspectorAbierto ? 'con-inspector' : ''}`}>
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
              <marker id="mapa2d-arr-danger" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#DC2626" />
              </marker>
            </defs>
            {Object.entries(RUTAS).map(([clave, ruta]) => {
              const cable = cables[clave] || {}
              const alerta = Boolean(cable.alerta)
              return (
                <path
                  key={clave}
                  id={`mapa2d-path-${clave}`}
                  data-testid={`mapa-2d-cable-${clave}`}
                  data-alerta={alerta ? '1' : '0'}
                  d={ruta.base}
                  fill="none"
                  stroke={alerta ? '#DC2626' : ruta.stroke}
                  strokeWidth={alerta ? 4 : ruta.width}
                  strokeDasharray={alerta ? undefined : ruta.dash}
                  opacity={ruta.opacity}
                  markerEnd={alerta ? 'url(#mapa2d-arr-danger)' : ruta.marker}
                />
              )
            })}
            {animar && pulsos.map((flujo, i) => {
              const d = pathDeFlujo(flujo)
              const clave = claveRuta(flujo)
              const alerta = Boolean(cables[clave]?.alerta)
              const color = alerta ? '#DC2626' : (TONO_COLOR[flujo.tono] || TONO_COLOR.emerald)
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

          {Object.entries(RUTAS).map(([clave, ruta]) => {
            const cable = cables[clave] || {}
            return (
              <span
                key={`tag-${clave}`}
                className={`mapa2d-wire-tag ${cable.alerta ? 'danger' : ''}`}
                data-testid={`mapa-2d-cable-tag-${clave}`}
                style={{ left: ruta.tag.left, top: ruta.tag.top, '--c': ruta.stroke }}
              >
                {cable.etiqueta}
              </span>
            )
          })}

          <Nodo
            className={`mapa2d-mercadeo t-blue ${estacionSel === 'mercadeo' ? 'selected' : ''}`}
            testid="mapa-2d-estacion-mercadeo"
            onClick={() => abrirEstacion('mercadeo')}
          >
            <CabeceraEstacion estacion="mercadeo" titulo="Mercadeo" subtitulo="Entrada comercial" badge="1" />
            <div className="mapa2d-node-body">
              <div className="mapa2d-row">
                <span>Radicadas hoy</span>
                <span className="mapa2d-tag blue">{mercadeo.radicadas || 0}</span>
              </div>
              <div className="mapa2d-row">
                <span>Deportes</span>
                <span className="mapa2d-tag live">{mercadeo.deportes ? 'Directo' : `${mercadeo.entre_areas || 0}`}</span>
              </div>
            </div>
          </Nodo>

          <Nodo
            className={`mapa2d-torre hub ${estacionSel === 'torre' ? 'selected' : ''}`}
            testid="mapa-2d-estacion-torre"
            onClick={() => abrirEstacion('torre')}
          >
            <div className="mapa2d-hub-head">
              <div className="mapa2d-c-id">
                <span className="mapa2d-ico hub" aria-hidden="true">
                  <Radio size={15} strokeWidth={1.75} />
                </span>
                <div>
                  <h2>Torre de Control · Secretaría</h2>
                  <p>Programación y alertas en vivo</p>
                </div>
              </div>
              <span className="mapa2d-hub-pill">Centro</span>
            </div>
            <div className="mapa2d-hub-body">
              <div className="mapa2d-hub-grid">
                <div className="mapa2d-hub-stat a"><strong>{torre.por_programar || 0}</strong><span>Por prog.</span></div>
                <div className={`mapa2d-hub-stat r ${(torre.sin_recreador || 0) > 0 ? 'alerta' : ''}`}><strong>{torre.sin_recreador || 0}</strong><span>Sin recr.</span></div>
                <div className="mapa2d-hub-stat g"><strong>{torre.en_agenda || 0}</strong><span>Agenda</span></div>
              </div>
            </div>
          </Nodo>

          <Nodo
            className={`mapa2d-cotizaciones t-amber ${estacionSel === 'cotizaciones' ? 'selected' : ''}`}
            testid="mapa-2d-estacion-cotizaciones"
            onClick={() => abrirEstacion('cotizaciones')}
          >
            <CabeceraEstacion estacion="cotizaciones" titulo="Cotizaciones" subtitulo="Propuestas" badge="Comercial" />
            <div className="mapa2d-node-body">
              <div className="mapa2d-row">
                <span>Pendientes</span>
                <span className="mapa2d-tag amber">{cotizaciones.pendientes || 0}</span>
              </div>
              <div className="mapa2d-row">
                <span>Aprobadas</span>
                <span className="mapa2d-tag live">{cotizaciones.aprobadas_recientes || 0}</span>
              </div>
            </div>
          </Nodo>

          <Nodo
            className={`mapa2d-grupo t-indigo ${estacionSel === 'grupo_recreadores' ? 'selected' : ''}`}
            testid="mapa-2d-estacion-grupo-recreadores"
            onClick={() => abrirEstacion('grupo_recreadores')}
          >
            <CabeceraEstacion estacion="grupo_recreadores" titulo="Grupo Recreadores" subtitulo="Equipo operativo en despliegue" badge="Equipo" />
            <div className="mapa2d-node-body">
              <div className="mapa2d-rec-grid">
                <div className="mapa2d-rec-stat g"><strong>{grupo.en_servicio || 0}</strong><span>En servicio</span></div>
                <div className="mapa2d-rec-stat i"><strong>{grupo.disponibles || 0}</strong><span>Libres</span></div>
                <div className="mapa2d-rec-stat a"><strong>{grupo.permiso || 0}</strong><span>Permiso</span></div>
              </div>
            </div>
          </Nodo>

          <Nodo
            className={`mapa2d-empresas t-emeral ${estacionSel === 'empresas' ? 'selected' : ''} ${alertaEmpresas ? 'alerta' : ''}`}
            testid="mapa-2d-estacion-empresas"
            onClick={() => abrirEstacion('empresas')}
          >
            <CabeceraEstacion
              estacion="empresas"
              titulo="Empresas"
              subtitulo="Sedes Ibagué"
              badge={alertaEmpresas ? `${empresas.sin_recreador || cables.empresas?.sin_recreador || 0} alerta` : `${empresas.total ?? empresas.items?.length ?? 0} hoy`}
              alerta={alertaEmpresas}
            />
            <div className="mapa2d-node-body">
              {empresas.vacio || !empresas.items?.length ? (
                <p className="mapa2d-empty">Sin actividades en esta ventana</p>
              ) : (
                <div className="mapa2d-mini">
                  {empresas.items.slice(0, 3).map((item) => {
                    const badge = BADGE_SEDE[item.badge] || BADGE_SEDE.programado
                    return (
                      <div key={item.solicitud_id} className="mapa2d-row">
                        <span>{item.empresa}</span>
                        <span className={badge.cls}>{badge.label}</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </Nodo>

          <Nodo
            className={`mapa2d-municipios t-teal ${estacionSel === 'municipios' ? 'selected' : ''} ${alertaMunicipios ? 'alerta' : ''}`}
            testid="mapa-2d-estacion-municipios"
            onClick={() => abrirEstacion('municipios')}
          >
            <CabeceraEstacion
              estacion="municipios"
              titulo="Municipios"
              subtitulo="Viajes Tolima"
              badge={alertaMunicipios ? `${municipios.sin_recreador} alerta` : `${municipios.total ?? municipios.items?.length ?? 0} hoy`}
              alerta={alertaMunicipios}
            />
            <div className="mapa2d-node-body">
              {municipios.vacio || !municipios.items?.length ? (
                <p className="mapa2d-empty">Sin actividades en esta ventana</p>
              ) : (
                <div className="mapa2d-pills">
                  {municipios.items.map((item) => (
                    <span key={`municipio-${item.ciudad}`} className="mapa2d-muni teal">
                      {etiquetaChip(item, ventana)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </Nodo>

          <Nodo
            className={`mapa2d-turismo t-rose ${estacionSel === 'turismo' ? 'selected' : ''} ${alertaTurismo ? 'alerta' : ''}`}
            testid="mapa-2d-estacion-turismo"
            onClick={() => abrirEstacion('turismo')}
          >
            <CabeceraEstacion
              estacion="destinos_turisticos"
              titulo="Destinos Turísticos"
              subtitulo="Parques y Turismo"
              badge={alertaTurismo ? `${turismo.sin_recreador} alerta` : `${turismo.total ?? turismo.items?.length ?? 0} hoy`}
              alerta={alertaTurismo}
            />
            <div className="mapa2d-node-body">
              {turismo.vacio || !turismo.items?.length ? (
                <p className="mapa2d-empty">Sin actividades en esta ventana</p>
              ) : (
                <div className="mapa2d-pills">
                  {turismo.items.map((item) => (
                    <span key={`turismo-${item.ciudad}`} className="mapa2d-muni rose">
                      {etiquetaChip(item, ventana)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </Nodo>

          <div
            ref={dockRef}
            className={`mapa2d-dock ${inspectorAbierto ? '' : 'con-margen-tommy'}`}
            data-testid="mapa-2d-flujos"
          >
            <div
              className="mapa2d-dock-bar"
              data-testid="mapa-2d-dock-bar"
              onClick={() => setVerLista((abierto) => !abierto)}
            >
              <div className="mapa2d-dock-left">
                <i
                  className="mapa2d-dock-dot"
                  style={{ background: TONO_COLOR[flujoActual?.tono] || '#EF4444' }}
                />
                <span data-testid="mapa-2d-flujo-activo">{textoFlujo(flujoActual)}</span>
              </div>
              <div className="mapa2d-dock-btns">
                <button
                  type="button"
                  className="mapa2d-dock-btn"
                  data-testid="mapa-2d-ver-flujo"
                  aria-expanded={verLista}
                  aria-controls="mapa-2d-flujos-lista"
                  onClick={(e) => {
                    e.stopPropagation()
                    setVerLista((abierto) => !abierto)
                  }}
                >
                  {verLista ? 'Ocultar' : 'Ver flujo'}
                </button>
                <button
                  type="button"
                  className="mapa2d-dock-btn"
                  data-testid="mapa-2d-pausar-flujo"
                  onClick={(e) => {
                    e.stopPropagation()
                    setPausado((v) => !v)
                  }}
                >
                  {pausado ? 'Reanudar' : 'Pausa'}
                </button>
              </div>
            </div>
            {verLista && (
              <ul
                id="mapa-2d-flujos-lista"
                className="mapa2d-flujos-lista max-h-40 overflow-y-auto"
                data-testid="mapa-2d-flujos-lista"
              >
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
        </div>

        {inspectorAbierto && (
          <Inspector
            estacion={claveInspector}
            bloque={bloqueInspector}
            hoy={data?.hoy}
            onClose={() => setEstacionSel(null)}
            onNavigate={ir}
          />
        )}
      </div>
    </div>
  )
}
