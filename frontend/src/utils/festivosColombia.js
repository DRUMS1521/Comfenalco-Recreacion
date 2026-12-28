/** Festivos oficiales de Colombia: fijos, Ley Emiliani y Semana Santa. */

function pad(n) {
  return String(n).padStart(2, '0')
}

export function ymd(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function parseYmd(texto) {
  const [y, m, d] = String(texto || '').slice(0, 10).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function domingoPascua(year) {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

export function siguienteLunes(fecha) {
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate())
  const dia = d.getDay()
  if (dia === 1) return d
  const delta = dia === 0 ? 1 : 8 - dia
  d.setDate(d.getDate() + delta)
  return d
}

function addDays(fecha, dias) {
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate())
  d.setDate(d.getDate() + dias)
  return d
}

const cache = new Map()

export function festivosColombia(year) {
  if (cache.has(year)) return cache.get(year)
  const pascua = domingoPascua(year)
  const items = [
    [new Date(year, 0, 1), 'Año Nuevo'],
    [siguienteLunes(new Date(year, 0, 6)), 'Día de los Reyes Magos'],
    [siguienteLunes(new Date(year, 2, 19)), 'Día de San José'],
    [addDays(pascua, -3), 'Jueves Santo'],
    [addDays(pascua, -2), 'Viernes Santo'],
    [new Date(year, 4, 1), 'Día del Trabajo'],
    [siguienteLunes(addDays(pascua, 39)), 'Ascensión del Señor'],
    [siguienteLunes(addDays(pascua, 60)), 'Corpus Christi'],
    [siguienteLunes(addDays(pascua, 68)), 'Sagrado Corazón de Jesús'],
    [siguienteLunes(new Date(year, 5, 29)), 'San Pedro y San Pablo'],
    [new Date(year, 6, 20), 'Día de la Independencia'],
    [new Date(year, 7, 7), 'Batalla de Boyacá'],
    [siguienteLunes(new Date(year, 7, 15)), 'Asunción de la Virgen'],
    [siguienteLunes(new Date(year, 9, 12)), 'Día de la Raza'],
    [siguienteLunes(new Date(year, 10, 1)), 'Día de Todos los Santos'],
    [siguienteLunes(new Date(year, 10, 11)), 'Independencia de Cartagena'],
    [new Date(year, 11, 8), 'Inmaculada Concepción'],
    [new Date(year, 11, 25), 'Navidad'],
  ]
  const mapa = {}
  items.forEach(([fecha, nombre]) => {
    mapa[ymd(fecha)] = nombre
  })
  cache.set(year, mapa)
  return mapa
}

export function nombreFestivo(fecha) {
  const texto = String(fecha || '').slice(0, 10)
  if (!texto) return null
  const year = Number(texto.slice(0, 4))
  return festivosColombia(year)[texto] || null
}

export function esFestivoColombia(fecha) {
  return Boolean(nombreFestivo(fecha))
}

export function festivosEnRango(desde, hasta) {
  if (!desde || !hasta) return []
  let a = parseYmd(desde)
  let b = parseYmd(hasta)
  if (b < a) [a, b] = [b, a]
  const out = []
  for (let year = a.getFullYear(); year <= b.getFullYear(); year += 1) {
    Object.entries(festivosColombia(year)).forEach(([fecha, nombre]) => {
      if (fecha >= ymd(a) && fecha <= ymd(b)) out.push({ fecha, nombre })
    })
  }
  return out.sort((x, y) => x.fecha.localeCompare(y.fecha))
}
