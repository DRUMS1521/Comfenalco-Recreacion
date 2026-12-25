/**
 * Utilidades de cálculo de horas/semana, centralizadas para evitar
 * duplicación entre EstadoModal, CalendarAdminView y CalendarRecreadorView.
 */

export const LIMITE_HORAS = 42
export const JORNADA_DIARIA = 8

export function calcHours(inicio, fin) {
  if (!inicio || !fin) return 0
  const [h1, m1] = inicio.split(':').map(Number)
  const [h2, m2] = fin.split(':').map(Number)
  const mins = (h2 * 60 + m2) - (h1 * 60 + m1)
  return mins > 0 ? Math.max(mins / 60, 1) : 0
}

/**
 * Jornada efectiva del recreador: usa hora_inicio_recreador / hora_fin_recreador
 * cuando existen (PR #37) y cae al horario pactado del evento si vienen vacías.
 */
export function horarioEfectivoSolicitud(solicitud) {
  return {
    inicio: (solicitud?.hora_inicio_recreador || '').trim() || solicitud?.hora_inicio,
    fin: (solicitud?.hora_fin_recreador || '').trim() || solicitud?.hora_fin,
  }
}

export function horasSolicitud(solicitud) {
  const { inicio, fin } = horarioEfectivoSolicitud(solicitud)
  return calcHours(inicio, fin)
}

/** Formato compacto de horas: 2 → "2", 6.5 → "6.5". */
export function formatHours(h) {
  const n = Number(h) || 0
  return n % 1 === 0 ? String(n) : n.toFixed(1)
}

/** Suma de horas de una lista de eventos, con la misma regla que el acumulado semanal. */
export function horasDelDia(eventos, horasDe = horasSolicitud) {
  return (eventos || []).reduce((sum, s) => sum + horasDe(s), 0)
}

/**
 * Tono de jornada diaria (pill y mini-barra):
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

/**
 * Intensidad del heatmap L–D:
 *   0 h → empty
 *   > 0 y <= 4 h → low
 *   > 4 y <= 8 h → mid
 *   > 8 y <= 10 h → long
 *   > 10 h → overload
 */
export function heatmapTone(hours) {
  const n = Number(hours) || 0
  if (n <= 0) return 'empty'
  if (n <= 4) return 'low'
  if (n <= 8) return 'mid'
  if (n <= 10) return 'long'
  return 'overload'
}

/** Subtítulo de la cabecera diaria: "de 8 h" o "+X h extra". */
export function textoExcesoDiario(hours) {
  const n = Number(hours) || 0
  if (n > JORNADA_DIARIA) return `+${formatHours(n - JORNADA_DIARIA)} h extra`
  return `de ${JORNADA_DIARIA} h`
}

/** Porcentaje de la mini-barra diaria respecto a 8 h, con tope 100 %. */
export function dailyBarPct(hours) {
  const n = Number(hours) || 0
  if (n <= 0) return 0
  return Math.min((n / JORNADA_DIARIA) * 100, 100)
}

/** Las celdas sin eventos no muestran cabecera, ceros ni texto de disponibilidad. */
export function cabeceraDiariaVisible(eventCount) {
  return Number(eventCount) > 0
}

export function contenidoCeldaVacia() {
  return ''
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
export function acumularHorasSemana(programadas, horasDe = horasSolicitud) {
  const byRecreadorDay = {}
  const horasPorRecreador = {}
  const horasPorRecreadorDia = {}

  ;(programadas || []).forEach((s) => {
    const hrs = horasDe(s)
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
