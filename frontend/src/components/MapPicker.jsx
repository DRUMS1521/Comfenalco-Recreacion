import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { CENTRO_TOLIMA, coordenadasMunicipio } from '../data/municipiosTolima'
import { buildGoogleMapsUrl, tieneCoordenadas } from '../utils/googleMaps'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
})

const NOMINATIM = 'https://nominatim.openstreetmap.org'
const VISTA_TOLIMA = '-76.15,5.35,-74.55,2.95'

async function nominatim(path, params, signal) {
  const url = new URL(path, NOMINATIM)
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v))
  const res = await fetch(url.toString(), {
    signal,
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) throw new Error('Nominatim no disponible')
  return res.json()
}

function redondear(n) {
  return Math.round(Number(n) * 1e6) / 1e6
}

function mapaDisponible(mapa) {
  return Boolean(mapa && mapa._loaded && mapa._container && mapa._mapPane)
}

function detenerMapa(mapa) {
  if (!mapa) return
  try {
    mapa.stop()
  } catch {
    // El pane ya no existe o la animación terminó.
  }
}

function destruirMapa(mapa) {
  if (!mapa) return
  detenerMapa(mapa)
  try {
    mapa.off()
  } catch {
    // Los listeners ya se habían quitado.
  }
  try {
    mapa.remove()
  } catch {
    // El contenedor ya se desmontó.
  }
}

