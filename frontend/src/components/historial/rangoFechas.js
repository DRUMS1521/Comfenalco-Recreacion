/** Selección de rango en el calendario de Historial. Fechas YYYY-MM-DD. */

export function compararYmd(a, b) {
  return String(a || '').localeCompare(String(b || ''))
}

export function ordenarRango(desde, hasta) {
  if (!desde && !hasta) return { desde: '', hasta: '' }
  if (desde && !hasta) return { desde, hasta: desde }
  if (!desde && hasta) return { desde: hasta, hasta }
  if (compararYmd(desde, hasta) <= 0) return { desde, hasta }
  return { desde: hasta, hasta: desde }
}

export function ymdDe(fecha) {
  const y = fecha.getFullYear()
  const m = String(fecha.getMonth() + 1).padStart(2, '0')
  const d = String(fecha.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function parseYmdLocal(ymd) {
  const [y, m, d] = String(ymd || '').split('-').map(Number)
  if (!y || !m || !d) return null
  return new Date(y, m - 1, d)
}

export function hoyBogota(ahora = new Date()) {
  return ahora.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
}

export function sumarDias(ymd, dias) {
  const fecha = parseYmdLocal(ymd)
  if (!fecha) return ''
  fecha.setDate(fecha.getDate() + dias)
  return ymdDe(fecha)
}

export function inicioMes(ymd) {
  const fecha = parseYmdLocal(ymd)
  if (!fecha) return ''
  return ymdDe(new Date(fecha.getFullYear(), fecha.getMonth(), 1))
}

export function finMes(ymd) {
  const fecha = parseYmdLocal(ymd)
  if (!fecha) return ''
  return ymdDe(new Date(fecha.getFullYear(), fecha.getMonth() + 1, 0))
}

export function atajoHoy(hoy = hoyBogota()) {
  return { desde: hoy, hasta: hoy }
}

export function atajoUltimos7(hoy = hoyBogota()) {
  return { desde: sumarDias(hoy, -6), hasta: hoy }
}

export function atajoEsteMes(hoy = hoyBogota()) {
  return { desde: inicioMes(hoy), hasta: finMes(hoy) }
}

/**
 * Primer clic: día puntual (Desde = Hasta = ese día), listo para un segundo clic.
 * Segundo clic: rango completo; si la fecha es anterior, se invierte.
 * Un tercer clic reinicia en un día puntual.
 */
export function aplicarClicDia(estado, ymd) {
  const dia = String(ymd || '')
  if (!dia) return estado
  if (!estado?.esperandoSegundo) {
    return { desde: dia, hasta: dia, esperandoSegundo: true }
  }
  const orden = ordenarRango(estado.desde, dia)
  return { ...orden, esperandoSegundo: false }
}

export function diaEnRango(ymd, desde, hasta) {
  if (!ymd || !desde || !hasta) return false
  const orden = ordenarRango(desde, hasta)
  return compararYmd(ymd, orden.desde) >= 0 && compararYmd(ymd, orden.hasta) <= 0
}

export function etiquetaRango(desde, hasta) {
  if (!desde && !hasta) return 'Filtrar por fecha'
  const orden = ordenarRango(desde, hasta)
  if (orden.desde === orden.hasta) return orden.desde
  return `${orden.desde} – ${orden.hasta}`
}

export const DIAS_SEMANA_LD = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
export const MESES_ES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

export function celdasMes(anio, mesIndex) {
  const primero = new Date(anio, mesIndex, 1)
  const offset = (primero.getDay() + 6) % 7
  const dias = new Date(anio, mesIndex + 1, 0).getDate()
  const celdas = []
  for (let i = 0; i < offset; i += 1) celdas.push(null)
  for (let dia = 1; dia <= dias; dia += 1) {
    celdas.push(ymdDe(new Date(anio, mesIndex, dia)))
  }
  while (celdas.length % 7 !== 0) celdas.push(null)
  return celdas
}
