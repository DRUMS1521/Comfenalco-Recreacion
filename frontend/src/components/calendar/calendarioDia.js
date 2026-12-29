/** Utilidades de la vista Día (timeline por franjas). Fechas siempre en hora local. */

export const DIAS_CORTOS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
export const DIAS_FULL = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
export const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

export const VISTAS_AGENDA = [
  ['dia', 'Día'],
  ['semana', 'Semana'],
  ['mes', 'Mes'],
]

export function ymdLocal(fecha = new Date()) {
  if (!(fecha instanceof Date) && typeof fecha === 'string' && /^\d{4}-\d{2}-\d{2}/.test(fecha)) {
    return String(fecha).slice(0, 10)
  }
  const d = fecha instanceof Date ? fecha : parseYMD(fecha)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Fecha de negocio en Colombia, independiente de la zona horaria del navegador. */
export function ymdBogota(fecha = new Date()) {
  return fecha.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
}

export function ahoraBogota(fecha = new Date()) {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(fecha)
  const get = (tipo) => Number(partes.find((p) => p.type === tipo)?.value || 0)
  return new Date(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
}

export function parseYMD(valor) {
  if (valor instanceof Date) {
    return new Date(valor.getFullYear(), valor.getMonth(), valor.getDate())
  }
  const [y, m, d] = String(valor || '').slice(0, 10).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function addDays(fecha, n) {
  const d = parseYMD(fecha)
  d.setDate(d.getDate() + n)
  return d
}

export function lunesDe(fecha) {
  const d = parseYMD(fecha)
  const dia = d.getDay()
  const diff = dia === 0 ? -6 : 1 - dia
  d.setDate(d.getDate() + diff)
  return d
}

export function semanaDe(fecha) {
  const lunes = lunesDe(fecha)
  return Array.from({ length: 7 }, (_, i) => addDays(lunes, i))
}

export function etiquetaDiaLarga(fecha) {
  const d = parseYMD(fecha)
  const idx = (d.getDay() + 6) % 7
  return `${DIAS_FULL[idx]} ${d.getDate()} de ${MESES[d.getMonth()]}`
}

export function minutosDeHora(hora) {
  if (!hora) return 0
  const [h, m] = String(hora).split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

export function duracionHoras(inicio, fin) {
  const mins = minutosDeHora(fin) - minutosDeHora(inicio)
  return mins > 0 ? mins / 60 : 0
}

export function formatDuracion(inicio, fin) {
  const horas = duracionHoras(inicio, fin)
  if (horas <= 0) return ''
  const texto = Number.isInteger(horas) ? String(horas) : horas.toFixed(1).replace(/\.0$/, '')
  return `${texto} h`
}

export function esFranjaManana(horaInicio) {
  return minutosDeHora(horaInicio) < 12 * 60
}

export function claveFechaEvento(evento) {
  return String(evento?.fecha_evento || '').slice(0, 10)
}

export function ordenarPorHora(a, b) {
  return String(a.hora_inicio || '').localeCompare(String(b.hora_inicio || ''))
}

export function listaRecreadores(evento) {
  if (!evento) return []
  const asignados = Array.isArray(evento.recreadores_asignados) ? evento.recreadores_asignados : []
  const lista = asignados
    .map((r) => ({
      id: r.id,
      nombre: (r.full_name || r.username || '').trim(),
      username: r.username || '',
    }))
    .filter((r) => r.nombre)
  if (lista.length) return lista
  const fallback = (evento.recreador_full_name || evento.recreador || evento.recreador_username || '').trim()
  if (!fallback) return []
  return fallback.split(',').map((nombre, i) => ({
    id: evento.recreador_id || `fb-${i}`,
    nombre: nombre.trim(),
    username: evento.recreador_username || '',
  })).filter((r) => r.nombre)
}

export function inicialesNombre(nombre) {
  const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return '?'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase()
}

export function coberturaRecreadores(evento) {
  const recreadores = listaRecreadores(evento)
  const asignados = recreadores.length
  const necesarios = Math.max(Number(evento?.cantidad_recreadores) || 0, asignados)
  const faltan = Math.max(necesarios - asignados, 0)
  const completa = asignados > 0 && faltan === 0
  let etiqueta
  if (asignados <= 0) {
    etiqueta = necesarios > 1
      ? `0/${necesarios} · Sin recreadores asignados`
      : 'Sin recreadores asignados'
  } else if (faltan > 0) {
    etiqueta = `${asignados}/${necesarios} · Falta ${faltan} recreador${faltan !== 1 ? 'es' : ''}`
  } else if (asignados === 1) {
    etiqueta = 'Recreador'
  } else {
    etiqueta = `Recreadores (${asignados}/${necesarios || asignados})`
  }
  return { recreadores, asignados, necesarios, faltan, completa, etiqueta }
}

export function estaEnCurso(evento, ahora = ahoraBogota()) {
  if (!evento || evento.estado === 'finalizado') return false
  if (claveFechaEvento(evento) !== ymdLocal(ahora)) return false
  const mins = ahora.getHours() * 60 + ahora.getMinutes()
  const ini = minutosDeHora(evento.hora_inicio)
  const fin = minutosDeHora(evento.hora_fin) || ini
  return mins >= ini && mins < fin
}

export function estadoVisualEvento(evento, ahora = new Date()) {
  const cobertura = coberturaRecreadores(evento)
  if (estaEnCurso(evento, ahora)) return 'en_curso'
  if (evento?.estado === 'finalizado') return 'finalizada'
  if (!cobertura.completa) return 'sin_recreadores'
  return 'programada'
}

export function agruparFranjas(eventos) {
  const ordenados = [...(eventos || [])].sort(ordenarPorHora)
  const manana = ordenados.filter((e) => esFranjaManana(e.hora_inicio))
  const tarde = ordenados.filter((e) => !esFranjaManana(e.hora_inicio))
  return { manana, tarde }
}

export function horasProgramadas(eventos) {
  return (eventos || []).reduce((sum, e) => sum + duracionHoras(e.hora_inicio, e.hora_fin), 0)
}

export function formatHorasTotales(horas) {
  if (!horas) return '0 h programadas'
  const texto = Number.isInteger(horas) ? String(horas) : horas.toFixed(1).replace(/\.0$/, '')
  return `${texto} h programadas`
}

export function indicePorFecha(eventos) {
  const mapa = {}
  ;(eventos || []).forEach((e) => {
    const key = claveFechaEvento(e)
    if (!key) return
    ;(mapa[key] = mapa[key] || []).push(e)
  })
  Object.keys(mapa).forEach((key) => mapa[key].sort(ordenarPorHora))
  return mapa
}

export function fechasConEventos(eventos) {
  return new Set((eventos || []).map(claveFechaEvento).filter(Boolean))
}

export function proximoDiaConEventos(fechas, desdeYmd) {
  const keys = [...(fechas instanceof Set ? fechas : fechasConEventos(fechas))]
    .filter((k) => k > desdeYmd)
    .sort()
  return keys[0] || null
}

export function eventosVisiblesDia(eventos, { incluirFinalizadas = true } = {}) {
  return (eventos || []).filter((e) => {
    if (e.estado === 'programado' || e.estado === 'cancelacion por aprobar') return true
    if (e.alerta_sin_recreador) return true
    if (incluirFinalizadas && e.estado === 'finalizado') return true
    return false
  })
}

export function rangoCargaDia(fecha) {
  const inicio = addDays(lunesDe(fecha), -7)
  const fin = addDays(fecha, 60)
  return { desde: ymdLocal(inicio), hasta: ymdLocal(fin) }
}
