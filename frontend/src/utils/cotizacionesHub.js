export const money = (n) => (
  n == null || n === ''
    ? '—'
    : `$ ${Number(n).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`
)

export function fechaEs(iso) {
  if (!iso) return 'Sin fecha'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function filtrarHistorial(items = [], { tipo = 'todas', q = '' } = {}) {
  const busqueda = String(q || '').trim().toLowerCase()
  return items.filter((item) => {
    if (tipo === 'turismo' && item.tipo !== 'turismo') return false
    if (tipo === 'eventos' && item.tipo !== 'evento') return false
    if (!busqueda) return true
    const texto = [
      item.consecutivo,
      item.titulo,
      item.cliente,
      item.destino_slug,
      item.estado_label,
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