export default function MapPicker({
  municipio = '',
  direccion = '',
  latitud = null,
  longitud = null,
  onDireccionChange,
  onCoordsChange,
}) {
  const mapaEl = useRef(null)
  const mapaRef = useRef(null)
  const markerRef = useRef(null)
  const onCoordsRef = useRef(onCoordsChange)
  const onDirRef = useRef(onDireccionChange)
  const abortRef = useRef(null)
  const montadoRef = useRef(true)
  const timeoutsRef = useRef([])
  const [busqueda, setBusqueda] = useState('')
  const [estado, setEstado] = useState('')
  const [buscando, setBuscando] = useState(false)

  const programarTimeout = (fn, ms) => {
    const id = setTimeout(fn, ms)
    timeoutsRef.current.push(id)
    return id
  }

  const limpiarTimeouts = () => {
    timeoutsRef.current.forEach((id) => clearTimeout(id))
    timeoutsRef.current = []
  }

  const setEstadoSiMontado = (texto) => {
    if (montadoRef.current) setEstado(texto)
  }

  onCoordsRef.current = onCoordsChange
  onDirRef.current = onDireccionChange

  const pinFijo = tieneCoordenadas(latitud, longitud)

  const aplicarPin = (lat, lng, { reverse = true } = {}) => {
    if (!montadoRef.current) return
    const la = redondear(lat)
    const lo = redondear(lng)
    onCoordsRef.current?.(la, lo)
    const mapa = mapaRef.current
    if (!mapaDisponible(mapa)) return
    try {
      if (markerRef.current) {
        markerRef.current.setLatLng([la, lo])
      } else {
        const marker = L.marker([la, lo], { draggable: true }).addTo(mapa)
        marker.on('dragend', () => {
          const pos = marker.getLatLng()
          aplicarPin(pos.lat, pos.lng, { reverse: true })
        })
        markerRef.current = marker
      }
      detenerMapa(mapa)
      mapa.setView([la, lo], Math.max(mapa.getZoom(), 16), { animate: false })
    } catch {
      return
    }
    if (reverse) reverseGeocode(la, lo)
  }

  const reverseGeocode = async (lat, lng) => {
    if (!montadoRef.current) return
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setEstadoSiMontado('Buscando la dirección del pin…')
    const timeout = programarTimeout(() => ctrl.abort(), 6000)
    try {
      const data = await nominatim('/reverse', {
        format: 'jsonv2',
        lat: String(lat),
        lon: String(lng),
        zoom: '18',
        addressdetails: '1',
      }, ctrl.signal)
      if (!montadoRef.current) return
      const texto = data?.display_name
      if (texto) {
        onDirRef.current?.(texto)
        setEstadoSiMontado('Dirección actualizada a partir del pin. Puedes editarla a mano.')
      } else {
        setEstadoSiMontado('Pin fijado. No se encontró una dirección; escríbela a mano.')
      }
    } catch {
      setEstadoSiMontado('Pin fijado. No se pudo completar la dirección automática; puedes escribirla a mano.')
    } finally {
      clearTimeout(timeout)
    }
  }

  useEffect(() => {
    montadoRef.current = true
    if (!mapaEl.current || mapaRef.current) return undefined
    const centro = pinFijo ? [Number(latitud), Number(longitud)] : coordenadasMunicipio(municipio)
    const mapa = L.map(mapaEl.current, {
      scrollWheelZoom: false,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    }).setView(centro, pinFijo ? 16 : 13)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(mapa)
    mapa.on('click', (e) => aplicarPin(e.latlng.lat, e.latlng.lng, { reverse: true }))
    mapaRef.current = mapa
    if (pinFijo) aplicarPin(latitud, longitud, { reverse: false })
    const invalidar = () => {
      if (!montadoRef.current || !mapaDisponible(mapaRef.current)) return
      try {
        mapa.invalidateSize()
      } catch {
        // El mapa se desmontó mientras el modal se cerraba.
      }
    }
    programarTimeout(invalidar, 80)
    programarTimeout(invalidar, 220)
    programarTimeout(invalidar, 480)
    const observer = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => invalidar())
      : null
    if (observer && mapaEl.current) observer.observe(mapaEl.current)
    return () => {
      montadoRef.current = false
      observer?.disconnect()
      abortRef.current?.abort()
      limpiarTimeouts()
      destruirMapa(mapa)
      mapaRef.current = null
      markerRef.current = null
    }
    // El mapa se crea una sola vez por montaje del formulario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const mapa = mapaRef.current
    if (!montadoRef.current || !mapaDisponible(mapa)) return undefined
    if (pinFijo) {
      aplicarPin(latitud, longitud, { reverse: false })
      return undefined
    }
    try {
      if (markerRef.current) {
        mapa.removeLayer(markerRef.current)
        markerRef.current = null
      }
      const centro = municipio ? coordenadasMunicipio(municipio) : CENTRO_TOLIMA
      detenerMapa(mapa)
      mapa.setView(centro, municipio ? 13 : 8, { animate: false })
    } catch {
      return undefined
    }
    const t = programarTimeout(() => {
      if (!montadoRef.current || !mapaDisponible(mapaRef.current)) return
      try {
        mapa.invalidateSize()
      } catch {
        // El mapa se desmontó mientras el modal se cerraba.
      }
    }, 120)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [municipio, latitud, longitud])

  const buscarDireccion = async (e) => {
    e.preventDefault()
    const q = (busqueda || direccion || '').trim()
    if (!q) {
      setEstadoSiMontado('Escribe una dirección para buscarla en el mapa.')
      return
    }
    setBuscando(true)
    setEstadoSiMontado('Buscando la dirección…')
    const ctrl = new AbortController()
    const timeout = programarTimeout(() => ctrl.abort(), 7000)
    try {
      const partes = [q, municipio, 'Tolima', 'Colombia'].filter(Boolean).join(', ')
      const data = await nominatim('/search', {
        format: 'jsonv2',
        q: partes,
        countrycodes: 'co',
        viewbox: VISTA_TOLIMA,
        bounded: '0',
        limit: '1',
        addressdetails: '1',
      }, ctrl.signal)
      if (!montadoRef.current) return
      if (!data?.length) {
        setEstadoSiMontado('No se encontró esa dirección. Puedes hacer clic en el mapa para fijar el pin.')
        return
      }
      const hit = data[0]
      aplicarPin(hit.lat, hit.lon, { reverse: false })
      if (hit.display_name) onDireccionChange?.(hit.display_name)
      setEstadoSiMontado('Pin fijado según la búsqueda. Arrástralo si hace falta ajustar el punto.')
    } catch {
      setEstadoSiMontado('La búsqueda tardó demasiado o no está disponible. Fija el pin a mano en el mapa.')
    } finally {
      clearTimeout(timeout)
      if (montadoRef.current) setBuscando(false)
    }
  }

  const limpiarPin = () => {
    onCoordsChange?.(null, null)
    setEstadoSiMontado('Pin eliminado. Puedes volver a fijarlo en el mapa.')
  }

  const mapsUrl = buildGoogleMapsUrl({ latitud, longitud, direccion, municipio })

  return (
    <div className="space-y-2">
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar dirección en el Tolima..."
          className="field-input"
        />
        <button type="button" onClick={buscarDireccion} disabled={buscando} className="btn-outline btn-sm shrink-0">
          {buscando ? 'Buscando…' : 'Buscar en el mapa'}
        </button>
      </div>
      <div className="w-full min-w-0 max-w-full h-52 sm:h-60 rounded-md border border-ink-200 overflow-hidden z-0">
        <div ref={mapaEl} className="w-full h-full min-h-[13rem]" />
      </div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <p className="text-xs text-ink-500">
          {pinFijo
            ? `Pin fijado: ${Number(latitud).toFixed(6)}, ${Number(longitud).toFixed(6)}`
            : 'Haz clic en el mapa o busca la dirección para fijar el pin exacto.'}
        </p>
        <div className="flex flex-wrap gap-2">
          {pinFijo && (
            <button type="button" onClick={limpiarPin} className="btn-secondary btn-sm">
              Quitar pin
            </button>
          )}
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-outline btn-sm"
          >
            Vista previa en Google Maps
          </a>
        </div>
      </div>
      {estado && <p className="text-xs text-ink-500">{estado}</p>}
      <p className="text-[11px] text-ink-400">
        También puedes arrastrar el pin. La dirección se puede editar a mano aunque el mapa no responda.
      </p>
    </div>
  )
}
