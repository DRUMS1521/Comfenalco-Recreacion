export const money = (n) => (
  n == null || n === ''
    ? '—'
    : `$ ${Number(n).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`
)

export function totalSinDefinir(item) {
  if (item?.tipo !== 'evento') return item?.total == null || item?.total === ''
  if (item.total == null || item.total === '') return true
  return Number(item.total) === 0
}

export function totalHistorial(item) {
  if (totalSinDefinir(item)) return '—'
  return money(item?.total)
}

export function valorCotizado(item) {
  if (item?.tipo === 'evento' && totalSinDefinir(item)) return 'Por definir'
  if (item?.total == null || item?.total === '') return 'Por definir'
  return money(item.total)
}

export function fechaEs(iso) {
  if (!iso) return 'Sin fecha'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function idCotizacion(item) {
  if (item?.id != null && item.id !== '') return item.id
  if (item?.origen_id != null && item.origen_id !== '') return item.origen_id
  return null
}

export function etiquetaId(item) {
  const id = idCotizacion(item)
  return id == null ? null : `ID #${id}`
}

export function filtrarHistorial(items = [], { tipo = 'todas', q = '' } = {}) {
  const busqueda = String(q || '').trim().toLowerCase()
  return items.filter((item) => {
    if (tipo === 'turismo' && item.tipo !== 'turismo') return false
    if (tipo === 'eventos' && item.tipo !== 'evento') return false
    if (!busqueda) return true
    const id = idCotizacion(item)
    const texto = [
      item.consecutivo,
      item.titulo,
      item.cliente,
      item.destino_slug,
      item.estado_label,
      id,
      id != null ? `#${id}` : '',
      id != null ? `id #${id}` : '',
    ].join(' ').toLowerCase()
    return texto.includes(busqueda)
  })
}

export function etiquetaPersonas(item) {
  const personas = Number(item?.personas) || 0
  if (item?.tipo === 'turismo' && item?.buses) {
    const buses = Number(item.buses)
    return `${personas} · ${buses} ${buses === 1 ? 'bus' : 'buses'}`
  }
  return String(personas)
}

export function etiquetaParticipantes(item) {
  const personas = Number(item?.personas) || 0
  const base = `${personas} ${personas === 1 ? 'persona' : 'personas'}`
  if (item?.tipo === 'turismo' && item?.buses) {
    const buses = Number(item.buses)
    return `${base} · ${buses} ${buses === 1 ? 'bus' : 'buses'}`
  }
  return base
}

export function lineasResumen(item = {}) {
  const lineas = []
  if (item.tipo === 'turismo') {
    if (item.titulo) lineas.push(`Destino: ${item.titulo}`)
    if (item.destino_duracion) lineas.push(`Duración: ${item.destino_duracion}`)
    if (item.tipo_compra_nombre) lineas.push(`Modalidad: ${item.tipo_compra_nombre}`)
    if (item.correo_destino) lineas.push(`Correo: ${item.correo_destino}`)
    else if (item.nombre_destinatario) lineas.push(`Destinatario: ${item.nombre_destinatario}`)
    if (item.creado_por_nombre) lineas.push(`Promotor: ${item.creado_por_nombre}`)
  } else {
    if (item.cliente) lineas.push(`Empresa: ${item.cliente}`)
    if (item.ciudad) lineas.push(`Ciudad: ${item.ciudad}`)
    if (item.lugar) lineas.push(`Lugar: ${item.lugar}`)
    if (item.fecha_tentativa) lineas.push(`Fecha tentativa: ${fechaEs(item.fecha_tentativa)}`)
    if (item.promotor_nombre) lineas.push(`Promotor: ${item.promotor_nombre}`)
    if (item.linea_evento) {
      lineas.push(`Línea: ${item.linea_evento === 'turismo' ? 'Turismo empresarial' : 'Eventos'}`)
    }
  }
  return lineas
}

export function tonoEstado(estado) {
  const mapa = {
    enviada: 'bg-emerald-500',
    generada: 'bg-sky-500',
    borrador: 'bg-slate-400',
    aprobada: 'bg-emerald-500',
    en_vobo: 'bg-blue-500',
    por_corregir: 'bg-orange-500',
    cotizando: 'bg-sky-500',
    por_cotizar: 'bg-slate-400',
  }
  return mapa[estado] || 'bg-slate-400'
}
