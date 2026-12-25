/**
 * Utilidades de cálculo de horas/semana, centralizadas para evitar
 * duplicación entre EstadoModal, CalendarAdminView y CalendarRecreadorView.
 */

export const LIMITE_HORAS = 42

export function calcHours(inicio, fin) {
  if (!inicio || !fin) return 0
  const [h1, m1] = inicio.split(':').map(Number)
  const [h2, m2] = fin.split(':').map(Number)
  const mins = (h2 * 60 + m2) - (h1 * 60 + m1)
  return mins > 0 ? Math.max(mins / 60, 1) : 0
}

/** Formato compacto de horas: 2 → "2", 6.5 → "6.5". */
export function formatHours(h) {
  const n = Number(h) || 0
  return n % 1 === 0 ? String(n) : n.toFixed(1)
}

/** Suma de horas de una lista de eventos, con la misma regla que el acumulado semanal. */
export function horasDelDia(eventos) {
  return (eventos || []).reduce(
    (sum, s) => sum + calcHours(s?.hora_inicio, s?.hora_fin),
    0,
  )
}

/**
 * Tono de jornada diaria:
 *   <= 8 h  → ok (verde)
 *   > 8 h y <= 10 h → long (ámbar)
 *   > 10 h → overload (rojo)
 */
export function dailyHoursTone(hours) {
  const n = Number(hours) || 0
  if (n > 10) return 'overload'
  if (n > 8) return 'long'
  return 'ok'
}

/** IDs de recreadores asignados a una solicitud (lista múltiple o recreador único). */
export function idsRecreadoresAsignados(solicitud) {
  if (solicitud?.recreadores_asignados?.length) {
    return solicitud.recreadores_asignados.map((r) => r.id)
  }
  return solicitud?.recreador_id ? [solicitud.recreador_id] : []
}

/**
 * Agrupa solicitudes programadas por recreador y fecha, y acumula horas
 * semanales y diarias con calcHours. La suma de los días de una fila
 * coincide con el total semanal de esa fila.
 */
export function acumularHorasSemana(programadas) {
  const byRecreadorDay = {}
  const horasPorRecreador = {}
  const horasPorRecreadorDia = {}

  ;(programadas || []).forEach((s) => {
    const hrs = calcHours(s.hora_inicio, s.hora_fin)
    idsRecreadoresAsignados(s).forEach((recId) => {
      if (!byRecreadorDay[recId]) byRecreadorDay[recId] = {}
      if (!byRecreadorDay[recId][s.fecha_evento]) byRecreadorDay[recId][s.fecha_evento] = []
      byRecreadorDay[recId][s.fecha_evento].push(s)

      horasPorRecreador[recId] = (horasPorRecreador[recId] || 0) + hrs
      if (!horasPorRecreadorDia[recId]) horasPorRecreadorDia[recId] = {}
      horasPorRecreadorDia[recId][s.fecha_evento] =
        (horasPorRecreadorDia[recId][s.fecha_evento] || 0) + hrs
    })
  })

  return { byRecreadorDay, horasPorRecreador, horasPorRecreadorDia }
}

/** Dado un objeto Date, retorna el lunes de esa semana como objeto Date. */
export function getMondayOfDate(date) {
  const d = new Date(date)
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  d.setHours(0, 0, 0, 0)
  return d
}

export function toYMD(d) {
  return d.toISOString().split('T')[0]
}
