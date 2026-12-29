const PRIORIDAD = {
  sede: 100,
  cluster: 90,
  vehiculo: 80,
  torre: 70,
  carpa: 65,
  estacion: 60,
  totem: 50,
  secundario: 20,
}

function prioridadDe(label) {
  if (label.sede) return PRIORIDAD.sede + (label.sede.alerta_sin_recreador ? 8 : 0)
  if (label.cluster) return PRIORIDAD.cluster
  if (label.id === 'pin-van' || label.id === 'pin-bus') return PRIORIDAD.vehiculo
  if (label.id === 'torre') return PRIORIDAD.torre
  if (label.id === 'carpa') return PRIORIDAD.carpa
  if (label.id === 'estacion') return PRIORIDAD.estacion
  if (String(label.id || '').startsWith('totem-')) return PRIORIDAD.totem
  return PRIORIDAD.secundario
}

export function textoEtiqueta(label, extras = {}) {
  if (label.sede) {
    const nombre = String(label.sede.empresa || 'Sede')
    return extras.esMovil ? nombre.slice(0, 12) : nombre
  }
  if (label.cluster) return `+${label.cluster} más`
  if (label.texto) return String(label.texto)
  if (label.id === 'estacion') return extras.estacion || 'HOY'
  if (label.id === 'carpa') return extras.esMovil ? 'Mercadeo' : 'Mercadeo Corporativo'
  if (label.id === 'torre') return extras.esMovil ? 'Solicitudes' : 'Torre de Control'
  if (label.id === 'totem-calendario') return 'Calendario'
  if (label.id === 'totem-estadisticas') return 'Estadísticas'
  if (label.id === 'totem-cotizaciones') return 'Cotizaciones'
  return label.id || ''
}

function cajaDe(label, texto, esMovil) {
  const ancho = Math.min(esMovil ? 92 : 148, Math.max(42, texto.length * (esMovil ? 6.1 : 7.1) + 18))
  const alto = esMovil ? 18 : 22
  return {
    left: label.x - ancho / 2,
    right: label.x + ancho / 2,
    top: label.y - alto,
    bottom: label.y + 2,
    ancho,
    alto,
  }
}

function chocan(a, b, holgura = 6) {
  return !(
    a.right + holgura < b.left
    || a.left - holgura > b.right
    || a.bottom + holgura < b.top
    || a.top - holgura > b.bottom
  )
}

function desplazamientos() {
  const lista = [[0, 0]]
  for (let radio = 14; radio <= 84; radio += 14) {
    lista.push([0, -radio], [0, radio], [radio, 0], [-radio, 0])
    lista.push([radio, -radio], [-radio, -radio], [radio, radio], [-radio, radio])
  }
  return lista
}

const DESPLAZAMIENTOS = desplazamientos()

export function resolverColisionesEtiquetas(labels, opciones = {}) {
  const esMovil = Boolean(opciones.esMovil)
  const ancho = Number(opciones.ancho) || 0
  const alto = Number(opciones.alto) || 0
  const visibles = (labels || []).filter((l) => l && l.visible !== false)
  const orden = [...visibles].sort((a, b) => prioridadDe(b) - prioridadDe(a))
  const ocupadas = []
  const resultado = []

  for (const original of orden) {
    const texto = textoEtiqueta(original, {
      esMovil,
      estacion: opciones.estacion,
    })
    let colocado = null
    for (const [dx, dy] of DESPLAZAMIENTOS) {
      const candidato = {
        ...original,
        textoCorto: texto,
        x: original.x + dx,
        y: original.y + dy,
      }
      if (ancho) {
        candidato.x = Math.min(ancho - 28, Math.max(28, candidato.x))
      }
      if (alto) {
        candidato.y = Math.min(alto - 4, Math.max(16, candidato.y))
      }
      const caja = cajaDe(candidato, texto, esMovil)
      if (!ocupadas.some((otra) => chocan(caja, otra))) {
        colocado = { ...candidato, caja }
        ocupadas.push(caja)
        break
      }
    }
    if (colocado) resultado.push(colocado)
  }

  return resultado
}

export function hayTraslapeEtiquetas(labels, holgura = 1) {
  const cajas = (labels || []).map((l) => l.caja).filter(Boolean)
  for (let i = 0; i < cajas.length; i += 1) {
    for (let j = i + 1; j < cajas.length; j += 1) {
      if (chocan(cajas[i], cajas[j], holgura)) return true
    }
  }
  return false
}
