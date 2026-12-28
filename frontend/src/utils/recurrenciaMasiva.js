import { esFestivoColombia, festivosEnRango, parseYmd, ymd } from './festivosColombia.js'

export const MAX_FECHAS_LOTE = 100
export const MIN_FECHAS_LOTE = 2

export const DIAS_SEMANA = [
  { id: 1, chip: 'L', label: 'Lunes' },
  { id: 2, chip: 'M', label: 'Martes' },
  { id: 3, chip: 'X', label: 'Miércoles' },
  { id: 4, chip: 'J', label: 'Jueves' },
  { id: 5, chip: 'V', label: 'Viernes' },
  { id: 6, chip: 'S', label: 'Sábado' },
  { id: 0, chip: 'D', label: 'Domingo' },
]

export const FRECUENCIAS = [
  { id: 'semanal', label: 'Todas las semanas' },
  { id: 'quincenal', label: 'Semana de por medio (cada 15 días)' },
  { id: 'mensual', label: 'Mensual (mismo día)' },
]

function addDays(fecha, dias) {
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate())
  d.setDate(d.getDate() + dias)
  return d
}

function mismoDiaMesSiguiente(fecha) {
  const year = fecha.getMonth() === 11 ? fecha.getFullYear() + 1 : fecha.getFullYear()
  const month = (fecha.getMonth() + 1) % 12
  const ultimo = new Date(year, month + 1, 0).getDate()
  const day = Math.min(fecha.getDate(), ultimo)
  return new Date(year, month, day)
}

export function generarFechasRecurrencia({
  desde,
  hasta,
  frecuencia = 'semanal',
  diasSemana = [],
  omitirFestivos = true,
  hoy,
} = {}) {
  if (!desde || !hasta) {
    return { fechas: [], festivosOmitidos: [], recortadas: false }
  }
  let inicio = parseYmd(desde)
  let fin = parseYmd(hasta)
  if (fin < inicio) [inicio, fin] = [fin, inicio]
  const minimo = hoy ? parseYmd(hoy) : null
  const dias = new Set((diasSemana || []).map(Number))
  const candidatas = []

  if (frecuencia === 'mensual') {
    let cursor = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate())
    while (cursor <= fin) {
      if (cursor >= inicio) candidatas.push(ymd(cursor))
      cursor = mismoDiaMesSiguiente(cursor)
    }
  } else {
    const paso = frecuencia === 'quincenal' ? 14 : 7
    let semana = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate())
    while (semana <= fin) {
      for (let i = 0; i < 7; i += 1) {
        const dia = addDays(semana, i)
        if (dia < inicio || dia > fin) continue
        if (dias.size && !dias.has(dia.getDay())) continue
        if (!dias.size && frecuencia === 'semanal' && dia.getDay() !== inicio.getDay()) continue
        candidatas.push(ymd(dia))
      }
      semana = addDays(semana, paso)
    }
  }

  const unicas = [...new Set(candidatas)].sort()
  const festivosOmitidos = []
  const fechas = []
  unicas.forEach((fecha) => {
    if (minimo && fecha < ymd(minimo)) return
    if (omitirFestivos && esFestivoColombia(fecha)) {
      festivosOmitidos.push(fecha)
      return
    }
    fechas.push(fecha)
  })

  const recortadas = fechas.length > MAX_FECHAS_LOTE
  return {
    fechas: fechas.slice(0, MAX_FECHAS_LOTE),
    festivosOmitidos,
    recortadas,
    festivosEnRango: festivosEnRango(ymd(inicio), ymd(fin)),
  }
}

export function describirPatron({ frecuencia, diasSemana, total }) {
  const freq = FRECUENCIAS.find((f) => f.id === frecuencia)?.label || 'Semanal'
  const chips = DIAS_SEMANA.filter((d) => (diasSemana || []).includes(d.id)).map((d) => d.label)
  const dias = chips.length ? chips.join(', ') : 'días seleccionados'
  return `${freq} · ${dias} · ${total} fecha${total === 1 ? '' : 's'}`
}

export function agruparFechasPorMes(fechas) {
  const grupos = []
  const mapa = new Map()
  ;(fechas || []).forEach((item) => {
    const fecha = typeof item === 'string' ? item : item.fecha
    const clave = String(fecha || '').slice(0, 7)
    if (!mapa.has(clave)) {
      const grupo = { clave, items: [] }
      mapa.set(clave, grupo)
      grupos.push(grupo)
    }
    mapa.get(clave).items.push(item)
  })
  return grupos
}

export function etiquetaMes(clave) {
  const [y, m] = String(clave || '').split('-').map(Number)
  if (!y || !m) return clave
  const nombre = new Date(y, m - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })
  return nombre.charAt(0).toUpperCase() + nombre.slice(1)
}
