const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export function parseFechaLocal(ymd) {
  if (!ymd) return null
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return null
  return new Date(y, m - 1, d)
}

export function formatFechaLarga(ymd) {
  const dt = parseFechaLocal(ymd)
  if (!dt) return ymd || '—'
  return `${DIAS[dt.getDay()]} ${dt.getDate()} ${MESES[dt.getMonth()]} ${dt.getFullYear()}`
}

export function formatFechaCorta(ymd) {
  const dt = parseFechaLocal(ymd)
  if (!dt) return ymd || '—'
  return `${dt.getDate()} ${MESES[dt.getMonth()]}`
}

export function formatSemanaRango(desde, hasta) {
  const a = parseFechaLocal(desde)
  const b = parseFechaLocal(hasta)
  if (!a || !b) return ''
  const mismoMes = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
  if (mismoMes) return `${a.getDate()} – ${b.getDate()} ${MESES[b.getMonth()]}`
  return `${a.getDate()} ${MESES[a.getMonth()]} – ${b.getDate()} ${MESES[b.getMonth()]}`
}

export function lunesDe(ymd) {
  const dt = parseFechaLocal(ymd)
  if (!dt) return null
  const copia = new Date(dt)
  const dia = copia.getDay()
  const diff = dia === 0 ? -6 : 1 - dia
  copia.setDate(copia.getDate() + diff)
  return copia
}

export function mismaSemana(a, b) {
  const la = lunesDe(a)
  const lb = lunesDe(b)
  if (!la || !lb) return false
  return la.getTime() === lb.getTime()
}

export function diffDias(desde, hasta) {
  const a = parseFechaLocal(desde)
  const b = parseFechaLocal(hasta)
  if (!a || !b) return 0
  return Math.round((b.getTime() - a.getTime()) / 86400000)
}

export function etiquetaCambioFecha(anterior, nueva) {
  if (!anterior || !nueva || anterior === nueva) return null
  if (!mismaSemana(anterior, nueva)) return { texto: 'Otra semana', tono: 'ambar' }
  const n = diffDias(anterior, nueva)
  if (n === 1) return { texto: '+1 día', tono: 'verde' }
  if (n === -1) return { texto: '−1 día', tono: 'verde' }
  if (n > 1) return { texto: `+${n} días`, tono: 'verde' }
  return { texto: `${n} días`, tono: 'verde' }
}

export function formatPedidoEn(iso) {
  if (!iso) return ''
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return ''
  const fecha = `${dt.getDate()} ${MESES[dt.getMonth()]}`
  const hora = dt.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })
  return `${fecha}, ${hora}`
}

export function parseJson(valor) {
  if (!valor) return null
  if (typeof valor === 'object') return valor
  try {
    return JSON.parse(valor)
  } catch {
    return null
  }
}

export function nombresRecreadores(raw) {
  const recs = parseJson(raw) || []
  return recs.map((r) => r.nombre || r.username || (r.id ? `#${r.id}` : '')).filter(Boolean)
}
